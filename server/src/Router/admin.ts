import { Router, Request, Response } from 'express';
import mongoose, { Types } from 'mongoose';
import { User, PlanTier, StripeSubscriptionStatus, UserRole, UserStatus } from '../DB/User';
import { Session } from '../DB/Session';
import { Turn } from '../DB/turn';
import { Artifact } from '../DB/Artifact';
import { AdminAuditLog } from '../DB/AdminAuditLog';
import { adminTelemetry } from '../Engine/adminTelemetry';
import { getRuntimeConfig, updateRuntimeConfig, UpdateRuntimeConfigInput } from '../Engine/runtimeConfig';
import { sendBroadcastEmail } from '../Engine/emailService';
import { isRedisReady } from '../../util/redis';

const router = Router();

async function writeAuditLog(
  req: Request,
  action: string,
  targetType: 'user' | 'storage' | 'config' | 'session' | 'email',
  targetId?: string,
  details?: Record<string, unknown>
): Promise<void> {
  try {
    await AdminAuditLog.create({
      adminId: new Types.ObjectId(req.user!.id),
      adminEmail: req.userRecord?.email || req.user?.email,
      action,
      targetType,
      targetId,
      details,
    });
  } catch (err) {
    console.error('[Pithra AdminAuditLog] Failed to write audit log:', err);
  }
}

/**
 * GET /api/admin/overview
 * DAU/WAU/MAU, signups by auth method, active sessions, and aggregate token-savings telemetry.
 */
router.get('/overview', async (_req: Request, res: Response): Promise<void> => {
  try {
    const now = Date.now();
    const dayAgo = new Date(now - 24 * 60 * 60 * 1000);
    const weekAgo = new Date(now - 7 * 24 * 60 * 60 * 1000);
    const monthAgo = new Date(now - 30 * 24 * 60 * 60 * 1000);

    const [
      totalUsers,
      suspendedUsers,
      dau,
      wau,
      mau,
      authBreakdownAgg,
      recentSignups7d,
      totalSessions,
      activeSessions24h,
      activeSessions7d,
      totalTurns,
      totalArtifacts,
      metricsAgg,
    ] = await Promise.all([
      User.countDocuments(),
      User.countDocuments({ status: 'suspended' }),
      User.countDocuments({ lastActiveAt: { $gte: dayAgo } }),
      User.countDocuments({ lastActiveAt: { $gte: weekAgo } }),
      User.countDocuments({ lastActiveAt: { $gte: monthAgo } }),
      User.aggregate([
        {
          $project: {
            hasGoogle: { $cond: [{ $ifNull: ['$googleId', false] }, 1, 0] },
            hasGithub: { $cond: [{ $ifNull: ['$githubId', false] }, 1, 0] },
            hasOpenRouter: { $cond: [{ $ifNull: ['$openrouterKeyHash', false] }, 1, 0] },
            hasEmailPassword: { $cond: [{ $ifNull: ['$passwordHash', false] }, 1, 0] },
          },
        },
        {
          $group: {
            _id: null,
            google: { $sum: '$hasGoogle' },
            github: { $sum: '$hasGithub' },
            openrouter: { $sum: '$hasOpenRouter' },
            email: { $sum: '$hasEmailPassword' },
          },
        },
      ]),
      User.countDocuments({ createdAt: { $gte: weekAgo } }),
      Session.countDocuments(),
      Session.countDocuments({ updatedAt: { $gte: dayAgo } }),
      Session.countDocuments({ updatedAt: { $gte: weekAgo } }),
      Turn.countDocuments(),
      Artifact.countDocuments(),
      Session.aggregate([
        {
          $group: {
            _id: null,
            rawConversationTokens: { $sum: { $ifNull: ['$metrics.rawConversationTokens', 0] } },
            actualSentTokens: { $sum: { $ifNull: ['$metrics.actualSentTokens', 0] } },
            cachedInputTokens: { $sum: { $ifNull: ['$metrics.cachedInputTokens', 0] } },
            estimatedUsdSaved: { $sum: { $ifNull: ['$metrics.estimatedUsdSaved', 0] } },
          },
        },
      ]),
    ]);

    const authBreakdown = authBreakdownAgg[0] || {
      email: 0,
      google: 0,
      github: 0,
      openrouter: 0,
    };

    const rawMetrics = metricsAgg[0] || {
      rawConversationTokens: 0,
      actualSentTokens: 0,
      cachedInputTokens: 0,
      estimatedUsdSaved: 0,
    };

    const tokensSaved = Math.max(0, rawMetrics.rawConversationTokens - rawMetrics.actualSentTokens);
    const savedPct =
      rawMetrics.rawConversationTokens > 0
        ? Number(((tokensSaved / rawMetrics.rawConversationTokens) * 100).toFixed(1))
        : 0;

    res.json({
      users: {
        total: totalUsers,
        suspended: suspendedUsers,
        dau,
        wau,
        mau,
        recentSignups7d,
        authBreakdown: {
          email: authBreakdown.email || 0,
          google: authBreakdown.google || 0,
          github: authBreakdown.github || 0,
          openrouter: authBreakdown.openrouter || 0,
        },
      },
      sessions: {
        total: totalSessions,
        active24h: activeSessions24h,
        active7d: activeSessions7d,
        totalTurns,
        totalArtifacts,
      },
      telemetry: {
        rawConversationTokens: rawMetrics.rawConversationTokens,
        actualSentTokens: rawMetrics.actualSentTokens,
        cachedInputTokens: rawMetrics.cachedInputTokens,
        tokensSaved,
        savedPct,
        estimatedUsdSaved: Number((rawMetrics.estimatedUsdSaved || 0).toFixed(4)),
      },
    });
  } catch (err) {
    console.error('[Pithra /api/admin/overview] Error:', err);
    res.status(500).json({ error: 'Failed to load admin overview.' });
  }
});

