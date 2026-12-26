import type {
  AskResponse,
  BallRecord,
  BattingLine,
  BowlingLine,
  ChatMessage,
  FullScorecard,
  InningsScorecard,
  InningsSummary,
  LeaderboardEntry,
  LiveScoreSnapshot,
  MatchInfo,
  PredictionBucket,
  PredictionRecord,
  PublicUser,
} from './types';

const MATCH_ID = 'demo';
const OVERS_PER_INNINGS = 20;
const USER_STORAGE_KEY = 'krikbuzz_demo_user';
const TEAMS = [
  { name: 'India', short: 'IND', batters: ['Rohit Sharma', 'Shubman Gill', 'Virat Kohli', 'Suryakumar Yadav', 'KL Rahul', 'Hardik Pandya', 'Ravindra Jadeja', 'Axar Patel', 'Jasprit Bumrah', 'Kuldeep Yadav', 'Mohammed Siraj'] },
  { name: 'Australia', short: 'AUS', batters: ['Travis Head', 'David Warner', 'Mitchell Marsh', 'Steve Smith', 'Glenn Maxwell', 'Marcus Stoinis', 'Josh Inglis', 'Pat Cummins', 'Mitchell Starc', 'Adam Zampa', 'Josh Hazlewood'] },
];
const BOWLING_LINEUPS = [
  ['Mitchell Starc', 'Pat Cummins', 'Adam Zampa', 'Josh Hazlewood'],
  ['Jasprit Bumrah', 'Kuldeep Yadav', 'Ravindra Jadeja', 'Mohammed Siraj'],
];
const SEEDED_OUTCOMES: Array<number | 'W'> = [1, 0, 4, 1, 2, 0, 1, 6, 0, 1, 4, 0];

interface BatterStats {
  name: string;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  isOut: boolean;
  dismissal: string;
}

interface BowlerStats {
  name: string;
  legalBalls: number;
  runs: number;
  wickets: number;
  wides: number;
  noBalls: number;
}

interface InningsState {
  innings: number;
  battingTeam: string;
  bowlingTeam: string;
  battingTeamShort: string;
  bowlingTeamShort: string;
  runs: number;
  wickets: number;
  legalBalls: number;
  extras: { total: number; wides: number; noBalls: number; byes: number; legByes: number };
  batters: BatterStats[];
  striker: string;
  nonStriker: string;
  nextBatter: number;
  bowlers: Map<string, BowlerStats>;
  fallOfWickets: InningsScorecard['fallOfWickets'];
  overRuns: Map<number, number>;
  overWickets: Map<number, number>;
  currentOverBalls: string[];
  currentOverNumber: number;
}

type DemoEvent =
  | { type: 'ball'; ball: BallRecord; score: LiveScoreSnapshot }
  | { type: 'chat'; message: ChatMessage }
  | { type: 'leaderboard'; leaderboard: LeaderboardEntry[] }
  | { type: 'innings_summary'; summary: InningsSummary }
  | { type: 'match_reset'; match: MatchInfo };

const listeners = new Set<(event: DemoEvent) => void>();
let timer: number | null = null;
let sequence = 0;
let target: number | null = null;
let resultText: string | null = null;
let innings: InningsState;
let balls: BallRecord[] = [];
let completedInnings: InningsScorecard[] = [];
let summaries: InningsSummary[] = [];
let predictions: PredictionRecord[] = [];
let leaderboard: LeaderboardEntry[] = [];
let chatMessages: ChatMessage[] = [];
let currentMatch: MatchInfo;
let sessionUser: PublicUser | null = null;

function createInnings(number: number): InningsState {
  const batting = TEAMS[(number - 1) % 2];
  const bowling = TEAMS[number % 2];
  return {
    innings: number,
    battingTeam: batting.name,
    bowlingTeam: bowling.name,
    battingTeamShort: batting.short,
    bowlingTeamShort: bowling.short,
    runs: 0,
    wickets: 0,
    legalBalls: 0,
    extras: { total: 0, wides: 0, noBalls: 0, byes: 0, legByes: 0 },
    batters: [
      { name: batting.batters[0], runs: 0, balls: 0, fours: 0, sixes: 0, isOut: false, dismissal: 'not out' },
      { name: batting.batters[1], runs: 0, balls: 0, fours: 0, sixes: 0, isOut: false, dismissal: 'not out' },
    ],
    striker: batting.batters[0],
    nonStriker: batting.batters[1],
    nextBatter: 2,
    bowlers: new Map(),
    fallOfWickets: [],
    overRuns: new Map(),
    overWickets: new Map(),
    currentOverBalls: [],
    currentOverNumber: 1,
  };
}

