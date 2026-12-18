import type { BeatState } from './audio';
import { renderBiomeLayer } from './biomes';
import { DEFAULT_VISUAL_SETTINGS, MATRIX_COLOR_PRESETS, type VisualSettings } from './settings';

/**
 * True Geometry Wars-style Spring-Mass Warping Grid
 * Layered over a JWST-inspired deep-space starfield & cosmic nebula universe
 * + customizable Matrix floating code rain + glowing lattice intersection nodes.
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

interface DeepStar {
  x: number;
  y: number;
  depth: number;
  size: number;
  alpha: number;
  color: string;
  twinklePhase: number;
  twinkleSpeed: number;
  diffraction: boolean; // JWST 6-point hexagonal diffraction spike star!
}

interface CosmicComet {
  x: number;
  y: number;
  vx: number;
  vy: number;
  len: number;
  life: number;
  maxLife: number;
  color: string;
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
const JWST_STAR_COLORS = ['#e0f2fe', '#ffffff', '#fde68a', '#bae6fd', '#fed7aa', '#c7d2fe'];

export class SpringGrid {
  width: number;
  height: number;
  cols: number;
  rows: number;
  cellW: number;
  cellH: number;
  private points: GridPoint[];
  private stars: DeepStar[];
  private streams: MatrixStream[];
  private currentBiomeIdx = 0;
  private prevBiomeIdx = 0;
  private biomeBlend = 1;
  private comets: CosmicComet[] = [];
  private nebulaCanvas: HTMLCanvasElement | null = null;
  private settings: VisualSettings = { ...DEFAULT_VISUAL_SETTINGS };
  private elapsed = 0;
  private cometTimer = 2.5;
  private pulseX = 0;
  private pulseY = 0;
  private pulseRadius = 0;
  private pulseAlpha = 0;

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
    this.bakeNebulaLayer();
  }

  applySettings(next: VisualSettings): void {
    const linesChanged = next.matrixLines !== this.settings.matrixLines;
    this.settings = { ...next };
    if (linesChanged) {
      this.rebuildStreams();
    }
  }

  triggerMatrixPulse(x: number, y: number): void {
    this.pulseX = x;
    this.pulseY = y;
    this.pulseRadius = 10;
    this.pulseAlpha = 1.0;
  }

  /**
   * Pre-bakes a JWST Carina / Pillars of Creation inspired cosmic nebula backdrop
   * onto an offscreen canvas so it renders at 0 CPU/GPU cost every frame.
   */
  private bakeNebulaLayer(): void {
    if (typeof document === 'undefined') return;
    const c = document.createElement('canvas');
    c.width = 1024;
    c.height = 640;
    const g = c.getContext('2d');
    if (!g) return;

    g.clearRect(0, 0, c.width, c.height);

    // Rich deep-field cosmic clouds (sapphire, teal, copper-gold, magenta-crimson dust)
    const clouds = [
      { x: 240, y: 210, r: 340, c0: 'rgba(14, 116, 144, 0.24)', c1: 'rgba(15, 23, 42, 0)' },
      { x: 760, y: 420, r: 380, c0: 'rgba(194, 65, 12, 0.20)', c1: 'rgba(15, 23, 42, 0)' },
      { x: 540, y: 260, r: 300, c0: 'rgba(30, 64, 175, 0.22)', c1: 'rgba(15, 23, 42, 0)' },
      { x: 820, y: 150, r: 260, c0: 'rgba(157, 23, 77, 0.17)', c1: 'rgba(15, 23, 42, 0)' },
      { x: 280, y: 490, r: 290, c0: 'rgba(202, 138, 4, 0.14)', c1: 'rgba(15, 23, 42, 0)' },
    ];
    for (const cl of clouds) {
      const grad = g.createRadialGradient(cl.x, cl.y, 12, cl.x, cl.y, cl.r);
      grad.addColorStop(0, cl.c0);
      grad.addColorStop(0.55, cl.c0.replace(/0\.\d+\)/, '0.07)'));
      grad.addColorStop(1, cl.c1);
      g.fillStyle = grad;
      g.beginPath();
      g.arc(cl.x, cl.y, cl.r, 0, Math.PI * 2);
      g.fill();
    }

    // Distant JWST spiral galaxies (tiny tilted glowing ellipses in deep space)
    for (let i = 0; i < 14; i++) {
      const gx = 70 + Math.random() * (c.width - 140);
      const gy = 60 + Math.random() * (c.height - 120);
      const rx = 8 + Math.random() * 18;
      const ry = rx * (0.28 + Math.random() * 0.25);
      g.save();
      g.translate(gx, gy);
      g.rotate(Math.random() * Math.PI);
      const gg = g.createRadialGradient(0, 0, 1, 0, 0, rx);
      gg.addColorStop(0, 'rgba(255, 248, 220, 0.55)');
      gg.addColorStop(0.45, i % 2 === 0 ? 'rgba(125, 211, 252, 0.22)' : 'rgba(251, 146, 60, 0.22)');
      gg.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gg;
      g.scale(1, ry / rx);
      g.beginPath();
      g.arc(0, 0, rx, 0, Math.PI * 2);
      g.fill();
      g.restore();
    }

    this.nebulaCanvas = c;
  }

  private rebuildStreams(): void {
    const areaRatio = Math.min(3.5, Math.sqrt((this.width * this.height) / (2400 * 1500)));
    const streamCount = Math.round(this.settings.matrixLines * areaRatio);
    this.streams = [];
    for (let i = 0; i < streamCount; i++) {
      this.streams.push({
        x: (i / Math.max(1, streamCount)) * this.width + (Math.random() - 0.5) * 34,
        y: Math.random() * this.height,
        speed: 32 + Math.random() * 72,
        depth: 0.22 + Math.random() * 0.38,
        length: 6 + Math.floor(Math.random() * 11),
        fontSize: 11 + Math.floor(Math.random() * 5),
        seed: Math.floor(Math.random() * 9999),
      });
    }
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

    // JWST Deep-Field Starfield (3 parallax layers + 6-point diffraction stars)
    const areaRatio = Math.min(4.5, (this.width * this.height) / (2400 * 1500));
    const starCount = Math.round(280 * areaRatio);
    this.stars = [];
    for (let i = 0; i < starCount; i++) {
      const bright = i % 16 === 0;
      this.stars.push({
        x: Math.random() * this.width,
        y: Math.random() * this.height,
        depth: bright ? 0.35 + Math.random() * 0.28 : 0.1 + Math.random() * 0.42,
        size: bright ? 2.4 + Math.random() * 1.4 : 0.9 + Math.random() * 1.6,
        alpha: bright ? 0.85 : 0.2 + Math.random() * 0.55,
        color: JWST_STAR_COLORS[i % JWST_STAR_COLORS.length],
        twinklePhase: Math.random() * Math.PI * 2,
        twinkleSpeed: 1.5 + Math.random() * 3.5,
        diffraction: bright,
      });
    }

    this.rebuildStreams();
  }

  expandTo(newWidth: number, newHeight: number): void {
    this.width = newWidth;
    this.height = newHeight;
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

  setBiome(idx: number, instant = false): void {
    if (instant) {
      this.currentBiomeIdx = idx;
      this.prevBiomeIdx = idx;
      this.biomeBlend = 1;
      return;
    }
    if (idx !== this.currentBiomeIdx) {
      this.prevBiomeIdx = this.currentBiomeIdx;
      this.currentBiomeIdx = idx;
      this.biomeBlend = 0;
    }
  }

  update(dt: number): void {
    this.elapsed += dt;
    if (this.biomeBlend < 1) {
      this.biomeBlend = Math.min(1, this.biomeBlend + dt / 3.5);
    }
    if (this.pulseAlpha > 0) {
      this.pulseRadius += dt * 1350;
      this.pulseAlpha = Math.max(0, this.pulseAlpha - dt * 1.15);
    }

    // Advance deep-universe Matrix code columns at configured speed
    const speedMult = this.settings.matrixSpeed;
    for (const s of this.streams) {
      s.y += s.speed * speedMult * dt;
      if (s.y - s.length * (s.fontSize + 4) > this.height + 120) {
        s.y = -40 - Math.random() * 160;
      }
    }

    // Shooting cosmic comets in the space background
    if (this.settings.spaceIntensity > 0.1) {
      this.cometTimer -= dt;
      if (this.cometTimer <= 0 && this.comets.length < 4) {
        this.cometTimer = 2.4 + Math.random() * 3.5;
        const angle = 0.35 + Math.random() * 0.55;
        const spd = 420 + Math.random() * 320;
        this.comets.push({
          x: Math.random() * this.width,
          y: Math.random() * this.height * 0.5,
          vx: Math.cos(angle) * spd,
          vy: Math.sin(angle) * spd,
          len: 75 + Math.random() * 85,
          life: 1.4,
          maxLife: 1.4,
          color: Math.random() > 0.4 ? '#bae6fd' : '#fde68a',
        });
      }
    }
    this.comets = this.comets.filter((c) => {
      c.life -= dt;
      c.x += c.vx * dt;
      c.y += c.vy * dt;
      return c.life > 0;
    });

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

  private resolveMatrixHue(sectorHue: number): { hue: number; sat: number } {
    if (this.settings.matrixColor === 'white') return { hue: 210, sat: 18 };
    if (this.settings.matrixColor === 'sector') return { hue: sectorHue, sat: 95 };
    const found = MATRIX_COLOR_PRESETS.find((p) => p.id === this.settings.matrixColor);
    return { hue: found?.hue ?? 148, sat: 95 };
  }

  render(
    ctx: CanvasRenderingContext2D,
    viewLeft: number,
    viewTop: number,
    viewRight: number,
    viewBottom: number,
    sectorHue: number,
    camX: number,
    camY: number,
    beat?: BeatState,
    perfScale = 1
  ): void {
    const midX = this.width * 0.5;
    const midY = this.height * 0.5;
    const spaceInt = this.settings.spaceIntensity;
    const kick = beat?.kickPulse ?? 0;
    const snare = beat?.snarePulse ?? 0;
    const bass = beat?.bassEnergy ?? 0;

    // 1. Deep-space void base
    ctx.fillStyle = '#03050a';
    ctx.fillRect(0, 0, this.width, this.height);

    // 2. JWST-inspired cosmic nebula clouds & distant galaxies (breathes subtly with bass!)
    if (this.nebulaCanvas && spaceInt > 0.02) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, spaceInt * (0.78 + bass * 0.24));
      const px = (camX - midX) * 0.14;
      const py = (camY - midY) * 0.14;
      ctx.drawImage(this.nebulaCanvas, px, py, this.width, this.height);
      ctx.restore();
    }

    // 3. Multi-layer parallax JWST deep-field starfield with beat-flaring 6-point diffraction spikes
    if (spaceInt > 0.02) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (const s of this.stars) {
        const sx = s.x + (camX - midX) * s.depth * 0.42;
        const sy = s.y + (camY - midY) * s.depth * 0.42;
        if (sx < viewLeft - 24 || sx > viewRight + 24 || sy < viewTop - 24 || sy > viewBottom + 24) continue;
        const twinkle = 0.72 + 0.28 * Math.sin(this.elapsed * s.twinkleSpeed + s.twinklePhase);
        const alpha = Math.min(1, s.alpha * twinkle * spaceInt * (1 + kick * 0.25));
        ctx.globalAlpha = alpha;
        ctx.fillStyle = s.color;
        ctx.beginPath();
        ctx.arc(sx, sy, s.size * (0.55 + kick * 0.14), 0, Math.PI * 2);
        ctx.fill();

        // Signature JWST 6-point diffraction spikes flare on every kick drum!
        if (s.diffraction) {
          const spikeLen = s.size * (4.0 + kick * 2.8) * twinkle;
          ctx.strokeStyle = s.color;
          ctx.lineWidth = 0.9 + kick * 0.5;
          ctx.globalAlpha = Math.min(1, alpha * (0.58 + kick * 0.35));
          ctx.beginPath();
          for (let k = 0; k < 3; k++) {
            const a = (k / 3) * Math.PI + Math.PI / 6;
            const dx = Math.cos(a) * spikeLen;
            const dy = Math.sin(a) * spikeLen;
            ctx.moveTo(sx - dx, sy - dy);
            ctx.lineTo(sx + dx, sy + dy);
          }
          ctx.stroke();
        }
      }

      // Shooting cosmic comets
      for (const c of this.comets) {
        const a = Math.max(0, c.life / c.maxLife) * Math.min(1, spaceInt);
        const ang = Math.atan2(c.vy, c.vx);
        const tx = c.x - Math.cos(ang) * c.len;
        const ty = c.y - Math.sin(ang) * c.len;
        const grad = ctx.createLinearGradient(c.x, c.y, tx, ty);
        grad.addColorStop(0, '#ffffff');
        grad.addColorStop(0.25, c.color);
        grad.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.globalAlpha = a * 0.7;
        ctx.strokeStyle = grad;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(c.x, c.y);
        ctx.lineTo(tx, ty);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 3b. Score-Progression Evolving Biome Landscape (cross-fades smoothly & fluctuates with sectorHue + beat!)
    if (this.currentBiomeIdx !== 0 || this.prevBiomeIdx !== 0) {
      const vw = viewRight - viewLeft;
      const vh = viewBottom - viewTop;
      const parallaxX = camX - midX;
      const t = this.biomeBlend;
      const smooth = t * t * (3 - 2 * t);
      if (smooth < 0.99 && this.prevBiomeIdx !== 0) {
        renderBiomeLayer(
          ctx,
          this.prevBiomeIdx,
          viewLeft,
          viewTop,
          vw,
          vh,
          sectorHue,
          1 - smooth,
          this.elapsed,
          kick,
          bass,
          parallaxX
        );
      }
      if (smooth > 0.01 && this.currentBiomeIdx !== 0) {
        renderBiomeLayer(
          ctx,
          this.currentBiomeIdx,
          viewLeft,
          viewTop,
          vw,
          vh,
          sectorHue,
          smooth,
          this.elapsed,
          kick,
          bass,
          parallaxX
        );
      }
    }

    // 4. Customizable Matrix-style floating code streams (flares brighter on snare/kick!)
    if (this.streams.length > 0 && perfScale > 0.25) {
      ctx.save();
      ctx.textAlign = 'center';
      const { hue: matrixHue, sat: matrixSat } = this.resolveMatrixHue(sectorHue);
      const tick = Math.floor(this.elapsed * 5 * Math.max(0.5, this.settings.matrixSpeed));
      const streamStep = perfScale < 0.6 ? 3 : perfScale < 0.85 ? 2 : 1;
      const glyphStep = perfScale < 0.7 ? 2 : 1;
      let lastFontSize = -1;
      const headAlpha = (0.44 + kick * 0.24).toFixed(2);
      const headLight = Math.round(82 + snare * 16);
      const headColor = `hsla(${matrixHue}, ${matrixSat}%, ${headLight}%, ${headAlpha})`;
      const tailColorMid = `hsla(${matrixHue}, ${matrixSat}%, 54%, ${(0.22 + bass * 0.1).toFixed(2)})`;
      const tailColorDim = `hsla(${matrixHue}, ${matrixSat}%, 50%, ${(0.1 + bass * 0.05).toFixed(2)})`;

      for (let si = 0; si < this.streams.length; si += streamStep) {
        const s = this.streams[si];
        const sx = s.x + (camX - midX) * s.depth * 0.42;
        const syHead = s.y + (camY - midY) * s.depth * 0.24;
        const step = s.fontSize + 4;
        if (sx < viewLeft - 40 || sx > viewRight + 40) continue;
        if (syHead < viewTop - 40 || syHead - s.length * step > viewBottom + 40) continue;

        if (s.fontSize !== lastFontSize) {
          ctx.font = `700 ${s.fontSize}px "JetBrains Mono", monospace`;
          lastFontSize = s.fontSize;
        }
        const pulseHit =
          this.pulseAlpha > 0.02
            ? Math.max(0, 1 - Math.abs(Math.hypot(sx - this.pulseX, syHead - this.pulseY) - this.pulseRadius) / 180) *
              this.pulseAlpha
            : 0;
        const pulseColor =
          pulseHit > 0.15
            ? `hsla(${matrixHue}, ${matrixSat}%, ${Math.round(78 + pulseHit * 20)}%, ${(0.35 + pulseHit * 0.55).toFixed(2)})`
            : '';

        for (let i = 0; i < s.length; i += glyphStep) {
          const gy = syHead - i * step;
          if (gy < viewTop - 20 || gy > viewBottom + 20) continue;
          const ch = MATRIX_GLYPHS[(s.seed + i * 7 + (i === 0 ? tick : Math.floor(tick / 3))) % MATRIX_GLYPHS.length];
          if (pulseColor) {
            ctx.fillStyle = pulseColor;
          } else if (i === 0) {
            ctx.fillStyle = headColor;
          } else {
            ctx.fillStyle = i < s.length * 0.45 ? tailColorMid : tailColorDim;
          }
          ctx.fillText(ch, sx, gy);
        }
      }
      ctx.restore();
    }

    // 5. Beat-Synced Tactical Range Rings + Lumines Timeline Scanner + 16-Band Spectrum Visualizer
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    if (beat) {
      const scanX = viewLeft + (viewRight - viewLeft) * beat.barProgress;
      const scanAlpha = (0.08 + kick * 0.1 + snare * 0.06).toFixed(2);
      ctx.fillStyle = `hsla(${sectorHue}, 100%, 72%, ${(Number(scanAlpha) * 0.35).toFixed(3)})`;
      ctx.fillRect(scanX - 36, viewTop, 36, viewBottom - viewTop);
      ctx.strokeStyle = `hsla(${sectorHue}, 100%, 84%, ${scanAlpha})`;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(scanX, viewTop);
      ctx.lineTo(scanX, viewBottom);
      ctx.stroke();
    }
    ctx.strokeStyle = `hsla(${sectorHue}, 85%, 64%, ${(0.12 + kick * 0.22).toFixed(2)})`;
    ctx.lineWidth = 1.8 + kick * 2.2;
    ctx.beginPath();
    ctx.arc(midX, midY, 220 + kick * 24, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(midX, midY, 500 + bass * 28, 0, Math.PI * 2);
    ctx.stroke();

    // 16-band radial beat-synced spectrum equalizer around the center ring!
    if (beat) {
      const bars = 16;
      for (let i = 0; i < bars; i++) {
        const val = beat.spectrum[i];
        if (val < 0.04) continue;
        const a = (i / bars) * Math.PI * 2 + this.elapsed * 0.15;
        const rInner = 228 + kick * 12;
        const rOuter = rInner + val * 110;
        ctx.strokeStyle = `hsla(${(sectorHue + i * 10) % 360}, 100%, 66%, ${(0.18 + val * 0.35).toFixed(2)})`;
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.moveTo(midX + Math.cos(a) * rInner, midY + Math.sin(a) * rInner);
        ctx.lineTo(midX + Math.cos(a) * rOuter, midY + Math.sin(a) * rOuter);
        ctx.stroke();
      }
    }

    ctx.setLineDash([12, 18]);
    ctx.strokeStyle = `hsla(${sectorHue}, 65%, 60%, 0.11)`;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(midX, 44);
    ctx.lineTo(midX, this.height - 44);
    ctx.moveTo(44, midY);
    ctx.lineTo(this.width - 44, midY);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();

    // 6. Visible slice of the beat-pulsing Matrix warping spring grid
    const minC = Math.max(0, Math.floor(viewLeft / this.cellW) - 1);
    const maxC = Math.min(this.cols, Math.ceil(viewRight / this.cellW) + 1);
    const minR = Math.max(0, Math.floor(viewTop / this.cellH) - 1);
    const maxR = Math.min(this.rows, Math.ceil(viewBottom / this.cellH) + 1);

    ctx.lineWidth = 1;
    ctx.strokeStyle = `hsla(${sectorHue}, 82%, 52%, ${(0.18 + bass * 0.08).toFixed(2)})`;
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

    ctx.lineWidth = 1.5 + kick * 0.7;
    ctx.strokeStyle = `hsla(${sectorHue}, 95%, ${Math.round(62 + kick * 14)}%, ${(0.32 + kick * 0.22).toFixed(2)})`;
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

    // Glowing intersection nodes + dual-pass additive bloom on warped lines
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let r = minR; r <= maxR; r++) {
      if (r % 4 !== 0) continue;
      for (let c = minC; c <= maxC; c++) {
        if (c % 4 !== 0) continue;
        const p = this.points[this.idx(c, r)];
        const disp = Math.abs(p.x - p.baseX) + Math.abs(p.y - p.baseY);
        const rad = 2.0 + kick * 1.6 + Math.min(2.8, disp * 0.08);
        ctx.fillStyle =
          disp > 6 || kick > 0.55
            ? `hsla(${(sectorHue + 40) % 360}, 100%, 84%, ${(0.55 + kick * 0.35).toFixed(2)})`
            : `hsla(${sectorHue}, 95%, 68%, 0.42)`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, rad, 0, Math.PI * 2);
        ctx.fill();
      }
    }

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

    // 7. Glowing matrix perimeter barrier + racing plasma current pulses + corner beacons
    ctx.strokeStyle = `hsla(${sectorHue}, 100%, 58%, ${(0.34 + kick * 0.28).toFixed(2)})`;
    ctx.lineWidth = 12 + kick * 5;
    ctx.strokeRect(4, 4, this.width - 8, this.height - 8);
    ctx.strokeStyle = `hsla(${sectorHue}, 100%, ${Math.round(74 + kick * 20)}%, 0.96)`;
    ctx.lineWidth = 3 + kick * 1.2;
    ctx.strokeRect(4, 4, this.width - 8, this.height - 8);

    const pulseT = (this.elapsed * 0.24) % 1;
    const pulseLen = 220 + kick * 80;
    const drawEdgePulse = (x1: number, y1: number, x2: number, y2: number) => {
      const g = ctx.createLinearGradient(x1, y1, x2, y2);
      g.addColorStop(0, 'rgba(0,0,0,0)');
      g.addColorStop(0.5, '#ffffff');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.strokeStyle = g;
      ctx.lineWidth = 4.5 + kick * 2;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    };
    const pxTop = pulseT * this.width;
    drawEdgePulse(pxTop - pulseLen, 4, pxTop + pulseLen, 4);
    const pxBot = (1 - pulseT) * this.width;
    drawEdgePulse(pxBot - pulseLen, this.height - 4, pxBot + pulseLen, this.height - 4);
    const pyLeft = (1 - pulseT) * this.height;
    drawEdgePulse(4, pyLeft - pulseLen, 4, pyLeft + pulseLen);
    const pyRight = pulseT * this.height;
    drawEdgePulse(this.width - 4, pyRight - pulseLen, this.width - 4, pyRight + pulseLen);

    const beaconR = 14 + kick * 10 + Math.sin(this.elapsed * 5) * 3;
    const corners = [
      [14, 14],
      [this.width - 14, 14],
      [14, this.height - 14],
      [this.width - 14, this.height - 14],
    ];
    for (const [cx, cy] of corners) {
      if (cx < viewLeft - 40 || cx > viewRight + 40 || cy < viewTop - 40 || cy > viewBottom + 40) continue;
      ctx.strokeStyle = `hsla(${sectorHue}, 100%, 75%, ${(0.65 + kick * 0.35).toFixed(2)})`;
      ctx.lineWidth = 2 + kick;
      ctx.beginPath();
      ctx.arc(cx, cy, beaconR, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(cx, cy, 3.2 + kick * 1.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}
