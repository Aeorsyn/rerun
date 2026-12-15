import type { GunTier, PerkDef, SurvivorMods } from './types';

export const BASE_TIER_COUNT = 25;

export function xpRequiredForLevel(level: number): number {
  const lv = Math.max(1, Math.floor(level));
  return Math.round(22 * Math.pow(lv, 1.38));
}

const BASE_TIERS: GunTier[] = [
  { level: 1, name: 'SIDEARM MK-I', barrels: 1, spreadRad: 0.0, fireRate: 5.8, damage: 18, bulletSpeed: 960, bulletSize: 4.5, pierce: 0, ricochet: 0, homingMissiles: 0, chainArcs: 0, rearGuard: false, sidePods: false, singularityPull: false, prismSplit: false, orbitalDrones: 0, accentHue: 195 },
  { level: 2, name: 'SIDEARM MK-II', barrels: 1, spreadRad: 0.0, fireRate: 7.4, damage: 21, bulletSpeed: 1020, bulletSize: 5, pierce: 0, ricochet: 0, homingMissiles: 0, chainArcs: 0, rearGuard: false, sidePods: false, singularityPull: false, prismSplit: false, orbitalDrones: 0, accentHue: 192 },
  { level: 3, name: 'TWIN PULSE', barrels: 2, spreadRad: 0.04, fireRate: 7.6, damage: 20, bulletSpeed: 1040, bulletSize: 4.8, pierce: 0, ricochet: 0, homingMissiles: 0, chainArcs: 0, rearGuard: false, sidePods: false, singularityPull: false, prismSplit: false, orbitalDrones: 0, accentHue: 186 },
  { level: 4, name: 'SPREAD CARBINE', barrels: 3, spreadRad: 0.19, fireRate: 7.5, damage: 20, bulletSpeed: 1040, bulletSize: 4.8, pierce: 0, ricochet: 0, homingMissiles: 0, chainArcs: 0, rearGuard: false, sidePods: false, singularityPull: false, prismSplit: false, orbitalDrones: 0, accentHue: 178 },
  { level: 5, name: 'HEAVY REPEATER', barrels: 3, spreadRad: 0.16, fireRate: 8.4, damage: 25, bulletSpeed: 1080, bulletSize: 5.5, pierce: 0, ricochet: 0, homingMissiles: 0, chainArcs: 0, rearGuard: false, sidePods: false, singularityPull: false, prismSplit: false, orbitalDrones: 0, accentHue: 165 },
  { level: 6, name: 'QUAD VOLLEY', barrels: 4, spreadRad: 0.22, fireRate: 8.6, damage: 24, bulletSpeed: 1100, bulletSize: 5.2, pierce: 0, ricochet: 0, homingMissiles: 0, chainArcs: 0, rearGuard: false, sidePods: false, singularityPull: false, prismSplit: false, orbitalDrones: 0, accentHue: 154 },
  { level: 7, name: 'PIERCING RAIL', barrels: 3, spreadRad: 0.14, fireRate: 8.8, damage: 30, bulletSpeed: 1240, bulletSize: 5.6, pierce: 2, ricochet: 0, homingMissiles: 0, chainArcs: 0, rearGuard: false, sidePods: false, singularityPull: false, prismSplit: false, orbitalDrones: 0, accentHue: 142 },
  { level: 8, name: 'RICOCHET SMGs', barrels: 4, spreadRad: 0.24, fireRate: 9.5, damage: 27, bulletSpeed: 1140, bulletSize: 5.2, pierce: 1, ricochet: 1, homingMissiles: 0, chainArcs: 0, rearGuard: false, sidePods: false, singularityPull: false, prismSplit: false, orbitalDrones: 0, accentHue: 125 },
  { level: 9, name: 'TWIN SIDE-PODS', barrels: 5, spreadRad: 0.26, fireRate: 9.8, damage: 28, bulletSpeed: 1160, bulletSize: 5.3, pierce: 1, ricochet: 1, homingMissiles: 0, chainArcs: 0, rearGuard: false, sidePods: true, singularityPull: false, prismSplit: false, orbitalDrones: 0, accentHue: 105 },
  { level: 10, name: 'PLASMA SCATTER', barrels: 5, spreadRad: 0.30, fireRate: 10.2, damage: 31, bulletSpeed: 1180, bulletSize: 5.6, pierce: 1, ricochet: 1, homingMissiles: 0, chainArcs: 0, rearGuard: true, sidePods: true, singularityPull: false, prismSplit: false, orbitalDrones: 0, accentHue: 88 },
  { level: 11, name: 'SWARM LAUNCHER', barrels: 5, spreadRad: 0.28, fireRate: 10.4, damage: 32, bulletSpeed: 1200, bulletSize: 5.6, pierce: 1, ricochet: 1, homingMissiles: 1, chainArcs: 0, rearGuard: true, sidePods: true, singularityPull: false, prismSplit: false, orbitalDrones: 0, accentHue: 64 },
  { level: 12, name: 'CHAIN ARC RIFLE', barrels: 5, spreadRad: 0.26, fireRate: 10.8, damage: 34, bulletSpeed: 1240, bulletSize: 5.8, pierce: 1, ricochet: 1, homingMissiles: 1, chainArcs: 2, rearGuard: true, sidePods: true, singularityPull: false, prismSplit: false, orbitalDrones: 0, accentHue: 48 },
  { level: 13, name: 'OVERCLOCK GATLING', barrels: 6, spreadRad: 0.32, fireRate: 12.2, damage: 33, bulletSpeed: 1260, bulletSize: 5.6, pierce: 1, ricochet: 1, homingMissiles: 1, chainArcs: 2, rearGuard: true, sidePods: true, singularityPull: false, prismSplit: false, orbitalDrones: 0, accentHue: 38 },
  { level: 14, name: 'VORTEX LANCE', barrels: 6, spreadRad: 0.28, fireRate: 12.4, damage: 38, bulletSpeed: 1320, bulletSize: 6.2, pierce: 3, ricochet: 1, homingMissiles: 1, chainArcs: 2, rearGuard: true, sidePods: true, singularityPull: false, prismSplit: false, orbitalDrones: 0, accentHue: 28 },
  { level: 15, name: 'ORBITAL SENTINEL', barrels: 6, spreadRad: 0.30, fireRate: 12.6, damage: 40, bulletSpeed: 1320, bulletSize: 6.2, pierce: 3, ricochet: 1, homingMissiles: 1, chainArcs: 2, rearGuard: true, sidePods: true, singularityPull: false, prismSplit: false, orbitalDrones: 1, accentHue: 18 },
  { level: 16, name: 'NOVA SHOTGUN', barrels: 7, spreadRad: 0.42, fireRate: 12.8, damage: 42, bulletSpeed: 1300, bulletSize: 6.2, pierce: 3, ricochet: 2, homingMissiles: 1, chainArcs: 2, rearGuard: true, sidePods: true, singularityPull: false, prismSplit: false, orbitalDrones: 1, accentHue: 10 },
  { level: 17, name: 'PRISM SPLITTER', barrels: 7, spreadRad: 0.38, fireRate: 13.2, damage: 45, bulletSpeed: 1340, bulletSize: 6.2, pierce: 3, ricochet: 2, homingMissiles: 2, chainArcs: 3, rearGuard: true, sidePods: true, singularityPull: false, prismSplit: true, orbitalDrones: 1, accentHue: 350 },
  { level: 18, name: 'TWIN SENTINELS', barrels: 7, spreadRad: 0.38, fireRate: 13.5, damage: 48, bulletSpeed: 1360, bulletSize: 6.4, pierce: 3, ricochet: 2, homingMissiles: 2, chainArcs: 3, rearGuard: true, sidePods: true, singularityPull: false, prismSplit: true, orbitalDrones: 2, accentHue: 338 },
  { level: 19, name: 'TESLA STORM', barrels: 8, spreadRad: 0.42, fireRate: 14.0, damage: 50, bulletSpeed: 1380, bulletSize: 6.4, pierce: 3, ricochet: 2, homingMissiles: 2, chainArcs: 4, rearGuard: true, sidePods: true, singularityPull: false, prismSplit: true, orbitalDrones: 2, accentHue: 205 },
  { level: 20, name: 'HYPER RAILCANNON', barrels: 8, spreadRad: 0.36, fireRate: 14.5, damage: 56, bulletSpeed: 1460, bulletSize: 6.8, pierce: 5, ricochet: 2, homingMissiles: 2, chainArcs: 4, rearGuard: true, sidePods: true, singularityPull: false, prismSplit: true, orbitalDrones: 2, accentHue: 190 },
  { level: 21, name: 'OMEGA SWARM', barrels: 8, spreadRad: 0.44, fireRate: 15.0, damage: 60, bulletSpeed: 1440, bulletSize: 6.8, pierce: 5, ricochet: 2, homingMissiles: 3, chainArcs: 4, rearGuard: true, sidePods: true, singularityPull: false, prismSplit: true, orbitalDrones: 2, accentHue: 170 },
  { level: 22, name: 'SINGULARITY CORE', barrels: 9, spreadRad: 0.46, fireRate: 15.4, damage: 64, bulletSpeed: 1460, bulletSize: 7.0, pierce: 5, ricochet: 2, homingMissiles: 3, chainArcs: 5, rearGuard: true, sidePods: true, singularityPull: true, prismSplit: true, orbitalDrones: 2, accentHue: 42 },
  { level: 23, name: 'TRI-SENTINEL MATRIX', barrels: 9, spreadRad: 0.48, fireRate: 16.0, damage: 68, bulletSpeed: 1480, bulletSize: 7.0, pierce: 5, ricochet: 3, homingMissiles: 3, chainArcs: 5, rearGuard: true, sidePods: true, singularityPull: true, prismSplit: true, orbitalDrones: 3, accentHue: 25 },
  { level: 24, name: 'PHOTON ANNIHILATOR', barrels: 10, spreadRad: 0.50, fireRate: 16.6, damage: 74, bulletSpeed: 1520, bulletSize: 7.2, pierce: 6, ricochet: 3, homingMissiles: 4, chainArcs: 6, rearGuard: true, sidePods: true, singularityPull: true, prismSplit: true, orbitalDrones: 3, accentHue: 12 },
  { level: 25, name: 'APEX SURVIVOR', barrels: 11, spreadRad: 0.54, fireRate: 17.5, damage: 82, bulletSpeed: 1560, bulletSize: 7.4, pierce: 7, ricochet: 3, homingMissiles: 4, chainArcs: 6, rearGuard: true, sidePods: true, singularityPull: true, prismSplit: true, orbitalDrones: 4, accentHue: 52 },
];