function freshMatch(): MatchInfo {
  return {
    id: MATCH_ID,
    title: 'India vs Australia',
    series: 'Krikbuzz Demo Series',
    venue: 'Eden Gardens, Kolkata',
    format: 'T20',
    oversPerInnings: OVERS_PER_INNINGS,
    status: 'live',
    teamA: 'India',
    teamAShort: 'IND',
    teamB: 'Australia',
    teamBShort: 'AUS',
    tossWinner: 'India',
    tossDecision: 'bat',
    currentInnings: 1,
    lastSeq: 0,
    loopCount: 1,
    target: null,
    resultText: null,
    simulatorRunning: false,
    activeViewers: 1284,
  };
}

function seedLeaderboard(): LeaderboardEntry[] {
  return [
    { rank: 1, userId: 'fan-1', name: 'BoundaryHunter', points: 30, exact: 2, adjacent: 3, settledCount: 5, totalPredictions: 6 },
    { rank: 2, userId: 'fan-2', name: 'CoverDrive', points: 23, exact: 2, adjacent: 1, settledCount: 4, totalPredictions: 5 },
    { rank: 3, userId: 'fan-3', name: 'SpinWizard', points: 13, exact: 1, adjacent: 1, settledCount: 3, totalPredictions: 4 },
    { rank: 4, userId: 'fan-4', name: 'CricketAddict', points: 6, exact: 0, adjacent: 2, settledCount: 2, totalPredictions: 3 },
  ];
}

function resetState(): void {
  sequence = 0;
  target = null;
  resultText = null;
  innings = createInnings(1);
  balls = [];
  completedInnings = [];
  summaries = [];
  predictions = [];
  leaderboard = seedLeaderboard();
  chatMessages = [
    { id: 'chat-1', userId: 'fan-1', userName: 'BoundaryHunter', userRole: 'fan', text: 'What a start! Settling in nicely.', createdAt: new Date().toISOString() },
    { id: 'chat-2', userId: 'fan-2', userName: 'CoverDrive', userRole: 'fan', text: 'That cover drive was pure class.', createdAt: new Date().toISOString() },
  ];
  currentMatch = freshMatch();
  SEEDED_OUTCOMES.forEach((outcome) => deliver(outcome, false));
}

function currentBatter(name: string): BatterStats {
  let batter = innings.batters.find((item) => item.name === name);
  if (!batter) {
    const roster = TEAMS[(innings.innings - 1) % 2].batters;
    const nextName = roster[innings.nextBatter] || `Batter ${innings.nextBatter + 1}`;
    batter = { name: nextName, runs: 0, balls: 0, fours: 0, sixes: 0, isOut: false, dismissal: 'not out' };
    innings.nextBatter += 1;
    innings.batters.push(batter);
  }
  return batter;
}

function currentBowler(): BowlerStats {
  const lineup = BOWLING_LINEUPS[(innings.innings - 1) % BOWLING_LINEUPS.length];
  const index = Math.floor(innings.legalBalls / 6) % lineup.length;
  const name = lineup[index];
  let bowler = innings.bowlers.get(name);
  if (!bowler) {
    bowler = { name, legalBalls: 0, runs: 0, wickets: 0, wides: 0, noBalls: 0 };
    innings.bowlers.set(name, bowler);
  }
  return bowler;
}

function bucketFor(runs: number): PredictionBucket {
  return runs <= 5 ? '0-5' : runs <= 10 ? '6-10' : '11+';
}

function rankLeaderboard(): void {
  leaderboard = leaderboard
    .map((entry) => ({ ...entry }))
    .sort((a, b) => b.points - a.points || b.exact - a.exact || a.name.localeCompare(b.name))
    .map((entry, index) => ({ ...entry, rank: index + 1 }));
}

