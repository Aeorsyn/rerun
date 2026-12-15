/**
 * True Geometry Wars-style Spring-Mass Warping Grid
 * Layered over a deep-universe Matrix floating code field + dark tactical floor,
 * with glowing lattice intersection nodes and dual-pass additive neon bloom.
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
  depth: number;
  size: number;
  alpha: number;
  hueOffset: number;
}

interface MatrixStream {
  x: number;
  y: number;
  speed: number;
  depth: number;
  length: number;
  fontSize: number;
  seed: number;
}

const MATRIX_GLYPHS = '0123456789ABCDEFアイウエオカキクケコサシスセソタチツテトナニヌネノΣΔΩλΨ01';

export class SpringGrid {
  width: number;
  height: number;
  cols: number;
  rows: number;
  cellW: number;
  cellH: number;
  private points: GridPoint[];
  private stars: StarMote[];
  private streams: MatrixStream[];
  private elapsed = 0;
  private pulseX = 0;
  private pulseY = 0;
  private pulseRadius = 0;
  private pulseAlpha = 0;

  triggerMatrixPulse(x: number, y: number): void {
    this.pulseX = x;
    this.pulseY = y;
    this.pulseRadius = 10;
    this.pulseAlpha = 1.0;
  }

  constructor(width: number, height: number, cols = 48, rows = 30) {
    this.width = width;
    this.height = height;
    this.cols = cols;
    this.rows = rows;
    this.cellW = width / cols;
    this.cellH = height / rows;
    this.points = [];
    this.stars = [];
    this.streams = [];
    this.rebuildGeometry();
  }

  private rebuildGeometry(): void {
    this.cellW = this.width / this.cols;
    this.cellH = this.height / this.rows;
    this.points = [];

    for (let r = 0; r <= this.rows; r++) {
      for (let c = 0; c <= this.cols; c++) {
        const x = c * this.cellW;
        const y = r * this.cellH;
        const isBorder = r === 0 || r === this.rows || c === 0 || c === this.cols;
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

    // Scale deep-space stars & Matrix code streams cleanly with world area
    const areaRatio = Math.min(4.5, (this.width * this.height) / (2400 * 1500));
    const starCount = Math.round(150 * areaRatio);
    this.stars = [];
    for (let i = 0; i < starCount; i++) {
      this.stars.push({
        x: Math.random() * this.width,
        y: Math.random() * this.height,
        depth: 0.16 + Math.random() * 0.44,
        size: 1 + Math.random() * 2.0,
        alpha: 0.14 + Math.random() * 0.3,
        hueOffset: (Math.random() - 0.5) * 50,
      });
    }

    const streamCount = Math.min(180, Math.round(68 * Math.sqrt(areaRatio)));
    this.streams = [];
    for (let i = 0; i < streamCount; i++) {
      this.streams.push({
        x: (i / streamCount) * this.width + (Math.random() - 0.5) * 36,
        y: Math.random() * this.height,
        speed: 32 + Math.random() * 68,
        depth: 0.22 + Math.random() * 0.38,
        length: 6 + Math.floor(Math.random() * 10),
        fontSize: 11 + Math.floor(Math.random() * 5),
        seed: Math.floor(Math.random() * 9999),
      });
    }
  }

  /**
   * Drastically expands the arena lattice while capping node density for silky 60-144 FPS.
   */
  expandTo(newWidth: number, newHeight: number): void {
    this.width = newWidth;
    this.height = newHeight;
    // Cap spring lattice at 88x55 nodes so even massive 6000x3750+ arenas run effortlessly
    this.cols = Math.min(88, Math.max(48, Math.round(newWidth / 58)));
    this.rows = Math.min(55, Math.max(30, Math.round(newHeight / 58)));
    this.rebuildGeometry();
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
    this.elapsed += dt;
    if (this.pulseAlpha > 0) {
      this.pulseRadius += dt * 1350;
      this.pulseAlpha = Math.max(0, this.pulseAlpha - dt * 1.15);
    }

    // Advance deep-universe Matrix code columns
    for (const s of this.streams) {
      s.y += s.speed * dt;
      if (s.y - s.length * (s.fontSize + 4) > this.height + 120) {
        s.y = -40 - Math.random() * 160;
      }
    }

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
    const midX = this.width * 0.5;
    const midY = this.height * 0.5;

    // 1. Deep void space base
    ctx.fillStyle = '#04070d';
    ctx.fillRect(0, 0, this.width, this.height);

    // Subtle deep-universe nebular glow
    const amb = ctx.createRadialGradient(midX, midY, 140, midX, midY, this.width * 0.62);
    amb.addColorStop(0, `hsla(${sectorHue}, 75%, 24%, 0.14)`);
    amb.addColorStop(0.55, 'rgba(6, 18, 22, 0.10)');
    amb.addColorStop(1, 'rgba(2, 4, 9, 0.45)');
    ctx.fillStyle = amb;
    ctx.fillRect(0, 0, this.width, this.height);

    // 2. Parallax deep-space stars
    ctx.save();
    for (const s of this.stars) {
      const sx = s.x + (camX - midX) * s.depth * 0.38;
      const sy = s.y + (camY - midY) * s.depth * 0.38;
      if (sx < viewLeft || sx > viewRight || sy < viewTop || sy > viewBottom) continue;
      ctx.fillStyle = `hsla(${(sectorHue + s.hueOffset + 360) % 360}, 85%, 72%, ${s.alpha})`;
      ctx.fillRect(sx, sy, s.size, s.size);
    }
    ctx.restore();

    // 3. Matrix-style floating code streams in the universe behind the grid
    ctx.save();
    ctx.textAlign = 'center';
    const matrixHue = (146 + (sectorHue - 198) * 0.25 + 360) % 360;
    const tick = Math.floor(this.elapsed * 5);
    for (const s of this.streams) {
      const sx = s.x + (camX - midX) * s.depth * 0.42;
      const syHead = s.y + (camY - midY) * s.depth * 0.24;
      const step = s.fontSize + 4;
      if (sx < viewLeft - 40 || sx > viewRight + 40) continue;
      if (syHead < viewTop - 40 || syHead - s.length * step > viewBottom + 40) continue;

      ctx.font = `700 ${s.fontSize}px "JetBrains Mono", monospace`;
      const pulseHit =
        this.pulseAlpha > 0.02
          ? Math.max(0, 1 - Math.abs(Math.hypot(sx - this.pulseX, syHead - this.pulseY) - this.pulseRadius) / 180) *
            this.pulseAlpha
          : 0;
      for (let i = 0; i < s.length; i++) {
        const gy = syHead - i * step;
        if (gy < viewTop - 20 || gy > viewBottom + 20) continue;
        const fade = 1 - i / s.length;
        const ch = MATRIX_GLYPHS[(s.seed + i * 7 + (i === 0 ? tick : Math.floor(tick / 3))) % MATRIX_GLYPHS.length];
        if (pulseHit > 0.15) {
          ctx.fillStyle = `hsla(${matrixHue}, 100%, ${Math.round(78 + pulseHit * 20)}%, ${(0.35 + pulseHit * 0.55).toFixed(3)})`;
        } else if (i === 0) {
          ctx.fillStyle = `hsla(${matrixHue}, 100%, 82%, 0.42)`;
        } else {
          ctx.fillStyle = `hsla(${matrixHue}, 92%, 52%, ${(fade * 0.24).toFixed(3)})`;
        }
        ctx.fillText(ch, sx, gy);
      }
    }
    ctx.restore();

    // 4. Tactical floor range rings & center crosshair
    ctx.save();
    ctx.strokeStyle = `hsla(${sectorHue}, 65%, 60%, 0.11)`;
    ctx.lineWidth = 1.8;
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

    // 5. Visible slice of the enhanced Matrix warping spring grid
    const minC = Math.max(0, Math.floor(viewLeft / this.cellW) - 1);
    const maxC = Math.min(this.cols, Math.ceil(viewRight / this.cellW) + 1);
    const minR = Math.max(0, Math.floor(viewTop / this.cellH) - 1);
    const maxR = Math.min(this.rows, Math.ceil(viewBottom / this.cellH) + 1);

    // Base fine matrix lines
    ctx.lineWidth = 1;
    ctx.strokeStyle = `hsla(${sectorHue}, 82%, 52%, 0.19)`;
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

    // Major matrix sector lines (every 4 cells)
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = `hsla(${sectorHue}, 92%, 62%, 0.34)`;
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

    // Glowing intersection nodes on major matrix vertices
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let r = minR; r <= maxR; r++) {
      if (r % 4 !== 0) continue;
      for (let c = minC; c <= maxC; c++) {
        if (c % 4 !== 0) continue;
        const p = this.points[this.idx(c, r)];
        const disp = Math.abs(p.x - p.baseX) + Math.abs(p.y - p.baseY);
        const rad = 2.0 + Math.min(2.8, disp * 0.08);
        ctx.fillStyle = disp > 6 ? `hsla(${(sectorHue + 40) % 360}, 100%, 82%, 0.85)` : `hsla(${sectorHue}, 95%, 68%, 0.42)`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, rad, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Dual-pass additive bloom on warped spring lines
    for (let r = minR; r <= maxR; r++) {
      for (let c = minC; c <= maxC; c++) {
        const p = this.points[this.idx(c, r)];
        const disp = Math.abs(p.x - p.baseX) + Math.abs(p.y - p.baseY);
        if (disp < 4.5) continue;
        const alpha = Math.min(0.92, (disp - 4.5) / 24);
        const hue = (sectorHue + disp * 2.6) % 360;

        ctx.lineWidth = 5.5;
        ctx.strokeStyle = `hsla(${hue}, 100%, 58%, ${(alpha * 0.24).toFixed(2)})`;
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

        ctx.lineWidth = 1.9;
        ctx.strokeStyle = `hsla(${hue}, 100%, 78%, ${alpha.toFixed(2)})`;
        ctx.stroke();
      }
    }

    // 6. Glowing matrix perimeter barrier
    ctx.strokeStyle = `hsla(${sectorHue}, 100%, 58%, 0.36)`;
    ctx.lineWidth = 12;
    ctx.strokeRect(4, 4, this.width - 8, this.height - 8);
    ctx.strokeStyle = `hsla(${sectorHue}, 100%, 74%, 0.95)`;
    ctx.lineWidth = 3;
    ctx.strokeRect(4, 4, this.width - 8, this.height - 8);
    ctx.restore();
  }
}