/**
 * GET /api/admin/users
 * Searchable, paginated user directory with masked key hints (never decrypts secrets).
 */
router.get('/users', async (req: Request, res: Response): Promise<void> => {
  try {
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const statusFilter = typeof req.query.status === 'string' ? req.query.status : '';
    const providerFilter = typeof req.query.provider === 'string' ? req.query.provider : '';
    const tierFilter = typeof req.query.tier === 'string' ? req.query.tier : '';
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 25));

    const match: Record<string, unknown> = {};
    if (q) {
      const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = new RegExp(escaped, 'i');
      match.$or = [{ email: regex }, { name: regex }];
    }
    if (statusFilter === 'active' || statusFilter === 'suspended') {
      match.status = statusFilter;
    }
    if (providerFilter === 'google') match.googleId = { $exists: true, $ne: null };
    if (providerFilter === 'github') match.githubId = { $exists: true, $ne: null };
    if (providerFilter === 'openrouter') match.openrouterKeyHash = { $exists: true, $ne: null };
    if (providerFilter === 'email') match.passwordHash = { $exists: true, $ne: null };
    if (tierFilter === 'free' || tierFilter === 'pro' || tierFilter === 'enterprise') {
      match['plan.tier'] = tierFilter;
    }

    const [total, users] = await Promise.all([
      User.countDocuments(match),
      User.find(match)
        .select(
          'email name avatarUrl role status lastActiveAt createdAt updatedAt googleId githubId openrouterKeyHash passwordHash encryptedGeminiKey geminiKeyHint encryptedOpenrouterKey openrouterKeyHint mcpServers plan'
        )
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
    ]);

    const userIds = users.map((u) => u._id);
    const sessionCountsAgg =
      userIds.length > 0
        ? await Session.aggregate([
            { $match: { userId: { $in: userIds } } },
            { $group: { _id: '$userId', count: { $sum: 1 } } },
          ])
        : [];

    const sessionCountMap = new Map<string, number>();
    for (const row of sessionCountsAgg) {
      sessionCountMap.set(row._id.toString(), row.count);
    }

    const items = users.map((u) => {
      const authProviders: string[] = [];
      if (u.passwordHash) authProviders.push('email');
      if (u.googleId) authProviders.push('google');
      if (u.githubId) authProviders.push('github');
      if (u.openrouterKeyHash) authProviders.push('openrouter');

      return {
        id: u._id.toString(),
        email: u.email || null,
        name: u.name,
        avatarUrl: u.avatarUrl || null,
        role: u.role || 'user',
        status: u.status || 'active',
        authProviders,
        hasGeminiKey: Boolean(u.encryptedGeminiKey),
        geminiKeyHint: u.geminiKeyHint || null,
        hasOpenRouterKey: Boolean(u.encryptedOpenrouterKey),
        openrouterKeyHint: u.openrouterKeyHint || null,
        mcpServerCount: u.mcpServers?.length || 0,
        sessionCount: sessionCountMap.get(u._id.toString()) || 0,
        plan: u.plan || { tier: 'free', stripeSubscriptionStatus: 'none' },
        lastActiveAt: u.lastActiveAt || u.updatedAt,
        createdAt: u.createdAt,
      };
    });

    res.json({
      items,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    });
  } catch (err) {
    console.error('[Pithra /api/admin/users] Error:', err);
    res.status(500).json({ error: 'Failed to load users.' });
  }
});

