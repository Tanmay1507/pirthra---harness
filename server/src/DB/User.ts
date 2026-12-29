import mongoose, { Schema, Types } from 'mongoose';

export interface IUserMcpServer {
  id: string;
  name: string;
  url: string;
  authType?: 'none' | 'bearer' | 'oauth';
  encryptedAuthToken?: string;
  authTokenHint?: string;
  encryptedRefreshToken?: string;
  tokenExpiresAt?: Date;
  oauthClientId?: string;
  encryptedOauthClientSecret?: string;
  oauthTokenEndpoint?: string;
  enabled: boolean;
  createdAt: Date;
}

export type UserRole = 'user' | 'admin';
export type UserStatus = 'active' | 'suspended';
export type PlanTier = 'free' | 'pro' | 'enterprise';
export type StripeSubscriptionStatus = 'none' | 'active' | 'past_due' | 'canceled' | 'trialing';

export interface IUserPlan {
  tier: PlanTier;
  tokenQuotaMonthly?: number;
  requestQuotaDaily?: number;
  stripeCustomerId?: string;
  stripeSubscriptionStatus: StripeSubscriptionStatus;
}

export interface IUser {
  _id: Types.ObjectId;
  email?: string;
  name: string;
  avatarUrl?: string;
  role: UserRole;
  status: UserStatus;
  lastActiveAt?: Date;
  tokenRevokedAfter?: Date;
  plan?: IUserPlan;
  passwordHash?: string;
  emailVerified?: boolean;
  emailVerificationTokenHash?: string;
  emailVerificationExpiresAt?: Date;
  passwordResetTokenHash?: string;
  passwordResetExpiresAt?: Date;
  googleId?: string;
  githubId?: string;
  openrouterKeyHash?: string;
  encryptedGeminiKey?: string;
  geminiKeyHint?: string;
  encryptedOpenrouterKey?: string;
  openrouterKeyHint?: string;
  mcpServers?: IUserMcpServer[];
  createdAt: Date;
  updatedAt: Date;
}

const UserMcpServerSchema = new Schema<IUserMcpServer>(
  {
    id: { type: String, required: true },
    name: { type: String, required: true, trim: true },
    url: { type: String, required: true, trim: true },
    authType: { type: String, enum: ['none', 'bearer', 'oauth'], default: 'none' },
    encryptedAuthToken: { type: String },
    authTokenHint: { type: String },
    encryptedRefreshToken: { type: String },
    tokenExpiresAt: { type: Date },
    oauthClientId: { type: String },
    encryptedOauthClientSecret: { type: String },
    oauthTokenEndpoint: { type: String },
    enabled: { type: Boolean, default: true },
    createdAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const UserSchema = new Schema<IUser>(
  {
    email: {
      type: String,
      trim: true,
      lowercase: true,
      unique: true,
      sparse: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
      default: 'Pithra User',
    },
    avatarUrl: {
      type: String,
      trim: true,
    },
    passwordHash: {
      type: String,
    },
    emailVerified: {
      type: Boolean,
      default: true,
    },
    emailVerificationTokenHash: {
      type: String,
      index: true,
    },
    emailVerificationExpiresAt: {
      type: Date,
    },
    passwordResetTokenHash: {
      type: String,
      index: true,
    },
    passwordResetExpiresAt: {
      type: Date,
    },
    googleId: {
      type: String,
      unique: true,
      sparse: true,
    },
    githubId: {
      type: String,
      unique: true,
      sparse: true,
    },
    openrouterKeyHash: {
      type: String,
      unique: true,
      sparse: true,
    },
    encryptedGeminiKey: {
      type: String,
    },
    geminiKeyHint: {
      type: String,
    },
    encryptedOpenrouterKey: {
      type: String,
    },
    openrouterKeyHint: {
      type: String,
    },
    mcpServers: {
      type: [UserMcpServerSchema],
      default: [],
    },
    role: {
      type: String,
      enum: ['user', 'admin'],
      default: 'user',
      index: true,
    },
    status: {
      type: String,
      enum: ['active', 'suspended'],
      default: 'active',
      index: true,
    },
    lastActiveAt: {
      type: Date,
      index: true,
    },
    tokenRevokedAfter: {
      type: Date,
    },
    plan: {
      tier: {
        type: String,
        enum: ['free', 'pro', 'enterprise'],
        default: 'free',
      },
      tokenQuotaMonthly: { type: Number },
      requestQuotaDaily: { type: Number },
      stripeCustomerId: { type: String },
      stripeSubscriptionStatus: {
        type: String,
        enum: ['none', 'active', 'past_due', 'canceled', 'trialing'],
        default: 'none',
      },
    },
  },
  { timestamps: true }
);

export const User = mongoose.model<IUser>('User', UserSchema);
