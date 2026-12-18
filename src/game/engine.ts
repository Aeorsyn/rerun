import { SoundEngine, type BeatState } from './audio';
import { BIOMES, getBiomeIndexForScore, getNextBiomeThreshold } from './biomes';
import { loadLoadout, recordRunStats, saveLoadout, type LoadoutSelection } from './cosmetics';
import { createEnemy, endlessThreatScale, renderEnemy, resetEnemyIds } from './enemies';
import { drawColorGlow, drawHueGlow } from './glowCache';
import { SpringGrid } from './grid';
import { InputManager } from './input';
import { getArcadeMode, type ArcadeModeId } from './modes';
import { getZoomMult, loadVisualSettings, saveVisualSettings, ZOOM_PRESETS, type VisualSettings, type ZoomPreset } from './settings';
import type {
  ArcBolt,
  Bullet,
  Enemy,
  EnemyKind,
  FloatingText,
  GamePhase,
  Geom,
  HudSnapshot,
  Particle,
  PerkDef,
  Player,
  PowerupDrop,
  PowerupKind,
  RunSummary,
  ShellCasing,
  Shockwave,
  SurvivorMods,
} from './types';
import { createDefaultMods, getGunTier, rollMilestonePerks, xpRequiredForLevel } from './weapons';

const BASE_WORLD_W = 2400;
const BASE_WORLD_H = 1500;
const BEST_SCORE_KEY = 'rerun_best_score_v1';
const PERK_TIMEOUT_SEC = 8.5;

interface GeomStreak {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  life: number;
  maxLife: number;
  color: string;
}

interface LightRay {
  x: number;
  y: number;
  angle: number;
  vAngle: number;
  length: number;
  width: number;
  life: number;
  maxLife: number;
  color: string;
}

interface PolygonShard {
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  vAngle: number;
  size: number;
  life: number;
  maxLife: number;
  color: string;
}

interface DashAfterimage {
  x: number;
  y: number;
  angle: number;
  life: number;
  maxLife: number;
  color: string;
}

interface LensFlare {
  x: number;
  y: number;
  width: number;
  life: number;
  maxLife: number;
  color: string;
}

interface VolatileCore {
  x: number;
  y: number;
  radius: number;
  pulse: number;
  life: number;
  hp: number;
  maxHp: number;
}