function settlePredictions(over: number, actualRuns: number): void {
  const actualBucket = bucketFor(actualRuns);
  predictions = predictions.map((pick) => {
    if (pick.innings !== innings.innings || pick.over !== over || pick.settled) return pick;
    const points = pick.bucket === actualBucket ? 10 : (
      Math.abs(['0-5', '6-10', '11+'].indexOf(pick.bucket) - ['0-5', '6-10', '11+'].indexOf(actualBucket)) === 1 ? 3 : 0
    );
    const entry = leaderboard.find((item) => item.userId === pick.id.split(':')[0]);
    if (entry) {
      entry.points += points;
      entry.settledCount += 1;
      if (points === 10) entry.exact += 1;
      else if (points === 3) entry.adjacent += 1;
    }
    return { ...pick, actualRuns, actualBucket, points, settled: true };
  });
  rankLeaderboard();
}

function buildLive(): LiveScoreSnapshot {
  const legalBalls = innings.legalBalls;
  const overs = `${Math.floor(legalBalls / 6)}.${legalBalls % 6}`;
  const runRate = legalBalls ? (innings.runs * 6) / legalBalls : 0;
  const requiredRuns = target === null ? null : Math.max(0, target - innings.runs);
  const ballsRemaining = Math.max(0, OVERS_PER_INNINGS * 6 - legalBalls);
  const requiredRunRate = target === null || ballsRemaining === 0 ? null : (requiredRuns! * 6) / ballsRemaining;
  const baseWin = Math.max(25, Math.min(75, Math.round(50 + (innings.runs - legalBalls * 1.25) / 8 - innings.wickets * 2)));
  const teamABatting = innings.battingTeam === currentMatch.teamA;
  const teamAProb = target === null
    ? (teamABatting ? baseWin : 100 - baseWin)
    : (teamABatting ? baseWin : 100 - baseWin);

  const striker = innings.batters.find((item) => item.name === innings.striker);
  const nonStriker = innings.batters.find((item) => item.name === innings.nonStriker);
  const bowler = Array.from(innings.bowlers.values()).slice(-1)[0] || null;
  const bowlerOvers = bowler ? `${Math.floor(bowler.legalBalls / 6)}.${bowler.legalBalls % 6}` : '0.0';

  return {
    innings: innings.innings,
    battingTeam: innings.battingTeam,
    bowlingTeam: innings.bowlingTeam,
    runs: innings.runs,
    wickets: innings.wickets,
    legalBalls,
    overs,
    runRate,
    target,
    requiredRuns,
    requiredRunRate,
    ballsRemaining,
    striker: striker ? { name: striker.name, runs: striker.runs, balls: striker.balls, fours: striker.fours, sixes: striker.sixes } : null,
    nonStriker: nonStriker ? { name: nonStriker.name, runs: nonStriker.runs, balls: nonStriker.balls, fours: nonStriker.fours, sixes: nonStriker.sixes } : null,
    bowler: bowler ? {
      name: bowler.name,
      overs: bowlerOvers,
      runs: bowler.runs,
      wickets: bowler.wickets,
      economy: bowler.legalBalls ? (bowler.runs * 6) / bowler.legalBalls : bowler.runs,
    } : null,
    currentOverBalls: [...innings.currentOverBalls],
    currentOverNumber: innings.currentOverNumber,
    nextPredictableOver: Math.floor(legalBalls / 6) + 1,
    inningsComplete: legalBalls >= OVERS_PER_INNINGS * 6 || innings.wickets >= 10,
    matchComplete: currentMatch.status === 'completed',
    resultText,
    winProbability: {
      teamA: currentMatch.teamA,
      teamAShort: currentMatch.teamAShort,
      teamAProb,
      teamB: currentMatch.teamB,
      teamBShort: currentMatch.teamBShort,
      teamBProb: 100 - teamAProb,
      basis: 'Demo estimate',
    },
    lastSeq: sequence,
  };
}

