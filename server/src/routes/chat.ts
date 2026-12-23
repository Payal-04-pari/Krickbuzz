import { Router } from 'express';
import { z } from 'zod';
import type { AppStore } from '../store/interface.js';
import type { PubSubBus } from '../services/redis.js';
import { moderateChatMessage } from '../ai/moderation.js';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.js';

const chatSchema = z.object({
  text: z.string().trim().min(1, 'Message cannot be empty.').max(280, 'Message must be 280 characters or fewer.'),
});

const CHAT_RATE_LIMIT_MAX = 5;
const CHAT_RATE_LIMIT_WINDOW_MS = 10_000;

export function createChatRouter(store: AppStore, bus: PubSubBus): Router {
  const router = Router({ mergeParams: true });

  router.get('/:id/chat', async (req, res, next) => {
    try {
      const matchId = String(req.params.id);
      const match = await store.getMatch(matchId);
      if (!match) {
        res.status(404).json({ error: 'Match not found.' });
        return;
      }
      const limitRaw = Number(req.query.limit ?? '80');
      const limit = Number.isFinite(limitRaw) && limitRaw > 0 ? Math.min(200, Math.floor(limitRaw)) : 80;
      const messages = await store.getChatMessages(match.id, limit);
      res.json({ matchId: match.id, messages });
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/chat', requireAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const matchId = String(req.params.id);
      const match = await store.getMatch(matchId);
      if (!match) {
        res.status(404).json({ error: 'Match not found.' });
        return;
      }

      const parsed = chatSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid message.' });
        return;
      }

      // Enforce 5 messages per 10 seconds per user per match
      const rl = await bus.checkRateLimit(
        `chat:${match.id}:${req.user!.id}`,
        CHAT_RATE_LIMIT_MAX,
        CHAT_RATE_LIMIT_WINDOW_MS,
      );
      if (!rl.allowed) {
        res.setHeader('Retry-After', String(rl.retryAfterSec));
        res.status(429).json({
          error: `Rate limit exceeded: max ${CHAT_RATE_LIMIT_MAX} messages per 10 seconds. Try again in ${rl.retryAfterSec}s.`,
          retryAfterSec: rl.retryAfterSec,
        });
        return;
      }

      // Moderate BEFORE persistence and broadcasting
      const moderation = await moderateChatMessage(parsed.data.text);
      if (!moderation.allowed) {
        res.status(422).json({
          error: moderation.reason || 'Message rejected by moderation.',
          moderated: true,
          provider: moderation.provider,
        });
        return;
      }

      const message = await store.createChatMessage({
        matchId: match.id,
        userId: req.user!.id,
        userName: req.user!.name,
        userRole: req.user!.role,
        text: parsed.data.text,
        moderated: true,
      });

      await bus.publish(match.id, {
        type: 'chat',
        matchId: match.id,
        message,
      });

      res.status(201).json({
        message,
        rateLimitRemaining: rl.remaining,
        moderationProvider: moderation.provider,
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
