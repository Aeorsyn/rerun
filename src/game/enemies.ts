import { drawColorGlow, drawHueGlow } from './glowCache';
import type { Enemy, EnemyKind } from './types';

let nextEnemyId = 1;

export function resetEnemyIds(): void {
  nextEnemyId = 1;
}

/**
 * Endless threat escalation curve:
 * - Sectors 1-3: smooth arcade ramp
 * - Sectors 4-7 (HIGH -> APEX): steepening pressure
 * - Sector 8+ (IMPOSSIBLE -> OMEGA): exponential armor & swarm surge so standing still is fatal
 */
export function endlessThreatScale(elapsedSeconds: number): number {
  const mins = Math.max(0, elapsedSeconds) / 60;
  return 1 + mins * 0.65 + mins * mins * 0.22 + Math.pow(Math.max(0, mins - 2.2), 2.5) * 0.35;
}

export function createEnemy(
  kind: EnemyKind,
  x: number,
  y: number,
  threatScale: number,
  parentId?: number
): Enemy {
  // Exponential late-game HP scaling so high Overdrive guns cannot AFK-vaporize everything
  const hpScale = Math.pow(Math.max(1, threatScale), 1.48);
  const spdScale = 1 + Math.min(1.25, (threatScale - 1) * 0.14);

  switch (kind) {
    case 'wanderer':
      return {
        id: nextEnemyId++,
        kind,
        x,
        y,
        vx: (Math.random() - 0.5) * 140,
        vy: (Math.random() - 0.5) * 140,
        angle: Math.random() * Math.PI * 2,
        radius: 14,
        hp: 26 * hpScale,
        maxHp: 26 * hpScale,
        speed: 150 * spdScale,
        scoreValue: 55,
        geomCount: 2,
        color: '#fbbf24',
        glow: 'rgba(251, 191, 36, 0.95)',
        spawnTimer: 0.6,
        hitFlash: 0,
        age: 0,
        stateTimer: 1.2 + Math.random(),
        chargeDirX: 0,
        chargeDirY: 0,
        charging: false,
        absorbedCount: 0,
      };

    case 'grunt':
      return {
        id: nextEnemyId++,
        kind,
        x,
        y,
        vx: 0,
        vy: 0,
        angle: 0,
        radius: 13,
        hp: 34 * hpScale,
        maxHp: 34 * hpScale,
        speed: 205 * spdScale,
        scoreValue: 80,
        geomCount: 2,
        color: '#38bdf8',
        glow: 'rgba(56, 189, 248, 0.95)',
        spawnTimer: 0.55,
        hitFlash: 0,
        age: 0,
        stateTimer: 0,
        chargeDirX: 0,
        chargeDirY: 0,
        charging: false,
        absorbedCount: 0,
      };

    case 'weaver':
      return {
        id: nextEnemyId++,
        kind,
        x,
        y,
        vx: 0,
        vy: 0,
        angle: 0,
        radius: 14,
        hp: 44 * hpScale,
        maxHp: 44 * hpScale,
        speed: 230 * spdScale,
        scoreValue: 120,
        geomCount: 3,
        color: '#34d399',
        glow: 'rgba(52, 211, 153, 0.95)',
        spawnTimer: 0.62,
        hitFlash: 0,
        age: 0,
        stateTimer: 0,
        chargeDirX: 0,
        chargeDirY: 0,
        charging: false,
        absorbedCount: 0,
      };

    case 'splitter':
      return {
        id: nextEnemyId++,
        kind,
        x,
        y,
        vx: 0,
        vy: 0,
        angle: 0,
        radius: 20,
        hp: 95 * hpScale,
        maxHp: 95 * hpScale,
        speed: 155 * spdScale,
        scoreValue: 175,
        geomCount: 4,
        color: '#f472b6',
        glow: 'rgba(244, 114, 182, 0.95)',
        spawnTimer: 0.68,
        hitFlash: 0,
        age: 0,
        stateTimer: 0,
        chargeDirX: 0,
        chargeDirY: 0,
        charging: false,
        absorbedCount: 0,
      };

    case 'miniSplitter':
      return {
        id: nextEnemyId++,
        kind,
        x,
        y,
        vx: (Math.random() - 0.5) * 300,
        vy: (Math.random() - 0.5) * 300,
        angle: 0,
        radius: 10,
        hp: 24 * hpScale,
        maxHp: 24 * hpScale,
        speed: 275 * spdScale,
        scoreValue: 70,
        geomCount: 1,
        color: '#f9a8d4',
        glow: 'rgba(249, 168, 212, 0.95)',
        spawnTimer: 0,
        hitFlash: 0,
        age: 0,
        stateTimer: 0,
        chargeDirX: 0,
        chargeDirY: 0,
        charging: false,
        absorbedCount: 0,
      };

    case 'snakeHead':
      return {
        id: nextEnemyId++,
        kind,
        x,
        y,
        vx: 0,
        vy: 0,
        angle: 0,
        radius: 16,
        hp: 82 * hpScale,
        maxHp: 82 * hpScale,
        speed: 245 * spdScale,
        scoreValue: 240,
        geomCount: 5,
        color: '#bef264',
        glow: 'rgba(190, 242, 100, 0.95)',
        spawnTimer: 0.68,
        hitFlash: 0,
        age: 0,
        stateTimer: 0,
        chargeDirX: 0,
        chargeDirY: 0,
        charging: false,
        absorbedCount: 0,
        trail: [],
      };

    case 'snakeBody':
      return {
        id: nextEnemyId++,
        kind,
        x,
        y,
        vx: 0,
        vy: 0,
        angle: 0,
        radius: 11,
        hp: 999999,
        maxHp: 999999,
        speed: 245 * spdScale,
        scoreValue: 30,
        geomCount: 1,
        color: '#a3e635',
        glow: 'rgba(163, 230, 53, 0.85)',
        spawnTimer: 0.68,
        hitFlash: 0,
        age: 0,
        stateTimer: 0,
        chargeDirX: 0,
        chargeDirY: 0,
        charging: false,
        absorbedCount: 0,
        parentId,
      };

    case 'gravityWell':
      return {
        id: nextEnemyId++,
        kind,
        x,
        y,
        vx: 0,
        vy: 0,
        angle: 0,
        radius: 27,
        hp: 290 * hpScale,
        maxHp: 290 * hpScale,
        speed: 48 * spdScale,
        scoreValue: 500,
        geomCount: 10,
        color: '#ff4d4d',
        glow: 'rgba(255, 77, 77, 1.0)',
        spawnTimer: 0.85,
        hitFlash: 0,
        age: 0,
        stateTimer: 0,
        chargeDirX: 0,
        chargeDirY: 0,
        charging: false,
        absorbedCount: 0,
      };

    case 'proton':
      return {
        id: nextEnemyId++,
        kind,
        x,
        y,
        vx: (Math.random() - 0.5) * 340,
        vy: (Math.random() - 0.5) * 340,
        angle: 0,
        radius: 9,
        hp: 22 * hpScale,
        maxHp: 22 * hpScale,
        speed: 325 * spdScale,
        scoreValue: 95,
        geomCount: 1,
        color: '#fb923c',
        glow: 'rgba(251, 146, 60, 0.95)',
        spawnTimer: 0,
        hitFlash: 0,
        age: 0,
        stateTimer: 0,
        chargeDirX: 0,
        chargeDirY: 0,
        charging: false,
        absorbedCount: 0,
      };

    case 'lancer':
      return {
        id: nextEnemyId++,
        kind,
        x,
        y,
        vx: 0,
        vy: 0,
        angle: 0,
        radius: 14,
        hp: 62 * hpScale,
        maxHp: 62 * hpScale,
        speed: 205 * spdScale,
        scoreValue: 200,
        geomCount: 4,
        color: '#fef08a',
        glow: 'rgba(254, 240, 138, 1.0)',
        spawnTimer: 0.65,
        hitFlash: 0,
        age: 0,
        stateTimer: 1.25,
        chargeDirX: 0,
        chargeDirY: 0,
        charging: false,
        absorbedCount: 0,
      };

    case 'dreadnought':
      return {
        id: nextEnemyId++,
        kind,
        x,
        y,
        vx: 0,
        vy: 0,
        angle: 0,
        radius: 34,
        hp: 680 * hpScale,
        maxHp: 680 * hpScale,
        speed: 98 * spdScale,
        scoreValue: 850,
        geomCount: 16,
        color: '#fb7185',
        glow: 'rgba(251, 113, 133, 1.0)',
        spawnTimer: 0.9,
        hitFlash: 0,
        age: 0,
        stateTimer: 2.0,
        chargeDirX: 0,
        chargeDirY: 0,
        charging: false,
        absorbedCount: 0,
      };

    case 'juggernaut':
      return {
        id: nextEnemyId++,
        kind,
        x,
        y,
        vx: 0,
        vy: 0,
        angle: 0,
        radius: 38,
        hp: 1180 * hpScale,
        maxHp: 1180 * hpScale,
        speed: 118 * spdScale,
        scoreValue: 1400,
        geomCount: 22,
        color: '#ff2e63',
        glow: 'rgba(255, 46, 99, 1.0)',
        spawnTimer: 0.95,
        hitFlash: 0,
        age: 0,
        stateTimer: 1.7,
        chargeDirX: 0,
        chargeDirY: 0,
        charging: false,
        absorbedCount: 0,
      };

    case 'stalker':
      return {
        id: nextEnemyId++,
        kind,
        x,
        y,
        vx: 0,
        vy: 0,
        angle: 0,
        radius: 16,
        hp: 145 * hpScale,
        maxHp: 145 * hpScale,
        speed: 270 * spdScale,
        scoreValue: 320,
        geomCount: 6,
        color: '#e879f9',
        glow: 'rgba(232, 121, 249, 1.0)',
        spawnTimer: 0.6,
        hitFlash: 0,
        age: 0,
        stateTimer: 2.1,
        chargeDirX: 0,
        chargeDirY: 0,
        charging: false,
        absorbedCount: 0,
      };
  }
}