function buildInningsScorecard(): InningsScorecard {
  const batters: BattingLine[] = innings.batters.map((batter) => ({
    ...batter,
    strikeRate: batter.balls ? (batter.runs * 100) / batter.balls : 0,
    isOnStrike: batter.name === innings.striker,
    isBatting: !batter.isOut && (batter.name === innings.striker || batter.name === innings.nonStriker),
  }));
  const bowlers: BowlingLine[] = Array.from(innings.bowlers.values()).map((bowler) => ({
    name: bowler.name,
    legalBalls: bowler.legalBalls,
    overs: `${Math.floor(bowler.legalBalls / 6)}.${bowler.legalBalls % 6}`,
    maidens: 0,
    runs: bowler.runs,
    wickets: bowler.wickets,
    economy: bowler.legalBalls ? (bowler.runs * 6) / bowler.legalBalls : bowler.runs,
    wides: bowler.wides,
    noBalls: bowler.noBalls,
  }));
  const oversBreakdown: InningsScorecard['oversBreakdown'] = [];
  for (let over = 1; over <= Math.ceil(innings.legalBalls / 6); over += 1) {
    const overBalls = balls.filter((ball) => ball.innings === innings.innings && ball.over === over);
    oversBreakdown.push({
      innings: innings.innings,
      over,
      runs: innings.overRuns.get(over) || 0,
      wickets: innings.overWickets.get(over) || 0,
      legalBalls: overBalls.filter((ball) => ball.isLegal).length,
      events: overBalls.map((ball) => ball.eventLabel),
      bowler: overBalls[0]?.bowler || '',
    });
  }
  return {
    innings: innings.innings,
    battingTeam: innings.battingTeam,
    bowlingTeam: innings.bowlingTeam,
    runs: innings.runs,
    wickets: innings.wickets,
    legalBalls: innings.legalBalls,
    overs: `${Math.floor(innings.legalBalls / 6)}.${innings.legalBalls % 6}`,
    runRate: innings.legalBalls ? (innings.runs * 6) / innings.legalBalls : 0,
    extras: { ...innings.extras },
    batting: batters,
    bowling: bowlers,
    fallOfWickets: [...innings.fallOfWickets],
    oversBreakdown,
  };
}

function buildScorecard(): FullScorecard {
  return {
    matchId: MATCH_ID,
    title: currentMatch.title,
    status: currentMatch.status,
    venue: currentMatch.venue,
    oversPerInnings: OVERS_PER_INNINGS,
    currentInnings: innings.innings,
    target,
    resultText,
    lastSeq: sequence,
    live: buildLive(),
    innings: [...completedInnings, buildInningsScorecard()],
    inningsSummaries: [...summaries],
  };
}

function finishInnings(): void {
  const card = buildInningsScorecard();
  completedInnings = [...completedInnings.filter((item) => item.innings !== card.innings), card];
  const summary: InningsSummary = {
    id: `summary-${card.innings}`,
    innings: card.innings,
    summary: `${card.battingTeam} finished on ${card.runs}/${card.wickets} from ${card.overs} overs.`,
    highlights: [
      `Run rate: ${card.runRate.toFixed(2)} per over`,
      `Top scorer: ${[...card.batting].sort((a, b) => b.runs - a.runs)[0]?.name || 'No batter'} (${[...card.batting].sort((a, b) => b.runs - a.runs)[0]?.runs || 0} runs)`,
    ],
    provider: 'demo',
  };
  summaries = [...summaries.filter((item) => item.innings !== summary.innings), summary];
  listeners.forEach((listener) => listener({ type: 'innings_summary', summary }));

  if (innings.innings === 1) {
    target = innings.runs + 1;
    innings = createInnings(2);
    currentMatch = { ...currentMatch, currentInnings: 2, target };
    return;
  }

  const winner = innings.runs >= (target || Number.MAX_SAFE_INTEGER)
    ? innings.battingTeam
    : innings.bowlingTeam;
  resultText = `${winner} win the demo match`;
  currentMatch = { ...currentMatch, status: 'completed', resultText, simulatorRunning: false };
  stopDemoSimulation();
}

