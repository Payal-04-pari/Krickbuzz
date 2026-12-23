# Next Steps

1. Start Docker Desktop and launch PostgreSQL + Redis:
   - `npm run docker:up`
2. Configure `.env` (copy from `.env.example`) with:
   - `JWT_SECRET`
   - `GEMINI_API_KEY` (to activate live Gemini phrasing, Ask the Match, moderation, and innings summaries)
3. Push Prisma schema and seed demo users/match:
   - `npm run db:push`
   - `npm run db:seed`
4. Verify live Postgres + Redis persistence, two-instance Redis Pub/Sub fan-out (ports 4000 & 4001), and live Gemini responses.
5. Run end-to-end visual inspection in browser across desktop and 375px mobile viewport.
6. Optionally resolve the dev/transitive `npm audit` findings in `server/` when finalizing submission.