export class RerunEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private grid: SpringGrid;
  readonly input: InputManager;
  readonly sound: SoundEngine;

  private phase: GamePhase = 'title';
  private coopMode = false;
  private arcadeMode: ArcadeModeId = 'endless';
  private loadout: LoadoutSelection = loadLoadout();
  private visualSettings: VisualSettings = loadVisualSettings();

  // Dynamic expandable arena dimensions (expands drastically at Sector 15, 20, 25...)
  private worldW = BASE_WORLD_W;
  private worldH = BASE_WORLD_H;
  private expansionStage = 0;

  private rafId = 0;
  private lastFrameTs = 0;
  private viewW = window.innerWidth;
  private viewH = window.innerHeight;
  private dpr = Math.min(window.devicePixelRatio || 1, 'ontouchstart' in window || navigator.maxTouchPoints > 0 ? 1.25 : 1.75);
  private avgFrameMs = 16.6;
  private perfScale = 'ontouchstart' in window || navigator.maxTouchPoints > 0 ? 0.78 : 1.0;

  // Camera & cinematic time/zoom FX
  private camX = BASE_WORLD_W * 0.5;
  private camY = BASE_WORLD_H * 0.5;
  private baseCamZoom = 1;
  private camZoom = 1;
  private camZoomVel = 0;
  private timeScale = 1;
  private shakeTrauma = 0;
  private hitStopTimer = 0;
  private damageFlash = 0;
  private empFlash = 0;
  private chromaticFlash = 0;
  private speedLinesAlpha = 0;
  private lastBeat: BeatState = {
    kickPulse: 0,
    snarePulse: 0,
    bassEnergy: 0,
    barProgress: 0,
    bpm: 128,
    step: 0,
    justHitKick: false,
    justHitBar: false,
    trackLabel: 'ACT I • 01 DAWN OF LIGHT',
    section: 'INTRO',
    spectrum: new Float32Array(16),
  };
  private captureZone: { x: number; y: number; radius: number; progress: number } | null = null;
  private zonesCaptured = 0;
  private hvtId: number | null = null;
  private hvtTimer = 0;
  private bountiesClaimed = 0;
  private blitzTimer = 120;
  private currentBiomeIdx = 0;
  private lastAimScreenX = window.innerWidth * 0.5;
  private lastAimScreenY = window.innerHeight * 0.5;
  private lastUsingStickAim = false;

  // Entities
  private players: Player[] = [];
  private mods: SurvivorMods = createDefaultMods();
  private bullets: Bullet[] = [];
  private enemies: Enemy[] = [];
  private geoms: Geom[] = [];
  private powerups: PowerupDrop[] = [];
  private volatileCores: VolatileCore[] = [];
  private casings: ShellCasing[] = [];
  private particles: Particle[] = [];
  private shockwaves: Shockwave[] = [];
  private arcs: ArcBolt[] = [];
  private streaks: GeomStreak[] = [];
  private lightRays: LightRay[] = [];
  private shards: PolygonShard[] = [];
  private afterimages: DashAfterimage[] = [];
  private lensFlares: LensFlare[] = [];
  private texts: FloatingText[] = [];

  // Run telemetry
  private score = 0;
  private bestScore = 0;
  private multiplier = 1;
  private multiplierGeoms = 0;
  private maxMultiplier = 1;
  private kills = 0;
  private survivalTime = 0;
  private sector = 1;
  private spawnTimer = 0;
  private ambushTimer = 18;
  private dreadnoughtTimer = 42;
  private powerupTimer = 14;
  private volatileTimer = 11;
  private feverCharge = 0;
  private feverTimer = 0;
  private killStreak = 0;
  private killStreakTimer = 0;
  private droneFireTimer = 0;
  private droneOrbitAngle = 0;

  // Milestone perks & fast-fading banners
  private pendingPerks: PerkDef[] | null = null;
  private perkTimer = 0;
  private levelUpBanner: { title: string; subtitle: string; timer: number; maxTimer: number } | null = null;
  private summary: RunSummary | null = null;
  private hudEmitAccum = 0;
  private onHudUpdate: (hud: HudSnapshot) => void;

  private titlePulseTimer = 0;

  constructor(canvas: HTMLCanvasElement, onHudUpdate: (hud: HudSnapshot) => void) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) throw new Error('Canvas 2D context unavailable');
    this.ctx = ctx;
    this.onHudUpdate = onHudUpdate;

    this.grid = new SpringGrid(this.worldW, this.worldH, 48, 30);
    this.grid.applySettings(this.visualSettings);
    this.input = new InputManager(canvas);
    this.sound = new SoundEngine();

    try {
      const saved = Number(localStorage.getItem(BEST_SCORE_KEY) || '0');
      if (Number.isFinite(saved) && saved > 0) this.bestScore = saved;
    } catch {
      // Ignore storage failures
    }

    this.resetWorld(false);
    this.handleResize();
    window.addEventListener('resize', this.handleResize);
  }

  getVisualSettings(): VisualSettings {
    return { ...this.visualSettings };
  }

  setVisualSettings(next: VisualSettings): void {
    this.visualSettings = { ...next };
    saveVisualSettings(this.visualSettings);
    this.grid.applySettings(this.visualSettings);
  }

  getLoadout(): LoadoutSelection {
    return { ...this.loadout };
  }

  setLoadout(next: LoadoutSelection): void {
    this.loadout = { ...next };
    saveLoadout(this.loadout);
  }

  isCoopMode(): boolean {
    return this.coopMode;
  }

  getArcadeMode(): ArcadeModeId {
    return this.arcadeMode;
  }

  setArcadeMode(id: ArcadeModeId): void {
    this.arcadeMode = id;
    this.sound.setMode(id);
    this.emitHud();
  }

  setZoomPreset(preset: ZoomPreset): void {
    this.setVisualSettings({ ...this.visualSettings, zoomPreset: preset });
    const def = ZOOM_PRESETS.find((z) => z.id === preset);
    if (def && this.phase === 'playing' && this.players[0]) {
      this.pushCallout(this.players[0].x, this.players[0].y - 34, `VIEW: ${def.label} (${def.short})`, '#38bdf8', 11);
    }
    this.emitHud();
  }

  stepZoom(delta: number, wrap = false): ZoomPreset {
    const idx = Math.max(0, ZOOM_PRESETS.findIndex((z) => z.id === this.visualSettings.zoomPreset));
    const nextIdx = wrap
      ? (idx + delta + ZOOM_PRESETS.length) % ZOOM_PRESETS.length
      : Math.max(0, Math.min(ZOOM_PRESETS.length - 1, idx + delta));
    const next = ZOOM_PRESETS[nextIdx].id;
    if (next !== this.visualSettings.zoomPreset) {
      this.setZoomPreset(next);
    }
    return next;
  }

  private get p1(): Player {
    return this.players[0];
  }

  private handleResize = (): void => {
    this.viewW = window.innerWidth;
    this.viewH = window.innerHeight;
    const isTouch = this.input?.isTouchDevice || 'ontouchstart' in window || navigator.maxTouchPoints > 0;
    this.dpr = Math.min(window.devicePixelRatio || 1, isTouch ? 1.25 : 1.75);
    this.canvas.width = Math.floor(this.viewW * this.dpr);
    this.canvas.height = Math.floor(this.viewH * this.dpr);
    this.canvas.style.width = `${this.viewW}px`;
    this.canvas.style.height = `${this.viewH}px`;
  };

  startLoop(): void {
    this.lastFrameTs = performance.now();
    this.emitHud();
    const tick = (now: number) => {
      const elapsedMs = Math.max(1, now - this.lastFrameTs);
      const rawDt = Math.min(0.05, elapsedMs / 1000);
      this.lastFrameTs = now;

      // Adaptive performance scaler: keeps late-game (17M+ pts) silky smooth on mobile
      this.avgFrameMs = this.avgFrameMs * 0.92 + Math.min(50, elapsedMs) * 0.08;
      if (this.avgFrameMs > 22) {
        this.perfScale = Math.max(0.42, this.perfScale - 0.03);
      } else if (this.avgFrameMs < 17.5) {
        const maxScale = this.input.isTouchDevice ? 0.85 : 1.0;
        this.perfScale = Math.min(maxScale, this.perfScale + 0.008);
      }

      this.update(rawDt);
      this.render();
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  destroy(): void {
    cancelAnimationFrame(this.rafId);
    window.removeEventListener('resize', this.handleResize);
  }

  startNewRun(coop = this.coopMode): void {
    this.sound.unlock();
    this.coopMode = coop;
    this.resetWorld(coop);
    this.phase = 'playing';
    this.grid.applyExplosiveForce(this.worldW * 0.5, this.worldH * 0.5, 160, 360);
    this.shockwaves.push({
      x: this.worldW * 0.5,
      y: this.worldH * 0.5,
      radius: 14,
      maxRadius: 300,
      life: 0.48,
      maxLife: 0.48,
      color: '#38bdf8',
      lineWidth: 3.5,
      chromatic: true,
    });
    this.input.rumble(120, 0.25, 0.45);
    this.emitHud();
  }

  togglePause(): void {
    if (this.phase === 'playing') {
      this.phase = 'paused';
      this.emitHud();
    } else if (this.phase === 'paused') {
      this.phase = 'playing';
      this.emitHud();
    }
  }

  pauseIfPlaying(): void {
    if (this.phase === 'playing') {
      this.phase = 'paused';
      this.emitHud();
    }
  }

  returnToTitle(): void {
    this.phase = 'title';
    this.pendingPerks = null;
    this.levelUpBanner = null;
    this.shakeTrauma = 0;
    this.emitHud();
  }

  choosePerk(index: number): void {
    if (!this.pendingPerks || index < 0 || index >= this.pendingPerks.length) return;
    const perk = this.pendingPerks[index];
    perk.apply(this.mods);
    this.pendingPerks = null;
    this.perkTimer = 0;
    this.sound.playPowerup();
    this.input.rumble(90, 0.35, 0.25);
    this.pushCallout(this.p1.x, this.p1.y - 32, perk.title, perk.accent, 13);
    this.grid.applyExplosiveForce(this.p1.x, this.p1.y, 95, 230);
    this.emitHud();
  }

  private pushCallout(x: number, y: number, text: string, color: string, size = 12): void {
    // Cap active floating callouts at 3 so they NEVER clog the view of enemies!
    if (this.texts.length >= 3) {
      this.texts.shift();
    }
    this.texts.push({
      x,
      y,
      vy: -54,
      text,
      color,
      size,
      life: 0.85,
      maxLife: 0.85,
    });
  }

  private createPlayer(playerIndex: 1 | 2, x: number, y: number): Player {
    return {
      playerIndex,
      x,
      y,
      vx: 0,
      vy: 0,
      aimAngle: -Math.PI * 0.5,
      radius: 14,
      hp: 3,
      maxHp: 3,
      shield: 1,
      maxShield: 2,
      bombs: 2,
      maxBombs: 4,
      invulnTimer: 1.5,
      dashTimer: 0,
      dashCooldown: 0,
      dashDirX: 0,
      dashDirY: -1,
      fireCooldown: 0,
      shotCounter: 0,
      recoil: 0,
      muzzleFlash: 0,
      stridePhase: 0,
      gunLevel: 1,
      xp: 0,
      xpToNext: xpRequiredForLevel(1),
      overclockTimer: 0,
      bonusDroneTimer: 0,
      magnetSurgeTimer: 0,
      alive: true,
      downed: false,
      reviveProgress: 0,
      cape: Array.from({ length: 8 }, (_, i) => ({ x: x - i * 4, y })),
      bankAngle: 0,
    };
  }

  private resetWorld(coop: boolean): void {
    resetEnemyIds();
    this.worldW = BASE_WORLD_W;
    this.worldH = BASE_WORLD_H;
    this.expansionStage = 0;
    this.baseCamZoom = 1;
    if (this.grid.width !== BASE_WORLD_W || this.grid.height !== BASE_WORLD_H) {
      this.grid.expandTo(BASE_WORLD_W, BASE_WORLD_H);
    } else {
      this.grid.reset();
    }
    this.mods = createDefaultMods();
    this.bullets = [];
    this.enemies = [];
    this.geoms = [];
    this.powerups = [];
    this.volatileCores = [];
    this.casings = [];
    this.particles = [];
    this.shockwaves = [];
    this.arcs = [];
    this.streaks = [];
    this.lightRays = [];
    this.shards = [];
    this.afterimages = [];
    this.texts = [];

    if (coop) {
      this.players = [
        this.createPlayer(1, this.worldW * 0.5 - 64, this.worldH * 0.5),
        this.createPlayer(2, this.worldW * 0.5 + 64, this.worldH * 0.5),
      ];
    } else {
      this.players = [this.createPlayer(1, this.worldW * 0.5, this.worldH * 0.5)];
    }

    this.camX = this.worldW * 0.5;
    this.camY = this.worldH * 0.5;
    this.campAnchorX = this.worldW * 0.5;
    this.campAnchorY = this.worldH * 0.5;
    this.campTimer = 0;
    this.camZoom = getZoomMult(this.visualSettings.zoomPreset);
    this.camZoomVel = 0;
    this.timeScale = 1;
    this.shakeTrauma = 0;
    this.hitStopTimer = 0;
    this.damageFlash = 0;
    this.empFlash = 0;
    this.chromaticFlash = 0;
    this.speedLinesAlpha = 0;
    this.score = 0;
    this.multiplier = 1;
    this.multiplierGeoms = 0;
    this.maxMultiplier = 1;
    this.kills = 0;
    this.survivalTime = 0;
    this.sector = 1;
    this.spawnTimer = 0.6;
    this.ambushTimer = 16;
    this.dreadnoughtTimer = 38;
    this.powerupTimer = 12;
    this.volatileTimer = 10;
    this.feverCharge = 0;
    this.feverTimer = 0;
    this.killStreak = 0;
    this.killStreakTimer = 0;
    this.zonesCaptured = 0;
    this.captureZone = null;
    this.hvtId = null;
    this.hvtTimer = 0;
    this.bountiesClaimed = 0;
    this.blitzTimer = 120;
    this.currentBiomeIdx = 0;
    this.grid.setBiome(0, true);
    this.sound.setMode(this.arcadeMode);

    if (this.arcadeMode === 'overdrive') {
      for (const p of this.players) {
        p.gunLevel = 6;
        p.xp = 0;
        p.xpToNext = xpRequiredForLevel(6);
      }
      this.spawnTimer = 0.25;
      this.showBanner('OVERDRIVE BLITZ // 2:00', 'GUN LV.06 • 2X FEVER • +1.5S HEAVY KILLS', 1.8);
    } else if (this.arcadeMode === 'conquest') {
      this.spawnCaptureZone();
      this.showBanner('CONQUEST // SOLAR CITADEL', 'HOLD THE BEACON ZONE TO CAPTURE', 1.8);
    } else if (this.arcadeMode === 'hunter') {
      this.hvtTimer = 2.5;
      this.showBanner('HUNTER // NEON TOKYO', 'ELIMINATE MARKED HVT TARGETS', 1.8);
    }

    this.droneFireTimer = 0;
    this.pendingPerks = null;
    this.perkTimer = 0;
    if (this.arcadeMode === 'endless') this.levelUpBanner = null;
    this.summary = null;
  }

  /**
   * Symmetrically expands the arena outward at Sector 15, 20, 25+ with zero entity teleporting.
   */
  private expandArena(newW: number, newH: number, stage: number): void {
    const dx = (newW - this.worldW) * 0.5;
    const dy = (newH - this.worldH) * 0.5;
    if (this.captureZone) {
      this.captureZone.x += dx;
      this.captureZone.y += dy;
    }

    for (const p of this.players) {
      p.x += dx;
      p.y += dy;
      if (p.cape) {
        for (const pt of p.cape) {
          pt.x += dx;
          pt.y += dy;
        }
      }
    }
    for (const e of this.enemies) {
      e.x += dx;
      e.y += dy;
      if (e.trail) {
        for (const pt of e.trail) {
          pt.x += dx;
          pt.y += dy;
        }
      }
    }
    for (const b of this.bullets) {
      b.x += dx;
      b.y += dy;
      b.prevX += dx;
      b.prevY += dy;
      if (b.trail) {
        for (const pt of b.trail) {
          pt.x += dx;
          pt.y += dy;
        }
      }
    }
    for (const g of this.geoms) {
      g.x += dx;
      g.y += dy;
    }
    for (const pu of this.powerups) {
      pu.x += dx;
      pu.y += dy;
    }
    for (const vc of this.volatileCores) {
      vc.x += dx;
      vc.y += dy;
    }
    for (const c of this.casings) {
      c.x += dx;
      c.y += dy;
    }
    for (const pt of this.particles) {
      pt.x += dx;
      pt.y += dy;
    }
    for (const s of this.shockwaves) {
      s.x += dx;
      s.y += dy;
    }
    for (const arc of this.arcs) {
      for (const pt of arc.points) {
        pt.x += dx;
        pt.y += dy;
      }
    }
    for (const st of this.streaks) {
      st.x1 += dx;
      st.y1 += dy;
      st.x2 += dx;
      st.y2 += dy;
    }
    for (const r of this.lightRays) {
      r.x += dx;
      r.y += dy;
    }
    for (const sh of this.shards) {
      sh.x += dx;
      sh.y += dy;
    }
    for (const ai of this.afterimages) {
      ai.x += dx;
      ai.y += dy;
    }
    for (const t of this.texts) {
      t.x += dx;
      t.y += dy;
    }

    this.camX += dx;
    this.camY += dy;
    this.campAnchorX += dx;
    this.campAnchorY += dy;

    this.worldW = newW;
    this.worldH = newH;
    this.expansionStage = stage;
    this.baseCamZoom = 1 / Math.min(1.26, 1 + stage * 0.065);
    this.grid.expandTo(newW, newH);

    // Stomach-dropping breach shockwave + Matrix illumination + camera pullback
    this.sound.playSmartBomb();
    this.input.rumble(480, 0.9, 1.0);
    this.shakeTrauma = 1.0;
    this.empFlash = 0.55;
    this.triggerCinematicBeat(0.22, 0.72);
    this.grid.applyExplosiveForce(this.camX, this.camY, 640, 1000);
    this.grid.triggerMatrixPulse(this.camX, this.camY);
    this.spawnLightBurst(this.camX, this.camY, '#38bdf8', 16, 680);
    this.shockwaves.push({
      x: this.camX,
      y: this.camY,
      radius: 24,
      maxRadius: 960,
      life: 0.85,
      maxLife: 0.85,
      color: '#38bdf8',
      lineWidth: 6,
      chromatic: true,
    });
    this.levelUpBanner = {
      title: `ARENA EXPANSION ${stage} — ${newW}×${newH}`,
      subtitle: `CONTAINMENT BREACHED • MEGA-SWARMS INBOUND`,
      timer: 2.1,
      maxTimer: 2.1,
    };
  }

  private triggerCinematicBeat(slowScale: number, zoomKick: number): void {
    this.timeScale = Math.min(this.timeScale, slowScale);
    this.camZoomVel += zoomKick;
  }

  private spawnLightBurst(x: number, y: number, color: string, count: number, maxLen: number): void {
    const mult = this.visualSettings.fxQuality === 'hyper' ? 1.35 : this.visualSettings.fxQuality === 'standard' ? 0.65 : 1;
    const total = Math.max(4, Math.round(count * mult));
    for (let i = 0; i < total && this.lightRays.length < 64; i++) {
      const a = (i / total) * Math.PI * 2 + (Math.random() - 0.5) * 0.35;
      this.lightRays.push({
        x,
        y,
        angle: a,
        vAngle: (Math.random() - 0.5) * 0.7,
        length: maxLen * (0.65 + Math.random() * 0.5),
        width: 5 + Math.random() * 7,
        life: 0.42 + Math.random() * 0.18,
        maxLife: 0.6,
        color,
      });
    }
    if (this.lensFlares.length < 10) {
      this.lensFlares.push({
        x,
        y,
        width: maxLen * 1.45 * mult,
        life: 0.38,
        maxLife: 0.38,
        color,
      });
    }
  }

  private spawnPolygonShards(x: number, y: number, color: string, count: number, speedMult = 1): void {
    for (let i = 0; i < count && this.shards.length < 180; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = (110 + Math.random() * 240) * speedMult;
      this.shards.push({
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        angle: Math.random() * Math.PI * 2,
        vAngle: (Math.random() - 0.5) * 18,
        size: 5 + Math.random() * 6,
        life: 0.48 + Math.random() * 0.35,
        maxLife: 0.83,
        color: i % 4 === 0 ? '#ffffff' : color,
      });
    }
  }

  private update(rawDt: number): void {
    const inp = this.input.poll(this.camX, this.camY, this.viewW, this.viewH, this.coopMode, this.camZoom);
    this.lastAimScreenX = inp.aimScreenX;
    this.lastAimScreenY = inp.aimScreenY;
    this.lastUsingStickAim = inp.usingStickAim;

    this.damageFlash = Math.max(0, this.damageFlash - rawDt * 2.4);
    this.empFlash = Math.max(0, this.empFlash - rawDt * 2.2);
    this.chromaticFlash = Math.max(0, this.chromaticFlash - rawDt * 2.6);
    this.speedLinesAlpha = Math.max(0, this.speedLinesAlpha - rawDt * 3.0);

    // Smoothly recover timeScale back to 1.0 and spring-damp camera zoom toward baseCamZoom * userZoom
    this.timeScale += (1 - this.timeScale) * Math.min(1, rawDt * 6.5);
    const targetZoom = this.baseCamZoom * getZoomMult(this.visualSettings.zoomPreset);
    const zoomForce = (targetZoom - this.camZoom) * 130;
    this.camZoomVel = (this.camZoomVel + zoomForce * rawDt) * Math.pow(0.015, rawDt);
    this.camZoom = Math.max(0.38, Math.min(1.48, this.camZoom + this.camZoomVel * rawDt));

    const dt = rawDt * this.timeScale;

    // Advance 6-hour combat-reactive symphony conductor!
    const combatIntensity = Math.min(1, this.enemies.length / 42);
    const hasBoss = this.enemies.some(
      (e) => e.hp > 0 && e.spawnTimer <= 0 && (e.kind === 'dreadnought' || e.kind === 'juggernaut' || e.kind === 'gravityWell')
    );
    this.lastBeat = this.sound.updateMusic(
      rawDt,
      this.phase === 'playing',
      this.sector,
      this.players[0]?.gunLevel ?? 1,
      this.feverTimer > 0,
      combatIntensity,
      hasBoss
    );
    if (this.phase === 'playing' && this.lastBeat.justHitBar) {
      this.grid.applyExplosiveForce(this.camX, this.camY, 46, 440);
      this.camZoomVel -= 0.035;
    }

    if (inp.confirmPressed && this.phase === 'gameover') {
      this.startNewRun(this.coopMode);
      return;
    }

    if (inp.pausePressed && (this.phase === 'playing' || this.phase === 'paused')) {
      this.togglePause();
      return;
    }

    if (this.phase === 'title') {
      this.titlePulseTimer -= rawDt;
      if (this.titlePulseTimer <= 0) {
        this.titlePulseTimer = 1.35;
        const rx = this.worldW * 0.5 + (Math.random() - 0.5) * 680;
        const ry = this.worldH * 0.5 + (Math.random() - 0.5) * 420;
        this.grid.applyExplosiveForce(rx, ry, 115, 260);
        this.shockwaves.push({
          x: rx,
          y: ry,
          radius: 8,
          maxRadius: 210,
          life: 0.72,
          maxLife: 0.72,
          color: Math.random() > 0.5 ? '#38bdf8' : '#f97316',
          lineWidth: 2.5,
          chromatic: true,
        });
      }
      this.grid.update(rawDt);
      this.updateVfx(rawDt);
      this.hudEmitAccum += rawDt;
      if (this.hudEmitAccum >= 0.25) {
        this.hudEmitAccum = 0;
        this.emitHud();
      }
      return;
    }

    if (this.phase !== 'playing') {
      this.grid.update(rawDt * 0.35);
      this.updateVfx(rawDt * 0.45);
      return;
    }

    // Milestone Perk selection + auto-fade timeout so it never clogs screen
    if (this.pendingPerks) {
      if (inp.perkChoice !== null) {
        this.choosePerk(inp.perkChoice);
      } else {
        this.perkTimer -= rawDt;
        if (this.perkTimer <= 0) {
          this.pendingPerks = null;
          this.perkTimer = 0;
        }
      }
    }

    if (this.hitStopTimer > 0) {
      this.hitStopTimer -= rawDt;
      return;
    }

    this.survivalTime += dt;
    const newSector = 1 + Math.floor(this.survivalTime / 28);
    if (newSector > this.sector) {
      this.sector = newSector;
      // Drastic Endless Arena Expansion starting at Sector 15, then every +5 Sectors (20, 25, 30...)!
      if (this.sector >= 15) {
        const targetStage = 1 + Math.floor((this.sector - 15) / 5);
        if (targetStage > this.expansionStage) {
          const nextW = BASE_WORLD_W + targetStage * 1200;
          const nextH = BASE_WORLD_H + targetStage * 750;
          this.expandArena(nextW, nextH, targetStage);
        }
      }
      if (!this.levelUpBanner || this.levelUpBanner.timer < 1.5) {
        this.levelUpBanner = {
          title: `SECTOR ${this.sector}`,
          subtitle: `THREAT ESCALATING`,
          timer: 1.45,
          maxTimer: 1.45,
        };
      }
      this.grid.applyExplosiveForce(this.camX, this.camY, 130, 360);
      this.shockwaves.push({
        x: this.camX,
        y: this.camY,
        radius: 16,
        maxRadius: 340,
        life: 0.5,
        maxLife: 0.5,
        color: '#f97316',
        lineWidth: 3,
        chromatic: true,
      });
    }

    // Update P1
    this.updateSinglePlayer(
      this.players[0],
      dt,
      inp.moveX,
      inp.moveY,
      inp.aimWorldX,
      inp.aimWorldY,
      inp.aimStickX,
      inp.aimStickY,
      inp.usingStickAim,
      inp.firing,
      inp.dashPressed,
      inp.bombPressed,
      this.input.autoAim
    );

    // Update P2 in Co-op mode
    if (this.coopMode && this.players[1]) {
      this.updateSinglePlayer(
        this.players[1],
        dt,
        inp.p2.moveX,
        inp.p2.moveY,
        this.players[1].x,
        this.players[1].y,
        inp.p2.aimStickX,
        inp.p2.aimStickY,
        inp.p2.usingStickAim,
        inp.p2.firing,
        inp.p2.dashPressed,
        inp.p2.bombPressed,
        !inp.p2.usingStickAim // P2 auto-aims smoothly when on shared keyboard!
      );
      this.updateCoopRevive(dt);
    }

    // Advance HYPER-FEVER overdrive & kill streak timers
    if (this.feverTimer > 0) {
      this.feverTimer = Math.max(0, this.feverTimer - dt);
      if (this.feverTimer === 0) {
        this.feverCharge = 0;
      }
    } else if (this.feverCharge > 0) {
      this.feverCharge = Math.max(0, this.feverCharge - dt * 0.042);
    }

    if (this.killStreakTimer > 0) {
      this.killStreakTimer -= dt;
      if (this.killStreakTimer <= 0) this.killStreak = 0;
    }

    this.updateWaveDirector(dt * (this.arcadeMode === 'overdrive' ? 1.38 : 1));
    this.updateArcadeObjective(dt);

    // Score-progression biome transitions: 100M -> 150M -> 200M -> 250M...
    const targetBiome = getBiomeIndexForScore(this.score);
    if (targetBiome !== this.currentBiomeIdx) {
      this.currentBiomeIdx = targetBiome;
      this.grid.setBiome(targetBiome);
      this.grid.triggerMatrixPulse(this.camX, this.camY);
      this.sound.playLevelUp();
      this.chromaticFlash = Math.max(this.chromaticFlash, 0.55);
      const b = BIOMES[targetBiome];
      const nextM = Math.round(getNextBiomeThreshold(this.score) / 1_000_000);
      this.showBanner(`REALM SHIFT // ${b.name}`, `${b.subtitle} • NEXT: ${nextM}M`, 2.0);
    }

    this.updateVolatileCores(dt);
    this.updateBullets(dt);
    this.updateEnemies(dt);
    this.updateGeomsAndPowerups(dt);
    this.updateVfx(dt);
    this.grid.update(dt);
    this.updateCamera(dt, inp);

    if (this.levelUpBanner) {
      this.levelUpBanner.timer -= dt;
      if (this.levelUpBanner.timer <= 0) this.levelUpBanner = null;
    }

    this.hudEmitAccum += dt;
    if (this.hudEmitAccum >= 0.05) {
      this.hudEmitAccum = 0;
      this.emitHud();
    }
  }

  private spawnCaptureZone(): void {
    const margin = 220;
    let zx = this.worldW * 0.5;
    let zy = this.worldH * 0.5;
    for (let i = 0; i < 10; i++) {
      const tx = margin + Math.random() * Math.max(100, this.worldW - margin * 2);
      const ty = margin + Math.random() * Math.max(100, this.worldH - margin * 2);
      const prev = this.captureZone;
      if (!prev || Math.hypot(tx - prev.x, ty - prev.y) > 420) {
        zx = tx;
        zy = ty;
        break;
      }
    }
    this.captureZone = { x: zx, y: zy, radius: 138, progress: 0 };
  }

  private spawnHvtTarget(): void {
    const threat = endlessThreatScale(this.survivalTime + this.bountiesClaimed * 14);
    const pool: EnemyKind[] = ['stalker', 'lancer', 'juggernaut', 'dreadnought'];
    const kind = pool[this.bountiesClaimed % pool.length];
    const angle = Math.random() * Math.PI * 2;
    const dist = 420;
    const hx = Math.max(120, Math.min(this.worldW - 120, this.camX + Math.cos(angle) * dist));
    const hy = Math.max(120, Math.min(this.worldH - 120, this.camY + Math.sin(angle) * dist));
    const hvt = createEnemy(kind, hx, hy, threat);
    hvt.hp *= 1.45;
    hvt.maxHp = hvt.hp;
    hvt.isHvt = true;
    hvt.scoreValue *= 3;
    hvt.geomCount += 6;
    this.enemies.push(hvt);
    this.hvtId = hvt.id;
    this.hvtTimer = Math.max(14, 24 - this.bountiesClaimed * 0.6);
    this.showBanner(`HVT #${this.bountiesClaimed + 1} SPOTTED`, `${kind.toUpperCase()} — ELIMINATE FOR FEVER!`, 1.15);
  }

  private updateArcadeObjective(dt: number): void {
    if (this.arcadeMode === 'conquest' && this.captureZone) {
      let inside = 0;
      for (const p of this.players) {
        if (!p.alive || p.downed) continue;
        if (Math.hypot(p.x - this.captureZone.x, p.y - this.captureZone.y) <= this.captureZone.radius + p.radius) {
          inside++;
        }
      }
      if (inside > 0) {
        this.captureZone.progress = Math.min(1, this.captureZone.progress + dt * (0.18 + (inside - 1) * 0.1));
        if (this.captureZone.progress >= 1) {
          const zx = this.captureZone.x;
          const zy = this.captureZone.y;
          this.zonesCaptured++;
          const bonus = 5000 * this.multiplier * (this.feverTimer > 0 ? 2 : 1);
          this.score += bonus;
          if (this.score > this.bestScore) this.bestScore = this.score;
          for (const p of this.players) {
            if (p.alive && !p.downed) {
              p.shield = Math.min(p.maxShield, p.shield + 1);
              p.xp += Math.round(p.xpToNext * 0.35);
            }
          }
          this.addFever(0.5);
          this.sound.playLevelUp();
          this.grid.applyExplosiveForce(zx, zy, 420, 480);
          this.shockwaves.push({
            x: zx,
            y: zy,
            radius: 20,
            maxRadius: 380,
            life: 0.5,
            maxLife: 0.5,
            color: '#f59e0b',
            lineWidth: 5,
            chromatic: true,
          });
          // Clear enemies close to captured beacon
          for (const e of this.enemies) {
            if (e.spawnTimer > 0 || e.hp <= 0 || e.kind === 'snakeBody') continue;
            if (Math.hypot(e.x - zx, e.y - zy) < 340) {
              e.hp -= 160;
              e.hitFlash = 0.18;
            }
          }
          this.showBanner(`ZONE ${this.zonesCaptured} CAPTURED!`, `+${bonus.toLocaleString()} • +1 SHIELD`, 1.25);
          this.spawnCaptureZone();
        }
      } else {
        this.captureZone.progress = Math.max(0, this.captureZone.progress - dt * 0.04);
      }
    } else if (this.arcadeMode === 'hunter') {
      const aliveHvt = this.hvtId !== null ? this.enemies.find((e) => e.id === this.hvtId && e.hp > 0) : undefined;
      if (!aliveHvt) {
        this.hvtTimer -= dt;
        if (this.hvtTimer <= 0) {
          this.spawnHvtTarget();
        }
      } else {
        this.hvtTimer -= dt;
        if (this.hvtTimer <= 0) {
          aliveHvt.isHvt = false;
          this.hvtId = null;
          this.hvtTimer = 2.0;
          this.showBanner('TARGET ESCAPED', 'ACQUIRING NEXT HVT...', 1.0);
        }
      }
    } else if (this.arcadeMode === 'overdrive') {
      this.blitzTimer -= dt;
      if (this.blitzTimer <= 0) {
        this.blitzTimer = 0;
        this.showBanner('BLITZ COMPLETE!', `FINAL SCORE: ${this.score.toLocaleString()}`, 2.0);
        this.finishRun();
      }
    }
  }

  private showBanner(title: string, subtitle: string, duration = 1.25): void {
    this.levelUpBanner = {
      title,
      subtitle,
      timer: duration,
      maxTimer: duration,
    };
  }

  private spawnLensFlare(x: number, y: number, color: string, width = 260): void {
    if (this.lensFlares.length < 10) {
      this.lensFlares.push({ x, y, width, life: 0.28, maxLife: 0.28, color });
    }
  }

  private addFever(amount: number): void {
    const scaled = this.arcadeMode === 'overdrive' ? amount * 2.0 : amount;
    if (this.feverTimer > 0) {
      this.feverTimer = Math.min(6.5, this.feverTimer + scaled * 1.4);
      return;
    }
    this.feverCharge = Math.min(1, this.feverCharge + scaled);
    if (this.feverCharge >= 1) {
      this.feverTimer = 6.5;
      this.feverCharge = 1;
      this.sound.playFeverStart();
      this.input.rumble(220, 0.55, 0.7);
      this.chromaticFlash = Math.max(this.chromaticFlash, 0.65);
      this.grid.applyExplosiveForce(this.p1.x, this.p1.y, 340, 460);
      this.grid.triggerMatrixPulse(this.p1.x, this.p1.y);
      this.shockwaves.push({
        x: this.p1.x,
        y: this.p1.y,
        radius: 14,
        maxRadius: 340,
        life: 0.45,
        maxLife: 0.45,
        color: '#facc15',
        lineWidth: 4,
        chromatic: true,
      });
      this.showBanner('HYPER-FEVER OVERDRIVE!', '2X SCORE • +40% FIRE RATE • +20% SPEED', 1.45);
    }
  }

  private triggerGraze(p: Player, threatX: number, threatY: number): void {
    const feverMult = this.feverTimer > 0 ? 2 : 1;
    const bonus = 100 * this.multiplier * feverMult;
    this.score += bonus;
    if (this.score > this.bestScore) this.bestScore = this.score;
    p.dashCooldown = Math.max(0, p.dashCooldown - 0.22);
    this.addFever(0.085);
    this.sound.playGraze();
    const mx = (p.x + threatX) * 0.5;
    const my = (p.y + threatY) * 0.5;
    this.spawnImpactSparks(mx, my, 48, 5);
    this.arcs.push({
      points: [
        { x: p.x, y: p.y },
        { x: mx + (Math.random() - 0.5) * 14, y: my + (Math.random() - 0.5) * 14 },
        { x: threatX, y: threatY },
      ],
      life: 0.14,
      maxLife: 0.14,
      color: '#fde047',
    });
    this.pushCallout(p.x, p.y - 26, `GRAZE +${bonus}`, '#fde047', 11);
  }

  private updateVolatileCores(dt: number): void {
    this.volatileTimer -= dt;
    if (this.volatileTimer <= 0 && this.volatileCores.length < 3) {
      this.volatileTimer = Math.max(7.5, 13.5 - this.sector * 0.35);
      // Spawn near combat area but not right on top of a player
      let cx = this.worldW * 0.5;
      let cy = this.worldH * 0.5;
      for (let tries = 0; tries < 10; tries++) {
        const tx = Math.max(140, Math.min(this.worldW - 140, this.camX + (Math.random() - 0.5) * 960));
        const ty = Math.max(140, Math.min(this.worldH - 140, this.camY + (Math.random() - 0.5) * 620));
        const nearest = this.nearestActivePlayer(tx, ty);
        if (Math.hypot(tx - nearest.x, ty - nearest.y) > 190) {
          cx = tx;
          cy = ty;
          break;
        }
      }
      this.volatileCores.push({
        x: cx,
        y: cy,
        radius: 18,
        pulse: 0,
        life: 24,
        hp: 24,
        maxHp: 24,
      });
      this.shockwaves.push({
        x: cx,
        y: cy,
        radius: 44,
        maxRadius: 12,
        life: 0.3,
        maxLife: 0.3,
        color: '#f59e0b',
        lineWidth: 2,
      });
    }

    for (let i = this.volatileCores.length - 1; i >= 0; i--) {
      const vc = this.volatileCores[i];
      vc.pulse += dt * 5.2;
      vc.life -= dt;
      if (vc.life <= 0) {
        this.volatileCores.splice(i, 1);
      }
    }
  }

  private detonateVolatileCore(core: VolatileCore, depth = 0): void {
    const idx = this.volatileCores.indexOf(core);
    if (idx !== -1) this.volatileCores.splice(idx, 1);

    const blastR = 345 + depth * 35;
    this.sound.playVolatileDetonate();
    this.input.rumble(260, 0.75, 0.9);
    this.shakeTrauma = Math.min(1, this.shakeTrauma + 0.72);
    this.chromaticFlash = Math.max(this.chromaticFlash, 0.85);
    this.triggerCinematicBeat(0.24, 0.62);
    this.grid.applyExplosiveForce(core.x, core.y, 480, blastR + 120);
    this.grid.triggerMatrixPulse(core.x, core.y);
    this.spawnLightBurst(core.x, core.y, '#fbbf24', 10, 340);
    this.spawnLensFlare(core.x, core.y, '#fbbf24', 280);
    this.shockwaves.push({
      x: core.x,
      y: core.y,
      radius: 14,
      maxRadius: blastR,
      life: 0.48,
      maxLife: 0.48,
      color: depth > 0 ? '#38bdf8' : '#fbbf24',
      lineWidth: 5,
      chromatic: true,
    });
    this.pushCallout(
      core.x,
      core.y - 20,
      depth > 0 ? `CHAIN BLAST x${depth + 1}!` : 'PLASMA BLAST!',
      depth > 0 ? '#38bdf8' : '#fbbf24',
      14
    );

    const dmg = 110 + this.p1.gunLevel * 14 + depth * 40;
    for (const e of this.enemies) {
      if (e.spawnTimer > 0 || e.hp <= 0 || e.kind === 'snakeBody') continue;
      const dx = e.x - core.x;
      const dy = e.y - core.y;
      const d = Math.hypot(dx, dy);
      if (d < blastR) {
        const falloff = 1 - (d / blastR) * 0.45;
        e.hp -= dmg * falloff;
        e.hitFlash = 0.16;
        if (d > 1) {
          e.vx += (dx / d) * 320 * falloff;
          e.vy += (dy / d) * 320 * falloff;
        }
      }
    }

    // Chain-detonate any other Volatile Core in range!
    const chained = this.volatileCores.filter(
      (other) => Math.hypot(other.x - core.x, other.y - core.y) < blastR + 85
    );
    for (const other of chained) {
      this.detonateVolatileCore(other, depth + 1);
    }
  }

  private updateCoopRevive(dt: number): void {
    if (this.players.length < 2) return;
    const [a, b] = this.players;
    const tryRevive = (downed: Player, rescuer: Player) => {
      if (!downed.downed || !rescuer.alive || rescuer.downed) return;
      const d = Math.hypot(downed.x - rescuer.x, downed.y - rescuer.y);
      if (d < 85) {
        downed.reviveProgress += dt / 2.2;
        if (downed.reviveProgress >= 1) {
          downed.downed = false;
          downed.alive = true;
          downed.hp = 2;
          downed.shield = 1;
          downed.invulnTimer = 2.0;
          downed.reviveProgress = 0;
          this.sound.playLevelUp();
          this.grid.applyExplosiveForce(downed.x, downed.y, 240, 320);
          this.shockwaves.push({
            x: downed.x,
            y: downed.y,
            radius: 12,
            maxRadius: 240,
            life: 0.45,
            maxLife: 0.45,
            color: '#22c55e',
            lineWidth: 4,
            chromatic: true,
          });
          this.pushCallout(downed.x, downed.y - 30, `P${downed.playerIndex} REVIVED!`, '#22c55e', 13);
        }
      } else {
        downed.reviveProgress = Math.max(0, downed.reviveProgress - dt * 0.25);
      }
    };
    tryRevive(a, b);
    tryRevive(b, a);
  }

  private updateSinglePlayer(
    p: Player,
    dt: number,
    moveX: number,
    moveY: number,
    aimWorldX: number,
    aimWorldY: number,
    aimStickX: number,
    aimStickY: number,
    usingStickAim: boolean,
    firing: boolean,
    dashPressed: boolean,
    bombPressed: boolean,
    useAutoAim: boolean
  ): void {
    if (!p.alive || p.downed) return;

    p.invulnTimer = Math.max(0, p.invulnTimer - dt);
    p.dashCooldown = Math.max(0, p.dashCooldown - dt);
    p.fireCooldown = Math.max(0, p.fireCooldown - dt);
    p.recoil = Math.max(0, p.recoil - dt * 28);
    p.muzzleFlash = Math.max(0, p.muzzleFlash - dt * 16);
    p.overclockTimer = Math.max(0, p.overclockTimer - dt);
    p.bonusDroneTimer = Math.max(0, p.bonusDroneTimer - dt);
    p.magnetSurgeTimer = Math.max(0, p.magnetSurgeTimer - dt);

    // Aiming (Stick -> Auto-Aim -> Mouse)
    if (usingStickAim) {
      p.aimAngle = Math.atan2(aimStickY, aimStickX);
    } else if (useAutoAim) {
      const target = this.findNearestEnemy(p.x, p.y, 920);
      if (target) {
        p.aimAngle = Math.atan2(target.y - p.y, target.x - p.x);
      } else if (Math.hypot(moveX, moveY) > 0.15) {
        p.aimAngle = Math.atan2(moveY, moveX);
      }
    } else {
      const dx = aimWorldX - p.x;
      const dy = aimWorldY - p.y;
      if (dx * dx + dy * dy > 4) {
        p.aimAngle = Math.atan2(dy, dx);
      }
    }

    // Tactical Dash
    if (dashPressed && p.dashCooldown <= 0 && p.dashTimer <= 0) {
      const hasMove = Math.hypot(moveX, moveY) > 0.1;
      p.dashDirX = hasMove ? moveX : Math.cos(p.aimAngle);
      p.dashDirY = hasMove ? moveY : Math.sin(p.aimAngle);
      const len = Math.hypot(p.dashDirX, p.dashDirY) || 1;
      p.dashDirX /= len;
      p.dashDirY /= len;
      p.dashTimer = 0.17;
      p.dashCooldown = 1.65 * this.mods.dashCooldownMult;
      p.invulnTimer = Math.max(p.invulnTimer, 0.28);
      this.sound.playDash();
      this.input.rumble(110, 0.45, 0.3);
      this.grid.applyDirectedForce(p.x, p.y, -p.dashDirX * 165, -p.dashDirY * 165, 200);
      this.shockwaves.push({
        x: p.x,
        y: p.y,
        radius: 10,
        maxRadius: 110,
        life: 0.24,
        maxLife: 0.24,
        color: this.getPlayerTrailColor(p),
        lineWidth: 2.5,
      });
    }

    // Movement
    const feverSpeedMult = this.feverTimer > 0 ? 1.2 : 1;
    const baseSpeed = 355 * this.mods.moveSpeedMult * feverSpeedMult;
    if (p.dashTimer > 0) {
      p.dashTimer -= dt;
      p.vx = p.dashDirX * baseSpeed * 2.95;
      p.vy = p.dashDirY * baseSpeed * 2.95;
      this.speedLinesAlpha = Math.max(this.speedLinesAlpha, 0.85);
      this.spawnTrailParticle(p, true);
      if (this.afterimages.length < 24) {
        this.afterimages.push({
          x: p.x,
          y: p.y,
          angle: p.aimAngle,
          life: 0.28,
          maxLife: 0.28,
          color: this.feverTimer > 0 ? `hsl(${(this.survivalTime * 280) % 360}, 100%, 66%)` : this.getPlayerTrailColor(p),
        });
      }
      // Dash-Slash triggers Volatile Plasma Cores too!
      for (let i = this.volatileCores.length - 1; i >= 0; i--) {
        const vc = this.volatileCores[i];
        if (Math.hypot(p.x - vc.x, p.y - vc.y) < p.radius + vc.radius + 14) {
          this.detonateVolatileCore(vc, 0);
        }
      }
    } else {
      const targetVx = moveX * baseSpeed;
      const targetVy = moveY * baseSpeed;
      const accel = 1 - Math.exp(-15 * dt);
      p.vx += (targetVx - p.vx) * accel;
      p.vy += (targetVy - p.vy) * accel;
      if (this.feverTimer > 0 && Math.hypot(p.vx, p.vy) > 120 && Math.random() < 0.35 && this.afterimages.length < 24) {
        this.afterimages.push({
          x: p.x,
          y: p.y,
          angle: p.aimAngle,
          life: 0.2,
          maxLife: 0.2,
          color: `hsl(${(this.survivalTime * 320) % 360}, 100%, 64%)`,
        });
      }
    }

    p.x = Math.max(p.radius + 8, Math.min(this.worldW - p.radius - 8, p.x + p.vx * dt));
    p.y = Math.max(p.radius + 8, Math.min(this.worldH - p.radius - 8, p.y + p.vy * dt));

    // Lateral velocity banking lean (exosuit physically leans into strafes!)
    const rightX = -Math.sin(p.aimAngle);
    const rightY = Math.cos(p.aimAngle);
    const lateralSpeed = (p.vx * rightX + p.vy * rightY) / 360;
    const targetBank = Math.max(-0.26, Math.min(0.26, lateralSpeed * 0.22));
    p.bankAngle = (p.bankAngle ?? 0) + (targetBank - (p.bankAngle ?? 0)) * Math.min(1, dt * 14);

    // Flowing holographic cyber-cape physics
    if (p.cape && p.cape.length > 0) {
      const anchorX = p.x - Math.cos(p.aimAngle) * 10;
      const anchorY = p.y - Math.sin(p.aimAngle) * 10;
      p.cape[0].x = anchorX;
      p.cape[0].y = anchorY;
      const segLen = 5.5;
      const flutter = Math.sin(this.survivalTime * 11 + p.playerIndex * 2) * 0.9;
      for (let i = 1; i < p.cape.length; i++) {
        const prev = p.cape[i - 1];
        const cur = p.cape[i];
        // Slight backward billow even when hovering
        cur.x += (-Math.cos(p.aimAngle) * 55 + rightX * flutter * 22 * (i / p.cape.length)) * dt;
        cur.y += (-Math.sin(p.aimAngle) * 55 + rightY * flutter * 22 * (i / p.cape.length)) * dt;
        const dx = cur.x - prev.x;
        const dy = cur.y - prev.y;
        const d = Math.hypot(dx, dy) || 0.001;
        if (d > segLen) {
          cur.x = prev.x + (dx / d) * segLen;
          cur.y = prev.y + (dy / d) * segLen;
        }
      }
    }

    const speedMag = Math.hypot(p.vx, p.vy);
    if (speedMag > 25) {
      p.stridePhase += dt * (speedMag / 34);
      if (Math.random() < 0.55 && this.particles.length < 620) {
        this.spawnTrailParticle(p, false);
      }
    }

    if (bombPressed && p.bombs > 0) {
      this.detonateSmartBomb(p);
    }

    const tier = getGunTier(p.gunLevel);
    if (firing && p.fireCooldown <= 0) {
      this.firePlayerWeapon(p, tier);
      const overclockMult = p.overclockTimer > 0 ? 1.65 : 1;
      const feverFireMult = this.feverTimer > 0 ? 1.4 : 1;
      p.fireCooldown = 1 / (tier.fireRate * this.mods.fireRateMult * overclockMult * feverFireMult);
    }

    // Orbital Sentinel Drones
    const totalDrones = tier.orbitalDrones + (p.bonusDroneTimer > 0 ? 2 : 0);
    if (totalDrones > 0) {
      this.droneOrbitAngle += dt * (2.5 / this.players.length);
      this.droneFireTimer -= dt;
      if (this.droneFireTimer <= 0 && this.enemies.length > 0) {
        this.droneFireTimer = 0.26;
        for (let i = 0; i < totalDrones; i++) {
          const a = this.droneOrbitAngle + (i / totalDrones) * Math.PI * 2;
          const dx = p.x + Math.cos(a) * 52;
          const dy = p.y + Math.sin(a) * 52;
          const target = this.findNearestEnemy(dx, dy, 650);
          if (target) {
            const ta = Math.atan2(target.y - dy, target.x - dx);
            this.spawnBullet(dx, dy, ta, {
              speed: 1180,
              damage: tier.damage * 0.52 * this.mods.damageMult,
              size: 4,
              pierce: 1,
              ricochet: 0,
              homing: false,
              chainArcs: 0,
              singularity: false,
              prismSplit: false,
              hue: (tier.accentHue + 160) % 360,
            });
          }
        }
      }
    }
  }

  private getPlayerTrailColor(p: Player): string {
    if (p.playerIndex === 2) return '#f97316';
    switch (this.loadout.trail) {
      case 'solar':
        return '#f97316';
      case 'emerald':
        return '#10b981';
      case 'prism':
        return `hsl(${(this.survivalTime * 220) % 360}, 100%, 64%)`;
      case 'crimson':
        return '#f43f5e';
      case 'void':
        return '#facc15';
      default:
        return '#38bdf8';
    }
  }

  private spawnTrailParticle(p: Player, dashing: boolean): void {
    const color = this.getPlayerTrailColor(p);
    const moveAng = Math.atan2(p.vy, p.vx);
    const count = dashing ? 2 : 1;
    for (let i = 0; i < count; i++) {
      const isSpark = dashing || this.loadout.trail === 'crimson' || this.loadout.trail === 'prism';
      this.particles.push({
        x: p.x - Math.cos(moveAng) * 11 + (Math.random() - 0.5) * 8,
        y: p.y - Math.sin(moveAng) * 11 + (Math.random() - 0.5) * 8,
        vx: -p.vx * (dashing ? 0.38 : 0.24) + (Math.random() - 0.5) * 45,
        vy: -p.vy * (dashing ? 0.38 : 0.24) + (Math.random() - 0.5) * 45,
        size: dashing ? 3.8 : this.loadout.trail === 'emerald' ? 4.2 : 2.5,
        life: dashing ? 0.28 : 0.24,
        maxLife: dashing ? 0.28 : 0.24,
        color: this.loadout.trail === 'void' && i % 2 === 1 ? '#ffffff' : color,
        drag: 0.89,
        spark: isSpark,
      });
    }
  }

  private firePlayerWeapon(p: Player, tier: ReturnType<typeof getGunTier>): void {
    p.shotCounter++;
    p.recoil = 6.0;
    p.muzzleFlash = 1.0;
    this.sound.playShot(tier.level, p.overclockTimer > 0);
    if (p.playerIndex === 1 && p.shotCounter % 2 === 0) {
      this.input.rumble(26, 0.12 + Math.min(0.18, tier.level * 0.006), 0.04);
    }

    const spreadMult = p.overclockTimer > 0 ? 0.55 : 1;
    const totalSpread = tier.spreadRad * spreadMult;
    const muzzleDist = 22;
    const baseX = p.x + Math.cos(p.aimAngle) * muzzleDist;
    const baseY = p.y + Math.sin(p.aimAngle) * muzzleDist;
    const hue = p.playerIndex === 2 ? (tier.accentHue + 165) % 360 : tier.accentHue;

    for (let i = 0; i < tier.barrels; i++) {
      const frac = tier.barrels === 1 ? 0 : i / (tier.barrels - 1) - 0.5;
      const angle = p.aimAngle + frac * totalSpread;
      const perpX = -Math.sin(p.aimAngle) * frac * 14;
      const perpY = Math.cos(p.aimAngle) * frac * 14;
      this.spawnBullet(baseX + perpX, baseY + perpY, angle, {
        speed: tier.bulletSpeed,
        damage: tier.damage * this.mods.damageMult,
        size: tier.bulletSize,
        pierce: tier.pierce + this.mods.extraPierce,
        ricochet: tier.ricochet,
        homing: false,
        chainArcs: tier.chainArcs,
        singularity: tier.singularityPull,
        prismSplit: tier.prismSplit,
        hue,
      });
    }

    if (tier.sidePods && p.shotCounter % 2 === 0) {
      for (const side of [-1, 1]) {
        const a = p.aimAngle + side * 0.62;
        this.spawnBullet(p.x + Math.cos(a) * 16, p.y + Math.sin(a) * 16, a, {
          speed: tier.bulletSpeed * 0.92,
          damage: tier.damage * 0.72 * this.mods.damageMult,
          size: tier.bulletSize * 0.85,
          pierce: Math.max(0, tier.pierce - 1),
          ricochet: tier.ricochet,
          homing: false,
          chainArcs: 0,
          singularity: false,
          prismSplit: false,
          hue: (hue + 35) % 360,
        });
      }
    }

    if (tier.rearGuard && p.shotCounter % 2 === 0) {
      for (const offset of [-0.14, 0.14]) {
        const a = p.aimAngle + Math.PI + offset;
        this.spawnBullet(p.x + Math.cos(a) * 16, p.y + Math.sin(a) * 16, a, {
          speed: tier.bulletSpeed * 0.88,
          damage: tier.damage * 0.7 * this.mods.damageMult,
          size: tier.bulletSize * 0.85,
          pierce: 0,
          ricochet: 1,
          homing: false,
          chainArcs: 0,
          singularity: false,
          prismSplit: false,
          hue: (hue + 180) % 360,
        });
      }
    }

    if (tier.homingMissiles > 0 && p.shotCounter % 4 === 0) {
      for (let m = 0; m < tier.homingMissiles; m++) {
        const spread = (m - (tier.homingMissiles - 1) * 0.5) * 0.48;
        const a = p.aimAngle + spread + (m % 2 === 0 ? 0.55 : -0.55);
        this.spawnBullet(p.x, p.y, a, {
          speed: 740,
          damage: tier.damage * 1.15 * this.mods.damageMult,
          size: 5.5,
          pierce: 0,
          ricochet: 0,
          homing: true,
          chainArcs: 0,
          singularity: false,
          prismSplit: false,
          hue: 32,
        });
      }
    }

    if (this.casings.length < 110) {
      const ejectAngle = p.aimAngle + Math.PI * 0.55 + (Math.random() - 0.5) * 0.45;
      const ejectSpeed = 95 + Math.random() * 90;
      this.casings.push({
        x: p.x + Math.cos(p.aimAngle) * 8,
        y: p.y + Math.sin(p.aimAngle) * 8,
        vx: Math.cos(ejectAngle) * ejectSpeed + p.vx * 0.25,
        vy: Math.sin(ejectAngle) * ejectSpeed + p.vy * 0.25,
        angle: Math.random() * Math.PI * 2,
        vAngle: (Math.random() - 0.5) * 24,
        life: 0.75,
        maxLife: 0.75,
        hue: tier.level >= 10 ? hue : 42,
      });
    }

    if (tier.level >= 5 && p.shotCounter % 2 === 0) {
      this.grid.applyExplosiveForce(baseX, baseY, 16 + Math.min(tier.level, 25), 95);
    }
  }

  private spawnBullet(
    x: number,
    y: number,
    angle: number,
    cfg: {
      speed: number;
      damage: number;
      size: number;
      pierce: number;
      ricochet: number;
      homing: boolean;
      chainArcs: number;
      singularity: boolean;
      prismSplit: boolean;
      hue: number;
      fromEnemy?: boolean;
    }
  ): void {
    const isCrit = !cfg.fromEnemy && Math.random() < this.mods.critChance;
    const dmg = isCrit ? cfg.damage * 2.2 : cfg.damage;
    const maxBullets = Math.max(120, Math.round(280 * this.perfScale));
    if (!cfg.fromEnemy && this.bullets.length >= maxBullets) {
      // Preserve full late-game DPS without spawning redundant overlapping projectiles
      const last = this.bullets[this.bullets.length - 1];
      if (last && !last.fromEnemy) {
        last.damage += dmg;
      }
      return;
    }
    this.bullets.push({
      x,
      y,
      prevX: x,
      prevY: y,
      vx: Math.cos(angle) * cfg.speed,
      vy: Math.sin(angle) * cfg.speed,
      angle,
      damage: dmg,
      radius: cfg.size,
      life: cfg.homing ? 2.4 : 1.45,
      maxLife: cfg.homing ? 2.4 : 1.45,
      pierceLeft: cfg.pierce,
      ricochetLeft: cfg.ricochet,
      homing: cfg.homing,
      chainArcs: cfg.chainArcs,
      singularity: cfg.singularity,
      prismSplit: cfg.prismSplit,
      isCrit,
      hue: isCrit ? 52 : cfg.hue,
      hitIds: new Set<number>(),
      fromEnemy: cfg.fromEnemy,
      trail: (cfg.homing || isCrit) && this.bullets.length < 130 ? [{ x, y }] : undefined,
    });
  }

  private detonateSmartBomb(p: Player): void {
    p.bombs--;
    p.invulnTimer = Math.max(p.invulnTimer, 0.9);
    const radius = 640 * this.mods.bombRadiusMult;

    this.sound.playSmartBomb();
    this.input.rumble(420, 0.85, 1.0);
    this.shakeTrauma = Math.min(1, this.shakeTrauma + 0.96);
    this.empFlash = 0.72;
    this.triggerCinematicBeat(0.18, 0.85);
    this.grid.applyExplosiveForce(p.x, p.y, 560, radius);
    this.grid.triggerMatrixPulse(p.x, p.y);
    this.spawnLightBurst(p.x, p.y, '#38bdf8', 12, 520);

    this.shockwaves.push({
      x: p.x,
      y: p.y,
      radius: 18,
      maxRadius: radius,
      life: 0.6,
      maxLife: 0.6,
      color: '#38bdf8',
      lineWidth: 6,
      chromatic: true,
    });
    this.shockwaves.push({
      x: p.x,
      y: p.y,
      radius: 12,
      maxRadius: radius * 0.72,
      life: 0.44,
      maxLife: 0.44,
      color: '#ffffff',
      lineWidth: 3.5,
    });

    this.bullets = this.bullets.filter((b) => !b.fromEnemy);

    const survivors: Enemy[] = [];
    for (const e of this.enemies) {
      const dist = Math.hypot(e.x - p.x, e.y - p.y);
      if (dist <= radius) {
        if (e.kind === 'dreadnought' && e.hp > 600) {
          e.hp -= 600;
          e.hitFlash = 0.2;
          survivors.push(e);
        } else {
          this.killEnemy(e, false);
        }
      } else {
        survivors.push(e);
      }
    }
    this.enemies = survivors;
    this.emitHud();
  }

  private campTimer = 0;
  private campAnchorX = BASE_WORLD_W * 0.5;
  private campAnchorY = BASE_WORLD_H * 0.5;

  private updateWaveDirector(dt: number): void {
    const threat = endlessThreatScale(this.survivalTime) * (this.coopMode ? 1.25 : 1);
    const lateBoost = Math.max(0, this.sector - 5);
    const areaScale = (this.worldW * this.worldH) / (BASE_WORLD_W * BASE_WORLD_H);
    const maxEnemies = Math.min(
      720,
      Math.floor(((this.coopMode ? 42 : 30) + this.survivalTime * 1.15 + lateBoost * 24) * Math.min(2.6, Math.sqrt(areaScale)))
    );

    // Anti-camp pressure: if survivor stays in one spot for >3.2s in Sector 3+, spawn flanking hunters!
    if (this.sector >= 3 && this.p1.alive && !this.p1.downed) {
      const moved = Math.hypot(this.p1.x - this.campAnchorX, this.p1.y - this.campAnchorY);
      if (moved < 95) {
        this.campTimer += dt;
        if (this.campTimer >= 3.2) {
          this.campTimer = 0;
          const ringCount = Math.min(10, 3 + Math.floor(this.sector * 0.6));
          for (let i = 0; i < ringCount; i++) {
            const a = (i / ringCount) * Math.PI * 2 + Math.random() * 0.25;
            const sx = Math.max(60, Math.min(this.worldW - 60, this.p1.x + Math.cos(a) * 320));
            const sy = Math.max(60, Math.min(this.worldH - 60, this.p1.y + Math.sin(a) * 320));
            const antiKind: EnemyKind = i % 2 === 0 && this.sector >= 5 ? 'stalker' : 'lancer';
            this.enemies.push(createEnemy(antiKind, sx, sy, threat));
          }
          if (this.sector >= 6) {
            const jPos = this.pickSafeSpawnPos(340);
            this.enemies.push(createEnemy('juggernaut', jPos.x, jPos.y, threat));
          }
          this.pushCallout(this.p1.x, this.p1.y - 42, 'HUNTER LOCK — KEEP MOVING!', '#ff2e63', 13);
        }
      } else {
        this.campTimer = 0;
        this.campAnchorX = this.p1.x;
        this.campAnchorY = this.p1.y;
      }
    }

    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0 && this.enemies.length < maxEnemies) {
      const batch = Math.min(24, 2 + Math.floor(threat * 1.35) + lateBoost + this.expansionStage * 3);
      for (let i = 0; i < batch; i++) {
        const kind = this.pickEnemyKind(this.survivalTime);
        const pos = this.pickSafeSpawnPos(240);
        if (kind === 'snakeHead') {
          this.spawnSnake(pos.x, pos.y, threat);
        } else {
          this.enemies.push(createEnemy(kind, pos.x, pos.y, threat));
        }
      }
      this.spawnTimer = Math.max(0.08, 1.25 / Math.pow(threat, 0.8));
    }

    this.ambushTimer -= dt;
    if (this.ambushTimer <= 0 && this.enemies.length < maxEnemies) {
      this.ambushTimer = Math.max(6.5, 20 - this.sector * 1.15);
      const count = Math.min(64, 10 + this.sector * 3 + this.expansionStage * 8);
      const kind: EnemyKind =
        this.sector >= 6 && Math.random() > 0.45
          ? 'stalker'
          : this.sector >= 3 && Math.random() > 0.45
            ? 'weaver'
            : 'grunt';
      const corners = [
        { x: 90, y: 90 },
        { x: this.worldW - 90, y: 90 },
        { x: 90, y: this.worldH - 90 },
        { x: this.worldW - 90, y: this.worldH - 90 },
      ];
      for (let i = 0; i < count; i++) {
        const c = corners[i % 4];
        const ox = (Math.random() - 0.5) * 180;
        const oy = (Math.random() - 0.5) * 180;
        this.enemies.push(createEnemy(kind, c.x + ox, c.y + oy, threat));
      }
      this.pushCallout(this.camX, this.camY - 64, this.expansionStage > 0 ? 'MEGA-SWARM INBOUND' : 'PERIMETER SWARM', '#f97316', 13);
    }

    this.dreadnoughtTimer -= dt;
    if (this.dreadnoughtTimer <= 0) {
      this.dreadnoughtTimer = Math.max(8, 32 - this.sector * 1.8);
      const heavyCount = Math.min(6, 1 + Math.floor(Math.max(0, this.sector - 5) / 2) + this.expansionStage);
      for (let h = 0; h < heavyCount; h++) {
        const pos = this.pickSafeSpawnPos(360);
        const heavyKind: EnemyKind = this.sector >= 4 && (h % 2 === 1 || Math.random() > 0.45) ? 'juggernaut' : 'dreadnought';
        this.enemies.push(createEnemy(heavyKind, pos.x, pos.y, threat));
      }
      if (this.sector >= 2) {
        const gwCount = 1 + Math.min(3, this.expansionStage);
        for (let g = 0; g < gwCount; g++) {
          const gwPos = this.pickSafeSpawnPos(380);
          this.enemies.push(createEnemy('gravityWell', gwPos.x, gwPos.y, threat));
        }
      }
    }

    this.powerupTimer -= dt;
    if (this.powerupTimer <= 0 && this.powerups.length < 4 + this.expansionStage * 2) {
      this.powerupTimer = Math.max(8, 14 - this.expansionStage * 1.5) + Math.random() * 6;
      const pos = this.pickSafeSpawnPos(180);
      this.spawnPowerup(pos.x, pos.y);
    }
  }

  private pickEnemyKind(t: number): EnemyKind {
    const r = Math.random();
    if (t < 15) return r < 0.55 ? 'wanderer' : 'grunt';
    if (t < 35) {
      if (r < 0.3) return 'wanderer';
      if (r < 0.65) return 'grunt';
      if (r < 0.85) return 'weaver';
      return 'splitter';
    }
    if (t < 85) {
      if (r < 0.14) return 'wanderer';
      if (r < 0.35) return 'grunt';
      if (r < 0.52) return 'weaver';
      if (r < 0.68) return 'splitter';
      if (r < 0.82) return 'lancer';
      if (r < 0.92) return 'snakeHead';
      return 'gravityWell';
    }
    // Late game (Sector 4+): Stalkers, Juggernauts, Splitters, Lancers & Gravity Wells dominate
    if (r < 0.08) return 'grunt';
    if (r < 0.22) return 'weaver';
    if (r < 0.38) return 'splitter';
    if (r < 0.54) return 'lancer';
    if (r < 0.70) return 'stalker';
    if (r < 0.82) return 'snakeHead';
    if (r < 0.92) return 'gravityWell';
    return this.sector >= 5 ? 'juggernaut' : 'dreadnought';
  }

  private spawnSnake(x: number, y: number, threat: number): void {
    const head = createEnemy('snakeHead', x, y, threat);
    this.enemies.push(head);
    for (let i = 1; i <= 6; i++) {
      const seg = createEnemy('snakeBody', x - i * 16, y, threat, head.id);
      seg.stateTimer = i;
      this.enemies.push(seg);
    }
  }

  private spawnPowerup(x: number, y: number): void {
    const kinds: PowerupKind[] = ['overclock', 'shield', 'bomb', 'magnet', 'drones'];
    const kind = kinds[Math.floor(Math.random() * kinds.length)];
    this.powerups.push({ x, y, kind, life: 18, pulse: 0 });
  }

  private pickSafeSpawnPos(minDist: number): { x: number; y: number } {
    for (let attempt = 0; attempt < 12; attempt++) {
      const x = 70 + Math.random() * (this.worldW - 140);
      const y = 70 + Math.random() * (this.worldH - 140);
      let ok = true;
      for (const p of this.players) {
        if (Math.hypot(x - p.x, y - p.y) < minDist) {
          ok = false;
          break;
        }
      }
      if (ok) return { x, y };
    }
    return { x: 100, y: 100 };
  }

  private nearestActivePlayer(x: number, y: number): Player {
    let best = this.players[0];
    let bestD2 = Infinity;
    for (const p of this.players) {
      if (!p.alive || p.downed) continue;
      const d2 = (p.x - x) ** 2 + (p.y - y) ** 2;
      if (d2 < bestD2) {
        bestD2 = d2;
        best = p;
      }
    }
    return best;
  }

  private updateBullets(dt: number): void {
    const nextBullets: Bullet[] = [];

    for (const b of this.bullets) {
      b.prevX = b.x;
      b.prevY = b.y;
      b.life -= dt;
      if (b.life <= 0) continue;

      if (b.homing && !b.fromEnemy) {
        const target = this.findNearestEnemy(b.x, b.y, 520);
        if (target) {
          const desired = Math.atan2(target.y - b.y, target.x - b.x);
          const diff = Math.atan2(Math.sin(desired - b.angle), Math.cos(desired - b.angle));
          b.angle += Math.max(-7.5 * dt, Math.min(7.5 * dt, diff));
          const spd = Math.hypot(b.vx, b.vy);
          b.vx = Math.cos(b.angle) * spd;
          b.vy = Math.sin(b.angle) * spd;
        }
      }

      b.x += b.vx * dt;
      b.y += b.vy * dt;

      if (b.trail) {
        b.trail.push({ x: b.x, y: b.y });
        if (b.trail.length > (b.homing ? 9 : 5)) b.trail.shift();
      }

      let bounced = false;
      if (b.x < 6 || b.x > this.worldW - 6) {
        if (b.ricochetLeft > 0) {
          b.vx = -b.vx;
          b.x = Math.max(6, Math.min(this.worldW - 6, b.x));
          b.angle = Math.atan2(b.vy, b.vx);
          b.ricochetLeft--;
          bounced = true;
        } else {
          this.spawnImpactSparks(b.x, b.y, b.hue, 4);
          continue;
        }
      }
      if (b.y < 6 || b.y > this.worldH - 6) {
        if (b.ricochetLeft > 0) {
          b.vy = -b.vy;
          b.y = Math.max(6, Math.min(this.worldH - 6, b.y));
          b.angle = Math.atan2(b.vy, b.vx);
          b.ricochetLeft--;
          bounced = true;
        } else {
          this.spawnImpactSparks(b.x, b.y, b.hue, 4);
          continue;
        }
      }
      if (bounced) {
        this.spawnImpactSparks(b.x, b.y, b.hue, 5);
      }

      if (b.fromEnemy) {
        let hitPlayer = false;
        for (const p of this.players) {
          if (!p.alive || p.downed) continue;
          const d = Math.hypot(b.x - p.x, b.y - p.y);
          if (p.invulnTimer <= 0 && d < b.radius + p.radius) {
            this.damagePlayer(p);
            hitPlayer = true;
            break;
          }
          // Clutch Graze: narrowly dodging an enemy projectile triggers spark-arc, FEVER & dash refund!
          if (d < b.radius + p.radius + 26 && !b.hitIds.has(-p.playerIndex)) {
            b.hitIds.add(-p.playerIndex);
            this.triggerGraze(p, b.x, b.y);
          }
        }
        if (!hitPlayer) nextBullets.push(b);
        continue;
      }

      let consumed = false;

      // Player bullets can shoot Volatile Plasma Cores to trigger chain-reaction blasts!
      for (let vi = this.volatileCores.length - 1; vi >= 0; vi--) {
        const vc = this.volatileCores[vi];
        const vRad = vc.radius + b.radius + 4;
        const vdx = b.x - vc.x;
        const vdy = b.y - vc.y;
        if (vdx * vdx + vdy * vdy <= vRad * vRad) {
          vc.hp -= b.damage;
          this.spawnImpactSparks(b.x, b.y, 44, 5);
          if (vc.hp <= 0) {
            this.detonateVolatileCore(vc, 0);
          }
          consumed = true;
          break;
        }
      }
      if (consumed) continue;

      for (const e of this.enemies) {
        if (e.spawnTimer > 0 || e.hp <= 0 || b.hitIds.has(e.id)) continue;
        const rad = e.radius + b.radius;
        const dx = b.x - e.x;
        const dy = b.y - e.y;
        if (dx * dx + dy * dy <= rad * rad) {
          b.hitIds.add(e.id);
          if (e.kind !== 'snakeBody') {
            e.hp -= b.damage;
            e.hitFlash = 0.09;
          }

          this.spawnImpactSparks(b.x, b.y, b.hue, b.isCrit ? 7 : 3);

          if (b.singularity) this.grid.applyImplosiveForce(b.x, b.y, 48, 135);
          if (b.chainArcs > 0) this.triggerChainLightning(e, b.damage * 0.55, b.chainArcs);

          if (b.prismSplit && nextBullets.length < 360) {
            b.prismSplit = false;
            for (const off of [-0.55, 0.55]) {
              const na = b.angle + off;
              nextBullets.push({
                ...b,
                angle: na,
                vx: Math.cos(na) * 920,
                vy: Math.sin(na) * 920,
                damage: b.damage * 0.48,
                radius: 3.8,
                life: 0.45,
                maxLife: 0.45,
                pierceLeft: 0,
                ricochetLeft: 0,
                chainArcs: 0,
                prismSplit: false,
                hitIds: new Set([e.id]),
                trail: undefined,
              });
            }
          }

          if (b.pierceLeft > 0) {
            b.pierceLeft--;
          } else {
            consumed = true;
            break;
          }
        }
      }

      if (!consumed) nextBullets.push(b);
    }

    this.bullets = nextBullets;
  }

  private triggerChainLightning(origin: Enemy, damage: number, hops: number): void {
    const visited = new Set<number>([origin.id]);
    const pts = [{ x: origin.x, y: origin.y }];
    let cur = origin;

    for (let h = 0; h < hops; h++) {
      let best: Enemy | null = null;
      let bestD = 210;
      for (const e of this.enemies) {
        if (e.spawnTimer > 0 || e.hp <= 0 || e.kind === 'snakeBody' || visited.has(e.id)) continue;
        const d = Math.hypot(e.x - cur.x, e.y - cur.y);
        if (d < bestD) {
          bestD = d;
          best = e;
        }
      }
      if (!best) break;
      visited.add(best.id);
      best.hp -= damage;
      best.hitFlash = 0.09;
      pts.push({ x: best.x, y: best.y });
      cur = best;
    }

    if (pts.length > 1) {
      this.arcs.push({ points: pts, life: 0.16, maxLife: 0.16, color: '#38bdf8' });
    }
  }

  private updateEnemies(dt: number): void {
    const headMap = new Map<number, Enemy>();
    for (const e of this.enemies) {
      if (e.kind === 'snakeHead' && e.hp > 0) headMap.set(e.id, e);
    }

    const wells = this.enemies.filter((e) => e.kind === 'gravityWell' && e.spawnTimer <= 0 && e.hp > 0);
    for (const w of wells) {
      const charge = Math.min(1, w.absorbedCount / 8);
      this.grid.applyImplosiveForce(w.x, w.y, 38 + w.absorbedCount * 6, 330 + w.absorbedCount * 26);
      // Swirling accretion disk particles spiraling into the event horizon
      if (Math.random() < 0.65 && this.particles.length < 660) {
        const a = Math.random() * Math.PI * 2;
        const dist = 48 + Math.random() * (76 + w.absorbedCount * 10);
        const px = w.x + Math.cos(a) * dist;
        const py = w.y + Math.sin(a) * dist;
        const roll = Math.random();
        const col = roll < 0.36 ? '#c084fc' : roll < 0.72 ? '#ff2e63' : charge > 0.5 ? '#fef08a' : '#fb923c';
        this.particles.push({
          x: px,
          y: py,
          vx: -Math.cos(a) * (165 + charge * 80) - Math.sin(a) * (135 + charge * 60),
          vy: -Math.sin(a) * (165 + charge * 80) + Math.cos(a) * (135 + charge * 60),
          size: 2.3 + charge * 0.9,
          life: 0.34,
          maxLife: 0.34,
          color: col,
          drag: 0.96,
          spark: true,
        });
      }
      for (const p of this.players) {
        if (!p.alive || p.downed) continue;
        const dx = w.x - p.x;
        const dy = w.y - p.y;
        const d = Math.hypot(dx, dy);
        const playerPullR = 380 + w.absorbedCount * 18;
        if (d < playerPullR && d > 18) {
          const pull = (1 - d / playerPullR) * (215 + w.absorbedCount * 14) * dt;
          p.vx += (dx / d) * pull;
          p.vy += (dy / d) * pull;
        }
      }
    }

    const aliveEnemies: Enemy[] = [];
    const newlySpawned: Enemy[] = [];

    for (const e of this.enemies) {
      if (e.hp <= 0) {
        this.killEnemy(e, true, newlySpawned);
        continue;
      }

      e.age += dt;
      e.hitFlash = Math.max(0, e.hitFlash - dt);

      if (e.spawnTimer > 0) {
        e.spawnTimer -= dt;
        aliveEnemies.push(e);
        continue;
      }

      const targetP = this.nearestActivePlayer(e.x, e.y);
      const toPx = targetP.x - e.x;
      const toPy = targetP.y - e.y;
      const distToP = Math.hypot(toPx, toPy) || 1;
      const dirPx = toPx / distToP;
      const dirPy = toPy / distToP;

      // Rhythmic beat-surge: swarm enemies visibly lunge/pulse on every kick drum!
      if (
        this.lastBeat.justHitKick &&
        (e.kind === 'grunt' ||
          e.kind === 'weaver' ||
          e.kind === 'splitter' ||
          e.kind === 'miniSplitter' ||
          e.kind === 'stalker' ||
          e.kind === 'wanderer')
      ) {
        const surge = e.kind === 'stalker' ? 95 : 74;
        e.vx += dirPx * surge;
        e.vy += dirPy * surge;
      }

      switch (e.kind) {
        case 'wanderer':
          e.stateTimer -= dt;
          if (e.stateTimer <= 0) {
            e.stateTimer = 1.1 + Math.random() * 1.1;
            const a = Math.random() * Math.PI * 2;
            e.vx = Math.cos(a) * e.speed;
            e.vy = Math.sin(a) * e.speed;
          }
          e.angle += dt * 3.2;
          break;

        case 'grunt':
        case 'splitter':
        case 'miniSplitter':
        case 'proton':
          e.vx += (dirPx * e.speed - e.vx) * Math.min(1, dt * 5);
          e.vy += (dirPy * e.speed - e.vy) * Math.min(1, dt * 5);
          e.angle = Math.atan2(e.vy, e.vx);
          break;

        case 'weaver': {
          let dodgeX = 0;
          let dodgeY = 0;
          for (const b of this.bullets) {
            if (b.fromEnemy) continue;
            const bdx = e.x - b.x;
            const bdy = e.y - b.y;
            const bd2 = bdx * bdx + bdy * bdy;
            if (bd2 < 140 * 140 && bd2 > 1) {
              const bd = Math.sqrt(bd2);
              dodgeX += (bdx / bd) * 320;
              dodgeY += (bdy / bd) * 320;
            }
          }
          e.vx += (dirPx * e.speed + dodgeX - e.vx) * Math.min(1, dt * 6);
          e.vy += (dirPy * e.speed + dodgeY - e.vy) * Math.min(1, dt * 6);
          break;
        }

        case 'snakeHead': {
          const weave = Math.sin(e.age * 5.2) * 0.75;
          const a = Math.atan2(dirPy, dirPx) + weave;
          e.vx = Math.cos(a) * e.speed;
          e.vy = Math.sin(a) * e.speed;
          e.angle = a;
          if (!e.trail) e.trail = [];
          e.trail.unshift({ x: e.x, y: e.y });
          if (e.trail.length > 60) e.trail.pop();
          break;
        }

        case 'snakeBody': {
          const head = e.parentId ? headMap.get(e.parentId) : undefined;
          if (!head) {
            this.killEnemy(e, false);
            continue;
          }
          const idx = Math.min((head.trail?.length ?? 1) - 1, Math.floor(e.stateTimer * 5));
          const pt = head.trail?.[idx];
          if (pt) {
            e.angle = Math.atan2(pt.y - e.y, pt.x - e.x);
            e.x = pt.x;
            e.y = pt.y;
          }
          break;
        }

        case 'gravityWell':
          e.vx = dirPx * e.speed;
          e.vy = dirPy * e.speed;
          break;

        case 'lancer':
          e.stateTimer -= dt;
          if (!e.charging) {
            e.angle = Math.atan2(dirPy, dirPx);
            e.vx *= 0.92;
            e.vy *= 0.92;
            if (e.stateTimer <= 0) {
              e.charging = true;
              e.chargeDirX = Math.cos(e.angle);
              e.chargeDirY = Math.sin(e.angle);
              e.stateTimer = 0.72;
            }
          } else {
            e.vx = e.chargeDirX * e.speed * 3.5;
            e.vy = e.chargeDirY * e.speed * 3.5;
            if (Math.random() < 0.7 && this.particles.length < 660) {
              this.particles.push({
                x: e.x,
                y: e.y,
                vx: -e.vx * 0.12,
                vy: -e.vy * 0.12,
                size: 2.6,
                life: 0.2,
                maxLife: 0.2,
                color: '#fef08a',
                drag: 0.9,
                spark: true,
              });
            }
            if (e.stateTimer <= 0) {
              e.charging = false;
              e.stateTimer = 1.65;
            }
          }
          break;

        case 'dreadnought':
          e.vx = dirPx * e.speed;
          e.vy = dirPy * e.speed;
          e.stateTimer -= dt;
          if (e.stateTimer <= 0) {
            e.stateTimer = 2.4;
            const ringCount = 12;
            for (let i = 0; i < ringCount; i++) {
              const a = e.age + (i / ringCount) * Math.PI * 2;
              this.spawnBullet(e.x, e.y, a, {
                speed: 295,
                damage: 1,
                size: 5.5,
                pierce: 0,
                ricochet: 0,
                homing: false,
                chainArcs: 0,
                singularity: false,
                prismSplit: false,
                hue: 350,
                fromEnemy: true,
              });
            }
          }
          break;

        case 'juggernaut':
          e.vx = dirPx * e.speed;
          e.vy = dirPy * e.speed;
          e.angle = Math.atan2(dirPy, dirPx);
          e.stateTimer -= dt;
          if (e.stateTimer <= 0) {
            e.stateTimer = 1.65;
            const aim = Math.atan2(dirPy, dirPx);
            for (const spread of [-0.22, 0, 0.22]) {
              this.spawnBullet(e.x + Math.cos(aim) * e.radius, e.y + Math.sin(aim) * e.radius, aim + spread, {
                speed: 370,
                damage: 1,
                size: 6.2,
                pierce: 0,
                ricochet: 0,
                homing: false,
                chainArcs: 0,
                singularity: false,
                prismSplit: false,
                hue: 342,
                fromEnemy: true,
              });
            }
          }
          break;

        case 'stalker':
          e.vx += (dirPx * e.speed - e.vx) * Math.min(1, dt * 6);
          e.vy += (dirPy * e.speed - e.vy) * Math.min(1, dt * 6);
          e.stateTimer -= dt;
          if (e.stateTimer <= 0) {
            e.stateTimer = 2.15;
            // Phase-blink to a flanking position around the target player + fire aimed dart!
            const flankAngle = Math.atan2(e.y - targetP.y, e.x - targetP.x) + (Math.random() > 0.5 ? 1.6 : -1.6);
            e.x = Math.max(50, Math.min(this.worldW - 50, targetP.x + Math.cos(flankAngle) * 260));
            e.y = Math.max(50, Math.min(this.worldH - 50, targetP.y + Math.sin(flankAngle) * 260));
            this.shockwaves.push({
              x: e.x,
              y: e.y,
              radius: 6,
              maxRadius: 64,
              life: 0.22,
              maxLife: 0.22,
              color: '#e879f9',
              lineWidth: 2,
            });
            const aim = Math.atan2(targetP.y - e.y, targetP.x - e.x);
            this.spawnBullet(e.x, e.y, aim, {
              speed: 440,
              damage: 1,
              size: 5.5,
              pierce: 0,
              ricochet: 0,
              homing: false,
              chainArcs: 0,
              singularity: false,
              prismSplit: false,
              hue: 300,
              fromEnemy: true,
            });
          }
          break;
      }

      // Black-hole gravitational pull, orbital vortex swirl, color-distortion & event-horizon absorption!
      if (e.kind !== 'gravityWell' && e.kind !== 'snakeBody') {
        let strongestGrav = 0;
        let strongestAngle = e.gravAngle ?? 0;
        let absorbedBy: Enemy | null = null;

        if (wells.length > 0) {
          const isBoss = e.kind === 'dreadnought' || e.kind === 'juggernaut';
          const massMult = isBoss ? 0.32 : e.kind === 'proton' ? 0.45 : 1.0;

          for (const w of wells) {
            if (w.hp <= 0) continue;
            const dx = w.x - e.x;
            const dy = w.y - e.y;
            const d2 = dx * dx + dy * dy;
            const pullR = 520 + w.absorbedCount * 34;
            if (d2 >= pullR * pullR || d2 < 1) continue;

            const d = Math.sqrt(d2);
            const norm = 1 - d / pullR; // 0 at outer edge -> 1 at center
            const strength = Math.pow(norm, 1.35);
            const nx = dx / d;
            const ny = dy / d;

            // Strong inward gravitational pull + orbital accretion swirl!
            const radialAccel = (620 + w.absorbedCount * 55) * strength * massMult;
            const swirlAccel = (360 + w.absorbedCount * 28) * strength * massMult;
            e.vx += (nx * radialAccel - ny * swirlAccel) * dt;
            e.vy += (ny * radialAccel + nx * swirlAccel) * dt;

            // Gently damp outward escape velocity when deeply trapped inside the well
            if (strength > 0.35 && !isBoss) {
              const damp = Math.pow(0.28, dt * strength);
              e.vx *= damp;
              e.vy *= damp;
              e.vx += (nx * radialAccel * 0.42 - ny * swirlAccel * 0.28) * dt;
              e.vy += (ny * radialAccel * 0.42 + nx * swirlAccel * 0.28) * dt;
            }

            if (strength > strongestGrav) {
              strongestGrav = strength;
              strongestAngle = Math.atan2(dy, dx);
            }

            // Event-horizon absorption of non-boss enemies!
            const horizonR = w.radius * (1 + w.absorbedCount * 0.055) + e.radius * 0.65;
            if (!isBoss && e.kind !== 'proton' && d < horizonR) {
              absorbedBy = w;
              break;
            }
          }
        }

        if (absorbedBy) {
          absorbedBy.absorbedCount++;
          absorbedBy.hp = Math.min(absorbedBy.maxHp * 1.6, absorbedBy.hp + 2.5);
          this.grid.applyImplosiveForce(absorbedBy.x, absorbedBy.y, 120, 260);
          this.shockwaves.push({
            x: absorbedBy.x,
            y: absorbedBy.y,
            radius: absorbedBy.radius * 2.2,
            maxRadius: 4,
            life: 0.24,
            maxLife: 0.24,
            color: '#c084fc',
            lineWidth: 2.5,
          });
          if (this.particles.length < 660) {
            for (let k = 0; k < 10; k++) {
              const a = Math.random() * Math.PI * 2;
              const sp = 70 + Math.random() * 140;
              this.particles.push({
                x: e.x,
                y: e.y,
                vx: Math.cos(a) * sp,
                vy: Math.sin(a) * sp,
                size: 2.6,
                life: 0.28,
                maxLife: 0.28,
                color: k % 2 === 0 ? '#c084fc' : '#ff2e63',
                drag: 0.92,
                spark: true,
              });
            }
          }

          // Supercritical Singularity Overload at 8 absorbed enemies!
          if (absorbedBy.absorbedCount >= 8) {
            absorbedBy.hp = 0;
            this.sound.playEnemyKill(true);
            this.grid.applyExplosiveForce(absorbedBy.x, absorbedBy.y, 440, 560);
            this.shakeTrauma = Math.min(1, this.shakeTrauma + 0.55);
            this.shockwaves.push({
              x: absorbedBy.x,
              y: absorbedBy.y,
              radius: 12,
              maxRadius: 360,
              life: 0.52,
              maxLife: 0.52,
              color: '#e879f9',
              lineWidth: 4.5,
              chromatic: true,
            });
            const threat = endlessThreatScale(this.survivalTime);
            for (let pIdx = 0; pIdx < 8; pIdx++) {
              const a = (pIdx / 8) * Math.PI * 2;
              const proton = createEnemy(
                'proton',
                absorbedBy.x + Math.cos(a) * 26,
                absorbedBy.y + Math.sin(a) * 26,
                threat
              );
              proton.vx = Math.cos(a) * 320;
              proton.vy = Math.sin(a) * 320;
              newlySpawned.push(proton);
            }
          }
          continue;
        }

        // Smoothly ramp/decay gravInfluence so color shift & spaghettification look fluid
        const prevGrav = e.gravInfluence ?? 0;
        if (strongestGrav > prevGrav) {
          e.gravInfluence = Math.min(1, prevGrav + (strongestGrav - prevGrav) * Math.min(1, dt * 11));
        } else {
          e.gravInfluence = Math.max(0, prevGrav - dt * 2.2);
        }
        if (strongestGrav > 0.01) {
          e.gravAngle = strongestAngle;
        }
      }

      if (e.kind !== 'snakeBody') {
        e.x += e.vx * dt;
        e.y += e.vy * dt;
        if (e.x < e.radius + 6 || e.x > this.worldW - e.radius - 6) {
          e.vx = -e.vx;
          e.x = Math.max(e.radius + 6, Math.min(this.worldW - e.radius - 6, e.x));
        }
        if (e.y < e.radius + 6 || e.y > this.worldH - e.radius - 6) {
          e.vy = -e.vy;
          e.y = Math.max(e.radius + 6, Math.min(this.worldH - e.radius - 6, e.y));
        }
      }

      if (e.grazeCooldown && e.grazeCooldown > 0) {
        e.grazeCooldown = Math.max(0, e.grazeCooldown - dt);
      }

      for (const p of this.players) {
        if (!p.alive || p.downed) continue;
        const dx = e.x - p.x;
        const dy = e.y - p.y;
        const dist2 = dx * dx + dy * dy;
        const hitDist = e.radius + p.radius - 3;

        // PHASE-SLASH: Dashing THROUGH enemies slices them, refunds 30% dash cooldown & builds FEVER!
        if (p.dashTimer > 0 && e.kind !== 'snakeBody') {
          const slashDist = e.radius + p.radius + 14;
          if (dist2 < slashDist * slashDist && (e.grazeCooldown ?? 0) <= 0) {
            e.grazeCooldown = 0.25;
            e.hp -= 36 + p.gunLevel * 6;
            e.hitFlash = 0.14;
            p.dashCooldown = Math.max(0, p.dashCooldown - 0.5);
            this.addFever(0.1);
            this.sound.playPhaseSlash();
            this.spawnImpactSparks(e.x, e.y, 192, 9);
            this.shockwaves.push({
              x: e.x,
              y: e.y,
              radius: 8,
              maxRadius: 72,
              life: 0.2,
              maxLife: 0.2,
              color: '#38bdf8',
              lineWidth: 3,
            });
            this.pushCallout(e.x, e.y - 18, 'PHASE SLASH!', '#38bdf8', 11);
            continue;
          }
        }

        if (p.invulnTimer <= 0 && dist2 < hitDist * hitDist) {
          this.damagePlayer(p);
        } else if (p.invulnTimer <= 0 && (e.grazeCooldown ?? 0) <= 0) {
          // Enemy Near-Miss Graze!
          const grazeDist = e.radius + p.radius + 24;
          if (dist2 < grazeDist * grazeDist) {
            e.grazeCooldown = 0.85;
            this.triggerGraze(p, e.x, e.y);
          }
        }
      }

      aliveEnemies.push(e);
    }

    this.enemies = aliveEnemies.concat(newlySpawned);
  }

  private killEnemy(e: Enemy, spawnChildren: boolean, newlySpawned?: Enemy[]): void {
    this.kills++;
    const feverMult = this.feverTimer > 0 ? 2 : 1;
    const pts = e.scoreValue * this.multiplier * feverMult;
    this.score += pts;
    if (this.score > this.bestScore) this.bestScore = this.score;

    const heavy = e.kind === 'dreadnought' || e.kind === 'juggernaut' || e.kind === 'gravityWell' || e.kind === 'splitter';
    const bossTier = e.kind === 'dreadnought' || e.kind === 'juggernaut' || e.kind === 'gravityWell';
    this.addFever(bossTier ? 0.18 : heavy ? 0.095 : 0.042);

    if (this.arcadeMode === 'overdrive' && heavy) {
      this.blitzTimer = Math.min(180, this.blitzTimer + 1.5);
      this.pushCallout(e.x, e.y - 24, '+1.5s', '#c084fc', 12);
    }

    if (this.arcadeMode === 'hunter' && e.isHvt) {
      this.bountiesClaimed++;
      this.hvtId = null;
      this.hvtTimer = 2.2;
      const bounty = 8000 * this.multiplier * feverMult;
      this.score += bounty;
      if (this.score > this.bestScore) this.bestScore = this.score;
      for (const p of this.players) {
        if (p.alive && !p.downed) p.xp += Math.round(p.xpToNext * 0.55);
      }
      this.addFever(1.0);
      this.sound.playLevelUp();
      this.showBanner(`BOUNTY #${this.bountiesClaimed} CLAIMED!`, `+${bounty.toLocaleString()} • INSTANT FEVER`, 1.3);
    }

    // Rapid kill-streak tracking (fast-fading top-margin hype callouts!)
    this.killStreak++;
    this.killStreakTimer = 1.9;
    if (this.killStreak === 10) {
      this.showBanner('MEGA CHAIN x10', 'KEEP THE MOMENTUM', 0.95);
    } else if (this.killStreak === 25) {
      this.showBanner('UNSTOPPABLE x25', 'ARENA DOMINANCE', 1.05);
    } else if (this.killStreak === 50) {
      this.showBanner('GODLIKE x50', 'PURE FLOW STATE', 1.15);
    } else if (this.killStreak === 100) {
      this.showBanner('SINGULARITY x100!', 'BEYOND HUMAN', 1.25);
    }

    this.sound.playEnemyKill(heavy);
    this.grid.applyExplosiveForce(e.x, e.y, bossTier ? 290 : heavy ? 220 : 92, bossTier ? 340 : heavy ? 280 : 155);
    this.spawnPolygonShards(e.x, e.y, e.color, bossTier ? 12 : heavy ? 7 : 3, bossTier ? 1.35 : 1);

    if (bossTier) {
      this.chromaticFlash = Math.max(this.chromaticFlash, 0.72);
      this.triggerCinematicBeat(0.32, 0.52);
      this.spawnLightBurst(e.x, e.y, e.color, 9, 310);
      this.grid.triggerMatrixPulse(e.x, e.y);
    }

    // Custom Kill FX from Armory!
    const kfx = this.loadout.killFx;
    if (heavy || kfx === 'rings') {
      if (heavy) {
        this.shakeTrauma = Math.min(1, this.shakeTrauma + 0.38);
        this.input.rumble(180, 0.55, 0.65);
      }
      this.shockwaves.push({
        x: e.x,
        y: e.y,
        radius: 10,
        maxRadius: heavy ? (e.kind === 'dreadnought' ? 250 : 165) : 78,
        life: heavy ? 0.42 : 0.28,
        maxLife: heavy ? 0.42 : 0.28,
        color: e.color,
        lineWidth: heavy ? 3.5 : 2.2,
        chromatic: heavy || kfx === 'rings',
      });
    } else {
      this.shockwaves.push({
        x: e.x,
        y: e.y,
        radius: 6,
        maxRadius: 56,
        life: 0.2,
        maxLife: 0.2,
        color: e.color,
        lineWidth: 1.8,
      });
    }

    if (kfx === 'starburst') {
      for (let i = 0; i < 8 && this.particles.length < 620; i++) {
        const a = (i / 8) * Math.PI * 2;
        this.particles.push({
          x: e.x,
          y: e.y,
          vx: Math.cos(a) * 380,
          vy: Math.sin(a) * 380,
          size: 3.4,
          life: 0.32,
          maxLife: 0.32,
          color: i % 2 === 0 ? '#ffffff' : e.color,
          drag: 0.87,
          spark: true,
        });
      }
    }

    const count = heavy ? 36 : kfx === 'shatter' ? 22 : 16;
    for (let i = 0; i < count && this.particles.length < 620; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = (heavy ? 180 : 125) + Math.random() * (heavy ? 360 : 230);
      this.particles.push({
        x: e.x,
        y: e.y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        size: kfx === 'shatter' ? 3.2 : 2.2 + Math.random() * 2.8,
        life: 0.35 + Math.random() * 0.38,
        maxLife: 0.73,
        color: i % 3 === 0 ? '#ffffff' : e.color,
        drag: 0.92,
        spark: kfx !== 'shatter',
      });
    }

    const maxGeoms = Math.max(80, Math.round(160 * this.perfScale));
    for (let g = 0; g < e.geomCount; g++) {
      if (this.geoms.length < maxGeoms) {
        const a = Math.random() * Math.PI * 2;
        const spd = 60 + Math.random() * 140;
        this.geoms.push({
          x: e.x,
          y: e.y,
          vx: Math.cos(a) * spd,
          vy: Math.sin(a) * spd,
          value: 1,
          xpValue: heavy ? 4 : 2,
          life: 11,
          angle: Math.random() * Math.PI * 2,
          magnetized: false,
          hue: heavy ? 48 : 165,
        });
      } else if (this.geoms.length > 0) {
        // Merge into a high-value Super-Geom (zero lost XP/score, 3x fewer draw calls!)
        const target = this.geoms[this.geoms.length - 1];
        target.value += 1;
        target.xpValue += heavy ? 4 : 2;
        target.life = Math.max(target.life, 10);
        target.hue = target.value >= 10 ? 305 : 48;
      }
    }

    if (e.kind === 'dreadnought' || (heavy && Math.random() < 0.28)) {
      this.spawnPowerup(e.x, e.y);
    }

    if (e.kind === 'gravityWell' && e.absorbedCount > 0) {
      const bonusGeoms = Math.min(18, e.absorbedCount * 2);
      for (let i = 0; i < bonusGeoms; i++) {
        const a = Math.random() * Math.PI * 2;
        const spd = 85 + Math.random() * 140;
        this.geoms.push({
          x: e.x,
          y: e.y,
          vx: Math.cos(a) * spd,
          vy: Math.sin(a) * spd,
          value: 2,
          xpValue: 5,
          life: 12,
          angle: Math.random() * Math.PI * 2,
          magnetized: false,
          hue: 295,
        });
      }
    }

    if (spawnChildren && newlySpawned) {
      const threat = endlessThreatScale(this.survivalTime);
      if (e.kind === 'splitter') {
        for (let i = 0; i < 3; i++) {
          newlySpawned.push(createEnemy('miniSplitter', e.x + (Math.random() - 0.5) * 20, e.y + (Math.random() - 0.5) * 20, threat));
        }
      } else if (e.kind === 'gravityWell' && e.absorbedCount < 8) {
        for (let i = 0; i < 6; i++) {
          newlySpawned.push(createEnemy('proton', e.x + (Math.random() - 0.5) * 24, e.y + (Math.random() - 0.5) * 24, threat));
        }
      }
    }
  }

  private damagePlayer(p: Player): void {
    if (p.invulnTimer > 0 || !p.alive || p.downed) return;

    if (p.shield > 0) {
      p.shield--;
      p.invulnTimer = 1.4;
      this.sound.playPlayerDamage(false);
      this.input.rumble(240, 0.7, 0.8);
      this.shakeTrauma = Math.min(1, this.shakeTrauma + 0.6);
      this.grid.applyExplosiveForce(p.x, p.y, 290, 340);
      this.shockwaves.push({
        x: p.x,
        y: p.y,
        radius: 14,
        maxRadius: 300,
        life: 0.42,
        maxLife: 0.42,
        color: '#38bdf8',
        lineWidth: 4,
        chromatic: true,
      });
      this.pushCallout(p.x, p.y - 28, 'SHIELD ABSORBED', '#38bdf8', 12);
      this.pushBackEnemies(p.x, p.y, 280);
      this.emitHud();
      return;
    }

    p.hp--;
    this.damageFlash = 0.65;
    this.multiplier = Math.max(1, Math.floor(this.multiplier * 0.65));
    this.multiplierGeoms = 0;

    if (p.hp <= 0) {
      // In Co-op, if partner is still standing, enter Revive Beacon state!
      const partnerStanding = this.coopMode && this.players.some((other) => other !== p && other.alive && !other.downed);
      if (partnerStanding) {
        p.downed = true;
        p.reviveProgress = 0;
        this.sound.playPlayerDamage(true);
        this.shakeTrauma = Math.min(1, this.shakeTrauma + 0.75);
        this.grid.applyExplosiveForce(p.x, p.y, 320, 360);
        this.pushCallout(p.x, p.y - 32, `P${p.playerIndex} DOWN — STAND IN RING TO REVIVE`, '#f43f5e', 13);
        this.emitHud();
        return;
      }

      p.alive = false;
      p.downed = true;
      this.sound.playPlayerDamage(true);
      this.input.rumble(520, 1.0, 1.0);
      this.shakeTrauma = 1.0;
      this.grid.applyExplosiveForce(p.x, p.y, 540, 560);
      this.shockwaves.push({
        x: p.x,
        y: p.y,
        radius: 16,
        maxRadius: 480,
        life: 0.7,
        maxLife: 0.7,
        color: '#f43f5e',
        lineWidth: 5,
        chromatic: true,
      });
      for (let i = 0; i < 72; i++) {
        const a = Math.random() * Math.PI * 2;
        const spd = 120 + Math.random() * 480;
        this.particles.push({
          x: p.x,
          y: p.y,
          vx: Math.cos(a) * spd,
          vy: Math.sin(a) * spd,
          size: 3 + Math.random() * 3.8,
          life: 0.95,
          maxLife: 0.95,
          color: i % 2 === 0 ? '#38bdf8' : '#f97316',
          drag: 0.94,
          spark: true,
        });
      }
      this.finishRun();
      return;
    }

    p.invulnTimer = 1.8;
    this.sound.playPlayerDamage(false);
    this.input.rumble(300, 0.8, 0.9);
    this.shakeTrauma = Math.min(1, this.shakeTrauma + 0.75);
    this.hitStopTimer = 0.05;
    this.grid.applyExplosiveForce(p.x, p.y, 350, 380);
    this.shockwaves.push({
      x: p.x,
      y: p.y,
      radius: 12,
      maxRadius: 360,
      life: 0.45,
      maxLife: 0.45,
      color: '#ef4444',
      lineWidth: 4.5,
      chromatic: true,
    });
    this.pushBackEnemies(p.x, p.y, 320);
    this.emitHud();
  }

  private pushBackEnemies(cx: number, cy: number, radius: number): void {
    for (const e of this.enemies) {
      if (e.kind === 'snakeBody') continue;
      const dx = e.x - cx;
      const dy = e.y - cy;
      const d = Math.hypot(dx, dy);
      if (d < radius && d > 1) {
        e.vx += (dx / d) * 520;
        e.vy += (dy / d) * 520;
      }
    }
  }

  private finishRun(): void {
    let isNewBest = false;
    try {
      const prev = Number(localStorage.getItem(BEST_SCORE_KEY) || '0');
      if (this.score > prev) {
        isNewBest = true;
        localStorage.setItem(BEST_SCORE_KEY, String(this.score));
      }
    } catch {
      // Ignore storage failures
    }

    const maxGunLv = Math.max(...this.players.map((pl) => pl.gunLevel));
    const tier = getGunTier(maxGunLv);
    const { newlyUnlocked } = recordRunStats({
      kills: this.kills,
      score: this.score,
      gunLevel: tier.level,
      sector: this.sector,
    });

    this.summary = {
      mode: this.coopMode ? 'CO-OP' : 'SOLO',
      score: this.score,
      bestScore: Math.max(this.bestScore, this.score),
      isNewBest,
      gunLevel: tier.level,
      gunName: tier.name,
      sector: this.sector,
      kills: this.kills,
      maxMultiplier: this.maxMultiplier,
      survivalTime: this.survivalTime,
      newlyUnlocked,
    };
    this.phase = 'gameover';
    this.emitHud();
  }

  private updateGeomsAndPowerups(dt: number): void {
    const nextGeoms: Geom[] = [];
    for (const g of this.geoms) {
      g.life -= dt;
      if (g.life <= 0) continue;
      g.angle += dt * 4.5;

      const p = this.nearestActivePlayer(g.x, g.y);
      const magRadius = (p.magnetSurgeTimer > 0 ? 3000 : 195) * this.mods.magnetRadiusMult;
      const dx = p.x - g.x;
      const dy = p.y - g.y;
      const d = Math.hypot(dx, dy);

      if (d < magRadius) g.magnetized = true;
      if (g.magnetized && d > 1) {
        const pull = p.magnetSurgeTimer > 0 ? 1150 : 760;
        g.vx = (dx / d) * pull;
        g.vy = (dy / d) * pull;
      } else {
        g.vx *= Math.pow(0.08, dt);
        g.vy *= Math.pow(0.08, dt);
      }

      g.x += g.vx * dt;
      g.y += g.vy * dt;

      if (d < p.radius + 14) {
        this.collectGeom(p, g);
        continue;
      }
      nextGeoms.push(g);
    }
    this.geoms = nextGeoms;

    const nextPowerups: PowerupDrop[] = [];
    for (const pu of this.powerups) {
      pu.life -= dt;
      pu.pulse += dt * 5;
      if (pu.life <= 0) continue;
      let picked = false;
      for (const p of this.players) {
        if (p.alive && !p.downed && Math.hypot(p.x - pu.x, p.y - pu.y) < p.radius + 22) {
          this.collectPowerup(p, pu);
          picked = true;
          break;
        }
      }
      if (!picked) nextPowerups.push(pu);
    }
    this.powerups = nextPowerups;
  }

  private collectGeom(p: Player, g: Geom): void {
    this.sound.playGeomPickup();

    // Eye candy: crisp neon absorption streamline
    if (this.streaks.length < 36) {
      this.streaks.push({
        x1: g.x,
        y1: g.y,
        x2: p.x,
        y2: p.y,
        life: 0.14,
        maxLife: 0.14,
        color: `hsl(${g.hue}, 100%, 70%)`,
      });
    }

    this.multiplierGeoms += g.value;
    const needed = 10 + Math.floor(this.multiplier * 1.6);
    if (this.multiplierGeoms >= needed) {
      this.multiplierGeoms -= needed;
      this.multiplier++;
      this.maxMultiplier = Math.max(this.maxMultiplier, this.multiplier);
    }

    p.xp += g.xpValue * this.mods.geomXpMult;
    while (p.xp >= p.xpToNext) {
      p.xp -= p.xpToNext;
      p.gunLevel++;
      p.xpToNext = xpRequiredForLevel(p.gunLevel);
      const tier = getGunTier(p.gunLevel);
      this.sound.playLevelUp();
      this.input.rumble(160, 0.45, 0.5);
      this.grid.applyExplosiveForce(p.x, p.y, 180, 310);
      this.shockwaves.push({
        x: p.x,
        y: p.y,
        radius: 14,
        maxRadius: 270,
        life: 0.46,
        maxLife: 0.46,
        color: `hsl(${tier.accentHue}, 100%, 62%)`,
        lineWidth: 3.5,
        chromatic: true,
      });
      this.levelUpBanner = {
        title: `${this.coopMode ? `P${p.playerIndex} ` : ''}LV.${tier.level} ${tier.name}`,
        subtitle: this.describeTierUnlock(tier),
        timer: 1.45,
        maxTimer: 1.45,
      };
      if (p.gunLevel % 4 === 0 && !this.pendingPerks) {
        this.pendingPerks = rollMilestonePerks();
        this.perkTimer = PERK_TIMEOUT_SEC;
      }
      this.emitHud();
    }
  }

  private describeTierUnlock(tier: ReturnType<typeof getGunTier>): string {
    const tags: string[] = [`${tier.barrels} BARRELS`];
    if (tier.pierce > 0) tags.push(`PIERCE ${tier.pierce}`);
    if (tier.ricochet > 0) tags.push(`RICOCHET ${tier.ricochet}`);
    if (tier.homingMissiles > 0) tags.push(`${tier.homingMissiles}x MISSILES`);
    if (tier.chainArcs > 0) tags.push(`ARC x${tier.chainArcs}`);
    if (tier.orbitalDrones > 0) tags.push(`${tier.orbitalDrones} DRONES`);
    return tags.slice(0, 4).join(' • ');
  }

  private collectPowerup(p: Player, pu: PowerupDrop): void {
    this.sound.playPowerup();
    this.input.rumble(120, 0.4, 0.35);
    this.grid.applyExplosiveForce(pu.x, pu.y, 130, 230);

    let label = '';
    let color = '#38bdf8';
    switch (pu.kind) {
      case 'overclock':
        p.overclockTimer = 10;
        label = 'OVERCLOCK';
        color = '#f97316';
        break;
      case 'shield':
        p.shield = Math.min(p.maxShield, p.shield + 1);
        label = 'SHIELD +1';
        color = '#38bdf8';
        break;
      case 'bomb':
        p.bombs = Math.min(p.maxBombs, p.bombs + 1);
        label = 'EMP +1';
        color = '#22c55e';
        break;
      case 'magnet':
        p.magnetSurgeTimer = 7;
        label = 'MAGNET SURGE';
        color = '#eab308';
        break;
      case 'drones':
        p.bonusDroneTimer = 14;
        label = 'DRONES ONLINE';
        color = '#ec4899';
        break;
    }

    this.pushCallout(pu.x, pu.y - 24, label, color, 12);
    this.emitHud();
  }

  private updateVfx(dt: number): void {
    this.casings = this.casings.filter((c) => {
      c.life -= dt;
      c.x += c.vx * dt;
      c.y += c.vy * dt;
      c.vx *= Math.pow(0.06, dt);
      c.vy *= Math.pow(0.06, dt);
      c.angle += c.vAngle * dt;
      return c.life > 0;
    });

    this.particles = this.particles.filter((pt) => {
      pt.life -= dt;
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.vx *= Math.pow(pt.drag, dt * 60);
      pt.vy *= Math.pow(pt.drag, dt * 60);
      return pt.life > 0;
    });

    this.shockwaves = this.shockwaves.filter((s) => {
      s.life -= dt;
      const t = 1 - Math.max(0, s.life / s.maxLife);
      s.radius = s.maxRadius * (1 - Math.pow(1 - t, 3));
      return s.life > 0;
    });

    this.arcs = this.arcs.filter((a) => {
      a.life -= dt;
      return a.life > 0;
    });

    this.streaks = this.streaks.filter((s) => {
      s.life -= dt;
      return s.life > 0;
    });

    this.lightRays = this.lightRays.filter((r) => {
      r.life -= dt;
      r.angle += r.vAngle * dt;
      return r.life > 0;
    });

    this.shards = this.shards.filter((sh) => {
      sh.life -= dt;
      sh.x += sh.vx * dt;
      sh.y += sh.vy * dt;
      sh.vx *= Math.pow(0.91, dt * 60);
      sh.vy *= Math.pow(0.91, dt * 60);
      sh.angle += sh.vAngle * dt;
      return sh.life > 0;
    });

    this.afterimages = this.afterimages.filter((ai) => {
      ai.life -= dt;
      return ai.life > 0;
    });

    this.lensFlares = this.lensFlares.filter((lf) => {
      lf.life -= dt;
      return lf.life > 0;
    });

    this.texts = this.texts.filter((t) => {
      t.life -= dt;
      t.y += t.vy * dt;
      return t.life > 0;
    });
  }

  private updateCamera(dt: number, inp: ReturnType<InputManager['poll']>): void {
    let targetX = this.p1.x;
    let targetY = this.p1.y;

    if (this.coopMode && this.players.length > 1) {
      const active = this.players.filter((pl) => pl.alive);
      if (active.length > 0) {
        targetX = active.reduce((sum, pl) => sum + pl.x, 0) / active.length;
        targetY = active.reduce((sum, pl) => sum + pl.y, 0) / active.length;
      }
    } else {
      const lookAhead = 72;
      const aimDx = inp.usingStickAim ? inp.aimStickX : Math.cos(this.p1.aimAngle);
      const aimDy = inp.usingStickAim ? inp.aimStickY : Math.sin(this.p1.aimAngle);
      targetX = this.p1.x + aimDx * lookAhead;
      targetY = this.p1.y + aimDy * lookAhead;
    }

    const smooth = 1 - Math.exp(-8 * dt);
    this.camX += (targetX - this.camX) * smooth;
    this.camY += (targetY - this.camY) * smooth;

    const margin = 120;
    const invZoom = 1 / Math.max(0.36, this.camZoom);
    const halfW = this.viewW * 0.5 * invZoom;
    const halfH = this.viewH * 0.5 * invZoom;
    if (this.worldW > halfW * 2) {
      this.camX = Math.max(halfW - margin, Math.min(this.worldW - halfW + margin, this.camX));
    } else {
      this.camX = this.worldW * 0.5;
    }
    if (this.worldH > halfH * 2) {
      this.camY = Math.max(halfH - margin, Math.min(this.worldH - halfH + margin, this.camY));
    } else {
      this.camY = this.worldH * 0.5;
    }

    this.shakeTrauma = Math.max(0, this.shakeTrauma - dt * 3.0);
  }

  private findNearestEnemy(x: number, y: number, maxRange: number): Enemy | null {
    let best: Enemy | null = null;
    let bestD2 = maxRange * maxRange;
    for (const e of this.enemies) {
      if (e.spawnTimer > 0 || e.hp <= 0 || e.kind === 'snakeBody') continue;
      const dx = e.x - x;
      const dy = e.y - y;
      const d2 = dx * dx + dy * dy;
      if (d2 < bestD2) {
        bestD2 = d2;
        best = e;
      }
    }
    return best;
  }

  private spawnImpactSparks(x: number, y: number, hue: number, count: number): void {
    const maxParticles = Math.max(130, Math.round(420 * this.perfScale));
    for (let i = 0; i < count && this.particles.length < maxParticles; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 85 + Math.random() * 190;
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        size: 1.8 + Math.random() * 1.6,
        life: 0.2 + Math.random() * 0.12,
        maxLife: 0.32,
        color: i === 0 ? '#ffffff' : `hsl(${hue}, 100%, 70%)`,
        drag: 0.88,
        spark: true,
      });
    }
  }

  private render(): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.scale(this.dpr, this.dpr);

    ctx.fillStyle = '#04060b';
    ctx.fillRect(0, 0, this.viewW, this.viewH);

    const shakeAmt = this.shakeTrauma * this.shakeTrauma * 6.0;
    const shakeX = (Math.random() - 0.5) * 2 * shakeAmt;
    const shakeY = (Math.random() - 0.5) * 2 * shakeAmt;

    ctx.save();
    ctx.translate(this.viewW * 0.5 + shakeX, this.viewH * 0.5 + shakeY);
    if (Math.abs(this.camZoom - 1) > 0.001) {
      ctx.scale(this.camZoom, this.camZoom);
    }
    ctx.translate(-Math.round(this.camX), -Math.round(this.camY));

    const invZoom = 1 / Math.max(0.36, this.camZoom);
    const viewLeft = this.camX - this.viewW * 0.5 * invZoom - 100;
    const viewTop = this.camY - this.viewH * 0.5 * invZoom - 100;
    const viewRight = this.camX + this.viewW * 0.5 * invZoom + 100;
    const viewBottom = this.camY + this.viewH * 0.5 * invZoom + 100;

    // 1. Tactical Carbon-Plate Floor + Parallax Depth + Beat-Synced Additive Warping Grid
    const modeDef = getArcadeMode(this.arcadeMode);
    let baseHue = (modeDef.baseHue + (this.sector - 1) * 18) % 360;
    if (this.currentBiomeIdx > 0) {
      const bHue = BIOMES[this.currentBiomeIdx].hue;
      const diff = ((bHue - baseHue + 540) % 360) - 180;
      baseHue = (baseHue + diff * 0.35 + 360) % 360;
    }
    const sectorHue = this.feverTimer > 0 ? (baseHue + this.survivalTime * 120) % 360 : baseHue;
    this.grid.render(ctx, viewLeft, viewTop, viewRight, viewBottom, sectorHue, this.camX, this.camY, this.lastBeat, this.perfScale);

    // 1b. CONQUEST Mode Capture Zone Beacon Ring
    if (this.phase !== 'title' && this.arcadeMode === 'conquest' && this.captureZone) {
      const cz = this.captureZone;
      ctx.save();
      ctx.translate(cz.x, cz.y);
      ctx.globalCompositeOperation = 'lighter';
      drawHueGlow(ctx, 0, 0, cz.radius * 1.45, 36, 0.22 + cz.progress * 0.28 + this.lastBeat.kickPulse * 0.1);
      ctx.strokeStyle = 'rgba(245, 158, 11, 0.35)';
      ctx.lineWidth = 3;
      ctx.setLineDash([12, 10]);
      ctx.lineDashOffset = -this.survivalTime * 42;
      ctx.beginPath();
      ctx.arc(0, 0, cz.radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      if (cz.progress > 0.01) {
        ctx.strokeStyle = '#fde047';
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.arc(0, 0, cz.radius - 6, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * cz.progress);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 2. Dynamic Muzzle Flash + Survivor Ambient Light Pools (Cached HDR Glow Sprites — zero GC!)
    if (this.phase !== 'title') {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (const p of this.players) {
        if (!p.alive || p.downed) continue;
        const tier = getGunTier(p.gunLevel);
        const hue = p.playerIndex === 2 ? 28 : this.feverTimer > 0 ? sectorHue : tier.accentHue;
        drawHueGlow(ctx, p.x, p.y, 138, hue, 0.28 + this.lastBeat.kickPulse * 0.08);
        if (p.dashTimer > 0 || Math.hypot(p.vx, p.vy) > 190) {
          const tx = p.x - Math.cos(p.aimAngle) * 18;
          const ty = p.y - Math.sin(p.aimAngle) * 18;
          drawHueGlow(ctx, tx, ty, p.dashTimer > 0 ? 78 : 44, p.dashTimer > 0 ? 195 : hue, p.dashTimer > 0 ? 0.65 : 0.3);
        }

        if (p.muzzleFlash > 0.02) {
          const lx = p.x + Math.cos(p.aimAngle) * 30;
          const ly = p.y + Math.sin(p.aimAngle) * 30;
          drawHueGlow(ctx, lx, ly, 210, hue, 0.54 * p.muzzleFlash);
          if (p.muzzleFlash > 0.18) {
            // Crisp 4-point JWST-style anamorphic muzzle starburst
            const flareLen = (16 + p.gunLevel * 0.9) * p.muzzleFlash;
            ctx.save();
            ctx.translate(lx, ly);
            ctx.rotate(p.aimAngle);
            ctx.strokeStyle = `rgba(255, 255, 255, ${(0.85 * p.muzzleFlash).toFixed(2)})`;
            ctx.lineWidth = 2.0;
            ctx.beginPath();
            ctx.moveTo(-flareLen * 0.35, 0);
            ctx.lineTo(flareLen * 1.45, 0);
            ctx.moveTo(0, -flareLen * 0.72);
            ctx.lineTo(0, flareLen * 0.72);
            ctx.stroke();
            ctx.restore();
          }
        }
      }

      // Dynamic floor light pools beneath boss/heavy enemies & powerups
      if (this.visualSettings.fxQuality !== 'standard' && this.perfScale > 0.5) {
        for (const e of this.enemies) {
          if (e.spawnTimer > 0) continue;
          if (e.kind !== 'juggernaut' && e.kind !== 'dreadnought' && e.kind !== 'gravityWell' && e.kind !== 'stalker') continue;
          if (e.x < viewLeft || e.x > viewRight || e.y < viewTop || e.y > viewBottom) continue;
          drawColorGlow(ctx, e.x, e.y, e.radius * 3.4, e.color, 0.3);
        }
        for (const pu of this.powerups) {
          drawHueGlow(ctx, pu.x, pu.y, 76, 198, 0.34);
        }
      }
      ctx.restore();
    }

    // 3. Co-op Squad Synergy Tether
    if (this.coopMode && this.players.length === 2 && this.phase !== 'title') {
      const [a, b] = this.players;
      if (a.alive && b.alive && !a.downed && !b.downed) {
        const dist = Math.hypot(a.x - b.x, a.y - b.y);
        if (dist < 260) {
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          const grad = ctx.createLinearGradient(a.x, a.y, b.x, b.y);
          grad.addColorStop(0, 'rgba(56, 189, 248, 0.35)');
          grad.addColorStop(1, 'rgba(249, 115, 22, 0.35)');
          ctx.strokeStyle = grad;
          ctx.lineWidth = 2;
          ctx.setLineDash([8, 8]);
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
          ctx.stroke();
          ctx.restore();
        }
      }
    }

    // 4. Shell Casings
    for (const c of this.casings) {
      ctx.save();
      ctx.translate(c.x, c.y);
      ctx.rotate(c.angle);
      ctx.globalAlpha = Math.min(1, c.life / c.maxLife);
      ctx.fillStyle = `hsl(${c.hue}, 95%, 65%)`;
      ctx.fillRect(-3.5, -1.4, 7, 2.8);
      ctx.restore();
    }

    // 5. Geoms + Absorption Streamlines
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const s of this.streaks) {
      ctx.globalAlpha = (s.life / s.maxLife) * 0.7;
      ctx.strokeStyle = s.color;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(s.x1, s.y1);
      ctx.lineTo(s.x2, s.y2);
      ctx.stroke();
    }
    for (const g of this.geoms) {
      if (g.x < viewLeft || g.x > viewRight || g.y < viewTop || g.y > viewBottom) continue;
      const isSuper = g.value > 1;
      const sz = isSuper ? (g.value >= 10 ? 1.55 : 1.28) : 1;
      if (isSuper) {
        drawHueGlow(ctx, g.x, g.y, 18 * sz, g.hue, 0.42);
      }
      ctx.save();
      ctx.translate(g.x, g.y);
      ctx.rotate(g.angle);
      ctx.globalAlpha = g.life < 2 ? Math.abs(Math.sin(g.life * 12)) : 0.95;
      ctx.strokeStyle = `hsl(${g.hue}, 100%, ${isSuper ? 76 : 68}%)`;
      ctx.fillStyle = `hsla(${g.hue}, 100%, 62%, ${isSuper ? 0.5 : 0.32})`;
      ctx.lineWidth = isSuper ? 2.2 : 1.8;
      ctx.beginPath();
      ctx.moveTo(0, -7 * sz);
      ctx.lineTo(5.2 * sz, 0);
      ctx.lineTo(0, 7 * sz);
      ctx.lineTo(-5.2 * sz, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      if (isSuper) {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
        ctx.beginPath();
        ctx.moveTo(0, -3.2 * sz);
        ctx.lineTo(2.4 * sz, 0);
        ctx.lineTo(0, 3.2 * sz);
        ctx.lineTo(-2.4 * sz, 0);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }
    ctx.restore();

    // 6. Live Arena Powerups & Volatile Plasma Cores (shoot to chain-detonate!)
    for (const pu of this.powerups) {
      this.renderPowerup(ctx, pu);
    }
    for (const vc of this.volatileCores) {
      const dmgRatio = 1 - Math.max(0, vc.hp / vc.maxHp);
      const pulse = 1 + Math.sin(vc.pulse * 2) * 0.12 + dmgRatio * 0.18;
      ctx.save();
      ctx.translate(vc.x, vc.y);
      ctx.globalCompositeOperation = 'lighter';

      // Outer blast-preview dashed ring
      ctx.strokeStyle = dmgRatio > 0.3 ? 'rgba(251, 146, 60, 0.55)' : 'rgba(250, 204, 21, 0.32)';
      ctx.lineWidth = 1.6;
      ctx.setLineDash([6, 6]);
      ctx.beginPath();
      ctx.arc(0, 0, vc.radius * 1.95 * pulse, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      // Rotating amber/cyan plasma octahedron core with cached HDR bloom
      const r = vc.radius * pulse;
      drawHueGlow(ctx, 0, 0, r * 3.1, dmgRatio > 0.4 ? 10 : 42, 0.52 + dmgRatio * 0.25);
      ctx.rotate(vc.pulse * 0.55);
      ctx.fillStyle = 'rgba(251, 191, 36, 0.28)';
      ctx.strokeStyle = dmgRatio > 0.4 ? '#ff5555' : '#fbbf24';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        const rad = i % 2 === 0 ? r : r * 0.62;
        const px = Math.cos(a) * rad;
        const py = Math.sin(a) * rad;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // White-hot unstable inner nucleus
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 7. Shockwaves (Additive + Chromatic Tri-Rings + HDR Plasma Bloom Flash!)
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const s of this.shockwaves) {
      const alpha = Math.max(0, s.life / s.maxLife);
      if (alpha > 0.35 && this.perfScale > 0.48) {
        const flashAmt = (alpha - 0.35) / 0.65;
        drawColorGlow(ctx, s.x, s.y, Math.min(260, s.maxRadius * 0.72), s.color, flashAmt * (s.chromatic ? 0.58 : 0.34));
      }
      if (s.chromatic) {
        ctx.globalAlpha = alpha * 0.55;
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = s.lineWidth * 1.3;
        ctx.beginPath();
        ctx.arc(s.x - 4, s.y, s.radius * 1.015, 0, Math.PI * 2);
        ctx.stroke();

        ctx.strokeStyle = '#f97316';
        ctx.beginPath();
        ctx.arc(s.x + 4, s.y, Math.max(2, s.radius * 0.985), 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = s.color;
      ctx.lineWidth = s.lineWidth;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.radius, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();

    // 8. Player Bullets + Additive Bloom + White-Hot Laser Core Filament
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';
    const drawBulletHalo = this.perfScale >= 0.6;
    for (const b of this.bullets) {
      if (b.fromEnemy) continue;
      if (b.x < viewLeft || b.x > viewRight || b.y < viewTop || b.y > viewBottom) continue;
      const color = `hsl(${b.hue}, 100%, ${b.isCrit ? 76 : 62}%)`;
      if (drawBulletHalo && b.trail && b.trail.length > 1) {
        ctx.strokeStyle = `hsla(${b.hue}, 100%, 56%, 0.28)`;
        ctx.lineWidth = b.radius * 0.8;
        ctx.beginPath();
        for (let i = 0; i < b.trail.length; i++) {
          const pt = b.trail[i];
          if (i === 0) ctx.moveTo(pt.x, pt.y);
          else ctx.lineTo(pt.x, pt.y);
        }
        ctx.stroke();
      }

      if (drawBulletHalo) {
        ctx.strokeStyle = `hsla(${b.hue}, 100%, 54%, 0.2)`;
        ctx.lineWidth = b.radius * (b.isCrit ? 2.4 : 1.9);
        ctx.beginPath();
        ctx.moveTo(b.prevX, b.prevY);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }

      ctx.strokeStyle = color;
      ctx.lineWidth = b.radius * (b.isCrit ? 1.2 : 0.95);
      ctx.beginPath();
      ctx.moveTo(b.prevX, b.prevY);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();

      if (b.isCrit || (drawBulletHalo && b.radius >= 5)) {
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
        ctx.lineWidth = Math.max(1.2, b.radius * 0.36);
        ctx.beginPath();
        ctx.moveTo(b.prevX, b.prevY);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }
    }
    ctx.restore();

    // 9. Additive Neon Particles & Sparks (viewport-culled, rendered beneath enemies!)
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const pt of this.particles) {
      if (pt.x < viewLeft || pt.x > viewRight || pt.y < viewTop || pt.y > viewBottom) continue;
      ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife) * 0.8;
      if (pt.spark) {
        ctx.strokeStyle = pt.color;
        ctx.lineWidth = pt.size * 0.8;
        ctx.beginPath();
        ctx.moveTo(pt.x, pt.y);
        ctx.lineTo(pt.x - pt.vx * 0.028, pt.y - pt.vy * 0.028);
        ctx.stroke();
      } else {
        ctx.fillStyle = pt.color;
        const d = pt.size * 1.9;
        ctx.fillRect(pt.x - d * 0.5, pt.y - d * 0.5, d, d);
      }
    }
    ctx.restore();

    // 10. Chain Lightning Arcs
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const arc of this.arcs) {
      const alpha = arc.life / arc.maxLife;
      ctx.globalAlpha = alpha * 0.35;
      ctx.strokeStyle = arc.color;
      ctx.lineWidth = 6;
      ctx.beginPath();
      arc.points.forEach((pt, idx) => {
        if (idx === 0) ctx.moveTo(pt.x, pt.y);
        else {
          const prev = arc.points[idx - 1];
          const mx = (prev.x + pt.x) * 0.5 + (Math.random() - 0.5) * 20;
          const my = (prev.y + pt.y) * 0.5 + (Math.random() - 0.5) * 20;
          ctx.lineTo(mx, my);
          ctx.lineTo(pt.x, pt.y);
        }
      });
      ctx.stroke();

      ctx.globalAlpha = alpha * 0.9;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.8;
      ctx.stroke();
    }
    ctx.restore();

    // 11. HIGH-PROMINENCE ENEMIES (drawn ON TOP of bullets & particles so they always pop!)
    for (const e of this.enemies) {
      if (e.x < viewLeft || e.x > viewRight || e.y < viewTop || e.y > viewBottom) continue;
      renderEnemy(ctx, e, this.lastBeat.kickPulse);
      if (e.isHvt && e.spawnTimer <= 0) {
        const rr = e.radius + 16 + Math.sin(this.survivalTime * 10) * 3;
        ctx.save();
        ctx.translate(e.x, e.y);
        ctx.rotate(this.survivalTime * 2.2);
        ctx.strokeStyle = '#fde047';
        ctx.lineWidth = 2.6;
        ctx.setLineDash([10, 6]);
        ctx.beginPath();
        ctx.arc(0, 0, rr, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
        for (let k = 0; k < 4; k++) {
          const a = (k * Math.PI) / 2;
          ctx.beginPath();
          ctx.moveTo(Math.cos(a) * (rr - 4), Math.sin(a) * (rr - 4));
          ctx.lineTo(Math.cos(a) * (rr + 8), Math.sin(a) * (rr + 8));
          ctx.stroke();
        }
        ctx.restore();
      }
    }

    // 12. Enemy Projectiles (blazing crimson/white HDR orbs — zero shadowBlur!)
    ctx.save();
    for (const b of this.bullets) {
      if (!b.fromEnemy) continue;
      if (b.x < viewLeft || b.x > viewRight || b.y < viewTop || b.y > viewBottom) continue;
      ctx.globalCompositeOperation = 'lighter';
      drawHueGlow(ctx, b.x, b.y, b.radius * 3.1, 345, 0.72);
      ctx.globalCompositeOperation = 'source-over';
      ctx.fillStyle = '#ff2e63';
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.radius * 1.15, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.radius * 0.55, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // 13. Volumetric Light Rays, Anamorphic Lens Flares, Spinning Polygon Shards & Dash Ghosts
    if (this.lightRays.length > 0 || this.shards.length > 0 || this.afterimages.length > 0 || this.lensFlares.length > 0) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';

      // Anamorphic sci-fi horizontal lens flare streaks + JWST starburst core
      for (const lf of this.lensFlares) {
        const a = Math.max(0, lf.life / lf.maxLife);
        const halfW = lf.width * 0.5 * (1.15 - a * 0.25);
        const grad = ctx.createLinearGradient(lf.x - halfW, lf.y, lf.x + halfW, lf.y);
        grad.addColorStop(0, 'rgba(0,0,0,0)');
        grad.addColorStop(0.35, lf.color);
        grad.addColorStop(0.5, '#ffffff');
        grad.addColorStop(0.65, lf.color);
        grad.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.globalAlpha = a * 0.85;
        ctx.strokeStyle = grad;
        ctx.lineWidth = 4.5 * a;
        ctx.beginPath();
        ctx.moveTo(lf.x - halfW, lf.y);
        ctx.lineTo(lf.x + halfW, lf.y);
        ctx.stroke();

        // Bright central JWST 6-point flare star
        const r = 34 * a;
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.6 * a;
        ctx.beginPath();
        for (let k = 0; k < 3; k++) {
          const ang = (k / 3) * Math.PI + Math.PI / 6;
          ctx.moveTo(lf.x - Math.cos(ang) * r, lf.y - Math.sin(ang) * r);
          ctx.lineTo(lf.x + Math.cos(ang) * r, lf.y + Math.sin(ang) * r);
        }
        ctx.stroke();
      }

      // Volumetric additive light shafts
      for (const r of this.lightRays) {
        const a = Math.max(0, r.life / r.maxLife);
        const len = r.length * (1.2 - a * 0.3);
        const ex = r.x + Math.cos(r.angle) * len;
        const ey = r.y + Math.sin(r.angle) * len;
        const grad = ctx.createLinearGradient(r.x, r.y, ex, ey);
        grad.addColorStop(0, '#ffffff');
        grad.addColorStop(0.25, r.color);
        grad.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.globalAlpha = a * 0.72;
        ctx.strokeStyle = grad;
        ctx.lineWidth = r.width * a;
        ctx.beginPath();
        ctx.moveTo(r.x, r.y);
        ctx.lineTo(ex, ey);
        ctx.stroke();
      }

      // Spinning fractured wireframe triangle shards
      for (const sh of this.shards) {
        const a = Math.max(0, sh.life / sh.maxLife);
        ctx.save();
        ctx.translate(sh.x, sh.y);
        ctx.rotate(sh.angle);
        ctx.globalAlpha = a * 0.9;
        ctx.strokeStyle = sh.color;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(sh.size, 0);
        ctx.lineTo(-sh.size * 0.7, -sh.size * 0.6);
        ctx.lineTo(-sh.size * 0.7, sh.size * 0.6);
        ctx.closePath();
        ctx.stroke();
        ctx.restore();
      }

      // Holographic Dash Ghost Afterimages
      for (const ai of this.afterimages) {
        const a = Math.max(0, ai.life / ai.maxLife);
        ctx.save();
        ctx.translate(ai.x, ai.y);
        ctx.rotate(ai.angle);
        ctx.globalAlpha = a * 0.55;
        ctx.strokeStyle = ai.color;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(-10, -13, 15, 26, 6);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(1, 0, 8.5, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
      ctx.restore();
    }

    // 14. Survivors + Custom Halos + Revive Beacons
    if (this.phase !== 'title') {
      for (const p of this.players) {
        if (p.downed && this.coopMode) {
          this.renderReviveBeacon(ctx, p);
        } else if (p.alive) {
          this.renderSurvivor(ctx, p);
        }
      }
    }

    // 15. Compact, fast-fading floating callouts (never blocks view of enemies)
    for (const t of this.texts) {
      const ratio = Math.max(0, t.life / t.maxLife);
      ctx.save();
      ctx.globalAlpha = Math.pow(ratio, 1.35) * 0.88;
      ctx.font = `700 ${t.size}px "Chakra Petch", "JetBrains Mono", sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillStyle = t.color;
      ctx.fillText(t.text, t.x, t.y);
      ctx.restore();
    }

    ctx.restore(); // End world transform

    // 16. Cyber Speed Lines (during Dash or Overclock!)
    const speedIntensity = Math.max(this.speedLinesAlpha, this.p1.overclockTimer > 0 ? 0.25 : 0);
    if (this.phase === 'playing' && speedIntensity > 0.04) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const cx = this.viewW * 0.5;
      const cy = this.viewH * 0.5;
      const outerR = Math.hypot(cx, cy);
      ctx.strokeStyle = this.p1.overclockTimer > 0 ? 'rgba(249, 115, 22, 0.35)' : 'rgba(56, 189, 248, 0.38)';
      ctx.lineWidth = 1.6;
      ctx.globalAlpha = speedIntensity * 0.65;
      for (let i = 0; i < 20; i++) {
        const a = (i / 20) * Math.PI * 2 + this.survivalTime * 1.4;
        const innerR = outerR * (0.64 + (i % 3) * 0.06);
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * innerR, cy + Math.sin(a) * innerR);
        ctx.lineTo(cx + Math.cos(a) * outerR, cy + Math.sin(a) * outerR);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 17. Screen-space vignette + Last-Hull Adrenaline Heartbeat + flashes
    const vig = ctx.createRadialGradient(
      this.viewW * 0.5,
      this.viewH * 0.5,
      Math.min(this.viewW, this.viewH) * 0.38,
      this.viewW * 0.5,
      this.viewH * 0.5,
      Math.hypot(this.viewW, this.viewH) * 0.62
    );
    vig.addColorStop(0, 'rgba(0, 0, 0, 0)');
    vig.addColorStop(1, 'rgba(2, 5, 11, 0.5)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, this.viewW, this.viewH);

    // Last-Hull Adrenaline Heartbeat edge glow when at 1 HP & 0 Shield
    if (this.phase === 'playing' && this.p1.alive && this.p1.hp === 1 && this.p1.shield === 0) {
      const pulse = 0.5 + 0.5 * Math.sin(this.survivalTime * 7.5);
      const heart = ctx.createRadialGradient(
        this.viewW * 0.5,
        this.viewH * 0.5,
        Math.min(this.viewW, this.viewH) * 0.35,
        this.viewW * 0.5,
        this.viewH * 0.5,
        Math.hypot(this.viewW, this.viewH) * 0.6
      );
      heart.addColorStop(0, 'rgba(0, 0, 0, 0)');
      heart.addColorStop(1, `rgba(244, 63, 94, ${(0.12 + pulse * 0.22).toFixed(2)})`);
      ctx.fillStyle = heart;
      ctx.fillRect(0, 0, this.viewW, this.viewH);
    }

    if (this.damageFlash > 0.01) {
      ctx.fillStyle = `rgba(244, 63, 94, ${(this.damageFlash * 0.32).toFixed(2)})`;
      ctx.fillRect(0, 0, this.viewW, this.viewH);
    }
    if (this.empFlash > 0.01) {
      ctx.fillStyle = `rgba(56, 189, 248, ${(this.empFlash * 0.22).toFixed(2)})`;
      ctx.fillRect(0, 0, this.viewW, this.viewH);
    }
    if (this.chromaticFlash > 0.02) {
      const cf = this.chromaticFlash;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = `rgba(56, 189, 248, ${(cf * 0.14).toFixed(2)})`;
      ctx.fillRect(0, 0, 18 + cf * 24, this.viewH);
      ctx.fillStyle = `rgba(244, 63, 94, ${(cf * 0.14).toFixed(2)})`;
      ctx.fillRect(this.viewW - (18 + cf * 24), 0, 18 + cf * 24, this.viewH);
      ctx.restore();
    }
    if (this.phase === 'playing' && this.feverTimer > 0) {
      const fHue = (this.survivalTime * 180) % 360;
      const feverEdge = ctx.createRadialGradient(
        this.viewW * 0.5,
        this.viewH * 0.5,
        Math.min(this.viewW, this.viewH) * 0.42,
        this.viewW * 0.5,
        this.viewH * 0.5,
        Math.hypot(this.viewW, this.viewH) * 0.62
      );
      feverEdge.addColorStop(0, 'rgba(0, 0, 0, 0)');
      feverEdge.addColorStop(1, `hsla(${Math.round(fHue)}, 100%, 60%, 0.16)`);
      ctx.fillStyle = feverEdge;
      ctx.fillRect(0, 0, this.viewW, this.viewH);
    }

    // 17b. Subtle PSP-style Screen-Edge Beat Spectrum Equalizer (ultra-low profile, never blocks enemies)
    if (this.phase === 'playing' && this.sound.musicEnabled && !this.sound.muted) {
      const spec = this.lastBeat.spectrum;
      const bands = spec.length;
      const totalW = Math.min(this.viewW * 0.68, 640);
      const halfW = totalW * 0.5;
      const barStep = halfW / bands;
      const barW = Math.max(2, barStep * 0.56);
      const cx = this.viewW * 0.5;
      const baseY = this.viewH - 2;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < bands; i++) {
        const energy = Math.min(1, spec[i]);
        if (energy < 0.03) continue;
        const h = 3 + energy * 22;
        const hue = (sectorHue + i * 8) % 360;
        const alpha = (0.14 + energy * 0.34).toFixed(2);
        ctx.fillStyle = `hsla(${hue}, 100%, 66%, ${alpha})`;
        // Mirrored right & left from center
        const offset = (i + 0.5) * barStep;
        ctx.fillRect(cx + offset - barW * 0.5, baseY - h, barW, h);
        ctx.fillRect(cx - offset - barW * 0.5, baseY - h, barW, h);
      }
      ctx.restore();
    }

    if (this.phase === 'playing') {
      // Off-screen objective directional indicator for Conquest zone / Hunter HVT
      let objTarget: { x: number; y: number; color: string; label: string } | null = null;
      if (this.arcadeMode === 'conquest' && this.captureZone) {
        objTarget = { x: this.captureZone.x, y: this.captureZone.y, color: '#f59e0b', label: 'ZONE' };
      } else if (this.arcadeMode === 'hunter' && this.hvtId !== null) {
        const hvt = this.enemies.find((e) => e.id === this.hvtId && e.hp > 0);
        if (hvt) objTarget = { x: hvt.x, y: hvt.y, color: '#fde047', label: 'HVT' };
      }
      if (objTarget) {
        const sx = (objTarget.x - this.camX) * this.camZoom + this.viewW * 0.5;
        const sy = (objTarget.y - this.camY) * this.camZoom + this.viewH * 0.5;
        if (sx < 36 || sx > this.viewW - 36 || sy < 72 || sy > this.viewH - 72) {
          const ang = Math.atan2(sy - this.viewH * 0.5, sx - this.viewW * 0.5);
          const padX = this.viewW * 0.5 - 42;
          const padY = this.viewH * 0.5 - 82;
          const scale = Math.min(padX / Math.max(1, Math.abs(Math.cos(ang) * 1000)), padY / Math.max(1, Math.abs(Math.sin(ang) * 1000)));
          const ax = this.viewW * 0.5 + Math.cos(ang) * 1000 * scale;
          const ay = this.viewH * 0.5 + Math.sin(ang) * 1000 * scale;
          ctx.save();
          ctx.translate(ax, ay);
          ctx.rotate(ang);
          ctx.fillStyle = objTarget.color;
          ctx.beginPath();
          ctx.moveTo(12, 0);
          ctx.lineTo(-8, -7);
          ctx.lineTo(-4, 0);
          ctx.lineTo(-8, 7);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }
      }
      this.renderRadarMinimap(ctx);
      if (!this.lastUsingStickAim && !this.input.isTouchDevice && !this.input.autoAim) {
        this.renderTacticalReticle(ctx);
      }
      this.input.renderTouchSticks(ctx);
    }

    ctx.restore();
  }

  private renderRadarMinimap(ctx: CanvasRenderingContext2D): void {
    const mapW = 148;
    const mapH = Math.round(mapW * (this.worldH / this.worldW));
    const padX = 18;
    const padY = this.viewH - mapH - 22;
    const sx = mapW / this.worldW;
    const sy = mapH / this.worldH;

    ctx.save();
    ctx.translate(padX, padY);

    // Translucent tactical radar backing
    ctx.fillStyle = 'rgba(6, 11, 20, 0.62)';
    ctx.strokeStyle = this.expansionStage > 0 ? 'rgba(56, 189, 248, 0.65)' : 'rgba(148, 179, 214, 0.28)';
    ctx.lineWidth = 1.4;
    ctx.fillRect(0, 0, mapW, mapH);
    ctx.strokeRect(0, 0, mapW, mapH);

    // Current camera viewport box
    const invZoom = 1 / Math.max(0.36, this.camZoom);
    const vw = this.viewW * invZoom * sx;
    const vh = this.viewH * invZoom * sy;
    const vx = Math.max(0, Math.min(mapW - vw, this.camX * sx - vw * 0.5));
    const vy = Math.max(0, Math.min(mapH - vh, this.camY * sy - vh * 0.5));
    ctx.strokeStyle = 'rgba(226, 232, 240, 0.35)';
    ctx.lineWidth = 1;
    ctx.strokeRect(vx, vy, vw, vh);

    // Enemies (regular red dots, boss/heavies bright pink-white pings)
    for (const e of this.enemies) {
      if (e.kind === 'snakeBody') continue;
      const ex = e.x * sx;
      const ey = e.y * sy;
      const isBoss = e.kind === 'juggernaut' || e.kind === 'dreadnought' || e.kind === 'gravityWell';
      ctx.fillStyle = isBoss ? '#ff2e63' : 'rgba(251, 113, 133, 0.72)';
      const sz = isBoss ? 3.2 : 1.7;
      ctx.fillRect(ex - sz * 0.5, ey - sz * 0.5, sz, sz);
    }

    // Powerups (bright emerald/gold pings)
    ctx.fillStyle = '#22c55e';
    for (const pu of this.powerups) {
      ctx.fillRect(pu.x * sx - 1.8, pu.y * sy - 1.8, 3.6, 3.6);
    }

    // Survivors
    for (const p of this.players) {
      if (!p.alive) continue;
      ctx.fillStyle = p.playerIndex === 2 ? '#f97316' : '#38bdf8';
      ctx.beginPath();
      ctx.arc(p.x * sx, p.y * sy, 2.8, 0, Math.PI * 2);
      ctx.fill();
    }

    // Arena size & expansion stage label
    ctx.fillStyle = this.expansionStage > 0 ? '#38bdf8' : 'rgba(148, 163, 184, 0.75)';
    ctx.font = '700 9px "JetBrains Mono", monospace';
    ctx.textAlign = 'left';
    const label =
      this.expansionStage > 0
        ? `ARENA +${this.expansionStage} (${this.worldW}×${this.worldH})`
        : `ARENA ${this.worldW}×${this.worldH}`;
    ctx.fillText(label, 0, mapH + 12);

    ctx.restore();
  }

  private renderReviveBeacon(ctx: CanvasRenderingContext2D, p: Player): void {
    ctx.save();
    ctx.translate(p.x, p.y);
    const pulse = 1 + Math.sin(this.survivalTime * 8) * 0.08;
    ctx.strokeStyle = 'rgba(244, 63, 94, 0.7)';
    ctx.lineWidth = 2.2;
    ctx.setLineDash([8, 6]);
    ctx.beginPath();
    ctx.arc(0, 0, 56 * pulse, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    if (p.reviveProgress > 0) {
      ctx.strokeStyle = '#22c55e';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(0, 0, 56, -Math.PI * 0.5, -Math.PI * 0.5 + Math.PI * 2 * p.reviveProgress);
      ctx.stroke();
    }

    ctx.fillStyle = '#fda4af';
    ctx.font = '700 11px "Chakra Petch", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(`REVIVE P${p.playerIndex}`, 0, 4);
    ctx.restore();
  }

  private renderTacticalReticle(ctx: CanvasRenderingContext2D): void {
    const x = this.lastAimScreenX;
    const y = this.lastAimScreenY;
    const p = this.p1;
    const tier = getGunTier(p.gunLevel);
    const accent = `hsl(${tier.accentHue}, 100%, 66%)`;
    const r = 13 + p.recoil * 1.4;
    const dashPct = Math.max(0, Math.min(1, 1 - p.dashCooldown / (1.65 * this.mods.dashCooldownMult)));

    ctx.save();
    ctx.translate(x, y);
    ctx.strokeStyle = dashPct >= 1 ? 'rgba(56, 189, 248, 0.5)' : 'rgba(148, 163, 184, 0.35)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(0, 0, r + 6, -Math.PI * 0.5, -Math.PI * 0.5 + Math.PI * 2 * dashPct);
    ctx.stroke();

    ctx.strokeStyle = accent;
    ctx.lineWidth = 1.8;
    const gap = r * 0.55;
    const len = 6;
    ctx.beginPath();
    ctx.moveTo(-gap - len, 0);
    ctx.lineTo(-gap, 0);
    ctx.moveTo(gap, 0);
    ctx.lineTo(gap + len, 0);
    ctx.moveTo(0, -gap - len);
    ctx.lineTo(0, -gap);
    ctx.moveTo(0, gap);
    ctx.lineTo(0, gap + len);
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(0, 0, 1.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  private renderSurvivor(ctx: CanvasRenderingContext2D, p: Player): void {
    const tier = getGunTier(p.gunLevel);
    const accent = p.playerIndex === 2 ? '#f97316' : `hsl(${tier.accentHue}, 100%, 64%)`;
    const trailColor = this.getPlayerTrailColor(p);
    const speedMag = Math.hypot(p.vx, p.vy);
    const isOverclock = p.overclockTimer > 0;
    const visorColor = isOverclock ? '#f97316' : trailColor;

    // 1. Diegetic Holographic Stance Ring & Aim Chevron on the Arena Floor
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = p.playerIndex === 2 ? 'rgba(249, 115, 22, 0.28)' : 'rgba(56, 189, 248, 0.26)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(0, 0, 21, p.aimAngle - 0.85, p.aimAngle + 0.85);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, 21, p.aimAngle + Math.PI - 0.45, p.aimAngle + Math.PI + 0.45);
    ctx.stroke();
    ctx.restore();

    // 2. Flowing Holographic Cyber-Energy Cape / Scarf (whips behind the exosuit!)
    if (p.cape && p.cape.length > 1) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      // Soft outer energy scarf glow
      for (let i = 0; i < p.cape.length - 1; i++) {
        const a = p.cape[i];
        const b = p.cape[i + 1];
        const frac = 1 - i / p.cape.length;
        ctx.strokeStyle = trailColor;
        ctx.globalAlpha = frac * 0.38;
        ctx.lineWidth = 12 * frac + 2;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();

        // Crisp white-neon inner silk ribbon
        ctx.strokeStyle = i < 2 ? '#ffffff' : trailColor;
        ctx.globalAlpha = frac * 0.78;
        ctx.lineWidth = 4.2 * frac + 0.8;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 3. Subtle Tactical Laser Sightline
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const lx1 = p.x + Math.cos(p.aimAngle) * 26;
    const ly1 = p.y + Math.sin(p.aimAngle) * 26;
    const lx2 = p.x + Math.cos(p.aimAngle) * 225;
    const ly2 = p.y + Math.sin(p.aimAngle) * 225;
    const lgrad = ctx.createLinearGradient(lx1, ly1, lx2, ly2);
    lgrad.addColorStop(0, p.playerIndex === 2 ? 'rgba(249, 115, 22, 0.36)' : `hsla(${tier.accentHue}, 100%, 68%, 0.36)`);
    lgrad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.strokeStyle = lgrad;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(lx1, ly1);
    ctx.lineTo(lx2, ly2);
    ctx.stroke();
    ctx.restore();

    // 4. Unlockable Armory Halo FX
    if (this.loadout.halo !== 'none') {
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = trailColor;
      ctx.lineWidth = 1.6;
      if (this.loadout.halo === 'crown') {
        ctx.rotate(this.survivalTime * 2.1);
        ctx.globalAlpha = 0.68;
        ctx.beginPath();
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2;
          const rx = Math.cos(a) * 29;
          const ry = Math.sin(a) * 29;
          if (i === 0) ctx.moveTo(rx, ry);
          else ctx.lineTo(rx, ry);
        }
        ctx.closePath();
        ctx.stroke();
      } else if (this.loadout.halo === 'glyphs') {
        ctx.rotate(this.survivalTime * 2.4);
        ctx.globalAlpha = 0.68;
        ctx.beginPath();
        ctx.arc(0, 0, 30, 0, Math.PI * 0.65);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(0, 0, 30, Math.PI, Math.PI * 1.65);
        ctx.stroke();
        ctx.rotate(-this.survivalTime * 4.8);
        ctx.strokeStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(0, 0, 35, 0, Math.PI * 0.45);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 5. Upgraded Orbital Cyber-Bit Sentinel Drones
    const totalDrones = tier.orbitalDrones + (p.bonusDroneTimer > 0 ? 2 : 0);
    for (let i = 0; i < totalDrones; i++) {
      const a = this.droneOrbitAngle + (i / totalDrones) * Math.PI * 2;
      const dx = p.x + Math.cos(a) * 54;
      const dy = p.y + Math.sin(a) * 54;
      ctx.save();
      ctx.translate(dx, dy);
      ctx.rotate(a + Math.PI * 0.5);
      ctx.fillStyle = '#070d18';
      ctx.strokeStyle = accent;
      ctx.lineWidth = 2;
      ctx.shadowColor = accent;
      ctx.shadowBlur = 12;
      ctx.beginPath();
      ctx.moveTo(10, 0);
      ctx.lineTo(-7, -7);
      ctx.lineTo(-3, 0);
      ctx.lineTo(-7, 7);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(1, 0, 2.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 6. Main Cyber-Exosuit Vanguard Chassis
    ctx.save();
    ctx.translate(p.x, p.y);
    if (p.invulnTimer > 0 && Math.floor(p.invulnTimer * 18) % 2 === 0) {
      ctx.globalAlpha = 0.45;
    }

    // Faceted Hexagonal Aegis Energy Shield
    if (p.shield > 0) {
      ctx.save();
      ctx.rotate(this.survivalTime * 0.7);
      const sr = p.radius + 14;
      ctx.strokeStyle = p.playerIndex === 2 ? '#f97316' : '#38bdf8';
      ctx.fillStyle = p.playerIndex === 2 ? 'rgba(249, 115, 22, 0.08)' : 'rgba(56, 189, 248, 0.09)';
      ctx.lineWidth = p.shield >= 2 ? 2.6 : 1.7;
      ctx.shadowColor = p.playerIndex === 2 ? '#f97316' : '#38bdf8';
      ctx.shadowBlur = 14;
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        const hx = Math.cos(a) * sr;
        const hy = Math.sin(a) * sr;
        if (i === 0) ctx.moveTo(hx, hy);
        else ctx.lineTo(hx, hy);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // Co-op P1 / P2 tag
    if (this.coopMode) {
      ctx.fillStyle = p.playerIndex === 2 ? '#fb923c' : '#7dd3fc';
      ctx.font = '700 10px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText(`P${p.playerIndex}`, 0, -28);
    }

    ctx.rotate(p.aimAngle + (p.bankAngle ?? 0));

    const bob = Math.sin(p.stridePhase) * 1.4;
    const recoilOffset = -p.recoil;

    // 6a. Dual Ion Backpack Thruster Plumes (reactive to speed & dash!)
    const thrustPower = p.dashTimer > 0 ? 1.85 : Math.min(1, speedMag / 340);
    if (thrustPower > 0.08) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const flameLen = (10 + thrustPower * 18) * (0.85 + Math.random() * 0.3);
      for (const ty of [-6.5, 6.5]) {
        const fgrad = ctx.createLinearGradient(-11, ty, -11 - flameLen, ty);
        fgrad.addColorStop(0, '#ffffff');
        fgrad.addColorStop(0.35, visorColor);
        fgrad.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = fgrad;
        ctx.beginPath();
        ctx.moveTo(-10, ty - 2.6);
        ctx.lineTo(-10 - flameLen, ty);
        ctx.lineTo(-10, ty + 2.6);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }

    // 6b. 4-Stage Visually Evolving Heavy Weapon Rig
    ctx.save();
    ctx.translate(recoilOffset, 0);
    ctx.strokeStyle = accent;
    ctx.fillStyle = '#0a1220';
    ctx.lineWidth = 1.9;
    ctx.shadowColor = accent;
    ctx.shadowBlur = 12;

    const barrelLen = 20 + Math.min(tier.level, 25) * 0.48;
    if (tier.level < 5) {
      // Stage 1: Sleek Beveled Pulse Carbine
      ctx.beginPath();
      ctx.moveTo(6, -4.5);
      ctx.lineTo(6 + barrelLen, -2.5);
      ctx.lineTo(6 + barrelLen, 2.5);
      ctx.lineTo(6, 4.5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = accent;
      ctx.fillRect(10, -1.2, barrelLen * 0.65, 2.4);
    } else if (tier.level < 12) {
      // Stage 2: Twin-Rail Magnetic Assault Cannon
      ctx.fillRect(5, -8.5, barrelLen, 4.2);
      ctx.strokeRect(5, -8.5, barrelLen, 4.2);
      ctx.fillRect(5, 4.3, barrelLen, 4.2);
      ctx.strokeRect(5, 4.3, barrelLen, 4.2);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(8, -1.6, barrelLen * 0.88, 3.2);
    } else if (tier.level < 20) {
      // Stage 3: Overdrive Tri-Rail Arc Lance
      ctx.beginPath();
      ctx.moveTo(4, -10.5);
      ctx.lineTo(8 + barrelLen, -5.5);
      ctx.lineTo(4 + barrelLen, -3);
      ctx.lineTo(4, -5.5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(4, 10.5);
      ctx.lineTo(8 + barrelLen, 5.5);
      ctx.lineTo(4 + barrelLen, 3);
      ctx.lineTo(4, 5.5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = accent;
      ctx.fillRect(7, -2.2, barrelLen * 0.95, 4.4);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(9, -0.9, barrelLen * 0.8, 1.8);
    } else {
      // Stage 4 (Lv 20+): Apex Floating Singularity Exo-Rig (levitating detached magnetic rails!)
      const floatPulse = Math.sin(this.survivalTime * 9) * 1.4;
      ctx.beginPath();
      ctx.moveTo(6, -12 - floatPulse);
      ctx.lineTo(12 + barrelLen, -6 - floatPulse * 0.5);
      ctx.lineTo(7 + barrelLen, -3.5 - floatPulse * 0.5);
      ctx.lineTo(4, -7.5 - floatPulse);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(6, 12 + floatPulse);
      ctx.lineTo(12 + barrelLen, 6 + floatPulse * 0.5);
      ctx.lineTo(7 + barrelLen, 3.5 + floatPulse * 0.5);
      ctx.lineTo(4, 7.5 + floatPulse);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Blazing suspended singularity beam core
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(9, -2, barrelLen * 0.96, 4);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(14 + barrelLen * 0.45, 0, 5.5 + floatPulse * 0.4, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Flanking Wing Side-Pods (Tier 9+)
    if (tier.sidePods) {
      ctx.fillStyle = '#0f172a';
      ctx.strokeStyle = accent;
      ctx.lineWidth = 1.7;
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(-4, side * 13);
        ctx.lineTo(11, side * 17);
        ctx.lineTo(8, side * 21);
        ctx.lineTo(-7, side * 17);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
    }

    // Rear Stabilizer Twin Cannon (Tier 10+)
    if (tier.rearGuard) {
      ctx.fillStyle = '#0f172a';
      ctx.strokeStyle = accent;
      ctx.beginPath();
      ctx.moveTo(-12, -5.5);
      ctx.lineTo(-22, -3.5);
      ctx.lineTo(-22, 3.5);
      ctx.lineTo(-12, 5.5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    // Starburst Muzzle Flash
    if (p.muzzleFlash > 0.1) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const mx = barrelLen + 9;
      const mr = 5 + p.muzzleFlash * 10;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(mx, 0, mr * 0.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = accent;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(mx - mr, 0);
      ctx.lineTo(mx + mr * 1.4, 0);
      ctx.moveTo(mx, -mr);
      ctx.lineTo(mx, mr);
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();

    // 6c. Swept-Back Angular Stealth Shoulder Pauldrons (Beveled Cyber-Armor)
    ctx.fillStyle = '#070d19';
    ctx.strokeStyle = p.playerIndex === 2 ? '#fed7aa' : '#e2e8f0';
    ctx.lineWidth = 2.0;
    ctx.shadowColor = visorColor;
    ctx.shadowBlur = 14;

    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(6, side * 6 + bob * 0.3);
      ctx.lineTo(2, side * 15 + bob * 0.3);
      ctx.lineTo(-11, side * 13 + bob * 0.3);
      ctx.lineTo(-14, side * 6 + bob * 0.3);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Glowing neon shoulder trim stripe
      ctx.save();
      ctx.strokeStyle = visorColor;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(1, side * 12.5 + bob * 0.3);
      ctx.lineTo(-9, side * 10.5 + bob * 0.3);
      ctx.stroke();
      ctx.restore();
    }

    // Armored Spine & Glowing Chest Reactor Core
    ctx.fillStyle = '#0c1629';
    ctx.beginPath();
    ctx.moveTo(8, 0);
    ctx.lineTo(-2, -9);
    ctx.lineTo(-13, -6);
    ctx.lineTo(-13, 6);
    ctx.lineTo(-2, 9);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Pulsing backpack reactor core
    ctx.fillStyle = visorColor;
    ctx.beginPath();
    ctx.arc(-8.5, 0, 2.4 + Math.sin(this.survivalTime * 8) * 0.5, 0, Math.PI * 2);
    ctx.fill();

    // 6d. Sleek Angular Cyber-Vanguard Helmet + Swept Twin Crest Fins + V-Visor
    ctx.fillStyle = '#0e192e';
    ctx.strokeStyle = '#f8fafc';
    ctx.lineWidth = 1.9;
    ctx.beginPath();
    ctx.moveTo(10.5, 0);
    ctx.lineTo(3, -7.2);
    ctx.lineTo(-6.5, -5.5);
    ctx.lineTo(-9, 0);
    ctx.lineTo(-6.5, 5.5);
    ctx.lineTo(3, 7.2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Swept twin tactical helmet crest fins
    ctx.strokeStyle = visorColor;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(-1, -5.5);
    ctx.lineTo(-10, -9);
    ctx.moveTo(-1, 5.5);
    ctx.lineTo(-10, 9);
    ctx.stroke();

    // Blazing V-Shaped Cyber Visor
    ctx.fillStyle = visorColor;
    ctx.shadowColor = visorColor;
    ctx.shadowBlur = 14;
    ctx.beginPath();
    ctx.moveTo(9.2, 0);
    ctx.lineTo(3.5, -5.4);
    ctx.lineTo(1.2, -3.5);
    ctx.lineTo(5.6, 0);
    ctx.lineTo(1.2, 3.5);
    ctx.lineTo(3.5, 5.4);
    ctx.closePath();
    ctx.fill();

    // Crisp white specular glint on visor tip
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(6.8, 0, 1.4, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  private renderPowerup(ctx: CanvasRenderingContext2D, pu: PowerupDrop): void {
    const palette: Record<PowerupKind, { color: string; tag: string }> = {
      overclock: { color: '#f97316', tag: 'OC' },
      shield: { color: '#38bdf8', tag: 'SH' },
      bomb: { color: '#22c55e', tag: 'EMP' },
      magnet: { color: '#eab308', tag: 'MAG' },
      drones: { color: '#ec4899', tag: 'DRN' },
    };
    const info = palette[pu.kind];
    const scale = 1 + Math.sin(pu.pulse) * 0.1;

    ctx.save();
    ctx.translate(pu.x, pu.y);
    ctx.scale(scale, scale);
    ctx.strokeStyle = info.color;
    ctx.fillStyle = 'rgba(7, 11, 18, 0.85)';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 - Math.PI / 6;
      const px = Math.cos(a) * 16;
      const py = Math.sin(a) * 16;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.font = '700 9px "Chakra Petch", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(info.tag, 0, 0.5);
    ctx.restore();
  }

  private emitHud(): void {
    const p = this.p1;
    const p2 = this.players[1];
    const tier = getGunTier(p.gunLevel);
    const multNeeded = 10 + Math.floor(this.multiplier * 1.6);
    const threatLabels = ['LOW', 'ELEVATED', 'HIGH', 'SEVERE', 'CRITICAL', 'EXTREME', 'APEX', 'IMPOSSIBLE', 'NIGHTMARE', 'SINGULARITY', 'OMEGA'];
    const threatLabel =
      this.currentBiomeIdx > 0
        ? BIOMES[this.currentBiomeIdx].name
        : threatLabels[Math.min(threatLabels.length - 1, this.sector - 1)];

    this.onHudUpdate({
      phase: this.phase,
      coopMode: this.coopMode,
      score: this.score,
      bestScore: this.bestScore,
      multiplier: this.multiplier,
      multiplierProgress: Math.min(1, this.multiplierGeoms / multNeeded),
      sector: this.sector,
      threatLabel,
      survivalTime: this.survivalTime,
      kills: this.kills,
      gunLevel: tier.level,
      gunName: tier.name,
      xpRatio: Math.min(1, p.xp / Math.max(1, p.xpToNext)),
      hp: p.hp,
      maxHp: p.maxHp,
      shield: p.shield,
      maxShield: p.maxShield,
      bombs: p.bombs,
      maxBombs: p.maxBombs,
      p2Hp: p2?.hp ?? 0,
      p2MaxHp: p2?.maxHp ?? 3,
      p2Shield: p2?.shield ?? 0,
      p2GunLevel: p2?.gunLevel ?? 1,
      p2Downed: p2?.downed ?? false,
      dashReadyRatio: Math.max(0, Math.min(1, 1 - p.dashCooldown / (1.65 * this.mods.dashCooldownMult))),
      overclockRatio: Math.min(1, p.overclockTimer / 10),
      dronesRatio: Math.min(1, p.bonusDroneTimer / 14),
      magnetRatio: Math.min(1, p.magnetSurgeTimer / 7),
      feverRatio: this.feverTimer > 0 ? Math.min(1, this.feverTimer / 6.5) : this.feverCharge,
      feverActive: this.feverTimer > 0,
      arcadeMode: this.arcadeMode,
      skinName: getArcadeMode(this.arcadeMode).skinName,
      objectiveText:
        this.arcadeMode === 'conquest'
          ? `ZONES ${this.zonesCaptured} • ${Math.round((this.captureZone?.progress ?? 0) * 100)}%`
          : this.arcadeMode === 'hunter'
            ? this.hvtId !== null
              ? `BOUNTY ${this.bountiesClaimed} • HVT ${Math.ceil(this.hvtTimer)}s`
              : `BOUNTY ${this.bountiesClaimed} • SCANNING...`
            : this.arcadeMode === 'overdrive'
              ? `BLITZ • 2X FEVER`
              : '',
      objectiveAccent: getArcadeMode(this.arcadeMode).accent,
      blitzTimer: this.arcadeMode === 'overdrive' ? this.blitzTimer : null,
      autoFire: this.input.autoFire,
      autoAim: this.input.autoAim,
      muted: this.sound.muted,
      musicEnabled: this.sound.musicEnabled,
      trackLabel: this.lastBeat.trackLabel,
      musicSection: this.lastBeat.section,
      controllerKind: this.input.controllerKind,
      pendingPerks: this.pendingPerks,
      perkTimeRatio: this.pendingPerks ? Math.max(0, this.perkTimer / PERK_TIMEOUT_SEC) : 0,
      levelUpBanner: this.levelUpBanner
        ? {
            title: this.levelUpBanner.title,
            subtitle: this.levelUpBanner.subtitle,
            alpha: Math.min(1, (this.levelUpBanner.timer / this.levelUpBanner.maxTimer) * 1.8),
          }
        : null,
      summary: this.summary,
    });
  }
}