function deliver(requested: number | 'W', notify = true): BallRecord {
  if (currentMatch.status === 'completed') {
    currentMatch = freshMatch();
    innings = createInnings(1);
    balls = [];
    completedInnings = [];
    summaries = [];
    predictions = [];
    target = null;
    resultText = null;
    sequence = 0;
  }

  const over = Math.floor(innings.legalBalls / 6) + 1;
  if (over !== innings.currentOverNumber) {
    innings.currentOverNumber = over;
    innings.currentOverBalls = [];
  }
  const bowler = currentBowler();
  const batter = currentBatter(innings.striker);
  const isWide = typeof requested === 'number' && Math.random() < 0.035;
  const isWicket = requested === 'W';
  const runsBat = typeof requested === 'number' && !isWide ? requested : 0;
  const runsExtra = isWide ? 1 : 0;
  const totalRuns = runsBat + runsExtra;
  const isLegal = !isWide;

  sequence += 1;
  if (isLegal) {
    innings.legalBalls += 1;
    batter.balls += 1;
    bowler.legalBalls += 1;
  } else {
    innings.extras.wides += 1;
    innings.extras.total += 1;
    bowler.wides += 1;
  }
  batter.runs += runsBat;
  if (runsBat === 4) batter.fours += 1;
  if (runsBat === 6) batter.sixes += 1;
  innings.runs += totalRuns;
  bowler.runs += totalRuns;
  innings.overRuns.set(over, (innings.overRuns.get(over) || 0) + totalRuns);

  if (isWicket) {
    innings.wickets += 1;
    bowler.wickets += 1;
    innings.overWickets.set(over, (innings.overWickets.get(over) || 0) + 1);
    batter.isOut = true;
    batter.dismissal = `b ${bowler.name}`;
    innings.fallOfWickets.push({
      wicketNumber: innings.wickets,
      score: innings.runs,
      overs: `${Math.floor(innings.legalBalls / 6)}.${innings.legalBalls % 6}`,
      batsman: batter.name,
      dismissal: `b ${bowler.name}`,
    });
    innings.striker = '';
    if (innings.wickets < 10) innings.striker = currentBatter('').name;
  } else if (totalRuns % 2 === 1) {
    [innings.striker, innings.nonStriker] = [innings.nonStriker, innings.striker];
  }

  const label = isWicket ? 'W' : isWide ? 'Wd' : String(runsBat);
  innings.currentOverBalls.push(label);
  const ball: BallRecord = {
    id: `ball-${sequence}`,
    matchId: MATCH_ID,
    seq: sequence,
    innings: innings.innings,
    over,
    ballInOver: (innings.legalBalls - (isLegal ? 1 : 0)) % 6 + 1,
    isLegal,
    batsman: batter.name,
    nonStriker: innings.nonStriker,
    bowler: bowler.name,
    battingTeam: innings.battingTeam,
    bowlingTeam: innings.bowlingTeam,
    runsBat,
    runsExtra,
    totalRuns,
    extraType: isWide ? 'wide' : 'none',
    isWicket,
    wicketType: isWicket ? 'bowled' : null,
    dismissed: isWicket ? batter.name : null,
    isBoundary: runsBat === 4 || runsBat === 6,
    scoreAfter: innings.runs,
    wicketsAfter: innings.wickets,
    legalBalls: innings.legalBalls,
    commentary: isWicket
      ? `${batter.name} is bowled by ${bowler.name}!`
      : isWide
        ? `${bowler.name} strays down the leg side. Wide called.`
        : runsBat === 6
          ? `${batter.name} launches ${bowler.name} over the rope for six!`
          : runsBat === 4
            ? `${batter.name} finds the gap and races away for four.`
            : runsBat === 0
              ? `${bowler.name} beats the bat. Dot ball.`
              : `${batter.name} takes ${runsBat} run${runsBat === 1 ? '' : 's'} from ${bowler.name}.`,
    commentaryBy: 'demo',
    eventLabel: label,
    createdAt: new Date().toISOString(),
  };
  balls = [...balls, ball];
  currentMatch = {
    ...currentMatch,
    currentInnings: innings.innings,
    lastSeq: sequence,
    target,
    resultText,
    status: 'live',
  };

  if (isLegal && innings.legalBalls % 6 === 0) {
    settlePredictions(over, innings.overRuns.get(over) || 0);
    [innings.striker, innings.nonStriker] = [innings.nonStriker, innings.striker];
  }

  if (innings.legalBalls >= OVERS_PER_INNINGS * 6 || innings.wickets >= 10) {
    finishInnings();
    if (currentMatch.status === 'completed') {
      currentMatch = { ...currentMatch, lastSeq: sequence, target, resultText };
    }
  }

  const live = buildLive();
  if (notify) {
    listeners.forEach((listener) => listener({ type: 'ball', ball, score: live }));
    if (isLegal && innings.legalBalls % 6 === 0) {
      listeners.forEach((listener) => listener({ type: 'leaderboard', leaderboard: [...leaderboard] }));
    }
  }
  return ball;
}

