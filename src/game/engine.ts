import { SoundEngine } from './audio';
import { createEnemy, endlessThreatScale, renderEnemy, resetEnemyIds } from './enemies';
import { SpringGrid } from './grid';
import { InputManager } from './input';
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

const WORLD_W = 2400;
const WORLD_H = 1500;
const BEST_SCORE_KEY = 'rerun_best_score_v1';

export class RerunEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private grid: SpringGrid;
  readonly input: InputManager;
  readonly sound: SoundEngine;

  private phase: GamePhase = 'title';
  private rafId = 0;
  private lastFrameTs = 0;
  private viewW = window.innerWidth;
  private viewH = window.innerHeight;
  private dpr = Math.min(window.devicePixelRatio || 1, 2);

  // Camera & screen FX
  private camX = WORLD_W * 0.5;
  private camY = WORLD_H * 0.5;
  private shakeTrauma = 0;
  private hitStopTimer = 0;
  private damageFlash = 0;
  private empFlash = 0;
  private lastAimScreenX = window.innerWidth * 0.5;
  private lastAimScreenY = window.innerHeight * 0.5;
  private lastUsingStickAim = false;

  // Entities
  private player!: Player;
  private mods: SurvivorMods = createDefaultMods();
  private bullets: Bullet[] = [];
  private enemies: Enemy[] = [];
  private geoms: Geom[] = [];
  private powerups: PowerupDrop[] = [];
  private casings: ShellCasing[] = [];
  private particles: Particle[] = [];
  private shockwaves: Shockwave[] = [];
  private arcs: ArcBolt[] = [];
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
  private droneFireTimer = 0;
  private droneOrbitAngle = 0;

  // Milestone perks & banners
  private pendingPerks: PerkDef[] | null = null;
  private levelUpBanner: { title: string; subtitle: string; timer: number; maxTimer: number } | null = null;
  private summary: RunSummary | null = null;
  private hudEmitAccum = 0;
  private onHudUpdate: (hud: HudSnapshot) => void;

  // Ambient title screen pulse timer
  private titlePulseTimer = 0;

  constructor(canvas: HTMLCanvasElement, onHudUpdate: (hud: HudSnapshot) => void) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) throw new Error('Canvas 2D context unavailable');
    this.ctx = ctx;
    this.onHudUpdate = onHudUpdate;

    this.grid = new SpringGrid(WORLD_W, WORLD_H, 48, 30);
    this.input = new InputManager(canvas);
    this.sound = new SoundEngine();

    try {
      const saved = Number(localStorage.getItem(BEST_SCORE_KEY) || '0');
      if (Number.isFinite(saved) && saved > 0) this.bestScore = saved;
    } catch {
      // Ignore storage failures
    }

    this.resetWorld();
    this.handleResize();
    window.addEventListener('resize', this.handleResize);
  }

  private handleResize = (): void => {
    this.viewW = window.innerWidth;
    this.viewH = window.innerHeight;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.floor(this.viewW * this.dpr);
    this.canvas.height = Math.floor(this.viewH * this.dpr);
    this.canvas.style.width = `${this.viewW}px`;
    this.canvas.style.height = `${this.viewH}px`;
  };

  startLoop(): void {
    this.lastFrameTs = performance.now();
    this.emitHud();
    const tick = (now: number) => {
      const rawDt = Math.min(0.05, Math.max(0.001, (now - this.lastFrameTs) / 1000));
      this.lastFrameTs = now;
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

  startNewRun(): void {
    this.sound.unlock();
    this.resetWorld();
    this.phase = 'playing';
    this.grid.applyExplosiveForce(this.player.x, this.player.y, 145, 340);
    this.shockwaves.push({
      x: this.player.x,
      y: this.player.y,
      radius: 12,
      maxRadius: 280,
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

  choosePerk(index: number): void {
    if (!this.pendingPerks || index < 0 || index >= this.pendingPerks.length) return;
    const perk = this.pendingPerks[index];
    perk.apply(this.mods);
    this.pendingPerks = null;
    this.sound.playPowerup();
    this.input.rumble(90, 0.35, 0.25);
    this.texts.push({
      x: this.player.x,
      y: this.player.y - 34,
      vy: -55,
      text: perk.title,
      color: perk.accent,
      size: 16,
      life: 1.35,
      maxLife: 1.35,
    });
    this.grid.applyExplosiveForce(this.player.x, this.player.y, 95, 230);
    this.emitHud();
  }

  private resetWorld(): void {
    resetEnemyIds();
    this.grid.reset();
    this.mods = createDefaultMods();
    this.bullets = [];
    this.enemies = [];
    this.geoms = [];
    this.powerups = [];
    this.casings = [];
    this.particles = [];
    this.shockwaves = [];
    this.arcs = [];
    this.texts = [];

    this.player = {
      x: WORLD_W * 0.5,
      y: WORLD_H * 0.5,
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
    };

    this.camX = this.player.x;
    this.camY = this.player.y;
    this.shakeTrauma = 0;
    this.hitStopTimer = 0;
    this.damageFlash = 0;
    this.empFlash = 0;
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
    this.droneFireTimer = 0;
    this.pendingPerks = null;
    this.levelUpBanner = null;
    this.summary = null;
  }

  private update(dt: number): void {
    const inp = this.input.poll(this.camX, this.camY, this.viewW, this.viewH);
    this.lastAimScreenX = inp.aimScreenX;
    this.lastAimScreenY = inp.aimScreenY;
    this.lastUsingStickAim = inp.usingStickAim;

    this.damageFlash = Math.max(0, this.damageFlash - dt * 2.4);
    this.empFlash = Math.max(0, this.empFlash - dt * 2.2);

    // Allow PS5 Cross (✕) / Options / Enter to start or restart directly
    if (inp.confirmPressed && (this.phase === 'title' || this.phase === 'gameover')) {
      this.startNewRun();
      return;
    }

    if (inp.pausePressed && (this.phase === 'playing' || this.phase === 'paused')) {
      this.togglePause();
      return;
    }

    if (this.phase === 'title') {
      this.titlePulseTimer -= dt;
      if (this.titlePulseTimer <= 0) {
        this.titlePulseTimer = 1.4;
        const rx = WORLD_W * 0.5 + (Math.random() - 0.5) * 680;
        const ry = WORLD_H * 0.5 + (Math.random() - 0.5) * 420;
        this.grid.applyExplosiveForce(rx, ry, 110, 260);
        this.shockwaves.push({
          x: rx,
          y: ry,
          radius: 8,
          maxRadius: 200,
          life: 0.72,
          maxLife: 0.72,
          color: Math.random() > 0.5 ? '#38bdf8' : '#f97316',
          lineWidth: 2.5,
          chromatic: true,
        });
      }
      this.grid.update(dt);
      this.updateVfx(dt);
      // Emit periodically so connecting a PS5 controller updates the title screen badge immediately
      this.hudEmitAccum += dt;
      if (this.hudEmitAccum >= 0.25) {
        this.hudEmitAccum = 0;
        this.emitHud();
      }
      return;
    }

    if (this.phase !== 'playing') {
      this.grid.update(dt * 0.35);
      this.updateVfx(dt * 0.45);
      return;
    }

    if (this.pendingPerks && inp.perkChoice !== null) {
      this.choosePerk(inp.perkChoice);
    }

    if (this.hitStopTimer > 0) {
      this.hitStopTimer -= dt;
      return;
    }

    this.survivalTime += dt;
    const newSector = 1 + Math.floor(this.survivalTime / 28);
    if (newSector > this.sector) {
      this.sector = newSector;
      this.levelUpBanner = {
        title: `SECTOR ${this.sector}`,
        subtitle: `THREAT ESCALATING — NO END IN SIGHT`,
        timer: 2.2,
        maxTimer: 2.2,
      };
      this.grid.applyExplosiveForce(this.player.x, this.player.y, 130, 360);
      this.shockwaves.push({
        x: this.player.x,
        y: this.player.y,
        radius: 16,
        maxRadius: 340,
        life: 0.5,
        maxLife: 0.5,
        color: '#f97316',
        lineWidth: 3,
        chromatic: true,
      });
    }

    this.updatePlayer(dt, inp);
    this.updateWaveDirector(dt);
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

  private updatePlayer(dt: number, inp: ReturnType<InputManager['poll']>): void {
    const p = this.player;
    if (!p.alive) return;

    p.invulnTimer = Math.max(0, p.invulnTimer - dt);
    p.dashCooldown = Math.max(0, p.dashCooldown - dt);
    p.fireCooldown = Math.max(0, p.fireCooldown - dt);
    p.recoil = Math.max(0, p.recoil - dt * 28);
    p.muzzleFlash = Math.max(0, p.muzzleFlash - dt * 16);
    p.overclockTimer = Math.max(0, p.overclockTimer - dt);
    p.bonusDroneTimer = Math.max(0, p.bonusDroneTimer - dt);
    p.magnetSurgeTimer = Math.max(0, p.magnetSurgeTimer - dt);

    // Aiming (Stick -> Auto-Aim -> Mouse)
    if (inp.usingStickAim) {
      p.aimAngle = Math.atan2(inp.aimStickY, inp.aimStickX);
    } else if (this.input.autoAim) {
      const target = this.findNearestEnemy(p.x, p.y, 900);
      if (target) {
        p.aimAngle = Math.atan2(target.y - p.y, target.x - p.x);
      }
    } else {
      const dx = inp.aimWorldX - p.x;
      const dy = inp.aimWorldY - p.y;
      if (dx * dx + dy * dy > 4) {
        p.aimAngle = Math.atan2(dy, dx);
      }
    }

    // Tactical Dash (invulnerable warp impulse)
    if (inp.dashPressed && p.dashCooldown <= 0 && p.dashTimer <= 0) {
      const hasMove = Math.hypot(inp.moveX, inp.moveY) > 0.1;
      p.dashDirX = hasMove ? inp.moveX : Math.cos(p.aimAngle);
      p.dashDirY = hasMove ? inp.moveY : Math.sin(p.aimAngle);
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
        color: '#38bdf8',
        lineWidth: 2.5,
      });
    }

    // Movement physics
    const baseSpeed = 355 * this.mods.moveSpeedMult;
    if (p.dashTimer > 0) {
      p.dashTimer -= dt;
      p.vx = p.dashDirX * baseSpeed * 2.95;
      p.vy = p.dashDirY * baseSpeed * 2.95;
      for (let i = 0; i < 2; i++) {
        this.particles.push({
          x: p.x + (Math.random() - 0.5) * 12,
          y: p.y + (Math.random() - 0.5) * 12,
          vx: -p.dashDirX * (100 + Math.random() * 80),
          vy: -p.dashDirY * (100 + Math.random() * 80),
          size: 3.5 + Math.random() * 2,
          life: 0.26,
          maxLife: 0.26,
          color: i === 0 ? '#38bdf8' : '#e0f2fe',
          drag: 0.88,
          spark: true,
        });
      }
    } else {
      const targetVx = inp.moveX * baseSpeed;
      const targetVy = inp.moveY * baseSpeed;
      const accel = 1 - Math.exp(-15 * dt);
      p.vx += (targetVx - p.vx) * accel;
      p.vy += (targetVy - p.vy) * accel;
    }

    p.x = Math.max(p.radius + 8, Math.min(WORLD_W - p.radius - 8, p.x + p.vx * dt));
    p.y = Math.max(p.radius + 8, Math.min(WORLD_H - p.radius - 8, p.y + p.vy * dt));

    const speedMag = Math.hypot(p.vx, p.vy);
    if (speedMag > 25) {
      p.stridePhase += dt * (speedMag / 34);
      // Subtle thruster exhaust motes when sprinting
      if (Math.random() < 0.45 && this.particles.length < 560) {
        const moveAng = Math.atan2(p.vy, p.vx);
        this.particles.push({
          x: p.x - Math.cos(moveAng) * 12 + (Math.random() - 0.5) * 6,
          y: p.y - Math.sin(moveAng) * 12 + (Math.random() - 0.5) * 6,
          vx: -p.vx * 0.28 + (Math.random() - 0.5) * 35,
          vy: -p.vy * 0.28 + (Math.random() - 0.5) * 35,
          size: 2.2,
          life: 0.2,
          maxLife: 0.2,
          color: p.overclockTimer > 0 ? '#f97316' : '#38bdf8',
          drag: 0.9,
          spark: false,
        });
      }
    }

    // Smart Bomb (EMP Nova)
    if (inp.bombPressed && p.bombs > 0) {
      this.detonateSmartBomb();
    }

    // Firing evolving weapon
    const tier = getGunTier(p.gunLevel);
    if (inp.firing && p.fireCooldown <= 0) {
      this.firePlayerWeapon(tier);
      const overclockMult = p.overclockTimer > 0 ? 1.65 : 1;
      p.fireCooldown = 1 / (tier.fireRate * this.mods.fireRateMult * overclockMult);
    }

    // Orbital Sentinel Drones (from Gun Tier 15+ or Drone Powerup)
    const totalDrones = tier.orbitalDrones + (p.bonusDroneTimer > 0 ? 2 : 0);
    if (totalDrones > 0) {
      this.droneOrbitAngle += dt * 2.5;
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

  private firePlayerWeapon(tier: ReturnType<typeof getGunTier>): void {
    const p = this.player;
    p.shotCounter++;
    p.recoil = 6.0;
    p.muzzleFlash = 1.0;
    this.sound.playShot(tier.level, p.overclockTimer > 0);
    if (p.shotCounter % 2 === 0) {
      this.input.rumble(26, 0.12 + Math.min(0.18, tier.level * 0.006), 0.04);
    }

    const spreadMult = p.overclockTimer > 0 ? 0.55 : 1;
    const totalSpread = tier.spreadRad * spreadMult;
    const muzzleDist = 22;
    const baseX = p.x + Math.cos(p.aimAngle) * muzzleDist;
    const baseY = p.y + Math.sin(p.aimAngle) * muzzleDist;

    // Primary barrels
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
        hue: tier.accentHue,
      });
    }

    // Twin side-pods (Tier 9+)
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
          hue: (tier.accentHue + 35) % 360,
        });
      }
    }

    // Rear guard twin cannons (Tier 10+)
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
          hue: (tier.accentHue + 180) % 360,
        });
      }
    }

    // Homing micro-missiles (Tier 11+)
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

    // Eject glowing brass/plasma shell casing laterally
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
        hue: tier.level >= 10 ? tier.accentHue : 42,
      });
    }

    // Subtle grid impulse on heavy gun tiers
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
    this.bullets.push({
      x,
      y,
      prevX: x,
      prevY: y,
      vx: Math.cos(angle) * cfg.speed,
      vy: Math.sin(angle) * cfg.speed,
      angle,
      damage: isCrit ? cfg.damage * 2.2 : cfg.damage,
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
      trail: cfg.homing || isCrit ? [{ x, y }] : undefined,
    });
  }

  private detonateSmartBomb(): void {
    const p = this.player;
    p.bombs--;
    p.invulnTimer = Math.max(p.invulnTimer, 0.9);
    const radius = 640 * this.mods.bombRadiusMult;

    this.sound.playSmartBomb();
    this.input.rumble(420, 0.85, 1.0);
    this.shakeTrauma = Math.min(1, this.shakeTrauma + 0.92);
    this.empFlash = 0.65;
    this.hitStopTimer = 0.055;
    this.grid.applyExplosiveForce(p.x, p.y, 520, radius);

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

    // Clear enemy projectiles
    this.bullets = this.bullets.filter((b) => !b.fromEnemy);

    // Obliterate enemies within EMP blast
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

  private updateWaveDirector(dt: number): void {
    const threat = endlessThreatScale(this.survivalTime);
    const maxEnemies = Math.min(210, Math.floor(26 + this.survivalTime * 0.65));

    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0 && this.enemies.length < maxEnemies) {
      const batch = Math.min(8, 1 + Math.floor(threat * 1.15));
      for (let i = 0; i < batch; i++) {
        const kind = this.pickEnemyKind(this.survivalTime);
        const pos = this.pickSafeSpawnPos(240);
        if (kind === 'snakeHead') {
          this.spawnSnake(pos.x, pos.y, threat);
        } else {
          this.enemies.push(createEnemy(kind, pos.x, pos.y, threat));
        }
      }
      this.spawnTimer = Math.max(0.24, 1.35 / Math.pow(threat, 0.72));
    }

    // Classic Geometry Wars perimeter ambush swarms
    this.ambushTimer -= dt;
    if (this.ambushTimer <= 0 && this.enemies.length < maxEnemies) {
      this.ambushTimer = Math.max(10, 22 - this.sector * 0.9);
      const count = Math.min(24, 8 + this.sector * 2);
      const kind: EnemyKind = this.sector >= 3 && Math.random() > 0.5 ? 'weaver' : 'grunt';
      const corners = [
        { x: 90, y: 90 },
        { x: WORLD_W - 90, y: 90 },
        { x: 90, y: WORLD_H - 90 },
        { x: WORLD_W - 90, y: WORLD_H - 90 },
      ];
      for (let i = 0; i < count; i++) {
        const c = corners[i % 4];
        const ox = (Math.random() - 0.5) * 140;
        const oy = (Math.random() - 0.5) * 140;
        this.enemies.push(createEnemy(kind, c.x + ox, c.y + oy, threat));
      }
      this.texts.push({
        x: this.player.x,
        y: this.player.y - 54,
        vy: -30,
        text: 'PERIMETER SWARM DETECTED',
        color: '#f97316',
        size: 14,
        life: 1.6,
        maxLife: 1.6,
      });
    }

    // Elite Dreadnought & Gravity Well spawns
    this.dreadnoughtTimer -= dt;
    if (this.dreadnoughtTimer <= 0) {
      this.dreadnoughtTimer = Math.max(18, 36 - this.sector * 1.4);
      const pos = this.pickSafeSpawnPos(360);
      this.enemies.push(createEnemy('dreadnought', pos.x, pos.y, threat));
      if (this.sector >= 2) {
        const gwPos = this.pickSafeSpawnPos(380);
        this.enemies.push(createEnemy('gravityWell', gwPos.x, gwPos.y, threat));
      }
    }

    // Live Arena Powerup Drops (pure arcade flow)
    this.powerupTimer -= dt;
    if (this.powerupTimer <= 0 && this.powerups.length < 4) {
      this.powerupTimer = 14 + Math.random() * 8;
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
    if (t < 75) {
      if (r < 0.16) return 'wanderer';
      if (r < 0.38) return 'grunt';
      if (r < 0.56) return 'weaver';
      if (r < 0.72) return 'splitter';
      if (r < 0.85) return 'lancer';
      if (r < 0.94) return 'snakeHead';
      return 'gravityWell';
    }
    if (r < 0.12) return 'wanderer';
    if (r < 0.30) return 'grunt';
    if (r < 0.48) return 'weaver';
    if (r < 0.64) return 'splitter';
    if (r < 0.78) return 'lancer';
    if (r < 0.90) return 'snakeHead';
    return 'gravityWell';
  }

  private spawnSnake(x: number, y: number, threat: number): void {
    const head = createEnemy('snakeHead', x, y, threat);
    this.enemies.push(head);
    const segments = 6;
    for (let i = 1; i <= segments; i++) {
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

  private pickSafeSpawnPos(minDistFromPlayer: number): { x: number; y: number } {
    for (let attempt = 0; attempt < 12; attempt++) {
      const x = 70 + Math.random() * (WORLD_W - 140);
      const y = 70 + Math.random() * (WORLD_H - 140);
      if (Math.hypot(x - this.player.x, y - this.player.y) >= minDistFromPlayer) {
        return { x, y };
      }
    }
    return { x: 100, y: 100 };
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

      // Wall collision & ricochet
      let bounced = false;
      if (b.x < 6 || b.x > WORLD_W - 6) {
        if (b.ricochetLeft > 0) {
          b.vx = -b.vx;
          b.x = Math.max(6, Math.min(WORLD_W - 6, b.x));
          b.angle = Math.atan2(b.vy, b.vx);
          b.ricochetLeft--;
          bounced = true;
        } else {
          this.spawnImpactSparks(b.x, b.y, b.hue, 4);
          continue;
        }
      }
      if (b.y < 6 || b.y > WORLD_H - 6) {
        if (b.ricochetLeft > 0) {
          b.vy = -b.vy;
          b.y = Math.max(6, Math.min(WORLD_H - 6, b.y));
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
        if (
          this.player.alive &&
          this.player.invulnTimer <= 0 &&
          Math.hypot(b.x - this.player.x, b.y - this.player.y) < b.radius + this.player.radius
        ) {
          this.damagePlayer();
          continue;
        }
        nextBullets.push(b);
        continue;
      }

      // Hit check against enemies
      let consumed = false;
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

          if (b.singularity) {
            this.grid.applyImplosiveForce(b.x, b.y, 48, 135);
          }

          if (b.chainArcs > 0) {
            this.triggerChainLightning(e, b.damage * 0.55, b.chainArcs);
          }

          if (b.prismSplit && nextBullets.length < 340) {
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
      this.arcs.push({
        points: pts,
        life: 0.16,
        maxLife: 0.16,
        color: '#38bdf8',
      });
    }
  }

  private updateEnemies(dt: number): void {
    const p = this.player;
    const headMap = new Map<number, Enemy>();
    for (const e of this.enemies) {
      if (e.kind === 'snakeHead' && e.hp > 0) headMap.set(e.id, e);
    }

    const wells = this.enemies.filter((e) => e.kind === 'gravityWell' && e.spawnTimer <= 0 && e.hp > 0);
    for (const w of wells) {
      this.grid.applyImplosiveForce(w.x, w.y, 28, 270);
      if (p.alive) {
        const dx = w.x - p.x;
        const dy = w.y - p.y;
        const d = Math.hypot(dx, dy);
        if (d < 340 && d > 18) {
          const pull = (1 - d / 340) * 195 * dt;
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

      const toPx = p.x - e.x;
      const toPy = p.y - e.y;
      const distToP = Math.hypot(toPx, toPy) || 1;
      const dirPx = toPx / distToP;
      const dirPy = toPy / distToP;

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
            e.stateTimer = 2.6;
            const ringCount = 10;
            for (let i = 0; i < ringCount; i++) {
              const a = e.age + (i / ringCount) * Math.PI * 2;
              this.spawnBullet(e.x, e.y, a, {
                speed: 270,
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
      }

      if (e.kind !== 'snakeBody') {
        e.x += e.vx * dt;
        e.y += e.vy * dt;
        if (e.x < e.radius + 6 || e.x > WORLD_W - e.radius - 6) {
          e.vx = -e.vx;
          e.x = Math.max(e.radius + 6, Math.min(WORLD_W - e.radius - 6, e.x));
        }
        if (e.y < e.radius + 6 || e.y > WORLD_H - e.radius - 6) {
          e.vy = -e.vy;
          e.y = Math.max(e.radius + 6, Math.min(WORLD_H - e.radius - 6, e.y));
        }
      }

      if (p.alive && p.invulnTimer <= 0) {
        const hitDist = e.radius + p.radius - 3;
        if ((e.x - p.x) ** 2 + (e.y - p.y) ** 2 < hitDist * hitDist) {
          this.damagePlayer();
        }
      }

      aliveEnemies.push(e);
    }

    this.enemies = aliveEnemies.concat(newlySpawned);
  }

  private killEnemy(e: Enemy, spawnChildren: boolean, newlySpawned?: Enemy[]): void {
    this.kills++;
    const pts = e.scoreValue * this.multiplier;
    this.score += pts;
    if (this.score > this.bestScore) {
      this.bestScore = this.score;
    }

    const heavy = e.kind === 'dreadnought' || e.kind === 'gravityWell' || e.kind === 'splitter';
    this.sound.playEnemyKill(heavy);
    this.grid.applyExplosiveForce(e.x, e.y, heavy ? 220 : 88, heavy ? 280 : 155);

    if (heavy) {
      this.shakeTrauma = Math.min(1, this.shakeTrauma + 0.38);
      this.input.rumble(180, 0.55, 0.65);
      this.shockwaves.push({
        x: e.x,
        y: e.y,
        radius: 10,
        maxRadius: e.kind === 'dreadnought' ? 250 : 165,
        life: 0.42,
        maxLife: 0.42,
        color: e.color,
        lineWidth: 3.5,
        chromatic: e.kind === 'dreadnought' || e.kind === 'gravityWell',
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

    // Additive neon shatter bursts
    const count = heavy ? 36 : 16;
    for (let i = 0; i < count && this.particles.length < 560; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = (heavy ? 180 : 125) + Math.random() * (heavy ? 360 : 230);
      this.particles.push({
        x: e.x,
        y: e.y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        size: 2.2 + Math.random() * 3.0,
        life: 0.35 + Math.random() * 0.4,
        maxLife: 0.75,
        color: i % 3 === 0 ? '#ffffff' : e.color,
        drag: 0.92,
        spark: true,
      });
    }

    // Drop magnetized Geoms
    for (let g = 0; g < e.geomCount && this.geoms.length < 280; g++) {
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
    }

    if (e.kind === 'dreadnought' || (heavy && Math.random() < 0.28)) {
      this.spawnPowerup(e.x, e.y);
    }

    if (spawnChildren && newlySpawned) {
      const threat = endlessThreatScale(this.survivalTime);
      if (e.kind === 'splitter') {
        for (let i = 0; i < 3; i++) {
          newlySpawned.push(createEnemy('miniSplitter', e.x + (Math.random() - 0.5) * 20, e.y + (Math.random() - 0.5) * 20, threat));
        }
      } else if (e.kind === 'gravityWell') {
        for (let i = 0; i < 6; i++) {
          newlySpawned.push(createEnemy('proton', e.x + (Math.random() - 0.5) * 24, e.y + (Math.random() - 0.5) * 24, threat));
        }
      }
    }
  }

  private damagePlayer(): void {
    const p = this.player;
    if (p.invulnTimer > 0 || !p.alive) return;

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
      this.texts.push({
        x: p.x,
        y: p.y - 30,
        vy: -50,
        text: 'AEGIS SHIELD ABSORBED',
        color: '#38bdf8',
        size: 14,
        life: 1.1,
        maxLife: 1.1,
      });
      this.pushBackEnemies(p.x, p.y, 280);
      this.emitHud();
      return;
    }

    p.hp--;
    this.damageFlash = 0.7;
    this.multiplier = Math.max(1, Math.floor(this.multiplier * 0.6));
    this.multiplierGeoms = 0;

    if (p.hp <= 0) {
      p.alive = false;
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

    const tier = getGunTier(this.player.gunLevel);
    this.summary = {
      score: this.score,
      bestScore: Math.max(this.bestScore, this.score),
      isNewBest,
      gunLevel: tier.level,
      gunName: tier.name,
      sector: this.sector,
      kills: this.kills,
      maxMultiplier: this.maxMultiplier,
      survivalTime: this.survivalTime,
    };
    this.phase = 'gameover';
    this.emitHud();
  }

  private updateGeomsAndPowerups(dt: number): void {
    const p = this.player;
    const magRadius = (p.magnetSurgeTimer > 0 ? 3000 : 195) * this.mods.magnetRadiusMult;

    const nextGeoms: Geom[] = [];
    for (const g of this.geoms) {
      g.life -= dt;
      if (g.life <= 0) continue;
      g.angle += dt * 4.5;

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
        this.collectGeom(g);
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
      if (Math.hypot(p.x - pu.x, p.y - pu.y) < p.radius + 22) {
        this.collectPowerup(pu);
        continue;
      }
      nextPowerups.push(pu);
    }
    this.powerups = nextPowerups;
  }

  private collectGeom(g: Geom): void {
    const p = this.player;
    this.sound.playGeomPickup();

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
        title: `GUN LV.${tier.level} — ${tier.name}`,
        subtitle: this.describeTierUnlock(tier),
        timer: 2.3,
        maxTimer: 2.3,
      };
      if (p.gunLevel % 4 === 0 && !this.pendingPerks) {
        this.pendingPerks = rollMilestonePerks();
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
    return tags.slice(0, 4).join('  •  ');
  }

  private collectPowerup(pu: PowerupDrop): void {
    const p = this.player;
    this.sound.playPowerup();
    this.input.rumble(120, 0.4, 0.35);
    this.grid.applyExplosiveForce(pu.x, pu.y, 130, 230);

    let label = '';
    let color = '#38bdf8';
    switch (pu.kind) {
      case 'overclock':
        p.overclockTimer = 10;
        label = 'OVERCLOCK +65% FIRE RATE';
        color = '#f97316';
        break;
      case 'shield':
        p.shield = Math.min(p.maxShield, p.shield + 1);
        label = 'AEGIS SHIELD CHARGED';
        color = '#38bdf8';
        break;
      case 'bomb':
        p.bombs = Math.min(p.maxBombs, p.bombs + 1);
        label = 'SMART BOMB +1';
        color = '#22c55e';
        break;
      case 'magnet':
        p.magnetSurgeTimer = 7;
        label = 'MAGNET SURGE — FULL ARENA';
        color = '#eab308';
        break;
      case 'drones':
        p.bonusDroneTimer = 14;
        label = 'WINGMAN DRONES DEPLOYED';
        color = '#ec4899';
        break;
    }

    this.texts.push({
      x: pu.x,
      y: pu.y - 24,
      vy: -48,
      text: label,
      color,
      size: 15,
      life: 1.4,
      maxLife: 1.4,
    });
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

    this.texts = this.texts.filter((t) => {
      t.life -= dt;
      t.y += t.vy * dt;
      return t.life > 0;
    });
  }

  private updateCamera(dt: number, inp: ReturnType<InputManager['poll']>): void {
    const p = this.player;
    const lookAhead = 75;
    const aimDx = inp.usingStickAim ? inp.aimStickX : Math.cos(p.aimAngle);
    const aimDy = inp.usingStickAim ? inp.aimStickY : Math.sin(p.aimAngle);
    const targetX = p.x + aimDx * lookAhead;
    const targetY = p.y + aimDy * lookAhead;

    const smooth = 1 - Math.exp(-8 * dt);
    this.camX += (targetX - this.camX) * smooth;
    this.camY += (targetY - this.camY) * smooth;

    const margin = 120;
    const halfW = this.viewW * 0.5;
    const halfH = this.viewH * 0.5;
    if (WORLD_W > this.viewW) {
      this.camX = Math.max(halfW - margin, Math.min(WORLD_W - halfW + margin, this.camX));
    } else {
      this.camX = WORLD_W * 0.5;
    }
    if (WORLD_H > this.viewH) {
      this.camY = Math.max(halfH - margin, Math.min(WORLD_H - halfH + margin, this.camY));
    } else {
      this.camY = WORLD_H * 0.5;
    }

    this.shakeTrauma = Math.max(0, this.shakeTrauma - dt * 1.9);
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
    for (let i = 0; i < count && this.particles.length < 560; i++) {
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

    const shakeAmt = this.shakeTrauma * this.shakeTrauma * 19;
    const shakeX = (Math.random() - 0.5) * 2 * shakeAmt;
    const shakeY = (Math.random() - 0.5) * 2 * shakeAmt;
    const offsetX = Math.round(this.viewW * 0.5 - this.camX + shakeX);
    const offsetY = Math.round(this.viewH * 0.5 - this.camY + shakeY);

    ctx.save();
    ctx.translate(offsetX, offsetY);

    const viewLeft = this.camX - this.viewW * 0.5 - 80;
    const viewTop = this.camY - this.viewH * 0.5 - 80;
    const viewRight = this.camX + this.viewW * 0.5 + 80;
    const viewBottom = this.camY + this.viewH * 0.5 + 80;

    // 1. Tactical Carbon-Plate Floor + Parallax Depth + Additive Warping Grid
    const sectorHue = (198 + (this.sector - 1) * 22) % 360;
    this.grid.render(ctx, viewLeft, viewTop, viewRight, viewBottom, sectorHue, this.camX, this.camY);

    // 2. Dynamic Muzzle Flash + Survivor Ambient Light Pool on floor (Additive)
    if (this.player.alive && this.phase !== 'title') {
      const tier = getGunTier(this.player.gunLevel);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const aura = ctx.createRadialGradient(this.player.x, this.player.y, 6, this.player.x, this.player.y, 130);
      aura.addColorStop(0, `hsla(${tier.accentHue}, 100%, 62%, 0.14)`);
      aura.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.arc(this.player.x, this.player.y, 130, 0, Math.PI * 2);
      ctx.fill();

      if (this.player.muzzleFlash > 0.02) {
        const lx = this.player.x + Math.cos(this.player.aimAngle) * 30;
        const ly = this.player.y + Math.sin(this.player.aimAngle) * 30;
        const grad = ctx.createRadialGradient(lx, ly, 4, lx, ly, 210);
        grad.addColorStop(0, `hsla(${tier.accentHue}, 100%, 78%, ${(0.42 * this.player.muzzleFlash).toFixed(2)})`);
        grad.addColorStop(0.45, `hsla(${tier.accentHue}, 100%, 55%, ${(0.16 * this.player.muzzleFlash).toFixed(2)})`);
        grad.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(lx, ly, 210, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // 3. Shell Casings on floor
    for (const c of this.casings) {
      ctx.save();
      ctx.translate(c.x, c.y);
      ctx.rotate(c.angle);
      ctx.globalAlpha = Math.min(1, c.life / c.maxLife);
      ctx.fillStyle = `hsl(${c.hue}, 95%, 65%)`;
      ctx.fillRect(-3.5, -1.4, 7, 2.8);
      ctx.restore();
    }

    // 4. Geoms (Additive Glow)
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const g of this.geoms) {
      ctx.save();
      ctx.translate(g.x, g.y);
      ctx.rotate(g.angle);
      ctx.globalAlpha = g.life < 2 ? Math.abs(Math.sin(g.life * 12)) : 0.95;
      ctx.strokeStyle = `hsl(${g.hue}, 100%, 68%)`;
      ctx.fillStyle = `hsla(${g.hue}, 100%, 62%, 0.32)`;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(0, -7);
      ctx.lineTo(5.2, 0);
      ctx.lineTo(0, 7);
      ctx.lineTo(-5.2, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();

    // 5. Live Arena Powerups
    for (const pu of this.powerups) {
      this.renderPowerup(ctx, pu);
    }

    // 6. Shockwaves (Additive + Chromatic Aberration tri-rings)
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const s of this.shockwaves) {
      const alpha = Math.max(0, s.life / s.maxLife);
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

    // 7. Enemies
    for (const e of this.enemies) {
      if (e.x < viewLeft || e.x > viewRight || e.y < viewTop || e.y > viewBottom) continue;
      renderEnemy(ctx, e);
    }

    // 8. Bullets + Additive Bloom + Motion Ribbons
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';
    for (const b of this.bullets) {
      const color = b.fromEnemy ? '#fb7185' : `hsl(${b.hue}, 100%, ${b.isCrit ? 76 : 62}%)`;

      // Multi-segment ribbon for missiles & crits
      if (b.trail && b.trail.length > 1) {
        ctx.strokeStyle = b.fromEnemy ? 'rgba(251, 113, 133, 0.35)' : `hsla(${b.hue}, 100%, 60%, 0.42)`;
        ctx.lineWidth = b.radius * 0.95;
        ctx.beginPath();
        for (let i = 0; i < b.trail.length; i++) {
          const pt = b.trail[i];
          if (i === 0) ctx.moveTo(pt.x, pt.y);
          else ctx.lineTo(pt.x, pt.y);
        }
        ctx.stroke();
      }

      // Outer neon bloom halo
      ctx.strokeStyle = b.fromEnemy ? 'rgba(251, 113, 133, 0.35)' : `hsla(${b.hue}, 100%, 58%, 0.34)`;
      ctx.lineWidth = b.radius * (b.isCrit ? 3.2 : 2.5);
      ctx.beginPath();
      ctx.moveTo(b.prevX, b.prevY);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();

      // Core plasma bolt
      ctx.strokeStyle = color;
      ctx.lineWidth = b.radius * (b.isCrit ? 1.35 : 1.05);
      ctx.beginPath();
      ctx.moveTo(b.prevX, b.prevY);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();

      // White-hot tip
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.radius * 0.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // 9. Chain Lightning Arcs (Dual-pass additive)
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const arc of this.arcs) {
      const alpha = arc.life / arc.maxLife;
      ctx.globalAlpha = alpha * 0.4;
      ctx.strokeStyle = arc.color;
      ctx.lineWidth = 7;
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

      ctx.globalAlpha = alpha;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    ctx.restore();

    // 10. Survivor + Laser Sight + Evolving Weapon + Orbital Drones
    if (this.player.alive && this.phase !== 'title') {
      this.renderSurvivor(ctx);
    }

    // 11. Additive Neon Particles & Sparks
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const pt of this.particles) {
      ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
      ctx.fillStyle = pt.color;
      ctx.strokeStyle = pt.color;
      if (pt.spark) {
        ctx.lineWidth = pt.size * 0.85;
        ctx.beginPath();
        ctx.moveTo(pt.x, pt.y);
        ctx.lineTo(pt.x - pt.vx * 0.032, pt.y - pt.vy * 0.032);
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();

    // 12. Floating tactical callouts
    for (const t of this.texts) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, (t.life / t.maxLife) * 1.4);
      ctx.font = `700 ${t.size}px "Chakra Petch", "JetBrains Mono", sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillStyle = t.color;
      ctx.shadowColor = t.color;
      ctx.shadowBlur = 12;
      ctx.fillText(t.text, t.x, t.y);
      ctx.restore();
    }

    ctx.restore(); // End world camera transform

    // 13. Screen-space tactical vignette + damage/EMP flashes
    const vig = ctx.createRadialGradient(
      this.viewW * 0.5,
      this.viewH * 0.5,
      Math.min(this.viewW, this.viewH) * 0.38,
      this.viewW * 0.5,
      this.viewH * 0.5,
      Math.hypot(this.viewW, this.viewH) * 0.62
    );
    vig.addColorStop(0, 'rgba(0, 0, 0, 0)');
    vig.addColorStop(1, 'rgba(2, 5, 11, 0.52)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, this.viewW, this.viewH);

    if (this.damageFlash > 0.01) {
      ctx.fillStyle = `rgba(244, 63, 94, ${(this.damageFlash * 0.34).toFixed(2)})`;
      ctx.fillRect(0, 0, this.viewW, this.viewH);
    }
    if (this.empFlash > 0.01) {
      ctx.fillStyle = `rgba(56, 189, 248, ${(this.empFlash * 0.25).toFixed(2)})`;
      ctx.fillRect(0, 0, this.viewW, this.viewH);
    }

    // 14. Dynamic Tactical Reticle (when playing with mouse) & Touch Sticks
    if (this.phase === 'playing') {
      if (!this.lastUsingStickAim && !this.input.isTouchDevice) {
        this.renderTacticalReticle(ctx);
      }
      this.input.renderTouchSticks(ctx);
    }

    ctx.restore();
  }

  private renderTacticalReticle(ctx: CanvasRenderingContext2D): void {
    const x = this.lastAimScreenX;
    const y = this.lastAimScreenY;
    const p = this.player;
    const tier = getGunTier(p.gunLevel);
    const accent = `hsl(${tier.accentHue}, 100%, 66%)`;
    const r = 13 + p.recoil * 1.4;
    const dashPct = Math.max(0, Math.min(1, 1 - p.dashCooldown / (1.65 * this.mods.dashCooldownMult)));

    ctx.save();
    ctx.translate(x, y);

    // Subtle dash readiness arc around crosshair
    ctx.strokeStyle = dashPct >= 1 ? 'rgba(56, 189, 248, 0.5)' : 'rgba(148, 163, 184, 0.35)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(0, 0, r + 6, -Math.PI * 0.5, -Math.PI * 0.5 + Math.PI * 2 * dashPct);
    ctx.stroke();

    // 4 crisp recoil-reactive tactical brackets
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

    // Center dot
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(0, 0, 1.8, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  private renderSurvivor(ctx: CanvasRenderingContext2D): void {
    const p = this.player;
    const tier = getGunTier(p.gunLevel);
    const accent = `hsl(${tier.accentHue}, 100%, 62%)`;

    // Subtle tactical laser sightline from weapon muzzle
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const laserLen = 220;
    const lx1 = p.x + Math.cos(p.aimAngle) * 24;
    const ly1 = p.y + Math.sin(p.aimAngle) * 24;
    const lx2 = p.x + Math.cos(p.aimAngle) * laserLen;
    const ly2 = p.y + Math.sin(p.aimAngle) * laserLen;
    const lgrad = ctx.createLinearGradient(lx1, ly1, lx2, ly2);
    lgrad.addColorStop(0, `hsla(${tier.accentHue}, 100%, 68%, 0.36)`);
    lgrad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.strokeStyle = lgrad;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(lx1, ly1);
    ctx.lineTo(lx2, ly2);
    ctx.stroke();
    ctx.restore();

    // Orbital Sentinel Drones
    const totalDrones = tier.orbitalDrones + (p.bonusDroneTimer > 0 ? 2 : 0);
    for (let i = 0; i < totalDrones; i++) {
      const a = this.droneOrbitAngle + (i / totalDrones) * Math.PI * 2;
      const dx = p.x + Math.cos(a) * 52;
      const dy = p.y + Math.sin(a) * 52;
      ctx.save();
      ctx.translate(dx, dy);
      ctx.rotate(a * 2);
      ctx.strokeStyle = '#38bdf8';
      ctx.fillStyle = 'rgba(56, 189, 248, 0.25)';
      ctx.lineWidth = 2;
      ctx.shadowColor = '#38bdf8';
      ctx.shadowBlur = 12;
      ctx.beginPath();
      ctx.moveTo(0, -8);
      ctx.lineTo(8, 0);
      ctx.lineTo(0, 8);
      ctx.lineTo(-8, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    ctx.save();
    ctx.translate(p.x, p.y);

    if (p.invulnTimer > 0 && Math.floor(p.invulnTimer * 18) % 2 === 0) {
      ctx.globalAlpha = 0.45;
    }

    // Aegis Shield Ring
    if (p.shield > 0) {
      ctx.save();
      ctx.strokeStyle = p.shield >= 2 ? '#38bdf8' : 'rgba(56, 189, 248, 0.72)';
      ctx.lineWidth = p.shield >= 2 ? 2.8 : 1.8;
      ctx.shadowColor = '#38bdf8';
      ctx.shadowBlur = 16;
      ctx.beginPath();
      ctx.arc(0, 0, p.radius + 11, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    ctx.rotate(p.aimAngle);

    const bob = Math.sin(p.stridePhase) * 1.6;
    const recoilOffset = -p.recoil;

    // Evolving weapon chassis
    ctx.save();
    ctx.translate(recoilOffset, 0);
    ctx.strokeStyle = accent;
    ctx.fillStyle = '#0f172a';
    ctx.lineWidth = 2;
    ctx.shadowColor = accent;
    ctx.shadowBlur = 12;

    const barrelLen = 18 + Math.min(tier.level, 25) * 0.45;
    if (tier.barrels <= 2) {
      ctx.fillRect(6, -3.5, barrelLen, 7);
      ctx.strokeRect(6, -3.5, barrelLen, 7);
    } else {
      ctx.fillRect(5, -8, barrelLen, 4.5);
      ctx.strokeRect(5, -8, barrelLen, 4.5);
      ctx.fillRect(5, 3.5, barrelLen, 4.5);
      ctx.strokeRect(5, 3.5, barrelLen, 4.5);
      ctx.fillStyle = accent;
      ctx.fillRect(7, -1.8, barrelLen * 0.85, 3.6);
    }

    if (tier.sidePods) {
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(-2, -16, 13, 4.5);
      ctx.strokeRect(-2, -16, 13, 4.5);
      ctx.fillRect(-2, 11.5, 13, 4.5);
      ctx.strokeRect(-2, 11.5, 13, 4.5);
    }

    if (tier.rearGuard) {
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(-19, -4, 9, 8);
      ctx.strokeRect(-19, -4, 9, 8);
    }

    // Muzzle flash star
    if (p.muzzleFlash > 0.1) {
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(barrelLen + 8, 0, 5 + p.muzzleFlash * 8, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // Survivor armored shoulders & torso
    ctx.fillStyle = '#0b1322';
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 2.2;
    ctx.shadowColor = '#38bdf8';
    ctx.shadowBlur = 12;

    ctx.beginPath();
    ctx.roundRect(-10, -13 + bob * 0.4, 15, 26, 6);
    ctx.fill();
    ctx.stroke();

    // Helmet + glowing tactical visor
    ctx.fillStyle = '#111c30';
    ctx.beginPath();
    ctx.arc(1, 0, 8.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = p.overclockTimer > 0 ? '#f97316' : accent;
    ctx.shadowColor = p.overclockTimer > 0 ? '#f97316' : accent;
    ctx.shadowBlur = 12;
    ctx.beginPath();
    ctx.arc(4.5, 0, 4.2, -Math.PI * 0.45, Math.PI * 0.45);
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
    ctx.shadowColor = info.color;
    ctx.shadowBlur = 18;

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
    const p = this.player;
    const tier = getGunTier(p.gunLevel);
    const multNeeded = 10 + Math.floor(this.multiplier * 1.6);
    const threatLabels = ['LOW', 'ELEVATED', 'HIGH', 'SEVERE', 'CRITICAL', 'EXTREME', 'APEX', 'IMPOSSIBLE'];
    const threatLabel = threatLabels[Math.min(threatLabels.length - 1, this.sector - 1)];

    this.onHudUpdate({
      phase: this.phase,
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
      dashReadyRatio: Math.max(0, Math.min(1, 1 - p.dashCooldown / (1.65 * this.mods.dashCooldownMult))),
      overclockRatio: Math.min(1, p.overclockTimer / 10),
      dronesRatio: Math.min(1, p.bonusDroneTimer / 14),
      magnetRatio: Math.min(1, p.magnetSurgeTimer / 7),
      autoFire: this.input.autoFire,
      autoAim: this.input.autoAim,
      muted: this.sound.muted,
      controllerKind: this.input.controllerKind,
      pendingPerks: this.pendingPerks,
      levelUpBanner: this.levelUpBanner
        ? {
            title: this.levelUpBanner.title,
            subtitle: this.levelUpBanner.subtitle,
            alpha: Math.min(1, this.levelUpBanner.timer * 1.4),
          }
        : null,
      summary: this.summary,
    });
  }
}