export function getGunTier(level: number): GunTier {
  const lv = Math.max(1, Math.floor(level));
  if (lv <= BASE_TIER_COUNT) {
    return BASE_TIERS[lv - 1];
  }
  const overdrive = lv - BASE_TIER_COUNT;
  const base = BASE_TIERS[BASE_TIER_COUNT - 1];
  return {
    ...base,
    level: lv,
    name: `APEX OVERDRIVE +${overdrive}`,
    barrels: Math.min(17, base.barrels + Math.floor(overdrive / 4)),
    spreadRad: Math.min(0.75, base.spreadRad + overdrive * 0.012),
    fireRate: base.fireRate * Math.min(2.4, 1 + overdrive * 0.05),
    damage: base.damage * (1 + overdrive * 0.14),
    pierce: Math.min(15, base.pierce + Math.floor(overdrive / 3)),
    ricochet: Math.min(7, base.ricochet + Math.floor(overdrive / 5)),
    homingMissiles: Math.min(10, base.homingMissiles + Math.floor(overdrive / 3)),
    chainArcs: Math.min(14, base.chainArcs + Math.floor(overdrive / 2)),
    orbitalDrones: Math.min(6, base.orbitalDrones + Math.floor(overdrive / 6)),
    accentHue: (52 + overdrive * 31) % 360,
  };
}

