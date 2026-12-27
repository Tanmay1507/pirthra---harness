import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import zlib from "node:zlib";
import express, { Request, Response } from "express";
import "dotenv/config";
import chatRouter from "./Router/chat";
import sessionsRouter from "./Router/sessions";
import authRouter from "./Router/auth";
import keysRouter from "./Router/keys";
import modelsRouter from "./Router/models";
import toolsRouter from "./Router/tools";
import artifactsRouter from "./Router/artifacts";
import adminRouter from "./Router/admin";
import { requireAdmin, requireAuth } from "./middleware/auth";
import { createRateLimiter } from "./middleware/rateLimit";
import { csrfOriginCheck, securityHeaders } from "./middleware/security";
import connectDB from "../util/db.config";
import { initRedis, isRedisReady } from "../util/redis";
import { requireEnv, requireNumberEnv } from "../util/env";
import { getRuntimeConfig, initRuntimeConfig } from "./Engine/runtimeConfig";
import { adminTelemetry } from "./Engine/adminTelemetry";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT: number = requireNumberEnv("PORT");
const HOST: string = requireEnv("HOST");

// Core security, proxy, and body-parsing middleware
app.disable("x-powered-by");
app.set("trust proxy", 1);
app.use(securityHeaders);

connectDB();
initRedis();
void initRuntimeConfig();
app.use(express.json({ limit: "2mb" }));
app.use("/api", csrfOriginCheck);

// Dynamic per-user / per-IP rate limiters backed by runtime config
const authRateLimit = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 40,
  getMax: () => getRuntimeConfig().rateLimits.authMaxPer15Min,
  message: "Too many authentication attempts. Please try again in a few minutes.",
});
const chatRateLimit = createRateLimiter({
  windowMs: 60 * 1000,
  max: 30,
  getMax: () => getRuntimeConfig().rateLimits.chatMaxPerMin,
  message: "Too many chat requests. Please wait a moment.",
});
const sandboxRateLimit = createRateLimiter({
  windowMs: 60 * 1000,
  max: 20,
  getMax: () => getRuntimeConfig().rateLimits.sandboxMaxPerMin,
  message: "Too many sandbox execution requests. Please wait a moment.",
});
const generalApiRateLimit = createRateLimiter({
  windowMs: 60 * 1000,
  max: 120,
  message: "Too many API requests. Please slow down.",
});

app.get("/api/health", (_req: Request, res: Response) => {
  const cfg = getRuntimeConfig();
  res.json({
    status: "ok",
    service: "pithra harness engine",
    redis: isRedisReady() ? "connected" : "disabled",
    maintenanceMode: cfg.maintenanceMode,
    maintenanceBanner: cfg.maintenanceMode ? cfg.maintenanceBanner : undefined,
    timeStamp: new Date().toISOString(),
  });
});

// Mount public, authenticated, and admin API routers
app.use("/api/auth", authRateLimit, authRouter);
app.use("/api/chat", requireAuth, chatRateLimit, chatRouter);
app.use("/api/sessions", requireAuth, generalApiRateLimit, sessionsRouter);
app.use("/api/keys", requireAuth, generalApiRateLimit, keysRouter);
app.use("/api/models", requireAuth, generalApiRateLimit, modelsRouter);
app.use("/api/tools/sandbox", requireAuth, sandboxRateLimit);
app.use("/api/tools/checks", requireAuth, sandboxRateLimit);
app.use("/api/tools", requireAuth, generalApiRateLimit, toolsRouter);
app.use("/api/artifacts", requireAuth, generalApiRateLimit, artifactsRouter);
app.use("/api/admin", requireAuth, requireAdmin, generalApiRateLimit, adminRouter);

// Catch-all 404 for unknown API endpoints
app.use("/api", (_req, res) => {
  res.status(404).json({ message: "❌ Route not found" });
});

