export interface Vec2 {
  x: number;
  y: number;
}

export type EnemyKind =
  | 'wanderer'
  | 'grunt'
  | 'weaver'
  | 'splitter'
  | 'miniSplitter'
  | 'snakeHead'
  | 'snakeBody'
  | 'gravityWell'
  | 'proton'
  | 'lancer'
  | 'dreadnought'
  | 'juggernaut'
  | 'stalker';

export type PowerupKind =
  | 'overclock'
  | 'shield'
  | 'bomb'
  | 'magnet'
  | 'drones';

export interface GunTier {
  level: number;
  name: string;
  barrels: number;
  spreadRad: number;
  fireRate: number; // shots per second
  damage: number;
  bulletSpeed: number;
  bulletSize: number;
  pierce: number;
  ricochet: number;
  homingMissiles: number; // launched every Nth shot
  chainArcs: number;
  rearGuard: boolean;
  sidePods: boolean;
  singularityPull: boolean;
  prismSplit: boolean;
  orbitalDrones: number;
  accentHue: number; // HSL hue for weapon plasma & muzzle glow
}

export interface PerkDef {
  id: string;
  title: string;
  subtitle: string;
  accent: string;
  apply: (mods: SurvivorMods) => void;
}

export interface SurvivorMods {
  moveSpeedMult: number;
  fireRateMult: number;
  damageMult: number;
  magnetRadiusMult: number;
  dashCooldownMult: number;
  extraPierce: number;
  critChance: number;
  bombRadiusMult: number;
  geomXpMult: number;
}

export interface Player {
  playerIndex: 1 | 2;
  x: number;
  y: number;
  vx: number;
  vy: number;
  aimAngle: number;
  radius: number;
  hp: number;
  maxHp: number;
  shield: number;
  maxShield: number;
  bombs: number;
  maxBombs: number;
  invulnTimer: number;
  dashTimer: number;
  dashCooldown: number;
  dashDirX: number;
  dashDirY: number;
  fireCooldown: number;
  shotCounter: number;
  recoil: number;
  muzzleFlash: number;
  stridePhase: number;
  gunLevel: number;
  xp: number;
  xpToNext: number;
  overclockTimer: number;
  bonusDroneTimer: number;
  magnetSurgeTimer: number;
  alive: boolean;
  downed: boolean;
  reviveProgress: number;
  cape?: Vec2[];
  bankAngle?: number;
}

export interface Bullet {
  x: number;
  y: number;
  prevX: number;
  prevY: number;
  vx: number;
  vy: number;
  angle: number;
  damage: number;
  radius: number;
  life: number;
  maxLife: number;
  pierceLeft: number;
  ricochetLeft: number;
  homing: boolean;
  chainArcs: number;
  singularity: boolean;
  prismSplit: boolean;
  isCrit: boolean;
  hue: number;
  hitIds: Set<number>;
  fromEnemy?: boolean;
  grazed?: boolean;
  trail?: Vec2[];
}

export interface Enemy {
  id: number;
  kind: EnemyKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  radius: number;
  hp: number;
  maxHp: number;
  speed: number;
  scoreValue: number;
  geomCount: number;
  color: string;
  glow: string;
  spawnTimer: number; // telegraphing spawn portal before active
  hitFlash: number;
  age: number;
  // Special state fields
  stateTimer: number;
  chargeDirX: number;
  chargeDirY: number;
  charging: boolean;
  absorbedCount: number;
  gravInfluence?: number;
  gravAngle?: number;
  grazeCooldown?: number;
  isHvt?: boolean;
  parentId?: number;
  trail?: Vec2[];
}

export interface Geom {
  x: number;
  y: number;
  vx: number;
  vy: number;
  value: number;
  xpValue: number;
  life: number;
  angle: number;
  magnetized: boolean;
  hue: number;
}

export interface PowerupDrop {
  x: number;
  y: number;
  kind: PowerupKind;
  life: number;
  pulse: number;
}

export interface ShellCasing {
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  vAngle: number;
  life: number;
  maxLife: number;
  hue: number;
}

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  life: number;
  maxLife: number;
  color: string;
  drag: number;
  spark: boolean;
}

export interface Shockwave {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  life: number;
  maxLife: number;
  color: string;
  lineWidth: number;
  chromatic?: boolean;
}

export interface ArcBolt {
  points: Vec2[];
  life: number;
  maxLife: number;
  color: string;
}

export interface FloatingText {
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  size: number;
  life: number;
  maxLife: number;
}

export type GamePhase = 'title' | 'playing' | 'paused' | 'gameover';

export interface RunSummary {
  mode: 'SOLO' | 'CO-OP';
  score: number;
  bestScore: number;
  isNewBest: boolean;
  gunLevel: number;
  gunName: string;
  sector: number;
  kills: number;
  maxMultiplier: number;
  survivalTime: number;
  newlyUnlocked: string[];
}

export interface HudSnapshot {
  phase: GamePhase;
  coopMode: boolean;
  score: number;
  bestScore: number;
  multiplier: number;
  multiplierProgress: number;
  sector: number;
  threatLabel: string;
  survivalTime: number;
  kills: number;
  gunLevel: number;
  gunName: string;
  xpRatio: number;
  hp: number;
  maxHp: number;
  shield: number;
  maxShield: number;
  bombs: number;
  maxBombs: number;
  p2Hp: number;
  p2MaxHp: number;
  p2Shield: number;
  p2GunLevel: number;
  p2Downed: boolean;
  dashReadyRatio: number;
  overclockRatio: number;
  dronesRatio: number;
  magnetRatio: number;
  feverRatio: number;
  feverActive: boolean;
  arcadeMode: 'endless' | 'conquest' | 'hunter' | 'overdrive';
  skinName: string;
  objectiveText: string;
  objectiveAccent: string;
  blitzTimer: number | null;
  autoFire: boolean;
  autoAim: boolean;
  muted: boolean;
  musicEnabled: boolean;
  trackLabel: string;
  musicSection: string;
  controllerKind: 'none' | 'ps5' | 'xbox' | 'generic';
  pendingPerks: PerkDef[] | null;
  perkTimeRatio: number;
  levelUpBanner: { title: string; subtitle: string; alpha: number } | null;
  summary: RunSummary | null;
}