function ensureSimulator(): void {
  if (timer !== null || currentMatch.status === 'completed') return;
  currentMatch = { ...currentMatch, simulatorRunning: true };
  timer = window.setInterval(() => {
    const outcomes: Array<number | 'W'> = [0, 1, 1, 1, 2, 0, 4, 0, 1, 2, 4, 6, 'W'];
    const outcome = outcomes[Math.floor(Math.random() * outcomes.length)];
    deliver(outcome);
  }, 4000);
}

function stopDemoSimulation(): void {
  if (timer !== null) {
    window.clearInterval(timer);
    timer = null;
  }
  currentMatch = { ...currentMatch, simulatorRunning: false };
}

function getStoredUser(): PublicUser | null {
  if (sessionUser) return sessionUser;
  try {
    const value = localStorage.getItem(USER_STORAGE_KEY);
    return value ? (JSON.parse(value) as PublicUser) : null;
  } catch {
    return null;
  }
}

function saveUser(user: PublicUser | null): void {
  sessionUser = user;
  try {
    if (user) localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(user));
    else localStorage.removeItem(USER_STORAGE_KEY);
  } catch {
    // Sign-in remains available for this browser session if storage is disabled.
  }
}

function getUserPredictions(userId: string): PredictionRecord[] {
  return predictions.filter((prediction) => prediction.id.startsWith(`${userId}:`)).map((prediction) => ({ ...prediction }));
}

function getLeaderboard(): LeaderboardEntry[] {
  return leaderboard.map((entry) => ({ ...entry }));
}

function registerUser(user: PublicUser): void {
  if (!leaderboard.some((entry) => entry.userId === user.id)) {
    leaderboard = [...leaderboard, {
      rank: leaderboard.length + 1,
      userId: user.id,
      name: user.name,
      points: 0,
      exact: 0,
      adjacent: 0,
      settledCount: 0,
      totalPredictions: 0,
    }];
    rankLeaderboard();
  }
}

resetState();

