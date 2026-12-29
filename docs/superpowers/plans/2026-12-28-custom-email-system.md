# Custom Email System Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a production-ready hybrid email system (Resend API + SMTP + dev console fallback) to Pithra for email verification, password resets, OAuth/signup welcome acknowledgments, and admin broadcast emails to all users.

**Architecture:** A single `emailService.ts` module in `server/src/Engine/` abstracts transport selection and branded HTML/text templates. Auth routes in `server/src/Router/auth.ts` store SHA-256 hashed one-time tokens on `User`, `server/src/Router/admin.ts` exposes a batched broadcast endpoint, and the React frontend (`AuthPage.tsx`, `App.tsx`, `AdminDashboard.tsx`) wires up the user and admin flows.

**Tech Stack:** Node.js, Express, TypeScript, Mongoose (MongoDB), `nodemailer` + native `fetch` (Resend), React, Tailwind CSS.

**Spec:** [2026-12-28-custom-email-system-design.md](file:///e:/saas/pithra/docs/superpowers/specs/2026-12-28-custom-email-system-design.md)

## Global Constraints

- Store only SHA-256 hashes of verification/reset tokens in MongoDB; never store plaintext tokens.
- Never leak account existence on `POST /api/auth/forgot-password`.
- Never crash signup or OAuth login if outbound email delivery fails transiently; log the error cleanly.
- Protect against OAuth pre-hijacking: if an existing user has `emailVerified === false` when signing in with Google/GitHub OAuth, clear `passwordHash` and pending verification tokens and set `emailVerified: true`.
- Preserve `emailVerified` backward compatibility (`default: true` in schema, `false` only on new email/password signup).

---

### Task 1: Email Service & Environment Config

**Files:**
- Modify: `server/package.json`
- Modify: `server/.env.example`
- Create: `server/src/Engine/emailService.ts`

- [ ] **Step 1:** Install `nodemailer` and `@types/nodemailer` in `server/`.
- [ ] **Step 2:** Document `EMAIL_FROM`, `EMAIL_REPLY_TO`, `RESEND_API_KEY`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS` in `server/.env.example`.
- [ ] **Step 3:** Create `server/src/Engine/emailService.ts` with hybrid transport (`Resend` -> `SMTP` -> dev console fallback), HTML escaping, branded Pithra template builder, and typed helpers (`sendVerificationEmail`, `sendWelcomeEmail`, `sendPasswordResetEmail`, `sendPasswordChangedEmail`, `sendBroadcastEmail`).
- [ ] **Step 4:** Run `npm --prefix server run typecheck` to verify compilation.

### Task 2: User & AdminAuditLog Schemas

**Files:**
- Modify: `server/src/DB/User.ts`
- Modify: `server/src/DB/AdminAuditLog.ts`

- [ ] **Step 1:** Add `emailVerified`, `emailVerificationTokenHash`, `emailVerificationExpiresAt`, `passwordResetTokenHash`, `passwordResetExpiresAt` to `IUser` and `UserSchema` in `server/src/DB/User.ts`.
- [ ] **Step 2:** Add `'email'` to `targetType` in `server/src/DB/AdminAuditLog.ts`.
- [ ] **Step 3:** Run `npm --prefix server run typecheck`.

### Task 3: Auth Verification, Password Reset & OAuth Welcome

**Files:**
- Modify: `server/src/Router/auth.ts`

- [ ] **Step 1:** Update `toPublicUser` to include `emailVerified: user.emailVerified !== false`.
- [ ] **Step 2:** Update `POST /api/auth/signup` to set `emailVerified: false`, store SHA-256 verification token (24h TTL), and send `sendVerificationEmail`.
- [ ] **Step 3:** Add `POST /api/auth/verify-email`, `POST /api/auth/resend-verification` (with 60s cooldown), `POST /api/auth/forgot-password` (1h TTL, non-enumerating), and `POST /api/auth/reset-password` (revokes sessions via `tokenRevokedAfter`, marks `emailVerified: true`, sends `sendPasswordChangedEmail`).
- [ ] **Step 4:** Update Google and GitHub OAuth callbacks to send `sendWelcomeEmail` on new user creation and handle unverified pre-hijacking protection.
- [ ] **Step 5:** Run `npm --prefix server run typecheck`.

### Task 4: Admin Broadcast Email Endpoint

**Files:**
- Modify: `server/src/Router/admin.ts`

- [ ] **Step 1:** Add `POST /api/admin/email/broadcast` accepting `{ subject, message, audience, testOnly }`, validating inputs, sending in batches of 5 via `sendBroadcastEmail`, logging to `AdminAuditLog`, and returning `{ sent, failed, total, testOnly }`.
- [ ] **Step 2:** Run `npm --prefix server run typecheck`.

### Task 5: Frontend Auth Flows & Admin Broadcast UI

**Files:**
- Modify: `frontend/src/api/authApi.ts`
- Modify: `frontend/src/api/adminApi.ts`
- Modify: `frontend/src/components/AuthPage.tsx`
- Modify: `frontend/src/App.tsx`
- Modify: `frontend/src/components/AdminDashboard.tsx`

- [ ] **Step 1:** Add `emailVerified` to `AuthUserProfile` and add `verifyEmail`, `resendVerification`, `forgotPassword`, `resetPassword` to `frontend/src/api/authApi.ts`.
- [ ] **Step 2:** Add `sendAdminBroadcastEmail` to `frontend/src/api/adminApi.ts`.
- [ ] **Step 3:** Add Forgot Password and Reset Password views to `frontend/src/components/AuthPage.tsx`.
- [ ] **Step 4:** Wire `?verify_token=...`, `?reset_token=...`, and the unverified-email banner + resend button in `frontend/src/App.tsx`.
- [ ] **Step 5:** Add the **Email Broadcast** UI (Subject, Message, Audience filter, Send Test to Me, Send to All Users) in `frontend/src/components/AdminDashboard.tsx`.
- [ ] **Step 6:** Run `npm --prefix server run typecheck` and `npm --prefix frontend run build` to verify both backend and frontend compile cleanly.
