# Krikbuzz Live — Real-Time Cricket Match Centre with AI

Krikbuzz Live is a mobile-first cricket match centre. Its standalone frontend demonstrates a live score, commentary, predictions, leaderboard, and fan chat with local demo data.

The deployed frontend is a standalone browser demo: it uses centralized in-memory demo data and simulates match events locally. The server, database, Redis, and AI source remain in the repository but are not required to run or deploy the frontend.

## Tech Stack
- **Frontend**: React 19 + Vite + TypeScript (dark navy sports theme, mobile-first 375px+, PWA offline scorecard, Web Speech voice input, wicket alerts)
- **Backend**: Node.js + Express + TypeScript + `ws`
- **Database**: PostgreSQL 16 + Prisma ORM
- **Realtime & Rate Limiting**: Redis 7 (`ioredis` Pub/Sub, sliding-window rate limiter, simulator leader lock)
- **AI**: Google Gemini API (`GEMINI_API_KEY`, configurable `GEMINI_MODEL`, default `gemini-2.0-flash`)
- **Auth**: JWT + bcrypt (`fan` and `admin` roles enforced server-side)
- **Testing**: Vitest + Supertest + 50-client WebSocket load & replay test

## Frontend Quick Start

The frontend does not call an API or open a WebSocket. Its demo match, predictions, leaderboard, chat, and sign-in state run in the browser.

```powershell
npm install --prefix client
npm run dev --prefix client
```

Open `http://localhost:5173`. To create and preview the production build:

```powershell
npm run build --prefix client
npm run preview --prefix client
```

## Vercel Frontend Deployment

Deploy the repository root on Vercel. The root `vercel.json` installs and builds only `client`, publishes `client/dist`, and rewrites app routes to the SPA entry point. No backend URL or environment variables are needed. The frontend demo data is browser-local and is not shared across visitors or persisted to a server.

## Backend Environment Variables (Not Needed for Frontend Deployment)

| Variable | Required | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | Yes (prod) | PostgreSQL connection string |
| `REDIS_URL` | Recommended | Redis URL for Pub/Sub fan-out (G1), rate limit, and simulator lock |
| `JWT_SECRET` | Yes (prod) | Secret used to sign and verify Bearer JWTs |
| `GEMINI_API_KEY` | Optional | Google Gemini API key for live commentary, Ask the Match, moderation, and innings summary |
| `GEMINI_MODEL` | Optional | Default `gemini-2.0-flash` |
| `SIMULATOR_ENABLED` | Optional | Default `true`; auto-runs `demo` match |
| `SIMULATOR_INTERVAL_MS` | Optional | Default `2800` (≤ 3s per delivery) |
| `INSTANCE_ID` | Optional | Unique ID for multi-instance Redis Pub/Sub deployments |

## Required API & WebSocket Contract
- `GET /api/health` → `{ "status": "ok", ... }`
- `POST /api/auth/signup` `{ email, password, name }` → `{ "token", "user" }` (always enforces `role: "fan"`)
- `POST /api/auth/login` `{ email, password }` → `{ "token", "user" }`
- `GET /api/matches`
- `GET /api/matches/:id`
- `GET /api/matches/:id/balls?since=<seq>` → `{ "balls": [...] }`
- `GET /api/matches/:id/scorecard`
- `POST /api/matches/:id/simulate` or `POST /api/admin/matches/:id/simulate` (admin only; actions: `step`, `start`, `stop`, `reset`)
- `POST /api/matches/:id/predictions` `{ innings, over, bucket }` (`0-5`, `6-10`, `11+`)
- `GET /api/matches/:id/predictions/me`
- `GET /api/matches/:id/leaderboard`
- `GET /api/matches/:id/chat`
- `POST /api/matches/:id/chat` `{ text }` (1 msg / 5s and 10 msgs / minute -> HTTP 429; abuse -> HTTP 422)
- `POST /api/matches/:id/ask` `{ question }` → `{ "answer": "...", "grounded": true, "refused": boolean }`
- `WS /ws?matchId=<id>&since=<seq>` → `{ "type": "ball", "seq": <int>, "ball": {...}, "score": {...} }`

## Frontend Build
```bash
npm run build --prefix client
```

The backend's tests and load test remain available for backend development but are not part of frontend deployment.

## Scaling to 2 Instances with Redis Pub/Sub (G1)
Start two server processes sharing the same `DATABASE_URL` and `REDIS_URL`:
```bash
INSTANCE_ID=api-1 PORT=4000 SIMULATOR_ENABLED=true npm run dev:server
INSTANCE_ID=api-2 PORT=4001 SIMULATOR_ENABLED=true npm run dev:server
```
The Redis leader lock ensures only one instance emits simulator deliveries; Redis Pub/Sub (`krikbuzz:match:<id>`) broadcasts every ball, commentary update, chat message, leaderboard change, and innings summary to WebSocket clients connected to both instances.

## Walkthrough Key Notes
1. **Reconnecting fan catch-up**: Clients persist their highest applied `seq` and reconnect to `/ws?matchId=demo&since=<lastSeq>`. The server buffers live Pub/Sub events immediately, replays all DB deliveries with `seq > since` in ascending order, flushes buffered live events strictly deduplicated by `seq`, and sends `sync_complete`.
2. **Preventing AI hallucinations**: `askMatch.ts` deterministically computes exact match statistics from persisted ball records and passes only that verified JSON snapshot to Gemini with strict refusal instructions. Unsupported questions (weather, injuries, history, future predictions) are refused outright.
3. **What breaks first at 100,000 fans**: Single-node WS memory/event-loop fan-out and reconnect replay read storms on Postgres. Mitigation: horizontally scale stateless WS gateways behind L4/L7 LB with Redis Cluster/NATS fan-out, cache recent replay ranges in Redis sorted sets / CDN edge, keep a single leader-locked simulator worker, and batch non-critical updates (chat/leaderboard).

## Documentation
- [docs/PROJECT_SPEC.md](docs/PROJECT_SPEC.md)
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)
- [docs/IMPLEMENTATION_STATUS.md](docs/IMPLEMENTATION_STATUS.md)
- [docs/NEXT_STEPS.md](docs/NEXT_STEPS.md)
- [docs/KNOWN_ISSUES.md](docs/KNOWN_ISSUES.md)