/**
 * PATCH /api/admin/users/:id
 * Suspend/activate user, change role, force-revoke sessions, or update plan/quotas.
 */
router.patch('/users/:id', async (req: Request, res: Response): Promise<void> => {
  const idParam = String(req.params.id || '');
  if (!Types.ObjectId.isValid(idParam)) {
    res.status(400).json({ error: 'Invalid user ID.' });
    return;
  }

  const { status, role, forceRevoke, plan } = req.body as {
    status?: UserStatus;
    role?: UserRole;
    forceRevoke?: boolean;
    plan?: {
      tier?: PlanTier;
      tokenQuotaMonthly?: number | null;
      requestQuotaDaily?: number | null;
      stripeSubscriptionStatus?: StripeSubscriptionStatus;
    };
  };

  if (idParam === req.user!.id && status === 'suspended') {
    res.status(400).json({ error: 'You cannot suspend your own admin account.' });
    return;
  }
  if (idParam === req.user!.id && role === 'user') {
    res.status(400).json({ error: 'You cannot demote your own admin account.' });
    return;
  }

  try {
    const update: Record<string, unknown> = {};
    if (status === 'active' || status === 'suspended') {
      update.status = status;
    }
    if (role === 'user' || role === 'admin') {
      update.role = role;
    }
    if (forceRevoke) {
      update.tokenRevokedAfter = new Date();
    }
    if (plan) {
      if (plan.tier === 'free' || plan.tier === 'pro' || plan.tier === 'enterprise') {
        update['plan.tier'] = plan.tier;
      }
      if (plan.tokenQuotaMonthly !== undefined) {
        update['plan.tokenQuotaMonthly'] =
          plan.tokenQuotaMonthly === null ? null : Math.max(0, Number(plan.tokenQuotaMonthly));
      }
      if (plan.requestQuotaDaily !== undefined) {
        update['plan.requestQuotaDaily'] =
          plan.requestQuotaDaily === null ? null : Math.max(0, Number(plan.requestQuotaDaily));
      }
      if (plan.stripeSubscriptionStatus) {
        update['plan.stripeSubscriptionStatus'] = plan.stripeSubscriptionStatus;
      }
    }

    if (Object.keys(update).length === 0) {
      res.status(400).json({ error: 'No valid update fields provided.' });
      return;
    }

    const updated = await User.findByIdAndUpdate(
      idParam,
      { $set: update },
      { new: true }
    )
      .select('email name role status plan tokenRevokedAfter')
      .lean();

    if (!updated) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }

    await writeAuditLog(req, 'user.update', 'user', idParam, update);

    res.json({
      user: {
        id: updated._id.toString(),
        email: updated.email,
        name: updated.name,
        role: updated.role,
        status: updated.status,
        plan: updated.plan,
        tokenRevokedAfter: updated.tokenRevokedAfter,
      },
    });
  } catch (err) {
    console.error('[Pithra /api/admin/users/:id PATCH] Error:', err);
    res.status(500).json({ error: 'Failed to update user.' });
  }
});

