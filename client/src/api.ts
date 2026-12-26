import { demoStore } from './demoStore';
import type {
  AskResponse,
  FullScorecard,
  LeaderboardEntry,
  MatchInfo,
  PredictionBucket,
  PredictionRecord,
  PublicUser,
} from './types';

const TOKEN_KEY = 'krikbuzz_token';

export function getStoredToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setStoredToken(token: string | null): void {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    // Demo sign-in remains available for the current page session.
  }
  if (!token) demoStore.logout();
}

export class ApiError extends Error {
  constructor(message: string, public readonly status: number) {
    super(message);
    this.name = 'ApiError';
  }
}

function currentUser(): PublicUser | null {
  return demoStore.me();
}

export const api = {
  async health() {
    return demoStore.health();
  },

  async signup(payload: { name: string; email: string; password: string }) {
    if (!payload.name.trim() || !payload.email.trim() || !payload.password) {
      throw new ApiError('Enter your name, email, and password.', 400);
    }
    return demoStore.signup(payload.name, payload.email);
  },

  async login(payload: { email: string; password: string }) {
    if (!payload.email.trim() || !payload.password) {
      throw new ApiError('Enter your email and password.', 400);
    }
    return demoStore.login(payload.email);
  },

  async me() {
    const user = currentUser();
    if (!user) throw new ApiError('No demo user is signed in.', 401);
    return { user };
  },

  async getMatches() {
    return { matches: demoStore.getMatches() };
  },

  async getMatch(id: string) {
    return demoStore.getMatch(id);
  },

  async getBalls(id: string, since = 0) {
    return demoStore.getBalls(id, since);
  },

  async getScorecard(id: string): Promise<FullScorecard> {
    return demoStore.getScorecard(id);
  },

  async getLeaderboard(_id: string): Promise<{ leaderboard: LeaderboardEntry[] }> {
    return { leaderboard: demoStore.getLeaderboard() };
  },

  async getMyPredictions(_id: string): Promise<{ predictions: PredictionRecord[] }> {
    const user = currentUser();
    return { predictions: user ? demoStore.getPredictions(user.id) : [] };
  },

  async submitPrediction(id: string, payload: { innings: number; over: number; bucket: PredictionBucket }) {
    const prediction = demoStore.submitPrediction(currentUser(), id, payload);
    return { prediction };
  },

  async getChat(id: string) {
    return { messages: demoStore.getChat(id) };
  },

  async sendChat(id: string, text: string) {
    if (!text.trim()) throw new ApiError('Enter a message first.', 400);
    const message = demoStore.sendChat(currentUser(), id, text);
    return { message };
  },

  async askMatch(id: string, question: string): Promise<AskResponse> {
    return demoStore.askMatch(id, question);
  },

  async simulate(id: string, action: 'step' | 'start' | 'stop' | 'reset', count = 1) {
    if (id !== 'demo') throw new ApiError('Demo match not found.', 404);
    return demoStore.simulate(action, count);
  },
};
