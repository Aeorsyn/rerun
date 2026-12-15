/**
 * True Geometry Wars-style Spring-Mass Warping Grid
 * Layered over a tactical carbon-hex metallic arena floor with parallax depth
 * and dual-pass additive neon bloom on warped segments.
 */

interface GridPoint {
  x: number;
  y: number;
  vx: number;
  vy: number;
  baseX: number;
  baseY: number;
  invMass: number;
}

interface StarMote {
  x: number;
  y: number;
  depth: number; // 0.15..0.55 parallax factor
  size: number;
  alpha: number;
  hueOffset: number;
}

export class SpringGrid {
  readonly width: number;
  readonly height: number;
  readonly cols: number;
  readonly rows: number;
  readonly cellW: number;
  readonly cellH: number;
  private points: GridPoint[];
  private stars: StarMote[];
  private floorPattern: CanvasPattern | null = null;
  private patternInitialized = false;

  constructor(width: number, height: number, cols = 48, rows = 30) {
    this.width = width;
    this.height = height;
    this.cols = cols;
    this.rows = rows;
    this.cellW = width / cols;
    this.cellH = height / rows;
    this.points = [];

    for (let r = 0; r <= rows; r++) {
      for (let c = 0; c <= cols; c++) {
        const x = c * this.cellW;
        const y = r * this.cellH;
        const isBorder = r === 0 || r === rows || c === 0 || c === cols;
        this.points.push({
          x,
          y,
          vx: 0,
          vy: 0,
          baseX: x,
          baseY: y,
          invMass: isBorder ? 0 : 1,
        });
      }
    }

    // Parallax atmospheric depth motes below the grid
    this.stars = [];
    for (let i = 0; i < 160; i++) {
      this.stars.push({
        x: Math.random() * width,
        y: Math.random() * height,
        depth: 0.18 + Math.random() * 0.42,
        size: 1 + Math.random() * 2.1,
        alpha: 0.14 + Math.random() * 0.32,
        hueOffset: (Math.random() - 0.5) * 60,
      });
    }
  }

  private ensureFloorPattern(ctx: CanvasRenderingContext2D): void {
    if (this.patternInitialized) return;
    this.patternInitialized = true;
    const tile = document.createElement('canvas');
    tile.width = 96;
    tile.height = 96;
    const tctx = tile.getContext('2d');
    if (!tctx) return;

    tctx.fillStyle = '#060a11';
    tctx.fillRect(0, 0, 96, 96);

    // Subtle tactical carbon-plate micro-bevels
    tctx.strokeStyle = 'rgba(148, 179, 214, 0.045)';
    tctx.lineWidth = 1;
    tctx.strokeRect(0.5, 0.5, 47, 47);
    tctx.strokeRect(48.5, 48.5, 47, 47);

    // Corner rivets
    tctx.fillStyle = 'rgba(148, 179, 214, 0.07)';
    tctx.fillRect(4, 4, 2, 2);
    tctx.fillRect(42, 42, 2, 2);
    tctx.fillRect(52, 52, 2, 2);
    tctx.fillRect(90, 90, 2, 2);

    this.floorPattern = ctx.createPattern(tile, 'repeat');
  }

  reset(): void {
    for (const p of this.points) {
      p.x = p.baseX;
      p.y = p.baseY;
      p.vx = 0;
      p.vy = 0;
    }
  }

  private idx(c: number, r: number): number {
    return r * (this.cols + 1) + c;
  }

  applyExplosiveForce(cx: number, cy: number, force: number, radius: number): void {
    const r2 = radius * radius;
    const minC = Math.max(1, Math.floor((cx - radius) / this.cellW));
    const maxC = Math.min(this.cols - 1, Math.ceil((cx + radius) / this.cellW));
    const minR = Math.max(1, Math.floor((cy - radius) / this.cellH));
    const maxR = Math.min(this.rows - 1, Math.ceil((cy + radius) / this.cellH));

    for (let r = minR; r <= maxR; r++) {
      for (let c = minC; c <= maxC; c++) {
        const p = this.points[this.idx(c, r)];
        if (p.invMass === 0) continue;
        const dx = p.x - cx;
        const dy = p.y - cy;
        const d2 = dx * dx + dy * dy;
        if (d2 < r2 && d2 > 1) {
          const d = Math.sqrt(d2);
          const falloff = 1 - d / radius;
          const strength = (force * falloff * falloff) / (d + 16);
          p.vx += (dx / d) * strength * 44;
          p.vy += (dy / d) * strength * 44;
        }
      }
    }
  }

