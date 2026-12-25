#!/usr/bin/env node
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { randomBytes } from 'node:crypto';

const IGNORED_DIRS = new Set([
  'node_modules',
  '.git',
  'dist',
  'build',
  '.next',
  '.nuxt',
  'coverage',
  '__pycache__',
  '.venv',
  'venv',
  '.cache',
  '.turbo',
  '.parcel-cache',
]);

const IGNORED_FILES = new Set([
  'package-lock.json',
  'yarn.lock',
  'pnpm-lock.yaml',
  '.DS_Store',
  'Thumbs.db',
]);

const BINARY_EXTENSIONS = new Set([
  'png', 'jpg', 'jpeg', 'gif', 'webp', 'ico', 'bmp',
  'woff', 'woff2', 'ttf', 'eot', 'otf',
  'pdf', 'zip', 'tar', 'gz', '7z', 'rar',
  'mp3', 'mp4', 'wav', 'mov', 'avi',
  'exe', 'dll', 'so', 'dylib', 'bin',
]);

const MAX_FILES = 500;
const MAX_READ_BYTES = 200 * 1024;

function parseArgs(argv) {
  let port = Number(process.env.PITHRA_BRIDGE_PORT || 4179);
  let token = process.env.PITHRA_BRIDGE_TOKEN || '';
  let rootDir = process.cwd();

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if ((arg === '--port' || arg === '-p') && argv[i + 1]) {
      port = Number(argv[++i]);
    } else if ((arg === '--token' || arg === '-t') && argv[i + 1]) {
      token = argv[++i];
    } else if ((arg === '--dir' || arg === '-d') && argv[i + 1]) {
      rootDir = path.resolve(argv[++i]);
    }
  }

  if (!Number.isFinite(port) || port <= 0) port = 4179;
  if (!token) token = randomBytes(12).toString('hex');

  return { port, token, rootDir };
}

function isIgnored(relPath) {
  const parts = relPath.split('/').filter(Boolean);
  for (let i = 0; i < parts.length - 1; i++) {
    if (IGNORED_DIRS.has(parts[i])) return true;
  }
  const fileName = parts[parts.length - 1] || '';
  if (IGNORED_FILES.has(fileName)) return true;
  const dot = fileName.lastIndexOf('.');
  if (dot !== -1 && BINARY_EXTENSIONS.has(fileName.slice(dot + 1).toLowerCase())) {
    return true;
  }
  return false;
}

function resolveSafePath(rootDir, relPath) {
  const clean = String(relPath || '').replace(/\\/g, '/').replace(/^\.?\//, '').trim();
  if (!clean) throw new Error('Missing file path.');
  const resolved = path.resolve(rootDir, clean);
  const relative = path.relative(rootDir, resolved);
  if (!relative || relative.startsWith('..') || path.isAbsolute(relative)) {
    throw new Error(`Invalid path outside workspace: ${relPath}`);
  }
  return { resolved, normalized: relative.replace(/\\/g, '/') };
}

async function collectFileTree(rootDir) {
  const files = [];
  async function walk(dir, prefix) {
    if (files.length >= MAX_FILES) return;
    const entries = await fs.readdir(dir, { withFileTypes: true });
    for (const entry of entries) {
      if (files.length >= MAX_FILES) break;
      const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        if (IGNORED_DIRS.has(entry.name)) continue;
        await walk(path.join(dir, entry.name), rel);
      } else if (entry.isFile()) {
        if (isIgnored(rel)) continue;
        files.push(rel);
      }
    }
  }
  await walk(rootDir, '');
  files.sort((a, b) => a.localeCompare(b));
  return files;
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > 5 * 1024 * 1024) {
        reject(new Error('Request body too large (max 5 MB).'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8');
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        reject(new Error('Invalid JSON body.'));
      }
    });
    req.on('error', reject);
  });
}