/**
 * DELETE /api/admin/users/:id
 * Clean cascade deletion of a user and all their sessions, turns, and artifacts.
 */
router.delete('/users/:id', async (req: Request, res: Response): Promise<void> => {
  const idParam = String(req.params.id || '');
  if (!Types.ObjectId.isValid(idParam)) {
    res.status(400).json({ error: 'Invalid user ID.' });
    return;
  }
  if (idParam === req.user!.id) {
    res.status(400).json({ error: 'You cannot delete your own admin account.' });
    return;
  }

  try {
    const userObjId = new Types.ObjectId(idParam);
    const targetUser = await User.findById(userObjId).select('email name').lean();
    if (!targetUser) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }

    const userSessions = await Session.find({ userId: userObjId }).select('_id').lean();
    const sessionIds = userSessions.map((s) => s._id);

    const [deletedArtifacts, deletedTurns, deletedSessions] = await Promise.all([
      sessionIds.length > 0 ? Artifact.deleteMany({ sessionId: { $in: sessionIds } }) : { deletedCount: 0 },
      sessionIds.length > 0 ? Turn.deleteMany({ sessionId: { $in: sessionIds } }) : { deletedCount: 0 },
      Session.deleteMany({ userId: userObjId }),
    ]);

    await User.deleteOne({ _id: userObjId });

    await writeAuditLog(req, 'user.delete', 'user', idParam, {
      email: targetUser.email,
      deletedSessions: deletedSessions.deletedCount,
      deletedTurns: deletedTurns.deletedCount,
      deletedArtifacts: deletedArtifacts.deletedCount,
    });

    res.json({
      deleted: true,
      counts: {
        sessions: deletedSessions.deletedCount,
        turns: deletedTurns.deletedCount,
        artifacts: deletedArtifacts.deletedCount,
      },
    });
  } catch (err) {
    console.error('[Pithra /api/admin/users/:id DELETE] Error:', err);
    res.status(500).json({ error: 'Failed to delete user.' });
  }
});

/**
 * GET /api/admin/storage
 * Track total artifacts & turns size, top storage users, and orphaned artifacts.
 */
