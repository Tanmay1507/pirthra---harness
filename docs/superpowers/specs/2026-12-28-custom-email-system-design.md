# Custom Email System Design (Pithra)

**Date:** 2026-12-28
**Status:** Approved

## 1. Intent & Why

Pithra is a production SaaS application with email/password and OAuth authentication (`server/src/Router/auth.ts`), but currently has no outbound email capability. Users cannot verify their email address, recover a forgotten password, or receive branded acknowledgment emails from Pithra's custom domain.

Adding a custom email system establishes trust, secures account recovery, and provides clear transactional acknowledgments from a custom sender address (e.g., `Pithra <noreply@yourdomain.com>`).

## 2. Goals, Non-Goals & Anti-Goals

### Goals
- Send branded HTML + plain-text transactional/acknowledgment emails from a configurable custom sender (`EMAIL_FROM`, optional `EMAIL_REPLY_TO`).
- Support a **Hybrid** email transport:
  1. **Resend HTTPS API** when `RESEND_API_KEY` is configured (recommended for cloud hosts like Render).
  2. **SMTP (`nodemailer`)** when `SMTP_HOST` is configured (works with Google Workspace, Zoho, Amazon SES SMTP, Brevo, etc.).
  3. **Dev Console Fallback** when neither is configured, logging the recipient, subject, and action URL to the server console for local development.
- Implement **Email Verification** on email/password signup (`verify-email`, `resend-verification`) and send a **Welcome Acknowledgment** email once verified.
- Implement **Forgot Password & Password Reset** (`forgot-password`, `reset-password`) with session revocation (`tokenRevokedAfter`) and a **Password Changed Acknowledgment** email.
- Implement **Admin Broadcast Email** (`POST /api/admin/email/broadcast`) in `AdminDashboard.tsx` so admins can send a custom branded email (subject + message) to all active users (with optional plan-tier filter and a "Send test to me" preview), logged in `AdminAuditLog`.

### Non-Goals
- Scheduled/drip marketing campaigns, open/click tracking pixels, or inbound email parsing.
- Per-user custom SMTP configuration.
- Requiring email verification for OAuth (Google/GitHub) or OpenRouter PKCE sign-in flows.

### Anti-Goals
- **Account enumeration:** `POST /api/auth/forgot-password` must never reveal whether an email address is registered.
- **Plaintext tokens in DB:** Verification and reset tokens must never be stored in plaintext; only SHA-256 hashes are persisted in MongoDB.
- **Auth lockouts on transient email failure:** If the email provider is temporarily unreachable during signup, account creation should still succeed and log the error so the user can use resend-verification later.

## 3. Constraints & Compatibility

- **Existing Users & OAuth:** Existing users in MongoDB do not have an `emailVerified` field. Defaulting `emailVerified` to `true` in the Mongoose schema (and setting it explicitly to `false` only on new email/password signups) ensures existing users and OAuth users are not broken.
- **OAuth Pre-Hijacking Protection *(Design call)*:** In Google/GitHub OAuth callbacks, if a matching account exists with `emailVerified === false`, OAuth sign-in marks `emailVerified: true`, clears any pending verification token, and clears `passwordHash` (and `tokenRevokedAfter = new Date()`) so an unverified pre-registered password cannot be used to access the real owner's OAuth-linked account.
- **OAuth Users & Forgot Password *(Design call)*:** `POST /api/auth/forgot-password` works for any active user with a matching `email` (even if they originally signed up via OAuth and have no `passwordHash` yet), since proving ownership of the inbox via a 1-hour single-use token safely lets them set a password. Completing `reset-password` also sets `emailVerified: true`.
- **Non-blocking Verification:** New email/password signups receive their session cookie immediately with `emailVerified: false` and see a clear verification banner with a "Resend verification email" action, rather than being stranded if an email is delayed.
- **Rate Limiting & CSRF:** All `/api/auth/*` routes already pass through `csrfOriginCheck` and `authRateLimit` in `server/src/index.ts`. Resend/forgot-password endpoints should additionally enforce a per-user/per-email cooldown (e.g., 60 seconds) or reuse rate limiting to prevent email bombing.

## 4. Approaches Considered

1. **HTTP Email API (Resend only):** Uses Node's built-in `fetch` with zero new dependencies and works reliably on PaaS hosts where SMTP ports are blocked, but ties the app to Resend.
2. **Standard SMTP (`nodemailer` only):** Works with any SMTP mailbox/provider, but adds a dependency and can hit blocked outbound SMTP ports on some cloud hosts.
3. **Hybrid `emailService` (Selected):** Uses Resend API if `RESEND_API_KEY` is set, falls back to SMTP (`nodemailer`) if `SMTP_HOST` is set, and falls back to console logging in local development. This gives production reliability on Render while supporting any custom SMTP provider via environment variables.

## 5. Architecture & Component Design

### 5.1 Email Service (`server/src/Engine/emailService.ts`)
- Reads `EMAIL_FROM` (defaults to `Pithra <noreply@pithra.local>` in dev fallback), optional `EMAIL_REPLY_TO`, `RESEND_API_KEY`, and SMTP env vars (`SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`).
- Exposes a single `sendEmail({ to, subject, html, text })` function that routes to:
  - Resend (`POST https://api.resend.com/emails`) via `fetch`
  - `nodemailer` transporter (lazily created)
  - Console logger in dev when neither provider is configured (and warns in production if unconfigured)
