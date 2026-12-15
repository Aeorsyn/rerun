import type { Enemy, EnemyKind } from './types';

let nextEnemyId = 1;

export function resetEnemyIds(): void {
  nextEnemyId = 1;
}

export function endlessThreatScale(elapsedSeconds: number): number {
  const mins = Math.max(0, elapsedSeconds) / 60;
  return 1 + mins * 0.55 + mins * mins * 0.08;
}

export function createEnemy(
  kind: EnemyKind,
  x: number,
  y: number,
  threatScale: number,
  parentId?: number
): Enemy {
  const hpScale = 1 + (threatScale - 1) * 0.52;
  const spdScale = 1 + Math.min(0.85, (threatScale - 1) * 0.12);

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
        hp: 24 * hpScale,
        maxHp: 24 * hpScale,
        speed: 145 * spdScale,
        scoreValue: 50,
        geomCount: 2,
        color: '#f59e0b',
        glow: 'rgba(245, 158, 11, 0.75)',
        spawnTimer: 0.65,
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
        hp: 30 * hpScale,
        maxHp: 30 * hpScale,
        speed: 195 * spdScale,
        scoreValue: 75,
        geomCount: 2,
        color: '#38bdf8',
        glow: 'rgba(56, 189, 248, 0.75)',
        spawnTimer: 0.6,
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
        hp: 38 * hpScale,
        maxHp: 38 * hpScale,
        speed: 220 * spdScale,
        scoreValue: 110,
        geomCount: 3,
        color: '#10b981',
        glow: 'rgba(16, 185, 129, 0.8)',
        spawnTimer: 0.7,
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
        radius: 19,
        hp: 75 * hpScale,
        maxHp: 75 * hpScale,
        speed: 145 * spdScale,
        scoreValue: 160,
        geomCount: 4,
        color: '#ec4899',
        glow: 'rgba(236, 72, 153, 0.8)',
        spawnTimer: 0.75,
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
        vx: (Math.random() - 0.5) * 280,
        vy: (Math.random() - 0.5) * 280,
        angle: 0,
        radius: 10,
        hp: 18 * hpScale,
        maxHp: 18 * hpScale,
        speed: 265 * spdScale,
        scoreValue: 65,
        geomCount: 1,
        color: '#f472b6',
        glow: 'rgba(244, 114, 182, 0.8)',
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
        radius: 15,
        hp: 65 * hpScale,
        maxHp: 65 * hpScale,
        speed: 235 * spdScale,
        scoreValue: 220,
        geomCount: 5,
        color: '#a3e635',
        glow: 'rgba(163, 230, 53, 0.85)',
        spawnTimer: 0.75,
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
        hp: 99999, // immune until head dies or hit directly with heavy fire
        maxHp: 99999,
        speed: 235 * spdScale,
        scoreValue: 25,
        geomCount: 1,
        color: '#65a30d',
        glow: 'rgba(132, 204, 22, 0.65)',
        spawnTimer: 0.75,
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
        radius: 26,
        hp: 210 * hpScale,
        maxHp: 210 * hpScale,
        speed: 42 * spdScale,
        scoreValue: 450,
        geomCount: 10,
        color: '#ef4444',
        glow: 'rgba(239, 68, 68, 0.9)',
        spawnTimer: 1.0,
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
        vx: (Math.random() - 0.5) * 320,
        vy: (Math.random() - 0.5) * 320,
        angle: 0,
        radius: 8,
        hp: 16 * hpScale,
        maxHp: 16 * hpScale,
        speed: 310 * spdScale,
        scoreValue: 85,
        geomCount: 1,
        color: '#fb923c',
        glow: 'rgba(251, 146, 60, 0.85)',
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
        radius: 13,
        hp: 46 * hpScale,
        maxHp: 46 * hpScale,
        speed: 185 * spdScale,
        scoreValue: 180,
        geomCount: 4,
        color: '#fde047',
        glow: 'rgba(253, 224, 71, 0.85)',
        spawnTimer: 0.7,
        hitFlash: 0,
        age: 0,
        stateTimer: 1.4,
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
        radius: 32,
        hp: 480 * hpScale,
        maxHp: 480 * hpScale,
        speed: 88 * spdScale,
        scoreValue: 750,
        geomCount: 16,
        color: '#f43f5e',
        glow: 'rgba(244, 63, 94, 0.9)',
        spawnTimer: 1.1,
        hitFlash: 0,
        age: 0,
        stateTimer: 2.2,
        chargeDirX: 0,
        chargeDirY: 0,
        charging: false,
        absorbedCount: 0,
      };
  }
}