/**
 * High-prominence enemy renderer:
 * Solid dark obsidian interior blocks background clutter while blazing neon outer borders
 * and crisp white-hot inner rims keep enemies brighter than all flying projectiles & sparks.
 */
export function renderEnemy(ctx: CanvasRenderingContext2D, e: Enemy, kickPulse = 0): void {
  ctx.save();
  ctx.translate(e.x, e.y);

  // Spawn telegraph portal
  if (e.spawnTimer > 0) {
    const p = 1 - Math.min(1, e.spawnTimer / 0.8);
    ctx.strokeStyle = e.color;
    ctx.lineWidth = 2.4;
    ctx.globalAlpha = 0.35 + p * 0.65;
    const r = e.radius * (2.2 - p * 1.15);
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.stroke();

    ctx.rotate(e.spawnTimer * 7);
    ctx.beginPath();
    ctx.moveTo(-r * 0.6, 0);
    ctx.lineTo(r * 0.6, 0);
    ctx.moveTo(0, -r * 0.6);
    ctx.lineTo(0, r * 0.6);
    ctx.stroke();
    ctx.restore();
    return;
  }

  // Music-synced enemy beat throb (Everyday Shooter / Lumines / Geometry Wars feel!)
  const beatScale = 1 + kickPulse * (e.kind === 'dreadnought' || e.kind === 'juggernaut' ? 0.08 : 0.14);
  if (beatScale > 1.005) {
    ctx.scale(beatScale, beatScale);
  }

  // Black-hole gravitational distortion: tidal spaghettification + redshift/violet color warping!
  const grav = e.kind !== 'gravityWell' ? Math.max(0, Math.min(1, e.gravInfluence ?? 0)) : 0;
  let effectiveColor = e.color;
  if (grav > 0.02) {
    // Shift hue dramatically from ultraviolet (285) -> neon magenta (320) -> searing Hawking crimson-orange (358/18)
    const gravHue = (275 + grav * 98) % 360;
    const gravLight = Math.round(58 + grav * 26);
    effectiveColor = `hsl(${Math.round(gravHue)}, 100%, ${gravLight}%)`;

    // Siphon energy tail stretching toward the black hole
    if (grav > 0.2 && e.gravAngle !== undefined) {
      const pullLen = e.radius * (1.2 + grav * 2.6);
      const sx = Math.cos(e.gravAngle) * pullLen;
      const sy = Math.sin(e.gravAngle) * pullLen;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const grad = ctx.createLinearGradient(0, 0, sx, sy);
      grad.addColorStop(0, `hsla(${Math.round(gravHue)}, 100%, 72%, ${(0.55 * grav).toFixed(2)})`);
      grad.addColorStop(1, 'rgba(168, 85, 247, 0)');
      ctx.strokeStyle = grad;
      ctx.lineWidth = Math.max(2, e.radius * 0.48 * grav);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(sx, sy);
      ctx.stroke();
      ctx.restore();
    }

    // Tidal spaghettification stretch along the gravity vector
    if (e.gravAngle !== undefined) {
      ctx.rotate(e.gravAngle);
      ctx.scale(1 + grav * 0.58, Math.max(0.55, 1 - grav * 0.3));
      ctx.rotate(-e.gravAngle);
    }
  }

  const isHeavy = e.kind === 'dreadnought' || e.kind === 'juggernaut' || e.kind === 'gravityWell';
  const stroke = e.hitFlash > 0 ? '#ffffff' : effectiveColor;
  const darkCore =
    grav > 0.15
      ? `hsla(${Math.round((278 + grav * 86) % 360)}, 92%, ${Math.round(14 + grav * 24)}%, 0.94)`
      : 'rgba(5, 8, 16, 0.94)';

  // Cached HDR additive neon bloom (15x faster than ctx.shadowBlur on mobile, brighter & smoother!)
  const bloomR = e.radius * (isHeavy ? 2.55 : 2.15) + kickPulse * 8 + grav * 12;
  const bloomAlpha = e.hitFlash > 0 ? 0.85 : (isHeavy ? 0.62 : 0.48) + kickPulse * 0.16 + grav * 0.22;
  const prevComp = ctx.globalCompositeOperation;
  ctx.globalCompositeOperation = 'lighter';
  if (e.hitFlash > 0) {
    drawColorGlow(ctx, 0, 0, bloomR * 1.1, '#ffffff', bloomAlpha);
  } else if (grav > 0.08) {
    drawHueGlow(ctx, 0, 0, bloomR, (275 + grav * 98) % 360, bloomAlpha);
  } else {
    drawColorGlow(ctx, 0, 0, bloomR, e.color, bloomAlpha);
  }
  ctx.globalCompositeOperation = prevComp;

  // Blazing outer neon stroke for unmistakable prominence in chaotic late stages
  ctx.strokeStyle = stroke;
  ctx.lineWidth = (isHeavy ? 3.8 : 2.8) + grav * 1.4;

  const drawWhiteInnerRim = (scale = 0.72) => {
    ctx.save();
    ctx.scale(scale, scale);
    ctx.strokeStyle = grav > 0.35 ? `hsla(${Math.round((295 + grav * 70) % 360)}, 100%, 84%, 0.92)` : 'rgba(255, 255, 255, 0.85)';
    ctx.lineWidth = 1.3 + grav * 0.6;
    ctx.stroke();
    ctx.restore();
  };

  switch (e.kind) {
    case 'wanderer': {
      ctx.rotate(e.angle);
      const r = e.radius;
      ctx.fillStyle = darkCore;
      ctx.beginPath();
      ctx.moveTo(0, -r);
      ctx.lineTo(r, 0);
      ctx.lineTo(0, r);
      ctx.lineTo(-r, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      drawWhiteInnerRim(0.62);
      break;
    }

    case 'grunt': {
      ctx.rotate(e.angle);
      const r = e.radius;
      ctx.fillStyle = darkCore;
      ctx.beginPath();
      ctx.moveTo(r * 1.2, 0);
      ctx.lineTo(-r * 0.88, -r * 0.88);
      ctx.lineTo(-r * 0.32, 0);
      ctx.lineTo(-r * 0.88, r * 0.88);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      drawWhiteInnerRim(0.6);
      break;
    }

    case 'weaver': {
      ctx.rotate(e.age * 3.5);
      const r = e.radius * 0.92;
      ctx.fillStyle = darkCore;
      ctx.beginPath();
      ctx.rect(-r, -r, r * 2, r * 2);
      ctx.fill();
      ctx.stroke();
      ctx.rotate(Math.PI / 4);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(-r * 0.52, -r * 0.52, r * 1.04, r * 1.04);
      break;
    }

    case 'splitter':
    case 'miniSplitter': {
      ctx.rotate(e.age * (e.kind === 'splitter' ? 1.8 : 4.5));
      const r = e.radius;
      ctx.fillStyle = darkCore;
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        const px = Math.cos(a) * r;
        const py = Math.sin(a) * r;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      drawWhiteInnerRim(0.64);
      break;
    }

    case 'snakeHead': {
      ctx.rotate(e.angle);
      const r = e.radius;
      ctx.fillStyle = darkCore;
      ctx.beginPath();
      ctx.moveTo(r * 1.35, 0);
      ctx.lineTo(-r * 0.82, -r * 0.92);
      ctx.lineTo(-r * 0.82, r * 0.92);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      drawWhiteInnerRim(0.58);
      break;
    }

    case 'snakeBody': {
      ctx.rotate(e.angle);
      const r = e.radius;
      ctx.fillStyle = darkCore;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.88, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      break;
    }

    case 'gravityWell': {
      const charge = Math.min(1, e.absorbedCount / 8);
      const pulse = 1 + Math.sin(e.age * (9 + charge * 8)) * (0.1 + charge * 0.06) + e.absorbedCount * 0.055;
      const r = e.radius * pulse;

      // Gravitational lensing aura (cached dual-layer HDR sprites — zero GC, 15x faster!)
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const lensR = r * (3.6 + charge * 1.6);
      drawHueGlow(ctx, 0, 0, lensR, 275, 0.34 + charge * 0.2);
      drawHueGlow(ctx, 0, 0, r * (2.1 + charge * 0.8), 344, 0.45 + charge * 0.25);
      ctx.restore();

      // Pitch-black singularity event horizon
      ctx.fillStyle = '#020005';
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Counter-rotating blazing photon sphere + ultraviolet accretion arcs
      ctx.save();
      ctx.rotate(-e.age * (4.4 + charge * 3.5));
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.66, 0, Math.PI * 1.45);
      ctx.stroke();

      ctx.strokeStyle = '#c084fc';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(0, 0, r * 1.28, 0.4, Math.PI * 1.25);
      ctx.stroke();
      ctx.restore();

      ctx.save();
      ctx.rotate(e.age * (3.1 + charge * 2.8));
      ctx.strokeStyle = charge > 0.65 ? '#fef08a' : '#fb923c';
      ctx.lineWidth = 2.4 + charge * 1.2;
      ctx.beginPath();
      ctx.arc(0, 0, r * 1.52, 0, Math.PI * 0.85);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, r * 1.52, Math.PI, Math.PI * 1.75);
      ctx.stroke();
      ctx.restore();
      break;
    }

    case 'proton': {
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(0, 0, e.radius * 0.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      break;
    }

    case 'lancer': {
      if (!e.charging && e.stateTimer < 0.55) {
        ctx.save();
        ctx.strokeStyle = 'rgba(254, 240, 138, 0.65)';
        ctx.lineWidth = 1.8;
        ctx.setLineDash([8, 6]);
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(e.angle) * 460, Math.sin(e.angle) * 460);
        ctx.stroke();
        ctx.restore();
      }
      ctx.rotate(e.angle);
      const r = e.radius;
      ctx.fillStyle = darkCore;
      ctx.beginPath();
      ctx.moveTo(r * 1.55, 0);
      ctx.lineTo(-r, -r * 0.78);
      ctx.lineTo(-r * 0.4, 0);
      ctx.lineTo(-r, r * 0.78);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      drawWhiteInnerRim(0.55);
      break;
    }

    case 'dreadnought': {
      ctx.rotate(e.age * 0.9);
      const r = e.radius;
      ctx.fillStyle = darkCore;
      ctx.beginPath();
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        const px = Math.cos(a) * r;
        const py = Math.sin(a) * r;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      drawWhiteInnerRim(0.76);

      ctx.rotate(-e.age * 2.1);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2.2;
      ctx.strokeRect(-r * 0.46, -r * 0.46, r * 0.92, r * 0.92);
      break;
    }

    case 'juggernaut': {
      // Massive armored war-rhombus with blazing twin-shield plates
      ctx.rotate(e.angle);
      const r = e.radius;
      ctx.fillStyle = darkCore;
      ctx.beginPath();
      ctx.moveTo(r * 1.25, 0);
      ctx.lineTo(0, -r * 0.95);
      ctx.lineTo(-r * 1.1, -r * 0.55);
      ctx.lineTo(-r * 0.85, 0);
      ctx.lineTo(-r * 1.1, r * 0.55);
      ctx.lineTo(0, r * 0.95);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      drawWhiteInnerRim(0.74);

      // Glowing power core
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(r * 0.15, 0, r * 0.24, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case 'stalker': {
      // Blazing 4-point electric star hunter
      ctx.rotate(e.age * 5.2);
      const r = e.radius;
      ctx.fillStyle = darkCore;
      ctx.beginPath();
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        const rad = i % 2 === 0 ? r * 1.25 : r * 0.48;
        const px = Math.cos(a) * rad;
        const py = Math.sin(a) * rad;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      drawWhiteInnerRim(0.62);
      break;
    }
  }

  // Crisp white-hot health arc on armored / damaged heavy enemies (unrotated)
  if ((isHeavy || e.kind === 'splitter' || e.kind === 'stalker') && e.hp < e.maxHp) {
    ctx.restore();
    ctx.save();
    ctx.translate(e.x, e.y);
    const hpPct = Math.max(0, e.hp / e.maxHp);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, e.radius + 8, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = e.color;
    ctx.lineWidth = 4.2;
    ctx.globalAlpha = 0.45;
    ctx.beginPath();
    ctx.arc(0, 0, e.radius + 8, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * hpPct);
    ctx.stroke();

    ctx.globalAlpha = 1;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(0, 0, e.radius + 8, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * hpPct);
    ctx.stroke();
  }

  ctx.restore();
}