- Exposes typed acknowledgment helpers with branded Pithra HTML + plain-text templates:
  - `sendVerificationEmail(to, name, verifyUrl)`
  - `sendWelcomeEmail(to, name)`
  - `sendPasswordResetEmail(to, name, resetUrl)`
  - `sendPasswordChangedEmail(to, name)`
  - `sendBroadcastEmail(to, name, subject, bodyText)` (escapes/formats plain text paragraphs safely into the branded Pithra HTML template)

### 5.2 User Model (`server/src/DB/User.ts`)
Add fields to `IUser` and `UserSchema`:
- `emailVerified?: boolean` (default `true` for backward compatibility; explicitly set `false` on new email/password signup)
- `emailVerificationTokenHash?: string`
- `emailVerificationExpiresAt?: Date`
- `passwordResetTokenHash?: string`
- `passwordResetExpiresAt?: Date`

### 5.3 Auth Router (`server/src/Router/auth.ts`)
- **`toPublicUser`**: Include `emailVerified: user.emailVerified !== false`.
- **`POST /api/auth/signup`**:
  - Create user with `emailVerified: false`, generate 32-byte random token, store `sha256(token)` + 24h expiry.
  - Send verification email pointing to `${FRONTEND_URL}/?verify_token=${token}`.
- **Google & GitHub OAuth Callbacks (`GET /api/auth/google/callback`, `GET /api/auth/github/callback`)**:
  - When a brand-new user is created via OAuth (with an email), send `sendWelcomeEmail` in the background (non-blocking).
- **`POST /api/auth/verify-email`** (and/or `GET /api/auth/verify-email`):
  - Accept `token`, hash with SHA-256, look up user with matching `emailVerificationTokenHash` and `emailVerificationExpiresAt > now`.
  - Set `emailVerified: true`, unset token & expiry, send `sendWelcomeEmail`, and return `{ ok: true, user: toPublicUser(user) }`.
- **`POST /api/auth/resend-verification`**:
  - Requires authenticated user (`extractAuthUser`) whose `emailVerified === false` and has an `email`.
  - Generates a fresh 24h token, updates hash/expiry, and sends `sendVerificationEmail`.
- **`POST /api/auth/forgot-password`**:
  - Accepts `{ email }`. Always responds `200 { ok: true, message: 'If an account exists for that email, a reset link has been sent.' }`.
  - If an active user with that `email` exists, generates a 32-byte token, stores `sha256(token)` + 1h expiry, and sends `sendPasswordResetEmail` pointing to `${FRONTEND_URL}/?reset_token=${token}`.
- **`POST /api/auth/reset-password`**:
  - Accepts `{ token, password }` (validating password length 8–128).
  - Looks up user by `sha256(token)` and `passwordResetExpiresAt > now`.
  - Updates `passwordHash`, clears reset token fields, sets `tokenRevokedAfter = new Date()`, clears auth cookie (or issues fresh cookie), and sends `sendPasswordChangedEmail`.

### 5.4 Frontend (`frontend/src/api/authApi.ts`, `AuthPage.tsx`, `App.tsx`)
- Add `verifyEmail(token)`, `resendVerification()`, `forgotPassword(email)`, and `resetPassword(token, password)` to `authApi.ts` and `emailVerified?: boolean` to `AuthUserProfile`.
- Handle `?verify_token=...` and `?reset_token=...` query parameters in `App.tsx` / `AuthPage.tsx`:
  - `?verify_token=...`: calls `verifyEmail(token)`, refreshes user state, and displays a confirmation or error notice.
  - `?reset_token=...`: opens `AuthPage` in reset-password mode to submit a new password.
- Add "Forgot password?" link and view to `AuthPage.tsx` sign-in mode.
- Show a dismissible verification banner in the app (or top bar) when `user.emailVerified === false` with a "Resend verification email" button.

### 5.5 Admin Broadcast (`server/src/Router/admin.ts`, `frontend/src/api/adminApi.ts`, `AdminDashboard.tsx`)
- **`POST /api/admin/email/broadcast`** (admin-only):
  - Accepts `{ subject, message, audience?: 'all' | 'free' | 'pro' | 'enterprise', testOnly?: boolean }`.
  - If `testOnly` is true, sends only to the requesting admin's email and returns `{ sent: 1, failed: 0, total: 1, testOnly: true }`.
  - Otherwise, queries active users (`status !== 'suspended'`, `email` present, optionally filtered by `plan.tier`), sends in small batches (e.g., 5 concurrent) using `sendBroadcastEmail`, writes an entry to `AdminAuditLog` (`action: 'email.broadcast'`, `targetType: 'email'`), and returns `{ sent, failed, total }`.
- **`AdminDashboard.tsx`**:
  - Adds a broadcast email composer (in Controls or a dedicated **Email** tab) with Subject, Message, Audience selector, **Send Test to Me**, and **Send to All Users** (with confirmation prompt).

### 5.6 Environment Configuration (`server/.env.example`)
Document:
- `EMAIL_FROM`, `EMAIL_REPLY_TO`
- `RESEND_API_KEY`
- `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`

## 6. Left to the Builder

- Exact HTML/CSS layout and inline styling of the branded email templates (clean, mobile-friendly, consistent with Pithra's branding).
- Exact UI placement/styling of the verification banner and forgot/reset password views within existing Tailwind conventions.
- Unit and integration tests covering token hashing, expiry validation, and the new auth endpoints.
