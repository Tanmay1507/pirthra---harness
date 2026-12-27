import { Types } from 'mongoose';
import {
  IRuntimeFeatures,
  IRuntimeRateLimits,
  IStripeStatus,
  SystemConfig,
} from '../DB/SystemConfig';

export interface RuntimeConfigSnapshot {
  maintenanceMode: boolean;
  maintenanceBanner: string;
  features: IRuntimeFeatures;
  rateLimits: IRuntimeRateLimits;
  stripeStatus: IStripeStatus;
  updatedAt: string;
}

const DEFAULT_CONFIG: RuntimeConfigSnapshot = {
  maintenanceMode: false,
  maintenanceBanner: 'Pithra is undergoing brief maintenance. Chat requests are temporarily paused.',
  features: {
    webFetcherEnabled: true,
    youtubeFetcherEnabled: true,
    mcpEnabled: true,
    sandboxEnabled: true,
    autoCompactionEnabled: true,
  },
  rateLimits: {
    authMaxPer15Min: 40,
    chatMaxPerMin: 30,
    sandboxMaxPerMin: 20,
  },
  stripeStatus: {
    configured: Boolean(process.env.STRIPE_SECRET_KEY),
    webhookHealthy: true,
  },
  updatedAt: new Date().toISOString(),
};

let cachedConfig: RuntimeConfigSnapshot = structuredClone(DEFAULT_CONFIG);

export function getRuntimeConfig(): RuntimeConfigSnapshot {
  return cachedConfig;
}

export async function initRuntimeConfig(): Promise<RuntimeConfigSnapshot> {
  try {
    let doc = await SystemConfig.findOne({ key: 'global' }).lean();
    if (!doc) {
      const created = await SystemConfig.create({
        key: 'global',
        maintenanceMode: DEFAULT_CONFIG.maintenanceMode,
        maintenanceBanner: DEFAULT_CONFIG.maintenanceBanner,
        features: DEFAULT_CONFIG.features,
        rateLimits: DEFAULT_CONFIG.rateLimits,
        stripeStatus: DEFAULT_CONFIG.stripeStatus,
      });
      doc = created.toObject();
    }

    cachedConfig = {
      maintenanceMode: Boolean(doc.maintenanceMode),
      maintenanceBanner: doc.maintenanceBanner || DEFAULT_CONFIG.maintenanceBanner,
      features: { ...DEFAULT_CONFIG.features, ...(doc.features || {}) },
      rateLimits: { ...DEFAULT_CONFIG.rateLimits, ...(doc.rateLimits || {}) },
      stripeStatus: {
        configured: Boolean(process.env.STRIPE_SECRET_KEY || doc.stripeStatus?.configured),
        webhookHealthy: doc.stripeStatus?.webhookHealthy ?? true,
        lastWebhookAt: doc.stripeStatus?.lastWebhookAt,
      },
      updatedAt: (doc.updatedAt || new Date()).toISOString(),
    };
  } catch (err) {
    console.warn('[Pithra runtimeConfig] Using default config (DB not ready):', err);
  }
  return cachedConfig;
}

export interface UpdateRuntimeConfigInput {
  maintenanceMode?: boolean;
  maintenanceBanner?: string;
  features?: Partial<IRuntimeFeatures>;
  rateLimits?: Partial<IRuntimeRateLimits>;
  stripeStatus?: Partial<IStripeStatus>;
}

export async function updateRuntimeConfig(
  patch: UpdateRuntimeConfigInput,
  adminId?: string
): Promise<RuntimeConfigSnapshot> {
  const next: RuntimeConfigSnapshot = {
    maintenanceMode: patch.maintenanceMode ?? cachedConfig.maintenanceMode,
    maintenanceBanner:
      patch.maintenanceBanner !== undefined
        ? patch.maintenanceBanner.trim() || DEFAULT_CONFIG.maintenanceBanner
        : cachedConfig.maintenanceBanner,
    features: {
      ...cachedConfig.features,
      ...(patch.features || {}),
    },
    rateLimits: {
      authMaxPer15Min: Math.max(1, Number(patch.rateLimits?.authMaxPer15Min ?? cachedConfig.rateLimits.authMaxPer15Min)),
      chatMaxPerMin: Math.max(1, Number(patch.rateLimits?.chatMaxPerMin ?? cachedConfig.rateLimits.chatMaxPerMin)),
      sandboxMaxPerMin: Math.max(1, Number(patch.rateLimits?.sandboxMaxPerMin ?? cachedConfig.rateLimits.sandboxMaxPerMin)),
    },
    stripeStatus: {
      ...cachedConfig.stripeStatus,
      ...(patch.stripeStatus || {}),
    },
    updatedAt: new Date().toISOString(),
  };

  const doc = await SystemConfig.findOneAndUpdate(
    { key: 'global' },
    {
      $set: {
        maintenanceMode: next.maintenanceMode,
        maintenanceBanner: next.maintenanceBanner,
        features: next.features,
        rateLimits: next.rateLimits,
        stripeStatus: next.stripeStatus,
        ...(adminId && Types.ObjectId.isValid(adminId)
          ? { updatedBy: new Types.ObjectId(adminId) }
          : {}),
      },
    },
    { upsert: true, new: true }
  ).lean();

  cachedConfig = {
    maintenanceMode: Boolean(doc?.maintenanceMode ?? next.maintenanceMode),
    maintenanceBanner: doc?.maintenanceBanner ?? next.maintenanceBanner,
    features: { ...DEFAULT_CONFIG.features, ...(doc?.features || next.features) },
    rateLimits: { ...DEFAULT_CONFIG.rateLimits, ...(doc?.rateLimits || next.rateLimits) },
    stripeStatus: { ...next.stripeStatus, ...(doc?.stripeStatus || {}) },
    updatedAt: (doc?.updatedAt || new Date()).toISOString(),
  };

  return cachedConfig;
}