export function createDefaultMods(): SurvivorMods {
  return {
    moveSpeedMult: 1,
    fireRateMult: 1,
    damageMult: 1,
    magnetRadiusMult: 1,
    dashCooldownMult: 1,
    extraPierce: 0,
    critChance: 0.08,
    bombRadiusMult: 1,
    geomXpMult: 1,
  };
}

const PERK_POOL: PerkDef[] = [
  {
    id: 'kinetic_overbore',
    title: 'KINETIC OVERBORE',
    subtitle: '+18% Weapon Damage & +1 Pierce',
    accent: '#f97316',
    apply: (m) => {
      m.damageMult += 0.18;
      m.extraPierce += 1;
    },
  },
  {
    id: 'cyclic_accelerator',
    title: 'CYCLIC ACCELERATOR',
    subtitle: '+16% Fire Rate across all barrels',
    accent: '#38bdf8',
    apply: (m) => {
      m.fireRateMult += 0.16;
    },
  },
  {
    id: 'servo_thrusters',
    title: 'SERVO THRUSTERS',
    subtitle: '+15% Move Speed & -20% Dash Cooldown',
    accent: '#22c55e',
    apply: (m) => {
      m.moveSpeedMult += 0.15;
      m.dashCooldownMult *= 0.8;
    },
  },
  {
    id: 'geom_harvester',
    title: 'GEOM HARVESTER',
    subtitle: '+35% Magnet Radius & +20% Gun XP',
    accent: '#eab308',
    apply: (m) => {
      m.magnetRadiusMult += 0.35;
      m.geomXpMult += 0.2;
    },
  },
  {
    id: 'critical_optics',
    title: 'CRITICAL OPTICS',
    subtitle: '+14% Crit Chance (2.2x damage bursts)',
    accent: '#fb7185',
    apply: (m) => {
      m.critChance = Math.min(0.85, m.critChance + 0.14);
    },
  },
  {
    id: 'emp_capacitor',
    title: 'EMP CAPACITOR',
    subtitle: '+25% Smart Bomb Radius & +12% Damage',
    accent: '#06b6d4',
    apply: (m) => {
      m.bombRadiusMult += 0.25;
      m.damageMult += 0.12;
    },
  },
];

export function rollMilestonePerks(): PerkDef[] {
  const pool = [...PERK_POOL];
  const picks: PerkDef[] = [];
  for (let i = 0; i < 3 && pool.length > 0; i++) {
    const idx = Math.floor(Math.random() * pool.length);
    picks.push(pool.splice(idx, 1)[0]);
  }
  return picks;
}
