import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { MemoryStore } from '../store/memoryStore.js';
import { RedisBus } from '../services/redis.js';
import { createApp } from '../app.js';
import { buildFullScorecard } from '../engine/scoring.js';

describe('Fan Chat Moderation, Rate Limiting & Grounded Ask the Match', () => {
  let store: MemoryStore;
  let bus: RedisBus;
  let app: ReturnType<typeof createApp>['app'];
  let matchService: ReturnType<typeof createApp>['matchService'];
  let fanToken: string;

  beforeEach(async () => {
    store = new MemoryStore();
    await store.init();
    bus = new RedisBus('', true);
    await bus.init();
    const created = createApp({ store, bus });
    app = created.app;
    matchService = created.matchService;
    await matchService.ensureDemoMatch();

    const signup = await request(app)
      .post('/api/auth/signup')
      .send({ email: 'chat@test.com', password: 'password123', name: 'Chat Fan' });
    fanToken = signup.body.token;
  });

  it('blocks abusive chat messages with HTTP 422 before persistence', async () => {
    const blocked = await request(app)
      .post('/api/matches/demo/chat')
      .set('Authorization', `Bearer ${fanToken}`)
      .send({ text: 'you are a fucking idiot' });
    expect(blocked.status).toBe(422);
    expect(blocked.body.moderated).toBe(true);

    const history = await request(app).get('/api/matches/demo/chat');
    expect(history.status).toBe(200);
    expect(history.body.messages).toHaveLength(0);
  });

  it('enforces chat rate limit of 5 messages per 10 seconds', async () => {
    for (let i = 1; i <= 5; i++) {
      const ok = await request(app)
        .post('/api/matches/demo/chat')
        .set('Authorization', `Bearer ${fanToken}`)
        .send({ text: `Go India! cheer #${i}` });
      expect(ok.status).toBe(201);
    }

    const sixth = await request(app)
      .post('/api/matches/demo/chat')
      .set('Authorization', `Bearer ${fanToken}`)
      .send({ text: 'Message number 6 too fast' });
    expect(sixth.status).toBe(429);

    const history = await request(app).get('/api/matches/demo/chat');
    expect(history.body.messages).toHaveLength(5);
  });

  it('answers Ask the Match using verified DB stats and refuses unsupported questions', async () => {
    for (let i = 0; i < 8; i++) {
      await matchService.simulateOneBall('demo', { skipAsyncCommentary: true });
    }
    const match = (await store.getMatch('demo'))!;
    const balls = await store.getBalls('demo', 0);
    const scorecard = buildFullScorecard(match, balls);
    const topBatter = [...scorecard.innings[0].batting].sort((a, b) => b.runs - a.runs || a.balls - b.balls)[0];

    const topRes = await request(app)
      .post('/api/matches/demo/ask')
      .send({ question: 'Who is the top scorer?' });
    expect(topRes.status).toBe(200);
    expect(topRes.body.answer).toContain(topBatter.name);
    expect(topRes.body.answer).toContain(`${topBatter.runs} run`);
    expect(topRes.body.grounded).toBe(true);
    expect(topRes.body.refused).toBe(false);

    const refuseRes = await request(app)
      .post('/api/matches/demo/ask')
      .send({ question: 'What is the weather forecast tomorrow and who is injured?' });
    expect(refuseRes.status).toBe(200);
    expect(refuseRes.body.refused).toBe(true);
    expect(refuseRes.body.grounded).toBe(true);
  });
});
