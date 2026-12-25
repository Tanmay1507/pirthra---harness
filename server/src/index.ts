import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import express, { Request, Response } from "express";
import "dotenv/config";
import chatRouter from "./Router/chat";
import sessionsRouter from "./Router/sessions";
import authRouter from "./Router/auth";
import keysRouter from "./Router/keys";
import modelsRouter from "./Router/models";
import toolsRouter from "./Router/tools";
import artifactsRouter from "./Router/artifacts";
import { requireAuth } from "./middleware/auth";
import { createRateLimiter } from "./middleware/rateLimit";
import connectDB from "../util/db.config";
import { initRedis, isRedisReady } from "../util/redis";
import { requireEnv, requireNumberEnv } from "../util/env";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT: number = requireNumberEnv("PORT");
const HOST: string = requireEnv("HOST");

app.set("trust proxy", 1);

connectDB();
initRedis();
app.use(express.json({ limit: "2mb" }));

const authRateLimit = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 40,
  message: "Too many authentication attempts. Please try again in a few minutes.",
});
const chatRateLimit = createRateLimiter({
  windowMs: 60 * 1000,
  max: 30,
  message: "Too many chat requests. Please wait a moment.",
});
const sandboxRateLimit = createRateLimiter({
  windowMs: 60 * 1000,
  max: 20,
  message: "Too many sandbox execution requests. Please wait a moment.",
});

app.get(["/api/health", "/api/helth"], (_req: Request, res: Response) => {
  res.json({
    status: "ok",
    service: "pithra harness engine",
    redis: isRedisReady() ? "connected" : "disabled",
    timeStamp: new Date().toISOString(),
  });
});

app.use("/api/auth", authRateLimit, authRouter);
app.use("/api/chat", requireAuth, chatRateLimit, chatRouter);
app.use("/api/sessions", requireAuth, sessionsRouter);
app.use("/api/keys", requireAuth, keysRouter);
app.use("/api/models", requireAuth, modelsRouter);
app.use("/api/tools/sandbox", requireAuth, sandboxRateLimit);
app.use("/api/tools/checks", requireAuth, sandboxRateLimit);
app.use("/api/tools", requireAuth, toolsRouter);
app.use("/api/artifacts", requireAuth, artifactsRouter);

app.use("/api", (_req, res) => {
  res.status(404).json({ message: "❌ Route not found" });
});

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
  app.use(express.static(frontendDistDir));
  app.get("/{*path}", (_req: Request, res: Response) => {
    res.sendFile(path.join(frontendDistDir, "index.html"));
  });
} else {
  app.use((_req, res) => {
    res.status(404).json({ message: "❌ Route not found" });
  });
}

app.use((err: any, _req: any, res: any, _next: any) => {
  console.error("🔥 GLOBAL ERROR:", err.stack);
  res.status(err.status || 500).json({
    message: err.message || "Internal server error",
    error: process.env.NODE_ENV === "development" ? err.stack : undefined,
  });
});

app.listen(PORT, HOST, () => {
  console.log(`Pithra server running on http://${HOST}:${PORT}`);
});