router.get('/storage', async (_req: Request, res: Response): Promise<void> => {
  try {
    const [artifactStatsAgg, turnStatsAgg, topUsersAgg, orphanedAgg] = await Promise.all([
      Artifact.aggregate([
        {
          $group: {
            _id: null,
            count: { $sum: 1 },
            rawTokens: { $sum: '$rawTokens' },
            summaryTokens: { $sum: '$summaryTokens' },
            contentBytes: {
              $sum: {
                $add: [
                  { $strLenBytes: { $ifNull: ['$rawContent', ''] } },
                  { $strLenBytes: { $ifNull: ['$compactSummary', ''] } },
                ],
              },
            },
          },
        },
      ]),
      Turn.aggregate([
        {
          $group: {
            _id: null,
            count: { $sum: 1 },
            totalTokens: { $sum: '$tokenCount' },
            contentBytes: { $sum: { $strLenBytes: { $ifNull: ['$content', ''] } } },
          },
        },
      ]),
      Artifact.aggregate([
        {
          $lookup: {
            from: 'sessions',
            localField: 'sessionId',
            foreignField: '_id',
            as: 'session',
          },
        },
        { $unwind: '$session' },
        {
          $group: {
            _id: '$session.userId',
            artifactCount: { $sum: 1 },
            rawTokens: { $sum: '$rawTokens' },
            contentBytes: { $sum: { $strLenBytes: { $ifNull: ['$rawContent', ''] } } },
          },
        },
        { $sort: { contentBytes: -1 } },
        { $limit: 10 },
        {
          $lookup: {
            from: 'users',
            localField: '_id',
            foreignField: '_id',
            as: 'user',
          },
        },
        { $unwind: { path: '$user', preserveNullAndEmptyArrays: true } },
        {
          $project: {
            userId: '$_id',
            email: '$user.email',
            name: '$user.name',
            artifactCount: 1,
            rawTokens: 1,
            contentBytes: 1,
          },
        },
      ]),
      Artifact.aggregate([
        {
          $lookup: {
            from: 'sessions',
            localField: 'sessionId',
            foreignField: '_id',
            as: 'session',
          },
        },
        { $match: { session: { $size: 0 } } },
        {
          $group: {
            _id: null,
            count: { $sum: 1 },
            contentBytes: { $sum: { $strLenBytes: { $ifNull: ['$rawContent', ''] } } },
          },
        },
      ]),
    ]);

    const artifacts = artifactStatsAgg[0] || {
      count: 0,
      rawTokens: 0,
      summaryTokens: 0,
      contentBytes: 0,
    };
    const turns = turnStatsAgg[0] || {
      count: 0,
      totalTokens: 0,
      contentBytes: 0,
    };
    const orphaned = orphanedAgg[0] || { count: 0, contentBytes: 0 };

    res.json({
      artifacts: {
        count: artifacts.count,
        rawTokens: artifacts.rawTokens,
        summaryTokens: artifacts.summaryTokens,
        contentBytes: artifacts.contentBytes,
      },
      turns: {
        count: turns.count,
        totalTokens: turns.totalTokens,
        contentBytes: turns.contentBytes,
      },
      orphaned: {
        count: orphaned.count,
        contentBytes: orphaned.contentBytes,
      },
      topUsers: topUsersAgg.map((row) => ({
        userId: row.userId?.toString(),
        email: row.email || null,
        name: row.name || 'Unknown User',
        artifactCount: row.artifactCount,
        rawTokens: row.rawTokens,
        contentBytes: row.contentBytes,
      })),
    });
  } catch (err) {
    console.error('[Pithra /api/admin/storage] Error:', err);
    res.status(500).json({ error: 'Failed to load storage telemetry.' });
  }
});

/**
 * POST /api/admin/storage/cleanup
 * Purge orphaned artifacts and/or artifacts older than `olderThanDays`.
 */
router.post('/storage/cleanup', async (req: Request, res: Response): Promise<void> => {
  const {
    orphanedOnly = true,
    olderThanDays,
    dryRun = false,
  } = req.body as {
    orphanedOnly?: boolean;
    olderThanDays?: number;
    dryRun?: boolean;
  };

  try {
    let orphanedIds: Types.ObjectId[] = [];
    const orphanedDocs = await Artifact.aggregate([
      {
        $lookup: {
          from: 'sessions',
          localField: 'sessionId',
          foreignField: '_id',
          as: 'session',
        },
      },
      { $match: { session: { $size: 0 } } },
      { $project: { _id: 1 } },
    ]);
    orphanedIds = orphanedDocs.map((d) => d._id as Types.ObjectId);

    let agedCount = 0;
    let agedFilter: Record<string, unknown> | null = null;
    if (!orphanedOnly && typeof olderThanDays === 'number' && olderThanDays > 0) {
      const cutoff = new Date(Date.now() - olderThanDays * 24 * 60 * 60 * 1000);
      agedFilter = { createdAt: { $lt: cutoff } };
      agedCount = await Artifact.countDocuments(agedFilter);
    }

    if (dryRun) {
      res.json({
        dryRun: true,
        orphanedCount: orphanedIds.length,
        agedCount,
      });
      return;
    }

    let deletedOrphaned = 0;
    if (orphanedIds.length > 0) {
      const resOrphaned = await Artifact.deleteMany({ _id: { $in: orphanedIds } });
      deletedOrphaned = resOrphaned.deletedCount;
    }

    let deletedAged = 0;
    if (agedFilter) {
      const resAged = await Artifact.deleteMany(agedFilter);
      deletedAged = resAged.deletedCount;
    }

    await writeAuditLog(req, 'storage.cleanup', 'storage', undefined, {
      orphanedOnly,
      olderThanDays,
      deletedOrphaned,
      deletedAged,
    });

    res.json({
      dryRun: false,
      deletedOrphaned,
      deletedAged,
    });
  } catch (err) {
    console.error('[Pithra /api/admin/storage/cleanup] Error:', err);
    res.status(500).json({ error: 'Storage cleanup failed.' });
  }
});

