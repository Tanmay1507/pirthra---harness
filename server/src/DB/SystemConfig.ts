import mongoose, { Schema, Types } from 'mongoose';

export interface IRuntimeFeatures {
  webFetcherEnabled: boolean;
  youtubeFetcherEnabled: boolean;
  mcpEnabled: boolean;
  sandboxEnabled: boolean;
  autoCompactionEnabled: boolean;
}

export interface IRuntimeRateLimits {
  authMaxPer15Min: number;
  chatMaxPerMin: number;
  sandboxMaxPerMin: number;
}

export interface IStripeStatus {
  configured: boolean;
  webhookHealthy: boolean;
  lastWebhookAt?: Date;
}

export interface ISystemConfig {
  key: string;
  maintenanceMode: boolean;
  maintenanceBanner: string;
  features: IRuntimeFeatures;
  rateLimits: IRuntimeRateLimits;
  stripeStatus: IStripeStatus;
  updatedBy?: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const SystemConfigSchema = new Schema<ISystemConfig>(
  {
    key: { type: String, required: true, unique: true, default: 'global' },
    maintenanceMode: { type: Boolean, default: false },
    maintenanceBanner: {
      type: String,
      default: 'Pithra is undergoing brief maintenance. Chat requests are temporarily paused.',
    },
    features: {
      webFetcherEnabled: { type: Boolean, default: true },
      youtubeFetcherEnabled: { type: Boolean, default: true },
      mcpEnabled: { type: Boolean, default: true },
      sandboxEnabled: { type: Boolean, default: true },
      autoCompactionEnabled: { type: Boolean, default: true },
    },
    rateLimits: {
      authMaxPer15Min: { type: Number, default: 40, min: 1 },
      chatMaxPerMin: { type: Number, default: 30, min: 1 },
      sandboxMaxPerMin: { type: Number, default: 20, min: 1 },
    },
    stripeStatus: {
      configured: { type: Boolean, default: false },
      webhookHealthy: { type: Boolean, default: true },
      lastWebhookAt: { type: Date },
    },
    updatedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

export const SystemConfig = mongoose.model<ISystemConfig>('SystemConfig', SystemConfigSchema);
