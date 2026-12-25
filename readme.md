<div align="center">
  <img alt="Pithra" height="120px" src="logo.png">
</div>

# Pithra

Switch AI models mid-thread without losing context, cut token bloat with cache-safe compaction, and edit your local or VS Code files directly.

[Live App](https://pirthra-harness.onrender.com/) · [VS Code Bridge](#vs-code-bridge) · [API](#api) · [Architecture](#architecture) · [MIT License](#license)

![TypeScript](https://img.shields.io/badge/TypeScript-5.x-blue?logo=typescript)
![React](https://img.shields.io/badge/Frontend-React_+_Vite-61DAFB?logo=react)
![Node.js](https://img.shields.io/badge/Backend-Node.js_+_Express-339933?logo=nodedotjs)
![MongoDB](https://img.shields.io/badge/Database-MongoDB-47A248?logo=mongodb)
![License](https://img.shields.io/badge/License-MIT-green)

---

## Launch

Open Pithra directly in your browser — no local server or database setup required:

```text
https://pirthra-harness.onrender.com/
```

## VS Code Bridge

Connect your local VS Code workspace to Pithra so the AI can read files and apply edits directly to disk:

```bash
npx pithra-bridge
```

Or run directly from this repository:

```bash
node bridge/bin/pithra-bridge.mjs
```

---

## Get started

1. **Sign in** at **[pirthra-harness.onrender.com](https://pirthra-harness.onrender.com/)** using Email/Password, Google, GitHub, or OpenRouter OAuth.
2. **Connect your API key (Strict BYOK)** in **Connect Model** — supports [Google AI Studio (Gemini)](https://aistudio.google.com/) and [OpenRouter](https://openrouter.ai/). Keys are encrypted at rest with AES-256-GCM and synced to your account.
3. **Connect your code (optional):**
   - **Chrome / Edge:** Click **Open Local Folder** to grant read/write access via the Browser File System Access API.
   - **VS Code / Any Browser:** Run `npx pithra-bridge` in your project terminal, then click **+** → **Connect VS Code Bridge** and paste the Bridge URL & Token.
   - **GitHub:** Click **+** → **Add Code by GitHub URL** to import a repository or file.

---

## Core Capabilities

### Mid-Thread Model Switching

Switch between **Gemini** and **OpenRouter** models (Claude, GPT, DeepSeek, Llama, and more) at any point in a conversation. Pithra stores turns in a provider-neutral **Canonical Intermediate Representation (IR)** alongside a structured **Working Memory** (`goal`, `decisions`, `constraints`, `activeEntities`) so context and constraints carry over seamlessly.

### Two-Lane Token Efficiency

- **Stage 1 — Artifact Offloader:** Intercepts oversized logs, JSON, or code pastes (`>1,500` tokens), stores raw content in MongoDB, and injects a compact pointer into the active prompt.
- **Stage 2 — Cache-Safe Prompt Assembler:** Keeps recent turns append-only to preserve static prefixes for provider prompt caching.
- **Stage 3 — Telemetry Meter:** Tracks prompt, completion, cached, and saved tokens per turn in real time.
- **Lane 2 — Async Compactor:** Summarizes older turns into checkpoints in the background without blocking SSE streaming.

### Direct Local Code Editing

When a local folder or VS Code Bridge is connected, Pithra automatically reads requested files (`[[READ_FILE]]`) and proposes changes (`[[EDIT_FILE]]` / `[[WRITE_FILE]]`) as inline diff cards with **Apply**, **Apply all changes**, **Dismiss**, and **Copy** actions.

### MCP Servers & Built-in Tools

- **MCP Integrations:** Connect custom or catalog MCP servers with Bearer token or OAuth 2.1 authentication.
- **Context Enrichment:** Automatic YouTube metadata/transcript fetching and web page / search enrichment.

---

## Providers & Integrations

### LLM Providers
- [Google Gemini](https://aistudio.google.com/) (`@google/genai`) — Direct Gemini API with prompt caching & dynamic model discovery
- [OpenRouter](https://openrouter.ai/) (`openai` SDK) — Unified access to Claude, GPT, DeepSeek, Qwen, Llama, and more with OAuth PKCE

### Authentication
- Email & Password (cookie-based JWT)
- Google OAuth 2.0
- GitHub OAuth
- OpenRouter PKCE OAuth

### Tech Stack
- **Frontend:** React, TypeScript, Vite, Tailwind CSS
- **Backend:** Node.js, Express, TypeScript, MongoDB (Mongoose)
- **Local Bridge:** Zero-dependency Node.js CLI (`bridge/bin/pithra-bridge.mjs`)

---

## API

Pithra exposes a same-origin REST + SSE API under `/api`:

| Endpoint | Method | Description |
| :--- | :--- | :--- |
| `/api/auth` | `GET / POST` | Sign up, sign in, OAuth callbacks, and current user session |
| `/api/keys` | `GET / PUT` | Masked key status & AES-256-GCM encrypted BYOK key storage |
| `/api/models` | `GET` | Dynamic model discovery for connected Gemini / OpenRouter keys |
| `/api/sessions` | `GET / POST / PATCH / DELETE` | Session list, Working Memory, checkpoints, and turn history |
| `/api/chat` | `POST` | Real-time SSE chat stream, tool loop, and file edit proposals |
| `/api/tools` | `GET / POST / PATCH / DELETE` | MCP server management, OAuth flow, and tool discovery |
| `/api/health` | `GET` | Service health check |

---

## Architecture

```text
Browser / VS Code
  ├── React + Vite UI (SSE stream + Diff Apply cards)
  ├── Local Folder (File System Access API) or pithra-bridge (127.0.0.1:4179)
  │
  ▼  /api/* (SSE + REST)
Node.js + Express Harness
  ├── Lane 1 (Foreground): ArtifactOffloader -> CacheSafeAssembler -> TelemetryMeter
  ├── Hexagonal LLMPort:   GeminiAdapter | OpenRouterAdapter
  ├── Lane 2 (Background): Async Checkpoint & WorkingMemory Compactor
  └── MongoDB:             Users (encrypted keys + MCP), Sessions, Turns, Artifacts
```

### Project Structure

```text
pithra/
├── bridge/                  # Zero-dependency VS Code / local filesystem bridge CLI
│   └── bin/pithra-bridge.mjs
├── frontend/                # React + TypeScript + Vite client
│   └── src/
│       ├── api/             # REST & SSE clients, key storage
│       ├── components/      # ChatThread, Composer, ConnectKeysModal, Sidebar, etc.
│       └── hooks/           # useLocalFolder (FSA + Bridge), useTheme
└── server/                  # Express + MongoDB harness engine
    ├── shared/types.ts      # Shared IR, LLMPort & SSE contracts
    ├── util/                # AES-256-GCM crypto, env & DB config
    └── src/
        ├── adapters/        # GeminiAdapter & OpenRouterAdapter
        ├── DB/              # Mongoose models (User, Session, Turn, Artifact)
        ├── domain/          # LLMPort boundary
        ├── Engine/          # Offloader, Assembler, Compactor, Telemetry, MCP, Tools
        └── Router/          # auth, keys, models, sessions, chat, tools
```

---

## License

MIT