/**
 * GET /api/admin/health
 * MongoDB, Redis, CompactorWorker, MCP/Fetcher/Sandbox reliability, and recent 5xx errors.
 */
router.get('/health', async (_req: Request, res: Response): Promise<void> => {
  try {
    const mongoStates: Record<number, string> = {
      0: 'disconnected',
      1: 'connected',
      2: 'connecting',
      3: 'disconnecting',
    };
    const readyState = mongoose.connection.readyState;
    let mongoPingMs: number | null = null;
    if (readyState === 1 && mongoose.connection.db) {
      const start = Date.now();
      await mongoose.connection.db.admin().ping();
      mongoPingMs = Date.now() - start;
    }

    const telemetry = adminTelemetry.getSnapshot();

    res.json({
      mongo: {
        status: mongoStates[readyState] || 'unknown',
        pingMs: mongoPingMs,
      },
      redis: {
        status: isRedisReady() ? 'connected' : 'disabled',
      },
      uptimeSeconds: Math.floor(process.uptime()),
      ...telemetry,
    });
  } catch (err) {
    console.error('[Pithra /api/admin/health] Error:', err);
    res.status(500).json({ error: 'Failed to load system health.' });
  }
});

/**
 * GET /api/admin/analytics
 * Model & provider breakdown, mid-thread model switch frequency, and MCP server adoption.
 */
router.get('/analytics', async (_req: Request, res: Response): Promise<void> => {
  try {
    const [providerSplitAgg, topModelsAgg, switchStatsAgg, mcpServersAgg] = await Promise.all([
      Session.aggregate([
        { $group: { _id: '$activeProvider', count: { $sum: 1 } } },
      ]),
      Session.aggregate([
        {
          $group: {
            _id: { provider: '$activeProvider', model: '$activeModel' },
            count: { $sum: 1 },
          },
        },
        { $sort: { count: -1 } },
        { $limit: 12 },
      ]),
      Turn.aggregate([
        { $match: { role: 'assistant', model: { $exists: true, $ne: null } } },
        {
          $group: {
            _id: '$sessionId',
            models: { $addToSet: { $concat: [{ $ifNull: ['$provider', 'unknown'] }, ':', '$model'] } },
          },
        },
        {
          $project: {
            distinctModels: { $size: '$models' },
          },
        },
        {
          $group: {
            _id: null,
            totalAssessedSessions: { $sum: 1 },
            multiModelSessions: {
              $sum: { $cond: [{ $gt: ['$distinctModels', 1] }, 1, 0] },
            },
          },
        },
      ]),
      User.aggregate([
        { $unwind: '$mcpServers' },
        {
          $group: {
            _id: { name: '$mcpServers.name', url: '$mcpServers.url' },
            connections: { $sum: 1 },
            enabledCount: { $sum: { $cond: ['$mcpServers.enabled', 1, 0] } },
          },
        },
        { $sort: { connections: -1 } },
        { $limit: 12 },
      ]),
    ]);

    const switchStats = switchStatsAgg[0] || {
      totalAssessedSessions: 0,
      multiModelSessions: 0,
    };
    const switchRatePct =
      switchStats.totalAssessedSessions > 0
        ? Number(((switchStats.multiModelSessions / switchStats.totalAssessedSessions) * 100).toFixed(1))
        : 0;

    res.json({
      providerSplit: providerSplitAgg.map((p) => ({
        provider: p._id || 'unknown',
        count: p.count,
      })),
      topModels: topModelsAgg.map((m) => ({
        provider: m._id.provider,
        model: m._id.model,
        count: m.count,
      })),
      modelSwitching: {
        totalAssessedSessions: switchStats.totalAssessedSessions,
        multiModelSessions: switchStats.multiModelSessions,
        switchRatePct,
      },
      topMcpServers: mcpServersAgg.map((s) => ({
        name: s._id.name,
        url: s._id.url,
        connections: s.connections,
        enabledCount: s.enabledCount,
      })),
    });
  } catch (err) {
    console.error('[Pithra /api/admin/analytics] Error:', err);
    res.status(500).json({ error: 'Failed to load analytics.' });
  }
});

