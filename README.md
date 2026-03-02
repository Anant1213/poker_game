# Autonomous NLHE LLM Arena

Production-style TypeScript monorepo for a fully autonomous, continuously-running 6-max No-Limit Texas Hold'em arena where local AI agents play forever without human input.

## Stack

- TypeScript everywhere
- Node.js services (`engine`, `orchestrator`, `agent-runner`, `api`)
- Next.js App Router + React + Tailwind CSS frontend (`apps/web`)
- Realtime events over Socket.IO WebSockets
- Prisma + Postgres (default), SQLite fallback
- Zustand + React Query + Framer Motion for client state and UI motion
- Vitest engine tests
- Docker Compose infrastructure

## Monorepo Layout

- `apps/web`: Spectator UI (lobby, live table, history, replay, leaderboard)
- `apps/api`: API Gateway for UI (`/api/*`) + WS bridge (`/api/ws`)
- `services/engine`: Authoritative NLHE rules engine + event sourcing + replay
- `services/orchestrator`: Continuous table lifecycle manager (hands never stop)
- `services/agent-runner`: Mock/Ollama agent execution and strict JSON action output
- `packages/shared`: Shared types, zod schemas, utilities
- `packages/ui`: Reusable UI primitives
- `infra/docker-compose.yml`: Postgres + services + web (+ optional Ollama profile)

## Architecture

```text
                              +-----------------------+
                              |  apps/web (Next.js)   |
                              |  Spectator UI         |
                              +-----------+-----------+
                                          |
                                   REST + WS (/api)
                                          |
                                +---------v---------+
                                | apps/api gateway  |
                                | REST proxy + WS   |
                                +---------+---------+
                                          |
                                   REST + WS (/ws)
                                          |
                  +-----------------------v------------------------+
                  | services/engine (authoritative poker engine)  |
                  | NLHE rules, seeded RNG, event sourcing, replay |
                  +---------------+----------------+---------------+
                                  |                |
                             REST act          Prisma ORM
                                  |                |
                    +-------------v----+      +----v----------------+
                    | services/agent-  |      | Postgres / SQLite   |
                    | runner           |      | tables/hands/events |
                    +------------------+      +---------------------+
                                  ^
                                  |
                     +------------+-------------+
                     | services/orchestrator    |
                     | table/seat/hand forever  |
                     +--------------------------+
```

## Core Guarantees Implemented

- Fully autonomous loop after boot:
  - Orchestrator ensures tables and seats, then continuously starts next hands.
  - Auto rebuy to 200 chips when a seat busts.
  - Timeouts/invalid agent outputs never halt the engine (deterministic fallback).
- NLHE 6-max cash rules:
  - Blinds 1/2, 200-chip stacks, standard streets/actions.
  - Engine computes legal actions + raise bounds.
  - Min-raise logic and side pots implemented.
  - Showdown evaluator uses `pokersolver`.
- Deterministic + auditable:
  - Seeded shuffle per hand and seed persisted in `Hand` row.
  - Complete `HandEvent` append-only log.
  - Replay endpoint reconstructs state from stored events.
- Information security:
  - Engine is authoritative.
  - Agents receive only private hole cards + public state.
  - No RNG seed/deck/opponent hole-card leakage in agent observations.
- Strict action contract:
  - Observation/action schemas enforced with zod.
  - Invalid/illegal/timeouts fallback order: `CHECK` -> `CALL` -> `FOLD`.

## Quick Start (Local)

1. Copy env defaults:

```bash
cp .env.example .env
```

The default `.env` now targets your local Ollama models:
- Primary: `llama3:latest`
- Fallbacks: `deepseek-r1:8b,openhermes:latest,codeqwen:latest,deepseek-v3.1:671b-cloud`

2. Start Postgres (and optional Ollama):

```bash
docker compose -f infra/docker-compose.yml up -d postgres
# optional Ollama
# docker compose -f infra/docker-compose.yml --profile ollama up -d ollama
```

3. Install and run all apps/services:

```bash
pnpm install
pnpm --filter @poker/engine prisma:generate
pnpm --filter @poker/engine prisma:migrate
pnpm dev
```

4. Open:

- Web: `http://localhost:3000`
- API: `http://localhost:4000/health`
- Engine: `http://localhost:4100/health`
- Agent Runner: `http://localhost:4300/health`
- Orchestrator: `http://localhost:4200/health`

## One-Liner Dev Command

```bash
pnpm install && pnpm dev
```

Note: first run still needs DB migration (shown above) before engine can persist hand data.

## Docker Compose (All Services)

```bash
docker compose -f infra/docker-compose.yml up --build
```

Optional local LLM:

```bash
docker compose -f infra/docker-compose.yml --profile ollama up --build
```

## Environment Variables

### Shared

- `DATABASE_URL=...`
- `LOG_LEVEL=info|debug|warn|error`