  applyImplosiveForce(cx: number, cy: number, force: number, radius: number): void {
    const r2 = radius * radius;
    const minC = Math.max(1, Math.floor((cx - radius) / this.cellW));
    const maxC = Math.min(this.cols - 1, Math.ceil((cx + radius) / this.cellW));
    const minR = Math.max(1, Math.floor((cy - radius) / this.cellH));
    const maxR = Math.min(this.rows - 1, Math.ceil((cy + radius) / this.cellH));

    for (let r = minR; r <= maxR; r++) {
      for (let c = minC; c <= maxC; c++) {
        const p = this.points[this.idx(c, r)];
        if (p.invMass === 0) continue;
        const dx = cx - p.x;
        const dy = cy - p.y;
        const d2 = dx * dx + dy * dy;
        if (d2 < r2 && d2 > 4) {
          const d = Math.sqrt(d2);
          const falloff = 1 - d / radius;
          const strength = force * falloff;
          p.vx += (dx / d) * strength;
          p.vy += (dy / d) * strength;
        }
      }
    }
  }

  applyDirectedForce(cx: number, cy: number, fx: number, fy: number, radius: number): void {
    const r2 = radius * radius;
    const minC = Math.max(1, Math.floor((cx - radius) / this.cellW));
    const maxC = Math.min(this.cols - 1, Math.ceil((cx + radius) / this.cellW));
    const minR = Math.max(1, Math.floor((cy - radius) / this.cellH));
    const maxR = Math.min(this.rows - 1, Math.ceil((cy + radius) / this.cellH));

    for (let r = minR; r <= maxR; r++) {
      for (let c = minC; c <= maxC; c++) {
        const p = this.points[this.idx(c, r)];
        if (p.invMass === 0) continue;
        const dx = p.x - cx;
        const dy = p.y - cy;
        const d2 = dx * dx + dy * dy;
        if (d2 < r2) {
          const falloff = 1 - Math.sqrt(d2) / radius;
          p.vx += fx * falloff;
          p.vy += fy * falloff;
        }
      }
    }
  }

  update(dt: number): void {
    const stiffnessAnchor = 26;
    const stiffnessNeighbor = 19;
    const damping = Math.pow(0.055, dt);
    const stride = this.cols + 1;

    for (let r = 1; r < this.rows; r++) {
      for (let c = 1; c < this.cols; c++) {
        const i = r * stride + c;
        const p = this.points[i];
        const left = this.points[i - 1];
        const right = this.points[i + 1];
        const up = this.points[i - stride];
        const down = this.points[i + stride];

        const ax =
          (p.baseX - p.x) * stiffnessAnchor +
          ((left.x + right.x + up.x + down.x) * 0.25 - p.x) * stiffnessNeighbor;
        const ay =
          (p.baseY - p.y) * stiffnessAnchor +
          ((left.y + right.y + up.y + down.y) * 0.25 - p.y) * stiffnessNeighbor;

        p.vx = (p.vx + ax * dt) * damping;
        p.vy = (p.vy + ay * dt) * damping;
      }
    }

    for (const p of this.points) {
      if (p.invMass === 0) continue;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      const dx = p.x - p.baseX;
      const dy = p.y - p.baseY;
      const maxDisp = 70;
      if (dx * dx + dy * dy > maxDisp * maxDisp) {
        const inv = maxDisp / Math.hypot(dx, dy);
        p.x = p.baseX + dx * inv;
        p.y = p.baseY + dy * inv;
      }
    }
  }

