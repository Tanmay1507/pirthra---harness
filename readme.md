\# Pithra



\*\*An AI Web Harness for Token Efficiency and Lossless Mid-Thread Model Switching.\*\*



!\[TypeScript](https://img.shields.io/badge/TypeScript-5.x-blue?logo=typescript)

!\[React](https://img.shields.io/badge/Frontend-React\_%2B\_Vite-61DAFB?logo=react)

!\[Node.js](https://img.shields.io/badge/Backend-Node.js\_%2B\_Express-339933?logo=nodedotjs)

!\[MongoDB](https://img.shields.io/badge/Database-MongoDB-47A248?logo=mongodb)

!\[License](https://img.shields.io/badge/License-MIT-green)



\*\*Pithra\*\* (from \*pith\*—retaining the dense, essential core while stripping away bloat) is a provider-agnostic web harness that sits between you and major LLM APIs. It eliminates token waste from sprawling chat histories and oversized code/log pastes while letting you switch models mid-conversation (e.g., from \*\*Gemini\*\* to \*\*Claude\*\*, \*\*GPT\*\*, or \*\*DeepSeek\*\*) without losing context, constraints, or state.



\---



\## Core Problems Solved



1\. \*\*Provider Lock-In \& Broken Handoffs:\*\* LLM providers use incompatible message roles, system prompt structures, and tool schemas. Switching models mid-thread normally forces you to start over or paste messy chat logs.

2\. \*\*Token Bloat \& Prompt-Cache Busting:\*\* Naive chat apps re-send the entire raw conversation—including multi-thousand-token error logs—on every turn, and rolling per-turn summaries break provider prompt caches (costing you 75–90% in missed prefix cache discounts).



\---



\## Key Features



\* \*\*Lossless Mid-Conversation Model Switching:\*\* Stores conversations in a provider-neutral \*\*Canonical Intermediate Representation (IR)\*\* alongside a structured \*\*Working Memory\*\* (`goal`, `decisions`, `constraints`, `activeEntities`). Switch models anytime from the UI dropdown without re-explaining context.

\* \*\*Cache-Safe Checkpoint Compaction:\*\* Keeps recent turns append-only to preserve static prompt prefixes for provider caching, rolling older turns into dense \*\*Checkpoints\*\* only when a token threshold is crossed.

\* \*\*Automatic Artifact Offloading:\*\* Intercepts large pasted logs, JSON payloads, or source files (`>1,500` tokens), stores the raw content in MongoDB, and injects a compact \~40-token pointer + summary into the active prompt.

\* \*\*Live Context \& Telemetry Inspector:\*\* Real-time sidebar displaying your editable \*\*Working Memory\*\*, active checkpoints, and a \*\*Token \& Cost Savings Meter\*\* comparing naive full-history tokens against actual tokens sent.

\* \*\*Zero-Latency Background Summarization:\*\* Splits real-time token streaming (Lane 1) from asynchronous background compaction (Lane 2) so users never wait on summarization spinners.

\* \*\*Same-Origin Reverse Proxy Networking:\*\* Routes frontend and `/api` traffic under a single origin via Vite (dev) and Nginx/Caddy (prod)—eliminating CORS overhead and preflight latency.



\---



\## System Architecture



Pithra is built as a \*\*TypeScript Modular Monolith\*\* combining \*\*Hexagonal Architecture (Ports \& Adapters)\*\*, a \*\*3-Stage Sequential Pipeline\*\*, and \*\*Two-Lane Execution\*\*:



```text

┌──────────────────────────────────────────────────────────────────────────────┐

│                         CLIENT (React + TypeScript)                          │

│  ┌─────────────────────────┐  ┌───────────────────┐  ┌────────────────────┐  │

│  │   useHarnessStream()    │─▶│     ChatPane      │  │  InspectorSidebar  │  │

│  │ (fetch + ReadableStream)│─▶│ (Tokens \& Badges) │  │ (Memory \& Savings) │  │

│  └────────────┬────────────┘  └───────────────────┘  └────────────────────┘  │

└───────────────┼──────────────────────────────────────────────────────────────┘

&#x20;               │ Same-Origin HTTP / SSE (Zero CORS)

┌───────────────▼──────────────────────────────────────────────────────────────┐

│                 REVERSE PROXY (Vite Dev Proxy / Nginx Prod)                  │

│          / ──▶ React Static Bundle       /api/\* ──▶ Unbuffered Proxy         │

└───────────────────────────────────────────────┬──────────────────────────────┘

&#x20;                                               │

┌───────────────────────────────────────────────▼──────────────────────────────┐

│                 NODE.JS MODULAR MONOLITH (Express + TypeScript)              │

│                                                                              │

│  ┌────────────────────────────────────────────────────────────────────────┐  │

│  │ LANE 1: SYNCHRONOUS FOREGROUND PIPELINE (Zero-Blocking SSE Stream)      │  │

│  │  \[1. ArtifactOffloader] ──▶ \[2. CacheSafeAssembler] ──▶ \[3. Telemetry] │  │

│  └───────────────────────────────────┬────────────────────────────────────┘  │

│                                      │ CanonicalPromptPayload                │

│  ┌───────────────────────────────────▼────────────────────────────────────┐  │

│  │ HEXAGONAL BOUNDARY: LLMPort Interface                                  │  │

│  │   ├── GeminiAdapter     (@google/genai SDK)                            │  │

│  │   └── OpenRouterAdapter (openai SDK -> openrouter.ai/api/v1)           │  │

│  └───────────────────────────────────┬────────────────────────────────────┘  │

│                                      │ Stream Ends -> Fire Async Event       │

│  ┌───────────────────────────────────▼────────────────────────────────────┐  │

│  │ LANE 2: ASYNCHRONOUS BACKGROUND WORKER                                 │  │

│  │  \[Threshold Check (>4k tokens)] ──▶ \[Fast LLM Compactor] ──▶ \[Save DB] │  │

│  └────────────────────────────────────────────────────────────────────────┘  │

└───────────────────────────────┬───────────────────────────────┬──────────────┘

&#x20;                               │                               │

&#x20;                ┌──────────────▼──────────────┐ ┌──────────────▼──────────────┐

&#x20;                │           MONGODB           │ │      EXTERNAL LLM APIs      │

&#x20;                │ • sessions (Memory/Metrics) │ │ • Google Gemini API         │

&#x20;                │ • turns (Canonical History) │ │ • OpenRouter (Claude, GPT,  │

&#x20;                │ • artifacts (Offloaded Logs)│ │   DeepSeek, Llama, etc.)    │

&#x20;                └─────────────────────────────┘ └─────────────────────────────┘

```



\### Cache-Safe Prompt Assembly Order

To maximize provider prompt cache hit rates, Stage 2 constructs every payload from most static to most dynamic:

1\. \*\*Static Prefix (Cached):\*\* `System Rules` + `Latest Checkpoint Summary`

2\. \*\*Semi-Static State:\*\* Structured `Working Memory` JSON (`goal`, `decisions`, `constraints`, `activeEntities`)

3\. \*\*Dynamic Tail (Append-Only):\*\* Only uncompacted turns created since the last checkpoint



\---



\## Tech Stack



| Layer | Technology | Purpose |

| :--- | :--- | :--- |

| \*\*Frontend\*\* | React, TypeScript, Vite, Tailwind CSS | Split-state chat stream, model switcher, and editable memory inspector |

| \*\*Backend\*\* | Node.js, Express, TypeScript (`tsx`) | Modular monolith running Sync SSE streaming \& Async compaction |

| \*\*Database\*\* | MongoDB, Mongoose | Stores `sessions`, `turns`, and offloaded `artifacts` collections |

| \*\*LLM Providers\*\* | `@google/genai`, `openai` (OpenRouter) | Direct Gemini access + 100+ models via OpenRouter behind `LLMPort` |

| \*\*Tokenization\*\* | `js-tiktoken` | Fast local token estimation for offload thresholds and savings math |

| \*\*Reverse Proxy\*\* | Vite Proxy (Dev) / Nginx or Caddy (Prod) | Same-origin routing with unbuffered Server-Sent Events (SSE) |



\---



\## Project Structure



```text

pithra/

├── shared/

│   └── types.ts                    # Shared Canonical IR, LLMPort \& SSE contracts

├── server/

│   ├── tsconfig.json

│   ├── package.json

│   └── src/

│       ├── index.ts                # Express server \& MongoDB bootstrap

│       ├── domain/

│       │   └── llmPort.ts          # Hexagonal LLMPort interface \& adapter registry

│       ├── adapters/

│       │   ├── geminiAdapter.ts    # Google Gemini SDK translator

│       │   └── openrouterAdapter.ts# OpenRouter (OpenAI-compatible) translator

│       ├── engine/

│       │   ├── tokenCounter.ts     # Token estimation \& provider cost tracking

│       │   ├── artifactOffloader.ts# Stage 1: Offloads large code/logs to DB

│       │   ├── promptAssembler.ts  # Stage 2: Cache-safe prompt builder

│       │   ├── telemetryMeter.ts   # Stage 3: Naive vs. actual savings calculator

│       │   └── compactorWorker.ts  # Lane 2: Async checkpoint \& memory updater

│       ├── db/

│       │   ├── Session.ts          # Mongoose Session schema

│       │   ├── Turn.ts             # Mongoose Turn schema

│       │   └── Artifact.ts         # Mongoose Artifact schema

│       └── routes/

│           ├── chat.ts             # POST /api/chat (Lane 1 SSE + Lane 2 trigger)

│           └── sessions.ts         # GET/PATCH /api/sessions (Memory \& compact)

├── client/

│   ├── vite.config.ts              # Reverse proxy (/api -> \[http://127.0.0.1:5000](http://127.0.0.1:5000))

│   ├── package.json

│   └── src/

│       ├── hooks/

│       │   └── useHarnessStream.ts # fetch() ReadableStream SSE parser

│       ├── context/

│       │   └── HarnessContext.tsx  # Decoupled state for Chat vs. Inspector

│       ├── components/

│       │   ├── ChatPane.tsx        # Streaming chat + model-switch dividers

│       │   ├── ModelSwitcher.tsx   # Mid-thread Gemini / OpenRouter selector

│       │   ├── MemoryInspector.tsx # Editable Working Memory \& Checkpoints

│       │   └── TokenMeter.tsx      # Real-time token \& cost savings progress bar

│       └── App.tsx

└── deploy/

&#x20;   └── nginx.conf                  # Production reverse proxy config (SSE-ready)

```



\---



\## Getting Started



\### Prerequisites

\* \*\*Node.js\*\* `v20+`

\* \*\*MongoDB\*\* (local instance or MongoDB Atlas connection string)

\* \*\*API Keys (Strict BYOK):\*\* Users connect their own \[Google AI Studio (Gemini)](https://aistudio.google.com/) or \[OpenRouter](https://openrouter.ai/) API key directly in the app UI.



\### 1. Clone \& Install Dependencies (Monorepo)



```bash
git clone https://github.com/<your-username>/pithra.git
cd pithra

# Install all workspace dependencies (server + frontend)
npm install
```



\### 2. Configure Environment Variables



Copy `server/.env.example` to `server/.env` and fill in your values:



```bash
cp server/.env.example server/.env
```



Key variables in `server/.env`:

\* `MONGO_URL`: Your MongoDB connection string.

\* `AUTH_SECRET`: Long random secret for signing session cookies (required when `NODE_ENV=production`).

\* `FRONTEND_URL`: Public URL of the app (e.g. `http://localhost:5173` in dev, `https://your-domain.com` in prod).

\* `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` / `GOOGLE_CALLBACK_URL`: Optional Google OAuth credentials.

\* `GITHUB_CLIENT_ID` / `GITHUB_CLIENT_SECRET` / `GITHUB_CALLBACK_URL`: Optional GitHub OAuth credentials.



\### 3. Run in Development Mode



Start both the backend server and the Vite dev server (which proxies `/api` requests to port `5000`):



```bash
# Terminal 1 — Start Node.js Harness Engine
npm run dev:server

# Terminal 2 — Start React Frontend + Reverse Proxy
npm run dev:frontend
```



\### 4. Build \& Run in Production (Single Monorepo Deploy)



The backend automatically serves `frontend/dist` when built, so you can deploy the entire monorepo as a single Node.js service:



```bash
# Build frontend and server
npm run build

# Start production server (serves API + built React app)
NODE_ENV=production npm start
```

Make sure `FRONTEND_URL`, `GOOGLE_CALLBACK_URL`, and `GITHUB_CALLBACK_URL` are updated to your live HTTPS domain, and check `/api/health` for health monitoring.



Open `http://localhost:5173` in your browser.



\---



\## Production Reverse Proxy (Nginx)



Because Pithra streams LLM responses over \*\*Server-Sent Events (SSE)\*\*, proxy buffering must be disabled on `/api/` so tokens reach the browser immediately:



```nginx

server {

&#x20;   listen 80;

&#x20;   server\_name pithra.example.com;



&#x20;   location / {

&#x20;       root /var/www/pithra/client/dist;

&#x20;       try\_files $uri /index.html;

&#x20;   }



&#x20;   location /api/ {

&#x20;       proxy\_pass \[http://127.0.0.1:5000](http://127.0.0.1:5000);

&#x20;       proxy\_http\_version 1.1;

&#x20;       proxy\_set\_header Host $host;

&#x20;       proxy\_set\_header Connection '';



&#x20;       # Required for real-time SSE token streaming

&#x20;       proxy\_buffering off;

&#x20;       proxy\_cache off;

&#x20;       chunked\_transfer\_encoding off;

&#x20;       proxy\_read\_timeout 300s;

&#x20;   }

}

```



\---



\## Roadmap



\- \[x] \*\*Phase 0:\*\* System architecture, Canonical IR design, and reverse proxy topology

\- \[ ] \*\*Phase 1:\*\* Core Express + MongoDB engine, `LLMPort` adapters (Gemini \& OpenRouter), and React SSE chat UI

\- \[ ] \*\*Phase 2:\*\* Automated `WorkingMemory` extraction and mid-conversation model-switch dividers

\- \[ ] \*\*Phase 3:\*\* Background Checkpoint Compactor, Artifact Offloader, and real-time Token Savings Meter

\- \[ ] \*\*Phase 4:\*\* Automatic complexity-based model routing and BullMQ + Redis worker extraction for multi-user scale



\---



\## License



MIT