/**
 * GET /api/admin/config & PATCH /api/admin/config
 * Runtime controls: maintenance mode, feature toggles, dynamic rate limits, and Stripe status.
 */
router.get('/config', (_req: Request, res: Response): void => {
  res.json({ config: getRuntimeConfig() });
});

router.patch('/config', async (req: Request, res: Response): Promise<void> => {
  try {
    const raw = req.body as Record<string, unknown>;
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      res.status(400).json({ error: 'Invalid config payload.' });
      return;
    }

    const patch: UpdateRuntimeConfigInput = {};
    if (typeof raw.maintenanceMode === 'boolean') {
      patch.maintenanceMode = raw.maintenanceMode;
    }
    if (typeof raw.maintenanceBanner === 'string') {
      patch.maintenanceBanner = raw.maintenanceBanner.slice(0, 500);
    }
    if (raw.features && typeof raw.features === 'object' && !Array.isArray(raw.features)) {
      const f = raw.features as Record<string, unknown>;
      patch.features = {
        ...(typeof f.webFetcherEnabled === 'boolean' ? { webFetcherEnabled: f.webFetcherEnabled } : {}),
        ...(typeof f.youtubeFetcherEnabled === 'boolean' ? { youtubeFetcherEnabled: f.youtubeFetcherEnabled } : {}),
        ...(typeof f.mcpEnabled === 'boolean' ? { mcpEnabled: f.mcpEnabled } : {}),
        ...(typeof f.sandboxEnabled === 'boolean' ? { sandboxEnabled: f.sandboxEnabled } : {}),
        ...(typeof f.autoCompactionEnabled === 'boolean' ? { autoCompactionEnabled: f.autoCompactionEnabled } : {}),
      };
    }
    if (raw.rateLimits && typeof raw.rateLimits === 'object' && !Array.isArray(raw.rateLimits)) {
      const r = raw.rateLimits as Record<string, unknown>;
      const clampLimit = (v: unknown) =>
        typeof v === 'number' && Number.isFinite(v) ? Math.min(10_000, Math.max(1, Math.floor(v))) : undefined;
      const authMax = clampLimit(r.authMaxPer15Min);
      const chatMax = clampLimit(r.chatMaxPerMin);
      const sandboxMax = clampLimit(r.sandboxMaxPerMin);
      patch.rateLimits = {
        ...(authMax !== undefined ? { authMaxPer15Min: authMax } : {}),
        ...(chatMax !== undefined ? { chatMaxPerMin: chatMax } : {}),
        ...(sandboxMax !== undefined ? { sandboxMaxPerMin: sandboxMax } : {}),
      };
    }
    if (raw.stripeStatus && typeof raw.stripeStatus === 'object' && !Array.isArray(raw.stripeStatus)) {
      const s = raw.stripeStatus as Record<string, unknown>;
      patch.stripeStatus = {
        ...(typeof s.configured === 'boolean' ? { configured: s.configured } : {}),
        ...(typeof s.webhookHealthy === 'boolean' ? { webhookHealthy: s.webhookHealthy } : {}),
      };
    }

    const updated = await updateRuntimeConfig(patch, req.user!.id);
    await writeAuditLog(req, 'config.update', 'config', 'global', patch as Record<string, unknown>);
    res.json({ config: updated });
  } catch (err) {
    console.error('[Pithra /api/admin/config PATCH] Error:', err);
    res.status(500).json({ error: 'Failed to update runtime config.' });
  }
});