function isAllowedOrigin(origin) {
  if (!origin) return true;
  try {
    const parsed = new URL(origin);
    const host = parsed.hostname.toLowerCase();
    if (host === 'localhost' || host === '127.0.0.1' || host === '[::1]') {
      return true;
    }
    if (origin === 'https://pirthra-harness.onrender.com') {
      return true;
    }
    const extra = (process.env.PITHRA_BRIDGE_ORIGINS || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    return extra.includes(origin);
  } catch {
    return false;
  }
}

function sendJson(res, status, data, origin) {
  const headers = {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Methods': 'GET, PUT, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, x-pithra-bridge-token',
  };
  if (origin && isAllowedOrigin(origin)) {
    headers['Access-Control-Allow-Origin'] = origin;
    headers['Vary'] = 'Origin';
  }
  res.writeHead(status, headers);
  res.end(JSON.stringify(data));
}

const { port, token, rootDir } = parseArgs(process.argv.slice(2));
const folderName = path.basename(rootDir) || rootDir;

const server = http.createServer(async (req, res) => {
  const origin = req.headers.origin;

  if (origin && !isAllowedOrigin(origin)) {
    sendJson(res, 403, { error: 'Origin not allowed.' }, undefined);
    return;
  }

  if (req.method === 'OPTIONS') {
    const headers = {
      'Access-Control-Allow-Methods': 'GET, PUT, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, x-pithra-bridge-token',
    };
    if (origin && isAllowedOrigin(origin)) {
      headers['Access-Control-Allow-Origin'] = origin;
      headers['Vary'] = 'Origin';
    }
    res.writeHead(204, headers);
    res.end();
    return;
  }

  const providedToken = req.headers['x-pithra-bridge-token'];
  if (providedToken !== token) {
    sendJson(res, 401, { error: 'Invalid or missing x-pithra-bridge-token.' }, origin);
    return;
  }

  const url = new URL(req.url || '/', `http://127.0.0.1:${port}`);

  try {
    if (req.method === 'GET' && url.pathname === '/health') {
      const files = await collectFileTree(rootDir);
      sendJson(res, 200, { ok: true, folderName, rootDir, fileCount: files.length }, origin);
      return;
    }

    if (req.method === 'GET' && url.pathname === '/tree') {
      const files = await collectFileTree(rootDir);
      sendJson(res, 200, { folderName, files }, origin);
      return;
    }

    if (req.method === 'GET' && url.pathname === '/file') {
      const relPath = url.searchParams.get('path');
      const { resolved, normalized } = resolveSafePath(rootDir, relPath);
      const stat = await fs.stat(resolved);
      if (stat.size > MAX_READ_BYTES) {
        const handle = await fs.open(resolved, 'r');
        try {
          const buf = Buffer.alloc(MAX_READ_BYTES);
          const { bytesRead } = await handle.read(buf, 0, MAX_READ_BYTES, 0);
          const text = buf.slice(0, bytesRead).toString('utf8');
          sendJson(
            res,
            200,
            {
              path: normalized,
              content: `${text}\n\n... [Truncated at 200 KB; total size ${Math.round(stat.size / 1024)} KB]`,
            },
            origin
          );
        } finally {
          await handle.close();
        }
        return;
      }
      const content = await fs.readFile(resolved, 'utf8');
      sendJson(res, 200, { path: normalized, content }, origin);
      return;
    }

    if (req.method === 'PUT' && url.pathname === '/file') {
      const body = await readJsonBody(req);
      const { resolved, normalized } = resolveSafePath(rootDir, body.path);
      if (typeof body.content !== 'string') {
        sendJson(res, 400, { error: 'content must be a string.' }, origin);
        return;
      }
      await fs.mkdir(path.dirname(resolved), { recursive: true });
      await fs.writeFile(resolved, body.content, 'utf8');
      console.log(`[pithra-bridge] Wrote ${normalized}`);
      sendJson(res, 200, { ok: true, path: normalized }, origin);
      return;
    }

    if (req.method === 'POST' && url.pathname === '/patch') {
      const body = await readJsonBody(req);
      const { resolved, normalized } = resolveSafePath(rootDir, body.path);
      if (typeof body.target !== 'string' || !body.target) {
        sendJson(res, 400, { error: 'target must be a non-empty string.' }, origin);
        return;
      }
      if (typeof body.content !== 'string') {
        sendJson(res, 400, { error: 'content must be a string.' }, origin);
        return;
      }
      const currentText = await fs.readFile(resolved, 'utf8');
      const usesCrlf = currentText.includes('\r\n');
      const normalizedFile = currentText.replace(/\r\n/g, '\n');
      const normalizedTarget = body.target.replace(/\r\n/g, '\n');
      const normalizedContent = body.content.replace(/\r\n/g, '\n');

      let idx = normalizedFile.indexOf(normalizedTarget);
      let matchLen = normalizedTarget.length;

      if (idx === -1) {
        const trimmedTarget = normalizedTarget.trim();
        if (trimmedTarget) {
          idx = normalizedFile.indexOf(trimmedTarget);
          matchLen = trimmedTarget.length;
        }
      }

      if (idx === -1) {
        sendJson(
          res,
          409,
          { error: 'Target snippet not found in file. The file may have changed.' },
          origin
        );
        return;
      }

      let updated =
        normalizedFile.slice(0, idx) + normalizedContent + normalizedFile.slice(idx + matchLen);
      if (usesCrlf) {
        updated = updated.replace(/\n/g, '\r\n');
      }
      await fs.writeFile(resolved, updated, 'utf8');
      console.log(`[pithra-bridge] Patched ${normalized}`);
      sendJson(res, 200, { ok: true, path: normalized }, origin);
      return;
    }

    sendJson(res, 404, { error: 'Not found.' }, origin);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Bridge error.';
    sendJson(res, 400, { error: message }, origin);
  }
});

server.listen(port, '127.0.0.1', () => {
  console.log('');
  console.log('  Pithra Bridge is running!');
  console.log(`  Workspace : ${rootDir}`);
  console.log(`  Bridge URL: http://127.0.0.1:${port}`);
  console.log(`  Token     : ${token}`);
  console.log('');
  console.log('  Paste the Bridge URL & Token into Pithra -> Connect VS Code Bridge.');
  console.log('  Press Ctrl+C to stop.');
  console.log('');
});
