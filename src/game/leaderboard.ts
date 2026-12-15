export interface LeaderboardEntry {
  id: string;
  callsign: string;
  score: number;
  sector: number;
  gunLevel: number;
  mode: 'SOLO' | 'CO-OP';
  survivalTime: number;
  isLocal?: boolean;
  createdAt: number;
}

const LOCAL_BOARD_KEY = 'rerun_leaderboard_v1';
const CALLSIGN_KEY = 'rerun_callsign_v1';
// Optional online KV/REST leaderboard endpoint (falls back gracefully when offline)
const REMOTE_ENDPOINT = 'https://kvdb.io/A9r3nRerunGlobalBoard/scores_v1';

const SEED_GLOBAL_CHAMPIONS: LeaderboardEntry[] = [
  { id: 'seed-1', callsign: 'VECT0R-9', score: 184500, sector: 11, gunLevel: 27, mode: 'SOLO', survivalTime: 326.4, createdAt: 1 },
  { id: 'seed-2', callsign: 'NOVA+KAI', score: 142800, sector: 9, gunLevel: 24, mode: 'CO-OP', survivalTime: 268.2, createdAt: 2 },
  { id: 'seed-3', callsign: 'AEORSYN', score: 98400, sector: 7, gunLevel: 19, mode: 'SOLO', survivalTime: 214.0, createdAt: 3 },
  { id: 'seed-4', callsign: 'ZERO-DAY', score: 64250, sector: 6, gunLevel: 16, mode: 'SOLO', survivalTime: 171.5, createdAt: 4 },
  { id: 'seed-5', callsign: 'PRISM-X', score: 38900, sector: 4, gunLevel: 12, mode: 'CO-OP', survivalTime: 124.8, createdAt: 5 },
  { id: 'seed-6', callsign: 'PULSE-77', score: 19500, sector: 3, gunLevel: 8, mode: 'SOLO', survivalTime: 86.3, createdAt: 6 },
];

export function loadCallsign(): string {
  try {
    return localStorage.getItem(CALLSIGN_KEY) || 'SURVIVOR';
  } catch {
    return 'SURVIVOR';
  }
}

export function saveCallsign(name: string): string {
  const clean = name
    .toUpperCase()
    .replace(/[^A-Z0-9\-_+ ]/g, '')
    .trim()
    .slice(0, 12) || 'SURVIVOR';
  try {
    localStorage.setItem(CALLSIGN_KEY, clean);
  } catch {
    // Ignore storage failures
  }
  return clean;
}

function loadLocalEntries(): LeaderboardEntry[] {
  try {
    const raw = localStorage.getItem(LOCAL_BOARD_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as LeaderboardEntry[]) : [];
  } catch {
    return [];
  }
}

function saveLocalEntries(entries: LeaderboardEntry[]): void {
  try {
    localStorage.setItem(LOCAL_BOARD_KEY, JSON.stringify(entries.slice(0, 30)));
  } catch {
    // Ignore storage failures
  }
}

function mergeAndSort(lists: LeaderboardEntry[][]): LeaderboardEntry[] {
  const byId = new Map<string, LeaderboardEntry>();
  for (const list of lists) {
    for (const item of list) {
      if (!item || typeof item.score !== 'number') continue;
      const existing = byId.get(item.id);
      if (!existing || item.isLocal) {
        byId.set(item.id, item);
      }
    }
  }
  return Array.from(byId.values())
    .sort((a, b) => b.score - a.score)
    .slice(0, 20);
}

export async function fetchLeaderboard(): Promise<{
  entries: LeaderboardEntry[];
  online: boolean;
}> {
  const local = loadLocalEntries();
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 2200);
    const res = await fetch(REMOTE_ENDPOINT, {
      method: 'GET',
      signal: ctrl.signal,
      headers: { Accept: 'application/json' },
    });
    clearTimeout(timer);
    if (res.ok) {
      const remote = (await res.json()) as LeaderboardEntry[];
      if (Array.isArray(remote)) {
        return {
          entries: mergeAndSort([SEED_GLOBAL_CHAMPIONS, remote, local]),
          online: true,
        };
      }
    }
  } catch {
    // Offline or CORS-blocked — gracefully merge local + global champions
  }
  return {
    entries: mergeAndSort([SEED_GLOBAL_CHAMPIONS, local]),
    online: false,
  };
}

export async function submitScore(entry: Omit<LeaderboardEntry, 'id' | 'createdAt' | 'isLocal'>): Promise<{
  entries: LeaderboardEntry[];
  online: boolean;
  rank: number;
}> {
  const callsign = saveCallsign(entry.callsign);
  const fullEntry: LeaderboardEntry = {
    ...entry,
    callsign,
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    createdAt: Date.now(),
    isLocal: true,
  };

  const local = loadLocalEntries();
  local.push(fullEntry);
  saveLocalEntries(local);

  let online = false;
  let remoteList: LeaderboardEntry[] = [];

  try {
    const current = await fetchLeaderboard();
    remoteList = current.entries;
    const mergedForRemote = mergeAndSort([remoteList, [fullEntry]]).map(({ isLocal: _l, ...rest }) => rest);
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 2400);
    const putRes = await fetch(REMOTE_ENDPOINT, {
      method: 'POST',
      signal: ctrl.signal,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(mergedForRemote),
    });
    clearTimeout(timer);
    online = putRes.ok;
  } catch {
    online = false;
  }

  const entries = mergeAndSort([SEED_GLOBAL_CHAMPIONS, remoteList, local]);
  const rank = entries.findIndex((e) => e.id === fullEntry.id) + 1;
  return { entries, online, rank: rank || entries.length + 1 };
}