/**
 * GET /api/admin/audit
 * Recent admin audit log entries.
 */
router.get('/audit', async (_req: Request, res: Response): Promise<void> => {
  try {
    const logs = await AdminAuditLog.find()
      .sort({ createdAt: -1 })
      .limit(50)
      .lean();
    res.json({
      items: logs.map((l) => ({
        id: l._id.toString(),
        adminId: l.adminId.toString(),
        adminEmail: l.adminEmail || null,
        action: l.action,
        targetType: l.targetType,
        targetId: l.targetId || null,
        details: l.details || null,
        createdAt: l.createdAt,
      })),
    });
  } catch (err) {
    console.error('[Pithra /api/admin/audit] Error:', err);
    res.status(500).json({ error: 'Failed to load audit log.' });
  }
});

/**
 * POST /api/admin/email/broadcast
 * Sends a custom branded email to all active users (or a specific plan tier), or a test email to the admin.
 */
router.post('/email/broadcast', async (req: Request, res: Response): Promise<void> => {
  const { subject, message, audience = 'all', testOnly = false } = req.body as {
    subject?: string;
    message?: string;
    audience?: 'all' | 'free' | 'pro' | 'enterprise';
    testOnly?: boolean;
  };

  const trimmedSubject = subject?.trim();
  const trimmedMessage = message?.trim();
  if (!trimmedSubject || trimmedSubject.length > 160) {
    res.status(400).json({ error: 'Subject is required and must be under 160 characters.' });
    return;
  }
  if (!trimmedMessage || trimmedMessage.length > 10000) {
    res.status(400).json({ error: 'Message is required and must be under 10,000 characters.' });
    return;
  }
  if (!['all', 'free', 'pro', 'enterprise'].includes(audience)) {
    res.status(400).json({ error: 'Invalid audience filter.' });
    return;
  }

  try {
    if (testOnly) {
      const adminEmail = req.userRecord?.email || req.user?.email;
      const adminName = req.user?.name || adminEmail?.split('@')[0] || 'Admin';
      if (!adminEmail) {
        res.status(400).json({ error: 'Your admin account does not have an email address.' });
        return;
      }
      const result = await sendBroadcastEmail(adminEmail, adminName, `[TEST] ${trimmedSubject}`, trimmedMessage);
      if (!result.delivered) {
        res.status(502).json({ error: result.error || 'Failed to deliver test email.' });
        return;
      }
      res.json({ sent: 1, failed: 0, total: 1, testOnly: true, provider: result.provider });
      return;
    }

    const query: Record<string, unknown> = {
      status: { $ne: 'suspended' },
      email: { $exists: true, $nin: [null, ''] },
    };
    if (audience !== 'all') {
      query['plan.tier'] = audience;
    }

    const recipients = await User.find(query).select('email name').lean();
    const validRecipients = recipients.filter(
      (u) => typeof u.email === 'string' && u.email.includes('@')
    );

    let sent = 0;
    let failed = 0;
    let provider: string | undefined;
    const BATCH_SIZE = 5;

    for (let i = 0; i < validRecipients.length; i += BATCH_SIZE) {
      const batch = validRecipients.slice(i, i + BATCH_SIZE);
      const results = await Promise.all(
        batch.map((u) => sendBroadcastEmail(u.email!, u.name || 'there', trimmedSubject, trimmedMessage))
      );
      for (const r of results) {
        provider = provider || r.provider;
        if (r.delivered) sent++;
        else failed++;
      }
    }

    await writeAuditLog(req, 'email.broadcast', 'email', audience, {
      subject: trimmedSubject,
      audience,
      total: validRecipients.length,
      sent,
      failed,
    });

    res.json({
      sent,
      failed,
      total: validRecipients.length,
      testOnly: false,
      provider,
    });
  } catch (err) {
    console.error('[Pithra /api/admin/email/broadcast] Error:', err);
    res.status(500).json({ error: 'Failed to send broadcast email.' });
  }
});

export default router;
