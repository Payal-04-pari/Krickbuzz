import { useCallback, useEffect, useRef, useState } from 'react';
import { demoStore } from '../demoStore';
import type {
  BallRecord,
  ChatMessage,
  InningsSummary,
  LeaderboardEntry,
  LiveScoreSnapshot,
  MatchInfo,
} from '../types';

export type SimulationState = 'connecting' | 'live';

interface UseMatchSimulationOptions {
  matchId: string;
  onBall: (ball: BallRecord, score: LiveScoreSnapshot, replay: boolean) => void;
  onChat: (message: ChatMessage) => void;
  onLeaderboard: (
    leaderboard: LeaderboardEntry[],
    settledOver?: { innings: number; over: number; actualRuns: number; actualBucket: string },
  ) => void;
  onInningsSummary: (summary: InningsSummary) => void;
  onMatchReset: (match: MatchInfo) => void;
}

export function useMatchSimulation(options: UseMatchSimulationOptions) {
  const { matchId } = options;
  const [status, setStatus] = useState<SimulationState>('connecting');
  const [lastSeq, setLastSeq] = useState(0);
  const lastSeqRef = useRef(0);
  const callbacksRef = useRef(options);
  callbacksRef.current = options;

  const setSeqSafe = useCallback((next: number) => {
    if (next > lastSeqRef.current) {
      lastSeqRef.current = next;
      setLastSeq(next);
    }
  }, []);

  useEffect(() => {
    const unsubscribe = demoStore.subscribe((event) => {
      switch (event.type) {
        case 'ball':
          if (event.ball.matchId !== matchId || event.ball.seq <= lastSeqRef.current) return;
          lastSeqRef.current = event.ball.seq;
          setLastSeq(event.ball.seq);
          callbacksRef.current.onBall(event.ball, event.score, false);
          break;
        case 'chat':
          callbacksRef.current.onChat(event.message);
          break;
        case 'leaderboard':
          callbacksRef.current.onLeaderboard(event.leaderboard);
          break;
        case 'innings_summary':
          callbacksRef.current.onInningsSummary(event.summary);
          break;
        case 'match_reset':
          lastSeqRef.current = 0;
          setLastSeq(0);
          callbacksRef.current.onMatchReset(event.match);
          break;
      }
    });
    setStatus('live');
    return unsubscribe;
  }, [matchId]);

  return { status, lastSeq, setSeqSafe };
}
