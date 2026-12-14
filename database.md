Pithra — MongoDB Database Schema & Data Flow

This document visualizes the database architecture for Pithra. Instead of storing an infinitely growing array of messages inside a single session document (which risks hitting MongoDB's 16MB BSON limit and slows down updates), Pithra splits state across three normalized collections.

1. Entity-Relationship (ER) Diagram

+-----------------------------------------------------------------------+
| sessions |
+-----------------------------------------------------------------------+
| PK \_id ObjectId |
| title String |
| activeProvider String ('gemini' | 'openrouter') |
| activeModel String |
| workingMemory Object { goal, decisions[], |
| constraints[], |
| activeEntities[] } |
| latestCheckpoint Object { summary, |
| compactedUpToTurnIndex, |
| updatedAt } |
| metrics Object { rawConversationTokens, |
| actualSentTokens, |
| cachedInputTokens, |
| estimatedUsdSaved } |
| createdAt / updatedAt Date |
+-----------------------------------+-----------------------------------+
|
+-----------------+-----------------+
| 1 : Many | 1 : Many
v v
+-----------------------------------+ +-----------------------------------+
| turns | | artifacts |
+-----------------------------------+ +-----------------------------------+
| PK \_id ObjectId | | PK \_id ObjectId |
| FK sessionId ObjectId -----|-| FK sessionId ObjectId |
| IDX turnIndex Number | | label String |
| role String | | rawContent String |
| content String | | compactSummary String |
| provider String | | rawTokens Number |
| model String | | summaryTokens Number |
| FK artifactIds[] ObjectId[] ---|>| createdAt Date |
| tokenCount Number | +-----------------------------------+
| isCompacted Boolean |
| createdAt Date |
+-----------------------------------+

- Compound Index: { sessionId: 1, turnIndex: 1 }

2. Collection Breakdown

A. sessions (Root State & Telemetry)

Loaded in a single primary-key lookup (\_id) at the start of every user request. Holds the structured state required to switch models seamlessly without losing context.

Field

Type

Purpose in Harness

\_id

ObjectId

Primary Key uniquely identifying the chat thread.

title

String

Display title of the conversation in the sidebar.

activeProvider

String

Target adapter ('gemini' or 'openrouter') for the next turn.

activeModel

String

Specific model ID (e.g., 'gemini-2.5-flash', 'anthropic/claude-sonnet-4').

workingMemory

Object

Structured state (goal, decisions[], constraints[], activeEntities[]) injected into every model switch.

latestCheckpoint

Object

Frozen summary of historical turns + compactedUpToTurnIndex cutoff pointer. Kept static between compactions to preserve provider prompt caches.

metrics

Object

Cumulative counters (rawConversationTokens, actualSentTokens, cachedInputTokens, estimatedUsdSaved) powering the UI savings meter.

B. turns (Canonical Message History)

Stores every message in Pithra's provider-agnostic Canonical Intermediate Representation (IR).

Field

Type

Purpose in Harness

\_id

ObjectId

Primary Key for the individual message turn.

sessionId

ObjectId

Foreign Key linking the turn to sessions.\_id.

turnIndex

Number

Sequential counter (1, 2, 3...) used to slice uncompacted tail turns.

role

String

Normalized role ('user', 'assistant', or 'system').

content

String

Clean message text (with large logs replaced by artifact pointers).

provider / model

String

Records which model generated this turn so the UI can render model-switch badges.

artifactIds

ObjectId[]

References to any offloaded files in artifacts extracted from this turn.

tokenCount

Number

Exact or estimated token count of this turn.

isCompacted

Boolean

Defaults to false. Flips to true once rolled into latestCheckpoint so it is never re-sent.

Compound Index: { sessionId: 1, turnIndex: 1 } allows Pithra to skip all compacted turns and fetch only the active tail (turnIndex > compactedUpToTurnIndex) in $O(\log N)$ time.

C. artifacts (Offload Storage)

Stores multi-thousand-token logs, stack traces, JSON payloads, or source code files extracted during Stage 1 of the pipeline.

Field

Type

Purpose in Harness

\_id

ObjectId

Primary Key referenced inside prompt pointers (e.g., [Artifact #67a1...]).

sessionId

ObjectId

Foreign Key linking the artifact to sessions.\_id.

label

String

Human-readable label or filename (e.g., "worker_trace.log").

rawContent

String

Full raw text stored safely in MongoDB—never re-sent on subsequent turns.

compactSummary

String

Dense ~40-token summary injected into the active prompt instead of rawContent.

rawTokens

Number

Original token count before offloading (e.g., 3,840).

summaryTokens

Number

Compacted token count after offloading (e.g., 42).

3. Data Flow Across Two-Lane Execution

[User Sends Message]
│
▼
┌─────────────────────────────────────────────────────────────────────┐
│ LANE 1: FOREGROUND STREAM (Synchronous) │
│ │
│ 1. READ sessions.\_id ──▶ Get workingMemory + latestCheckpoint │
│ 2. WRITE artifacts ──▶ (If message > 1,500 tokens) Offload raw │
│ 3. READ turns ──▶ Query ONLY turnIndex > cutoff index │
│ 4. STREAM LLM Reply ──▶ Via activeProvider adapter │
│ 5. WRITE turns ──▶ Save user & assistant turns │
│ 6. UPDATE sessions ──▶ Increment metrics (tokens & USD saved) │
└──────────────────────────────────┬──────────────────────────────────┘
│ (Triggers after SSE stream ends)
▼
┌─────────────────────────────────────────────────────────────────────┐
│ LANE 2: BACKGROUND COMPACTOR (Asynchronous) │
│ │
│ 1. CHECK tail token sum ──▶ Exit if < 4,000 tokens (keep cache!) │
│ 2. SUMMARIZE oldest 70% ──▶ Keep last 2-3 turns verbatim │
│ 3. UPDATE sessions ──▶ Save new workingMemory & checkpoint │
│ 4. UPDATE turns ──▶ Set isCompacted = true up to cutoff │
└─────────────────────────────────────────────────────────────────────┘

4. Sample Document Snapshots

sessions Document

{
"\_id": "67a1f8c29b1e4a001c8e9101",
"title": "Fix MongoDB Pool Timeout",
"activeProvider": "openrouter",
"activeModel": "anthropic/claude-sonnet-4",
"workingMemory": {
"goal": "Resolve intermittent ECONNREFUSED in Node worker",
"decisions": [
"Keep Mongoose maxPoolSize at 20",
"Use exponential backoff on reconnect"
],
"constraints": [
"Zero downtime deployment",
"Node.js 20 ESM only"
],
"activeEntities": [
{
"name": "db/connect.ts",
"summary": "Singleton Mongo connection helper"
}
]
},
"latestCheckpoint": {
"summary": "User shared worker crash logs. Identified unclosed cursor leak in batch job.",
"compactedUpToTurnIndex": 6,
"updatedAt": "2026-12-14T10:52:10Z"
},
"metrics": {
"rawConversationTokens": 14200,
"actualSentTokens": 2180,
"cachedInputTokens": 1450,
"estimatedUsdSaved": 0.042
}
}

turns Document (Active Tail Turn)

{
"\_id": "67a1f9109b1e4a001c8e9108",
"sessionId": "67a1f8c29b1e4a001c8e9101",
"turnIndex": 7,
"role": "user",
"content": "Here is the updated stack trace:\n[Artifact #67a1f90f: worker_trace.log — 3,840 tokens offloaded. Summary: MongoServerSelectionError on replica primary stepdown]",
"provider": "openrouter",
"model": "anthropic/claude-sonnet-4",
"artifactIds": ["67a1f90f9b1e4a001c8e9107"],
"tokenCount": 58,
"isCompacted": false
}

artifacts Document

{
"\_id": "67a1f90f9b1e4a001c8e9107",
"sessionId": "67a1f8c29b1e4a001c8e9101",
"label": "worker_trace.log",
"rawContent": "2026-12-14T10:53:41.102Z ERROR [WorkerPool] MongoServerSelectionError: connection closed...",
"compactSummary": "MongoServerSelectionError on replica primary stepdown during batch cursor iteration",
"rawTokens": 3840,
"summaryTokens": 42
}