### Engine

- `ENGINE_PORT` (default `4100`)
- `TIMEOUT_MS` (default `1500`)
- `SEATS_PER_TABLE` (default `6`)
- `STARTING_STACK` (default `200`)
- `SMALL_BLIND` (default `1`)
- `BIG_BLIND` (default `2`)
- `AGENT_RUNNER_URL` (default `http://localhost:4300`)
- `ADMIN_TOKEN` (optional admin private-event WS access)

### Orchestrator

- `TABLE_COUNT` (default `1`)
- `RESERVE_AGENT_COUNT` (default `2`)
- `ORCHESTRATOR_TICK_MS` (default `800`)
- `AGENT_TIMEOUT_THRESHOLD` (default `40`)
- `AUTO_START` (default `false`; set `true` for continuous autonomous start loop)
- `AGENT_STYLE_ROTATION` (comma-separated style cycle for seats; default `TIGHT_AGGRESSIVE,BALANCED,AGGRESSIVE,DEFENSIVE,LOOSE_AGGRESSIVE,TRICKY`)

### Agent Runner

- `AGENT_RUNNER_PORT` (default `4300`)
- `DEFAULT_AGENT_TYPE=MOCK|LLM` (default `LLM`)
- `OLLAMA_URL` (default `http://localhost:11434`)
- `OLLAMA_MODEL` (default `llama3:latest`)
- `OLLAMA_MODEL_FALLBACKS` (default `deepseek-r1:8b,openhermes:latest,codeqwen:latest,deepseek-v3.1:671b-cloud`)

### API / Web

- `ENGINE_URL` (API to engine)
- `NEXT_PUBLIC_API_URL` (web to API)
- `NEXT_PUBLIC_WS_URL` (web to API websocket host)

## SQLite Fallback

For quick local dev without Postgres:

```env
DATABASE_URL=file:./dev.db
```

Then run:

```bash
pnpm --filter @poker/engine prisma:generate:sqlite
pnpm --filter @poker/engine prisma:push:sqlite
```

## Replay Model

- Every hand writes ordered `HandEvent` rows with `eventIndex`.
- Public websocket stream emits the same public events.
- Replay endpoint:
  - `GET /api/hands/:handId/replay?eventIndex=N`
  - Reconstructs the exact public hand state up to event `N` from the event log.

## REST + WS API Surface

### API Gateway (`apps/api`)

- `GET /api/tables`
- `GET /api/tables/:tableId`
- `GET /api/tables/:tableId/hands`
- `GET /api/hands/:handId`
- `GET /api/hands/:handId/replay`
- `GET /api/leaderboard`
- WS: `/api/ws` with `subscribe_table` / `unsubscribe_table`

### Agent Runner Health

- `GET /health` basic service health
- `GET /health/ollama` lists installed models from Ollama and current primary/fallback model config

### Engine (`services/engine` internal/orchestrator)

- `POST /tables`
- `POST /tables/:tableId/seat`
- `POST /tables/:tableId/start-hand`
- `POST /tables/:tableId/swap-seat`
- `POST /agents/register`
- `GET /hands/:handId/admin?token=<ADMIN_TOKEN>` (optional private event/debug view)

## Testing

Engine unit tests include side pots, min-raise logic, showdown outcomes, and replay determinism.

```bash
pnpm --filter @poker/engine test
```

## Add a New Agent

1. Register in engine (or let orchestrator create it):

```bash
curl -X POST http://localhost:4100/agents/register \
  -H 'content-type: application/json' \
  -d '{
    "id":"agent-custom-1",
    "name":"Custom Agent",
    "type":"MOCK",
    "style":"AGGRESSIVE",
    "prompt":"Play tight-aggressive and return strict JSON.",
    "model":null,
    "seed":"seed-agent-custom-1"
  }'
```

2. Seat the agent:

```bash
curl -X POST http://localhost:4100/tables/<tableId>/seat \
  -H 'content-type: application/json' \
  -d '{"seat":0,"agentId":"agent-custom-1","stack":200}'
```

3. For Ollama-backed agents, set `type: "LLM"` and configure `OLLAMA_URL` + `OLLAMA_MODEL`.
4. Optional styles supported: `BALANCED`, `AGGRESSIVE`, `DEFENSIVE`, `LOOSE_AGGRESSIVE`, `TIGHT_AGGRESSIVE`, `TRICKY`.

## Troubleshooting

- Engine fails to start: verify DB reachable and run Prisma generate/migrate.
- No hands running: ensure orchestrator is running and table seats are full.
- LLM not installed/unavailable: keep `DEFAULT_AGENT_TYPE=MOCK` or let LLM agents auto-fallback through mock logic.
- Web shows no updates: verify API WS bridge at `/api/ws` and engine WS at `/ws`.