export function renderEnemy(ctx: CanvasRenderingContext2D, e: Enemy): void {
  ctx.save();
  ctx.translate(e.x, e.y);

  // Spawn telegraph portal
  if (e.spawnTimer > 0) {
    const p = 1 - Math.min(1, e.spawnTimer / 0.8);
    ctx.strokeStyle = e.color;
    ctx.lineWidth = 2;
    ctx.globalAlpha = 0.25 + p * 0.65;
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

  const stroke = e.hitFlash > 0 ? '#ffffff' : e.color;
  ctx.strokeStyle = stroke;
  ctx.lineWidth = e.kind === 'dreadnought' || e.kind === 'gravityWell' ? 3 : 2.2;
  ctx.shadowColor = e.hitFlash > 0 ? '#ffffff' : e.glow;
  ctx.shadowBlur = e.hitFlash > 0 ? 18 : 12;

  switch (e.kind) {
    case 'wanderer': {
      ctx.rotate(e.angle);
      const r = e.radius;
      ctx.fillStyle = 'rgba(245, 158, 11, 0.16)';
      ctx.beginPath();
      ctx.moveTo(0, -r);
      ctx.lineTo(r, 0);
      ctx.lineTo(0, r);
      ctx.lineTo(-r, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-r * 0.5, -r * 0.5);
      ctx.lineTo(r * 0.5, r * 0.5);
      ctx.moveTo(r * 0.5, -r * 0.5);
      ctx.lineTo(-r * 0.5, r * 0.5);
      ctx.stroke();
      break;
    }

    case 'grunt': {
      ctx.rotate(e.angle);
      const r = e.radius;
      ctx.fillStyle = 'rgba(56, 189, 248, 0.16)';
      ctx.beginPath();
      ctx.moveTo(r * 1.15, 0);
      ctx.lineTo(-r * 0.85, -r * 0.85);
      ctx.lineTo(-r * 0.35, 0);
      ctx.lineTo(-r * 0.85, r * 0.85);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      break;
    }

    case 'weaver': {
      ctx.rotate(e.age * 3.5);
      const r = e.radius * 0.9;
      ctx.fillStyle = 'rgba(16, 185, 129, 0.16)';
      ctx.strokeRect(-r, -r, r * 2, r * 2);
      ctx.fillRect(-r, -r, r * 2, r * 2);
      ctx.rotate(Math.PI / 4);
      ctx.strokeRect(-r * 0.55, -r * 0.55, r * 1.1, r * 1.1);
      break;
    }

    case 'splitter':
    case 'miniSplitter': {
      ctx.rotate(e.age * (e.kind === 'splitter' ? 1.8 : 4.5));
      const r = e.radius;
      ctx.fillStyle = 'rgba(236, 72, 153, 0.18)';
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
      break;
    }

    case 'snakeHead': {
      ctx.rotate(e.angle);
      const r = e.radius;
      ctx.fillStyle = 'rgba(163, 230, 53, 0.25)';
      ctx.beginPath();
      ctx.moveTo(r * 1.3, 0);
      ctx.lineTo(-r * 0.8, -r * 0.9);
      ctx.lineTo(-r * 0.8, r * 0.9);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      break;
    }

    case 'snakeBody': {
      ctx.rotate(e.angle);
      const r = e.radius;
      ctx.fillStyle = 'rgba(101, 163, 13, 0.22)';
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.85, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      break;
    }

    case 'gravityWell': {
      const pulse = 1 + Math.sin(e.age * 9) * 0.1 + e.absorbedCount * 0.04;
      const r = e.radius * pulse;
      ctx.fillStyle = 'rgba(15, 2, 4, 0.85)';
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Inner spinning accretion ring
      ctx.rotate(-e.age * 4.2);
      ctx.strokeStyle = '#fb923c';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.62, 0, Math.PI * 1.4);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, r * 1.35, 0, Math.PI * 0.65);
      ctx.stroke();
      break;
    }

    case 'proton': {
      ctx.fillStyle = '#fb923c';
      ctx.beginPath();
      ctx.arc(0, 0, e.radius * 0.75, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      break;
    }

    case 'lancer': {
      // Laser lock telegraph before dashing
      if (!e.charging && e.stateTimer < 0.55) {
        ctx.save();
        ctx.strokeStyle = 'rgba(253, 224, 71, 0.45)';
        ctx.lineWidth = 1.5;
        ctx.setLineDash([8, 6]);
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(e.angle) * 420, Math.sin(e.angle) * 420);
        ctx.stroke();
        ctx.restore();
      }
      ctx.rotate(e.angle);
      const r = e.radius;
      ctx.fillStyle = 'rgba(253, 224, 71, 0.22)';
      ctx.beginPath();
      ctx.moveTo(r * 1.5, 0);
      ctx.lineTo(-r, -r * 0.75);
      ctx.lineTo(-r * 0.4, 0);
      ctx.lineTo(-r, r * 0.75);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      break;
    }

    case 'dreadnought': {
      ctx.rotate(e.age * 0.9);
      const r = e.radius;
      ctx.fillStyle = 'rgba(244, 63, 94, 0.2)';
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

      ctx.rotate(-e.age * 2.1);
      ctx.strokeStyle = '#fda4af';
      ctx.lineWidth = 2;
      ctx.strokeRect(-r * 0.48, -r * 0.48, r * 0.96, r * 0.96);

      // Health arc around Dreadnought
      ctx.rotate(e.age * 1.2);
      const hpPct = Math.max(0, e.hp / e.maxHp);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, r + 8, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * hpPct);
      ctx.stroke();
      break;
    }
  }

  ctx.restore();
}
