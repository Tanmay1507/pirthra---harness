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

export interface IUser {
  _id: Types.ObjectId;
  email?: string;
  name: string;
  avatarUrl?: string;
  passwordHash?: string;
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
  },
  { timestamps: true }
);

export const User = mongoose.model<IUser>('User', UserSchema);