// Serve built frontend SPA when available, otherwise return 404
const frontendDistCandidates = [
  path.resolve(process.cwd(), "frontend/dist"),
  path.resolve(process.cwd(), "../frontend/dist"),
  path.resolve(__dirname, "../../frontend/dist"),
  path.resolve(__dirname, "../../../frontend/dist"),
];
const frontendDistDir = frontendDistCandidates.find((dir) =>
  fs.existsSync(path.join(dir, "index.html"))
);

if (frontendDistDir) {
  const COMPRESSIBLE_MIME: Record<string, string> = {
    ".html": "text/html; charset=utf-8",
    ".js": "application/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".svg": "image/svg+xml",
    ".json": "application/json; charset=utf-8",
    ".xml": "application/xml; charset=utf-8",
    ".txt": "text/plain; charset=utf-8",
  };
  const compressedCache = new Map<string, { br: Buffer; gz: Buffer }>();

  const setStaticCacheHeaders = (res: Response, filePath: string) => {
    const normalized = filePath.replace(/\\/g, "/");
    if (normalized.includes("/assets/")) {
      res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
    } else if (normalized.endsWith("/index.html")) {
      res.setHeader("Cache-Control", "no-cache");
    } else {
      res.setHeader("Cache-Control", "public, max-age=3600");
    }
  };

  app.use((req, res, next) => {
    if (req.method !== "GET" || req.path.startsWith("/api")) {
      return next();
    }
    const relPath = req.path === "/" ? "index.html" : req.path.replace(/^\/+/, "");
    const absPath = path.resolve(frontendDistDir, relPath);
    if (!absPath.startsWith(frontendDistDir)) {
      return next();
    }
    const ext = path.extname(absPath).toLowerCase();
    const mime = COMPRESSIBLE_MIME[ext];
    if (!mime || !fs.existsSync(absPath) || !fs.statSync(absPath).isFile()) {
      return next();
    }

    const acceptEncoding = String(req.headers["accept-encoding"] || "");
    const encoding = acceptEncoding.includes("br")
      ? "br"
      : acceptEncoding.includes("gzip")
      ? "gzip"
      : null;
    if (!encoding) {
      return next();
    }

    let cached = compressedCache.get(absPath);
    if (!cached) {
      const raw = fs.readFileSync(absPath);
      cached = {
        br: zlib.brotliCompressSync(raw),
        gz: zlib.gzipSync(raw),
      };
      compressedCache.set(absPath, cached);
    }

    const body = encoding === "br" ? cached.br : cached.gz;
    res.setHeader("Content-Type", mime);
    res.setHeader("Content-Encoding", encoding);
    res.setHeader("Vary", "Accept-Encoding");
    setStaticCacheHeaders(res, absPath);
    return res.send(body);
  });

  app.use(
    express.static(frontendDistDir, {
      setHeaders: setStaticCacheHeaders,
    })
  );
  app.get("/{*path}", (_req: Request, res: Response) => {
    res.setHeader("Cache-Control", "no-cache");
    res.sendFile(path.join(frontendDistDir, "index.html"));
  });
} else {
  app.use((_req, res) => {
    res.status(404).json({ message: "❌ Route not found" });
  });
}

// Global Express error handler with production error-message masking
app.use((err: any, req: any, res: any, _next: any) => {
  console.error("🔥 GLOBAL ERROR:", err.stack);
  const status = err.status || 500;
  if (status >= 500) {
    adminTelemetry.recordServerError(err.message || "Internal server error", req?.originalUrl, status);
  }
  const safeMessage =
    status >= 500 && process.env.NODE_ENV === "production"
      ? "Internal server error"
      : err.message || "Internal server error";
  res.status(status).json({
    message: safeMessage,
    error: process.env.NODE_ENV === "development" ? err.stack : undefined,
  });
});

app.listen(PORT, HOST, () => {
  console.log(`Pithra server running on http://${HOST}:${PORT}`);
});
