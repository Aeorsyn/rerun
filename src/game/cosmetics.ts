export interface LifetimeStats {
  totalKills: number;
  bestScore: number;
  bestGunLevel: number;
  bestSector: number;
  runsPlayed: number;
}

export type TrailId = 'cyan' | 'solar' | 'emerald' | 'prism' | 'crimson' | 'void';
export type KillFxId = 'sparks' | 'rings' | 'starburst' | 'shatter';
export type HaloId = 'none' | 'crown' | 'glyphs';

export interface CosmeticItem<T extends string> {
  id: T;
  name: string;
  desc: string;
  previewColor: string;
  unlockLabel: string;
  isUnlocked: (stats: LifetimeStats) => boolean;
}

export interface LoadoutSelection {
  trail: TrailId;
  killFx: KillFxId;
  halo: HaloId;
}

const STATS_KEY = 'rerun_lifetime_stats_v1';
const LOADOUT_KEY = 'rerun_loadout_v1';

export const TRAILS: CosmeticItem<TrailId>[] = [
  {
    id: 'cyan',
    name: 'CYBER CYAN',
    desc: 'Crisp vector cyan thruster plume',
    previewColor: '#38bdf8',
    unlockLabel: 'DEFAULT',
    isUnlocked: () => true,
  },
  {
    id: 'solar',
    name: 'SOLAR FLARE',
    desc: 'Superheated amber-orange plasma wake',
    previewColor: '#f97316',
    unlockLabel: 'DEFAULT',
    isUnlocked: () => true,
  },
  {
    id: 'emerald',
    name: 'EMERALD PHANTOM',
    desc: 'Ghostly neon emerald afterimages',
    previewColor: '#10b981',
    unlockLabel: '40 TOTAL KILLS',
    isUnlocked: (s) => s.totalKills >= 40,
  },
  {
    id: 'prism',
    name: 'HYPER PRISM',
    desc: 'Spectrum-shifting rainbow vector ribbon',
    previewColor: '#ec4899',
    unlockLabel: 'REACH GUN LV.6',
    isUnlocked: (s) => s.bestGunLevel >= 6,
  },
  {
    id: 'crimson',
    name: 'CRIMSON OVERLORD',
    desc: 'Crackling red-white voltage sparks',
    previewColor: '#f43f5e',
    unlockLabel: 'REACH SECTOR 3',
    isUnlocked: (s) => s.bestSector >= 3,
  },
  {
    id: 'void',
    name: 'VOID NOVA',
    desc: 'White-gold starlight & singularity dust',
    previewColor: '#facc15',
    unlockLabel: 'SCORE 15,000+',
    isUnlocked: (s) => s.bestScore >= 15000,
  },
];

export const KILL_FX: CosmeticItem<KillFxId>[] = [
  {
    id: 'sparks',
    name: 'VECTOR SPARKS',
    desc: 'Classic sharp neon shatter needles',
    previewColor: '#38bdf8',
    unlockLabel: 'DEFAULT',
    isUnlocked: () => true,
  },
  {
    id: 'rings',
    name: 'PLASMA RINGS',
    desc: 'Dual expanding neon rings on every kill',
    previewColor: '#22c55e',
    unlockLabel: '25 TOTAL KILLS',
    isUnlocked: (s) => s.totalKills >= 25,
  },
  {
    id: 'starburst',
    name: 'STARBURST NOVA',
    desc: '8-point chromatic starburst flashes',
    previewColor: '#facc15',
    unlockLabel: 'REACH GUN LV.8',
    isUnlocked: (s) => s.bestGunLevel >= 8,
  },
  {
    id: 'shatter',
    name: 'DIGITAL SHATTER',
    desc: 'High-energy geometric matrix shards',
    previewColor: '#ec4899',
    unlockLabel: 'SCORE 20,000+',
    isUnlocked: (s) => s.bestScore >= 20000,
  },
];

export const HALOS: CosmeticItem<HaloId>[] = [
  {
    id: 'none',
    name: 'TACTICAL VISOR',
    desc: 'Clean silhouette with glowing visor',
    previewColor: '#94a3b8',
    unlockLabel: 'DEFAULT',
    isUnlocked: () => true,
  },
  {
    id: 'crown',
    name: 'APEX HALO',
    desc: 'Rotating holographic hex-crown aura',
    previewColor: '#38bdf8',
    unlockLabel: '80 TOTAL KILLS',
    isUnlocked: (s) => s.totalKills >= 80,
  },
  {
    id: 'glyphs',
    name: 'ORBITAL GLYPHS',
    desc: 'Dual counter-rotating energy rings',
    previewColor: '#f97316',
    unlockLabel: 'REACH SECTOR 4',
    isUnlocked: (s) => s.bestSector >= 4,
  },
];

export function loadLifetimeStats(): LifetimeStats {
  const fallback: LifetimeStats = {
    totalKills: 0,
    bestScore: 0,
    bestGunLevel: 1,
    bestSector: 1,
    runsPlayed: 0,
  };
  try {
    const raw = localStorage.getItem(STATS_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<LifetimeStats>;
    return {
      totalKills: Number(parsed.totalKills) || 0,
      bestScore: Number(parsed.bestScore) || 0,
      bestGunLevel: Math.max(1, Number(parsed.bestGunLevel) || 1),
      bestSector: Math.max(1, Number(parsed.bestSector) || 1),
      runsPlayed: Number(parsed.runsPlayed) || 0,
    };
  } catch {
    return fallback;
  }
}

export function recordRunStats(run: {
  kills: number;
  score: number;
  gunLevel: number;
  sector: number;
}): { stats: LifetimeStats; newlyUnlocked: string[] } {
  const before = loadLifetimeStats();
  const after: LifetimeStats = {
    totalKills: before.totalKills + run.kills,
    bestScore: Math.max(before.bestScore, run.score),
    bestGunLevel: Math.max(before.bestGunLevel, run.gunLevel),
    bestSector: Math.max(before.bestSector, run.sector),
    runsPlayed: before.runsPlayed + 1,
  };

  const newlyUnlocked: string[] = [];
  for (const item of [...TRAILS, ...KILL_FX, ...HALOS]) {
    if (!item.isUnlocked(before) && item.isUnlocked(after)) {
      newlyUnlocked.push(item.name);
    }
  }

  try {
    localStorage.setItem(STATS_KEY, JSON.stringify(after));
  } catch {
    // Ignore storage errors
  }

  return { stats: after, newlyUnlocked };
}

export function loadLoadout(): LoadoutSelection {
  const fallback: LoadoutSelection = { trail: 'cyan', killFx: 'sparks', halo: 'none' };
  try {
    const raw = localStorage.getItem(LOADOUT_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<LoadoutSelection>;
    return {
      trail: TRAILS.some((t) => t.id === parsed.trail) ? (parsed.trail as TrailId) : 'cyan',
      killFx: KILL_FX.some((k) => k.id === parsed.killFx) ? (parsed.killFx as KillFxId) : 'sparks',
      halo: HALOS.some((h) => h.id === parsed.halo) ? (parsed.halo as HaloId) : 'none',
    };
  } catch {
    return fallback;
  }
}

export function saveLoadout(loadout: LoadoutSelection): void {
  try {
    localStorage.setItem(LOADOUT_KEY, JSON.stringify(loadout));
  } catch {
    // Ignore storage errors
  }
}