  render(
    ctx: CanvasRenderingContext2D,
    viewLeft: number,
    viewTop: number,
    viewRight: number,
    viewBottom: number,
    sectorHue: number,
    camX: number,
    camY: number
  ): void {
    this.ensureFloorPattern(ctx);

    // 1. Tactical dark carbon-plate floor
    ctx.fillStyle = this.floorPattern ?? '#060a11';
    ctx.fillRect(0, 0, this.width, this.height);

    // Subtle radial arena ambient glow centered in arena
    const midX = this.width * 0.5;
    const midY = this.height * 0.5;
    const amb = ctx.createRadialGradient(midX, midY, 120, midX, midY, this.width * 0.6);
    amb.addColorStop(0, `hsla(${sectorHue}, 80%, 35%, 0.08)`);
    amb.addColorStop(1, 'rgba(0, 0, 0, 0.35)');
    ctx.fillStyle = amb;
    ctx.fillRect(0, 0, this.width, this.height);

    // 2. Parallax depth motes beneath the spring grid
    ctx.save();
    for (const s of this.stars) {
      const sx = s.x + (camX - midX) * s.depth * 0.35;
      const sy = s.y + (camY - midY) * s.depth * 0.35;
      if (sx < viewLeft || sx > viewRight || sy < viewTop || sy > viewBottom) continue;
      ctx.fillStyle = `hsla(${(sectorHue + s.hueOffset + 360) % 360}, 90%, 72%, ${s.alpha})`;
      ctx.fillRect(sx, sy, s.size, s.size);
    }
    ctx.restore();

    // 3. Tactical floor markings (range rings, center crosshair, corner chevrons)
    ctx.save();
    ctx.strokeStyle = `hsla(${sectorHue}, 60%, 62%, 0.1)`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(midX, midY, 220, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(midX, midY, 500, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([12, 18]);
    ctx.beginPath();
    ctx.moveTo(midX, 44);
    ctx.lineTo(midX, this.height - 44);
    ctx.moveTo(44, midY);
    ctx.lineTo(this.width - 44, midY);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();

    // 4. Visible slice of the warping spring grid
    const minC = Math.max(0, Math.floor(viewLeft / this.cellW) - 1);
    const maxC = Math.min(this.cols, Math.ceil(viewRight / this.cellW) + 1);
    const minR = Math.max(0, Math.floor(viewTop / this.cellH) - 1);
    const maxR = Math.min(this.rows, Math.ceil(viewBottom / this.cellH) + 1);

    // Base grid lines
    ctx.lineWidth = 1;
    ctx.strokeStyle = `hsla(${sectorHue}, 75%, 54%, 0.17)`;
    ctx.beginPath();
    for (let r = minR; r <= maxR; r++) {
      for (let c = minC; c < maxC; c++) {
        const a = this.points[this.idx(c, r)];
        const b = this.points[this.idx(c + 1, r)];
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
      }
    }
    for (let c = minC; c <= maxC; c++) {
      for (let r = minR; r < maxR; r++) {
        const a = this.points[this.idx(c, r)];
        const b = this.points[this.idx(c, r + 1)];
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
      }
    }
    ctx.stroke();

    // Major tactical grid lines (every 4 cells)
    ctx.lineWidth = 1.45;
    ctx.strokeStyle = `hsla(${sectorHue}, 90%, 62%, 0.30)`;
    ctx.beginPath();
    for (let r = minR; r <= maxR; r++) {
      if (r % 4 !== 0) continue;
      for (let c = minC; c < maxC; c++) {
        const a = this.points[this.idx(c, r)];
        const b = this.points[this.idx(c + 1, r)];
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
      }
    }
    for (let c = minC; c <= maxC; c++) {
      if (c % 4 !== 0) continue;
      for (let r = minR; r < maxR; r++) {
        const a = this.points[this.idx(c, r)];
        const b = this.points[this.idx(c, r + 1)];
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
      }
    }
    ctx.stroke();

    // 5. Dual-pass ADDITIVE neon bloom on warped segments!
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let r = minR; r <= maxR; r++) {
      for (let c = minC; c <= maxC; c++) {
        const p = this.points[this.idx(c, r)];
        const disp = Math.abs(p.x - p.baseX) + Math.abs(p.y - p.baseY);
        if (disp < 4.5) continue;
        const alpha = Math.min(0.9, (disp - 4.5) / 26);
        const hue = (sectorHue + disp * 2.5) % 360;

        // Soft outer bloom halo
        ctx.lineWidth = 5;
        ctx.strokeStyle = `hsla(${hue}, 100%, 58%, ${(alpha * 0.22).toFixed(2)})`;
        ctx.beginPath();
        if (c < maxC) {
          const right = this.points[this.idx(c + 1, r)];
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(right.x, right.y);
        }
        if (r < maxR) {
          const down = this.points[this.idx(c, r + 1)];
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(down.x, down.y);
        }
        ctx.stroke();

        // Crisp hot neon core
        ctx.lineWidth = 1.8;
        ctx.strokeStyle = `hsla(${hue}, 100%, 76%, ${alpha.toFixed(2)})`;
        ctx.stroke();
      }
    }
    ctx.restore();

    // 6. Glowing neon perimeter barrier (dual-pass additive border)
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = `hsla(${sectorHue}, 100%, 58%, 0.35)`;
    ctx.lineWidth = 12;
    ctx.strokeRect(4, 4, this.width - 8, this.height - 8);
    ctx.strokeStyle = `hsla(${sectorHue}, 100%, 72%, 0.95)`;
    ctx.lineWidth = 3;
    ctx.strokeRect(4, 4, this.width - 8, this.height - 8);
    ctx.restore();
  }
}