export const demoStore = {
  subscribe(listener: (event: DemoEvent) => void): () => void {
    listeners.add(listener);
    ensureSimulator();
    return () => listeners.delete(listener);
  },

  getMatches(): MatchInfo[] {
    ensureSimulator();
    return [{ ...currentMatch, live: buildLive() }];
  },

  getMatch(id: string) {
    ensureSimulator();
    if (id !== MATCH_ID) throw new Error('Demo match not found.');
    return { match: { ...currentMatch, live: buildLive() }, live: buildLive(), inningsSummaries: [...summaries] };
  },

  getBalls(id: string, since = 0) {
    if (id !== MATCH_ID) throw new Error('Demo match not found.');
    return { balls: balls.filter((ball) => ball.seq > since).map((ball) => ({ ...ball })), lastSeq: sequence };
  },

  getScorecard(id: string): FullScorecard {
    if (id !== MATCH_ID) throw new Error('Demo match not found.');
    return buildScorecard();
  },

  getLeaderboard,

  getPredictions(userId: string) {
    return getUserPredictions(userId);
  },

  submitPrediction(user: PublicUser | null, id: string, payload: { innings: number; over: number; bucket: PredictionBucket }): PredictionRecord {
    if (id !== MATCH_ID) throw new Error('Demo match not found.');
    if (!user) throw new Error('Log in to submit a prediction.');
    if (predictions.some((pick) => pick.id.startsWith(`${user.id}:`) && pick.innings === payload.innings && pick.over === payload.over)) {
      throw new Error('You already predicted this over.');
    }
    const prediction: PredictionRecord = {
      id: `${user.id}:${payload.innings}:${payload.over}`,
      innings: payload.innings,
      over: payload.over,
      bucket: payload.bucket,
      actualRuns: null,
      actualBucket: null,
      points: null,
      settled: false,
    };
    predictions = [...predictions, prediction];
    const entry = leaderboard.find((item) => item.userId === user.id);
    if (entry) entry.totalPredictions += 1;
    return { ...prediction };
  },

  getChat(id: string): ChatMessage[] {
    if (id !== MATCH_ID) throw new Error('Demo match not found.');
    return chatMessages.map((message) => ({ ...message }));
  },

  sendChat(user: PublicUser | null, id: string, text: string): ChatMessage {
    if (id !== MATCH_ID) throw new Error('Demo match not found.');
    if (!user) throw new Error('Log in to join the demo chat.');
    const message: ChatMessage = {
      id: `chat-${Date.now()}`,
      userId: user.id,
      userName: user.name,
      userRole: user.role,
      text: text.trim(),
      createdAt: new Date().toISOString(),
    };
    chatMessages = [...chatMessages.slice(-39), message];
    listeners.forEach((listener) => listener({ type: 'chat', message }));
    return { ...message };
  },

  askMatch(id: string, question: string): AskResponse {
    if (id !== MATCH_ID) throw new Error('Demo match not found.');
    const q = question.toLowerCase();
    const topScorer = [...innings.batters].sort((a, b) => b.runs - a.runs)[0];
    let answer: string;
    if (q.includes('top scorer') || q.includes('most runs') || q.includes('highest score')) {
      answer = `${topScorer?.name || 'No batter'} is the top scorer with ${topScorer?.runs || 0} runs.`;
    } else if (q.includes('wicket') || q.includes('bowler')) {
      const topBowler = [...innings.bowlers.values()].sort((a, b) => b.wickets - a.wickets)[0];
      answer = topBowler
        ? `${topBowler.name} has the most wickets in this innings with ${topBowler.wickets}.`
        : 'No wickets have fallen in this innings yet.';
    } else if (q.includes('extra')) {
      answer = `There have been ${innings.extras.total} extras so far.`;
    } else if (q.includes('run rate') || q.includes('current rate')) {
      answer = `The current run rate is ${buildLive().runRate.toFixed(2)} runs per over.`;
    } else {
      answer = `${innings.battingTeam} are ${innings.runs}/${innings.wickets} after ${buildLive().overs} overs. This is a local demo answer based on the displayed score.`;
    }
    return { answer, grounded: true, refused: false, provider: 'demo' };
  },

  login(email: string): { token: string; user: PublicUser } {
    const normalizedEmail = email.trim().toLowerCase();
    const isAdmin = normalizedEmail === 'admin@krikbuzz.live';
    const user: PublicUser = {
      id: normalizedEmail,
      email: normalizedEmail,
      name: isAdmin ? 'Demo Admin' : normalizedEmail.split('@')[0] || 'Demo Fan',
      role: isAdmin ? 'admin' : 'fan',
    };
    saveUser(user);
    registerUser(user);
    return { token: `demo:${encodeURIComponent(user.id)}`, user };
  },

  signup(name: string, email: string): { token: string; user: PublicUser } {
    const user: PublicUser = {
      id: email.trim().toLowerCase(),
      email: email.trim().toLowerCase(),
      name: name.trim(),
      role: 'fan',
    };
    saveUser(user);
    registerUser(user);
    return { token: `demo:${encodeURIComponent(user.id)}`, user };
  },

  me(): PublicUser | null {
    return getStoredUser();
  },

  logout(): void {
    saveUser(null);
  },

  health() {
    return { status: 'ok', store: 'browser demo', pubsub: 'local', geminiConfigured: false, wsClients: 0 };
  },

  simulate(action: 'step' | 'start' | 'stop' | 'reset', count = 1) {
    if (action === 'reset') {
      resetState();
      ensureSimulator();
      listeners.forEach((listener) => listener({ type: 'match_reset', match: { ...currentMatch } }));
      return { status: 'reset', match: { ...currentMatch }, live: buildLive() };
    }
    if (action === 'start') {
      if (currentMatch.status === 'completed') {
        resetState();
        listeners.forEach((listener) => listener({ type: 'match_reset', match: { ...currentMatch } }));
      }
      ensureSimulator();
      return { status: 'running', match: { ...currentMatch }, live: buildLive() };
    }
    if (action === 'stop') {
      stopDemoSimulation();
      return { status: 'stopped', match: { ...currentMatch }, live: buildLive() };
    }
    const safeCount = Math.max(1, Math.min(120, Math.floor(count)));
    for (let index = 0; index < safeCount; index += 1) {
      const outcomes: Array<number | 'W'> = [0, 1, 1, 2, 4, 0, 1, 6, 'W'];
      deliver(outcomes[Math.floor(Math.random() * outcomes.length)]);
    }
    return { status: 'stepped', count: safeCount, match: { ...currentMatch }, live: buildLive() };
  },

  startSimulation(): void {
    ensureSimulator();
  },

  getLeaderboardForEvents: getLeaderboard,
};
