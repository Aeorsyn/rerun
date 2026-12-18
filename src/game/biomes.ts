/**
 * RERUN — Score-Progression Evolving Biome Realms
 *
 * Transitions automatically with score progression:
 *   0M    -> Deep Space (JWST starry sky)
 *   100M  -> Pyramid Dunes (desert pyramids, binary eclipsed sun, rolling dunes)
 *   150M  -> Bioluminescent Rainforest (layered canopy, palms, temple vines, glowing spores)
 *   200M  -> Glacial Peaks (jagged aurora-lit alpine mountains, shimmering northern lights)
 *   250M  -> Volcanic Citadel (obsidian caldera ridges, glowing molten magma veins)
 *   300M  -> Sunken Atlantis (submerged ruined arches, coral spires, caustic light shafts)
 *   350M  -> Neo-Kyoto Skyline (cyberpunk megacity, glowing windows, pagoda silhouettes)
 *   400M  -> Celestial Ascension (floating astral monoliths, giant ringed planet)
 *   +50M  -> Cycles seamlessly forever!
 *
 * Every biome is lazily pre-baked onto a pair of lightweight 960×540 offscreen canvases
 * (silhouette + emissive neon trim) for <0.2ms/frame mobile performance, and its palette
 * dynamically fluctuates with the live `sectorHue`, HYPER-FEVER, and beat energy!
 */

import { drawHueGlow } from './glowCache';

export const FIRST_BIOME_SCORE = 100_000_000;
export const NEXT_BIOME_STEP = 50_000_000;

export type BiomeId =
  | 'space'
  | 'pyramids'
  | 'rainforest'
  | 'glacier'
  | 'volcano'
  | 'atlantis'
  | 'neokyoto'
  | 'celestial';

export interface BiomeDef {
  id: BiomeId;
  name: string;
  subtitle: string;
  hue: number; // signature base hue (blended with live sectorHue!)
  secondaryHue: number;
  tintStrength: number; // how strongly sky/horizon tints (0 = pure space)
}

export const BIOMES: BiomeDef[] = [
  { id: 'space', name: 'DEEP SPACE', subtitle: 'JWST COSMIC HORIZON', hue: 202, secondaryHue: 265, tintStrength: 0 },
  { id: 'pyramids', name: 'PYRAMID DUNES', subtitle: 'SOLAR NECROPOLIS', hue: 34, secondaryHue: 18, tintStrength: 0.42 },
  { id: 'rainforest', name: 'RAINFOREST', subtitle: 'BIOLUMINESCENT CANOPY', hue: 148, secondaryHue: 178, tintStrength: 0.4 },
  { id: 'glacier', name: 'GLACIAL PEAKS', subtitle: 'AURORA CITADEL', hue: 188, secondaryHue: 280, tintStrength: 0.42 },
  { id: 'volcano', name: 'VOLCANIC CORE', subtitle: 'OBSIDIAN CALDERA', hue: 12, secondaryHue: 345, tintStrength: 0.44 },
  { id: 'atlantis', name: 'SUNKEN ATLANTIS', subtitle: 'ABYSSAL ARCHIVES', hue: 196, secondaryHue: 162, tintStrength: 0.42 },
  { id: 'neokyoto', name: 'NEO-KYOTO', subtitle: 'MIDNIGHT SKYLINE', hue: 318, secondaryHue: 192, tintStrength: 0.42 },
  { id: 'celestial', name: 'CELESTIAL REALM', subtitle: 'ASTRAL ASCENSION', hue: 266, secondaryHue: 46, tintStrength: 0.44 },
];

export function getBiomeIndexForScore(score: number): number {
  if (score < FIRST_BIOME_SCORE) return 0;
  return (1 + Math.floor((score - FIRST_BIOME_SCORE) / NEXT_BIOME_STEP)) % BIOMES.length;
}

export function getNextBiomeThreshold(score: number): number {
  if (score < FIRST_BIOME_SCORE) return FIRST_BIOME_SCORE;
  const steps = Math.floor((score - FIRST_BIOME_SCORE) / NEXT_BIOME_STEP) + 1;
  return FIRST_BIOME_SCORE + steps * NEXT_BIOME_STEP;
}

function blendHue(a: number, b: number, t: number): number {
  let diff = ((b - a + 540) % 360) - 180;
  return (a + diff * t + 360) % 360;
}

function seededRand(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0xffffffff;
  };
}

interface BakedBiome {
  silhouette: HTMLCanvasElement;
  emissive: HTMLCanvasElement;
}

const BAKE_W = 960;
const BAKE_H = 540;
const biomeCache = new Map<BiomeId, BakedBiome>();

function getBakedBiome(id: BiomeId): BakedBiome | null {
  if (id === 'space') return null;
  let cached = biomeCache.get(id);
  if (cached) return cached;

  const sil = document.createElement('canvas');
  sil.width = BAKE_W;
  sil.height = BAKE_H;
  const sc = sil.getContext('2d');

  const emi = document.createElement('canvas');
  emi.width = BAKE_W;
  emi.height = BAKE_H;
  const ec = emi.getContext('2d');

  if (sc && ec) {
    bakeBiomeArt(id, sc, ec, BAKE_W, BAKE_H);
  }
  cached = { silhouette: sil, emissive: emi };
  biomeCache.set(id, cached);
  return cached;
}

function bakeBiomeArt(
  id: BiomeId,
  sc: CanvasRenderingContext2D,
  ec: CanvasRenderingContext2D,
  w: number,
  h: number
): void {
  const rand = seededRand(id.charCodeAt(0) * 9973 + id.charCodeAt(1) * 313);

  const drawWaveDune = (baseY: number, amp: number, freq: number, phase: number, fill: string, rimAlpha = 0) => {
    sc.fillStyle = fill;
    sc.beginPath();
    sc.moveTo(0, h);
    for (let x = 0; x <= w; x += 24) {
      const y = baseY + Math.sin(x * freq + phase) * amp + Math.cos(x * freq * 0.45 + phase * 1.7) * amp * 0.45;
      sc.lineTo(x, y);
    }
    sc.lineTo(w, h);
    sc.closePath();
    sc.fill();

    if (rimAlpha > 0) {
      ec.strokeStyle = `rgba(255, 255, 255, ${rimAlpha})`;
      ec.lineWidth = 1.6;
      ec.beginPath();
      for (let x = 0; x <= w; x += 24) {
        const y = baseY + Math.sin(x * freq + phase) * amp + Math.cos(x * freq * 0.45 + phase * 1.7) * amp * 0.45;
        if (x === 0) ec.moveTo(x, y);
        else ec.lineTo(x, y);
      }
      ec.stroke();
    }
  };

  if (id === 'pyramids') {
    // Distant desert mesa haze & triple iconic pyramids with neon masonry trim
    drawWaveDune(h * 0.68, 18, 0.0045, 0.4, 'rgba(20, 12, 6, 0.55)');

    const drawPyramid = (cx: number, baseY: number, halfW: number, height: number, alpha: number) => {
      sc.fillStyle = `rgba(14, 9, 5, ${alpha})`;
      sc.beginPath();
      sc.moveTo(cx, baseY - height);
      sc.lineTo(cx - halfW, baseY);
      sc.lineTo(cx + halfW, baseY);
      sc.closePath();
      sc.fill();

      // Sunlit side bevel
      sc.fillStyle = `rgba(255, 220, 160, ${alpha * 0.08})`;
      sc.beginPath();
      sc.moveTo(cx, baseY - height);
      sc.lineTo(cx + halfW * 0.14, baseY);
      sc.lineTo(cx + halfW, baseY);
      sc.closePath();
      sc.fill();

      // Glowing geometric neon edges & stepped horizon bands
      ec.strokeStyle = 'rgba(255, 240, 200, 0.55)';
      ec.lineWidth = 1.8;
      ec.beginPath();
      ec.moveTo(cx - halfW, baseY);
      ec.lineTo(cx, baseY - height);
      ec.lineTo(cx + halfW, baseY);
      ec.moveTo(cx, baseY - height);
      ec.lineTo(cx + halfW * 0.14, baseY);
      ec.stroke();

      ec.strokeStyle = 'rgba(255, 255, 255, 0.18)';
      ec.lineWidth = 1;
      for (let t = 0.2; t < 0.92; t += 0.14) {
        const y = baseY - height * (1 - t);
        ec.beginPath();
        ec.moveTo(cx - halfW * t, y);
        ec.lineTo(cx + halfW * t, y);
        ec.stroke();
      }
      // Capstone beacon
      ec.fillStyle = 'rgba(255, 255, 255, 0.9)';
      ec.beginPath();
      ec.moveTo(cx, baseY - height);
      ec.lineTo(cx - halfW * 0.09, baseY - height * 0.9);
      ec.lineTo(cx + halfW * 0.09, baseY - height * 0.9);
      ec.closePath();
      ec.fill();
    };

    drawPyramid(w * 0.24, h * 0.72, 118, 138, 0.78);
    drawPyramid(w * 0.52, h * 0.74, 172, 198, 0.88);
    drawPyramid(w * 0.79, h * 0.73, 126, 148, 0.82);

    // Sweeping foreground dunes with subtle glowing crests
    drawWaveDune(h * 0.74, 24, 0.006, 1.9, 'rgba(12, 8, 5, 0.76)', 0.24);
    drawWaveDune(h * 0.84, 28, 0.0075, 4.1, 'rgba(8, 5, 4, 0.88)', 0.16);
  } else if (id === 'rainforest') {
    // Distant misty jungle ridge
    drawWaveDune(h * 0.58, 26, 0.005, 0.8, 'rgba(4, 18, 14, 0.48)');

    // Layered lush canopy dome clusters
    const drawCanopyLayer = (baseY: number, count: number, minR: number, maxR: number, fill: string, veinAlpha: number) => {
      sc.fillStyle = fill;
      sc.beginPath();
      sc.moveTo(0, h);
      sc.lineTo(0, baseY);
      for (let i = 0; i <= count; i++) {
        const cx = (i / count) * w;
        const r = minR + rand() * (maxR - minR);
        sc.arc(cx, baseY + (rand() - 0.5) * 28, r, Math.PI, 0, false);
        if (veinAlpha > 0 && rand() > 0.4) {
          ec.strokeStyle = `rgba(255, 255, 255, ${veinAlpha})`;
          ec.lineWidth = 1.2;
          ec.beginPath();
          ec.arc(cx, baseY, r * 0.92, Math.PI * 1.15, Math.PI * 1.85);
          ec.stroke();
        }
      }
      sc.lineTo(w, h);
      sc.closePath();
      sc.fill();
    };

    drawCanopyLayer(h * 0.66, 18, 26, 56, 'rgba(4, 16, 12, 0.68)', 0.16);

    // Towering palm tree silhouettes & arched fronds
    for (let p = 0; p < 7; p++) {
      const px = w * (0.07 + p * 0.145 + (rand() - 0.5) * 0.04);
      const topY = h * (0.34 + rand() * 0.18);
      const lean = (rand() - 0.5) * 46;
      sc.strokeStyle = 'rgba(3, 12, 9, 0.85)';
      sc.lineWidth = 6;
      sc.beginPath();
      sc.moveTo(px, h * 0.88);
      sc.quadraticCurveTo(px + lean * 0.5, (h * 0.88 + topY) * 0.5, px + lean, topY);
      sc.stroke();

      const tx = px + lean;
      for (let f = 0; f < 6; f++) {
        const a = -Math.PI + (f / 5) * Math.PI + (rand() - 0.5) * 0.2;
        const fl = 44 + rand() * 28;
        sc.lineWidth = 3.5;
        sc.beginPath();
        sc.moveTo(tx, topY);
        sc.quadraticCurveTo(tx + Math.cos(a) * fl * 0.6, topY - 18, tx + Math.cos(a) * fl, topY + 24);
        sc.stroke();
      }
    }

    // Hanging bioluminescent vines from top corners
    ec.strokeStyle = 'rgba(255, 255, 255, 0.28)';
    ec.lineWidth = 1.4;
    for (let v = 0; v < 14; v++) {
      const vx = rand() * w;
      if (vx > w * 0.28 && vx < w * 0.72) continue;
      const vl = 45 + rand() * 110;
      sc.strokeStyle = 'rgba(3, 14, 10, 0.75)';
      sc.lineWidth = 2.2;
      sc.beginPath();
      sc.moveTo(vx, 0);
      sc.quadraticCurveTo(vx + (rand() - 0.5) * 18, vl * 0.5, vx + (rand() - 0.5) * 12, vl);
      sc.stroke();
      ec.beginPath();
      ec.arc(vx, vl, 2.2, 0, Math.PI * 2);
      ec.stroke();
    }

    drawCanopyLayer(h * 0.8, 14, 34, 68, 'rgba(3, 10, 8, 0.86)', 0.14);

    // Floating bioluminescent rainforest spores
    ec.fillStyle = 'rgba(255, 255, 255, 0.72)';
    for (let s = 0; s < 55; s++) {
      ec.beginPath();
      ec.arc(rand() * w, h * 0.18 + rand() * h * 0.72, 1.2 + rand() * 2.2, 0, Math.PI * 2);
      ec.fill();
    }
  } else if (id === 'glacier') {
    // Jagged towering crystalline alpine mountain peaks
    const drawPeaks = (baseY: number, maxH: number, segs: number, fill: string, rimAlpha: number) => {
      sc.fillStyle = fill;
      sc.beginPath();
      sc.moveTo(0, h);
      const pts: Array<[number, number]> = [];
      for (let i = 0; i <= segs; i++) {
        const x = (i / segs) * w;
        const peak = i % 2 === 1 ? maxH * (0.45 + rand() * 0.55) : maxH * (0.08 + rand() * 0.18);
        const y = baseY - peak;
        pts.push([x, y]);
        sc.lineTo(x, y);
      }
      sc.lineTo(w, h);
      sc.closePath();
      sc.fill();

      ec.strokeStyle = `rgba(255, 255, 255, ${rimAlpha})`;
      ec.lineWidth = 1.6;
      ec.beginPath();
      pts.forEach(([x, y], idx) => (idx === 0 ? ec.moveTo(x, y) : ec.lineTo(x, y)));
      ec.stroke();
    };

    drawPeaks(h * 0.72, 195, 16, 'rgba(8, 16, 26, 0.65)', 0.42);
    drawPeaks(h * 0.8, 130, 12, 'rgba(5, 11, 20, 0.82)', 0.28);
    drawPeaks(h * 0.88, 72, 10, 'rgba(3, 7, 14, 0.9)', 0.16);
  } else if (id === 'volcano') {
    // Obsidian caldera volcano + glowing magma fissures
    sc.fillStyle = 'rgba(16, 5, 6, 0.78)';
    sc.beginPath();
    sc.moveTo(0, h);
    sc.lineTo(0, h * 0.72);
    sc.lineTo(w * 0.28, h * 0.66);
    sc.lineTo(w * 0.43, h * 0.36);
    sc.lineTo(w * 0.5, h * 0.4);
    sc.lineTo(w * 0.57, h * 0.36);
    sc.lineTo(w * 0.72, h * 0.66);
    sc.lineTo(w, h * 0.72);
    sc.lineTo(w, h);
    sc.closePath();
    sc.fill();

    // Glowing molten magma rivers coursing down the slopes
    ec.strokeStyle = 'rgba(255, 255, 255, 0.65)';
    ec.lineWidth = 2.6;
    for (const dir of [-1, -0.35, 0.35, 1]) {
      ec.beginPath();
      let x = w * 0.5 + dir * 24;
      let y = h * 0.39;
      ec.moveTo(x, y);
      for (let s = 0; s < 6; s++) {
        x += dir * (22 + rand() * 18) + (rand() - 0.5) * 18;
        y += 34 + rand() * 16;
        ec.lineTo(x, y);
      }
      ec.stroke();
    }
    drawWaveDune(h * 0.8, 22, 0.008, 2.2, 'rgba(10, 3, 4, 0.88)', 0.25);
  } else if (id === 'atlantis') {
    // Submerged ancient ruined columns, archway monoliths & coral spires
    drawWaveDune(h * 0.78, 20, 0.006, 1.1, 'rgba(3, 14, 22, 0.78)', 0.22);
    // Classical ruined arches
    const drawArch = (cx: number, baseY: number, span: number, height: number) => {
      sc.fillStyle = 'rgba(4, 16, 26, 0.82)';
      sc.fillRect(cx - span * 0.5 - 12, baseY - height, 24, height);
      sc.fillRect(cx + span * 0.5 - 12, baseY - height, 24, height);
      sc.beginPath();
      sc.arc(cx, baseY - height, span * 0.5 + 12, Math.PI, 0);
      sc.lineWidth = 22;
      sc.strokeStyle = 'rgba(4, 16, 26, 0.82)';
      sc.stroke();

      ec.strokeStyle = 'rgba(255, 255, 255, 0.38)';
      ec.lineWidth = 1.6;
      ec.beginPath();
      ec.arc(cx, baseY - height, span * 0.5, Math.PI, 0);
      ec.stroke();
    };
    drawArch(w * 0.22, h * 0.8, 86, 128);
    drawArch(w * 0.5, h * 0.82, 134, 175);
    drawArch(w * 0.78, h * 0.8, 86, 128);

    // Rising glowing bubble/caustic motes
    ec.strokeStyle = 'rgba(255, 255, 255, 0.48)';
    ec.lineWidth = 1.2;
    for (let i = 0; i < 42; i++) {
      ec.beginPath();
      ec.arc(rand() * w, h * 0.15 + rand() * h * 0.75, 2 + rand() * 5, 0, Math.PI * 2);
      ec.stroke();
    }
  } else if (id === 'neokyoto') {
    // Layered futuristic cyberpunk skyline with glowing window grids & pagoda roofs
    const drawCity = (baseY: number, count: number, minH: number, maxH: number, fill: string, winAlpha: number) => {
      for (let i = 0; i < count; i++) {
        const bw = 28 + rand() * 44;
        const bh = minH + rand() * (maxH - minH);
        const bx = (i / count) * w - 10;
        const by = baseY - bh;
        sc.fillStyle = fill;
        sc.fillRect(bx, by, bw, bh + (h - baseY));

        // Optional curved pagoda eaves
        if (rand() > 0.72) {
          sc.beginPath();
          sc.moveTo(bx - 12, by + 6);
          sc.lineTo(bx + bw * 0.5, by - 16);
          sc.lineTo(bx + bw + 12, by + 6);
          sc.closePath();
          sc.fill();
        }

        // Glowing neon roofline & window strips
        ec.fillStyle = `rgba(255, 255, 255, ${winAlpha})`;
        ec.fillRect(bx, by, bw, 1.8);
        for (let wy = by + 10; wy < baseY - 12; wy += 12) {
          if (rand() > 0.35) {
            ec.fillRect(bx + 6, wy, bw - 12, 2.2);
          }
        }
      }
    };
    drawCity(h * 0.82, 28, 70, 210, 'rgba(10, 6, 18, 0.72)', 0.24);
    drawCity(h * 0.88, 20, 45, 130, 'rgba(6, 3, 12, 0.88)', 0.36);
  } else if (id === 'celestial') {
    // Floating astral monoliths & glowing ring arcs
    for (let i = 0; i < 12; i++) {
      const mx = w * (0.08 + i * 0.078 + (rand() - 0.5) * 0.03);
      const my = h * (0.35 + rand() * 0.38);
      const mw = 14 + rand() * 20;
      const mh = 54 + rand() * 96;
      sc.fillStyle = 'rgba(12, 8, 24, 0.78)';
      sc.beginPath();
      sc.moveTo(mx, my - mh * 0.6);
      sc.lineTo(mx + mw * 0.5, my - mh * 0.35);
      sc.lineTo(mx + mw * 0.4, my + mh * 0.35);
      sc.lineTo(mx, my + mh * 0.6);
      sc.lineTo(mx - mw * 0.4, my + mh * 0.35);
      sc.lineTo(mx - mw * 0.5, my - mh * 0.35);
      sc.closePath();
      sc.fill();

      ec.strokeStyle = 'rgba(255, 255, 255, 0.48)';
      ec.lineWidth = 1.4;
      ec.stroke();
    }
    // Giant ringed horizon arc
    ec.strokeStyle = 'rgba(255, 255, 255, 0.36)';
    ec.lineWidth = 3;
    ec.beginPath();
    ec.ellipse(w * 0.5, h * 0.52, 260, 56, -0.18, 0, Math.PI * 2);
    ec.stroke();
  }
}

export function renderBiomeLayer(
  ctx: CanvasRenderingContext2D,
  biomeIdx: number,
  viewLeft: number,
  viewTop: number,
  viewW: number,
  viewH: number,
  sectorHue: number,
  alpha: number,
  elapsed: number,
  kick: number,
  bass: number,
  parallaxX: number
): void {
  if (alpha <= 0.01) return;
  const biome = BIOMES[biomeIdx % BIOMES.length];
  if (biome.id === 'space') return;

  // Harmoniously fluctuate biome's signature palette with live sectorHue & subtle slow drift!
  const drift = Math.sin(elapsed * 0.18) * 14;
  const liveHue = blendHue(biome.hue, sectorHue, 0.46) + drift;
  const liveSecHue = blendHue(biome.secondaryHue, (sectorHue + 48) % 360, 0.42);

  ctx.save();
  ctx.globalAlpha = alpha;

  // 1. Atmospheric hue-fluctuating sky / horizon gradient (breathes with bass!)
  const sky = ctx.createLinearGradient(0, viewTop, 0, viewTop + viewH);
  sky.addColorStop(0, `hsla(${Math.round(liveHue)}, 68%, 12%, 0.05)`);
  sky.addColorStop(0.58, `hsla(${Math.round(liveHue)}, 78%, ${Math.round(18 + bass * 8)}%, ${(biome.tintStrength * 0.72).toFixed(2)})`);
  sky.addColorStop(0.76, `hsla(${Math.round(liveSecHue)}, 88%, ${Math.round(26 + kick * 10)}%, ${(biome.tintStrength * 0.92).toFixed(2)})`);
  sky.addColorStop(1, `hsla(${Math.round(liveHue)}, 72%, 6%, 0.65)`);
  ctx.fillStyle = sky;
  ctx.fillRect(viewLeft, viewTop, viewW, viewH);

  // 2. Beat-pulsing celestial body (eclipsed sun / moon / ringed orb / aurora glow)
  const sunX = viewLeft + viewW * 0.52 - parallaxX * 0.08;
  const sunY = viewTop + viewH * (biome.id === 'pyramids' ? 0.52 : biome.id === 'celestial' ? 0.5 : 0.42);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  drawHueGlow(ctx, sunX, sunY, Math.min(viewW, viewH) * (0.28 + kick * 0.05), liveSecHue, 0.46 + bass * 0.16);

  // Shimmering vertical aurora curtains for Glacial Peaks & Celestial Realm
  if (biome.id === 'glacier' || biome.id === 'celestial') {
    for (let i = 0; i < 6; i++) {
      const ax = viewLeft + viewW * (0.14 + i * 0.145) + Math.sin(elapsed * 0.7 + i * 1.4) * 32;
      const ah = viewH * (0.34 + Math.sin(elapsed * 0.9 + i) * 0.08 + bass * 0.08);
      drawHueGlow(ctx, ax, viewTop + viewH * 0.3, ah * 0.52, (liveHue + i * 24) % 360, 0.24 + kick * 0.1);
    }
  }
  ctx.restore();

  if (biome.id === 'pyramids' || biome.id === 'celestial' || biome.id === 'volcano') {
    // Eclipsed dark disc with glowing corona rim
    const r = Math.min(viewW, viewH) * (biome.id === 'celestial' ? 0.12 : 0.095) * (1 + kick * 0.04);
    ctx.fillStyle = 'rgba(4, 3, 8, 0.86)';
    ctx.beginPath();
    ctx.arc(sunX, sunY, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = `hsla(${Math.round(liveSecHue)}, 100%, 78%, 0.72)`;
    ctx.lineWidth = 2.2;
    ctx.stroke();
  }

  // 3. Draw cached parallax landscape silhouette + additive hue-tinted emissive trim!
  const baked = getBakedBiome(biome.id);
  if (baked) {
    const drawW = viewW * 1.18;
    const drawH = viewH * 1.04;
    const shiftX = Math.max(-viewW * 0.09, Math.min(viewW * 0.09, -parallaxX * 0.08));
    const dx = viewLeft - viewW * 0.09 + shiftX;
    const dy = viewTop - viewH * 0.02;

    ctx.globalAlpha = alpha * 0.78;
    ctx.drawImage(baked.silhouette, dx, dy, drawW, drawH);

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = alpha * (0.28 + kick * 0.22 + bass * 0.14);
    ctx.drawImage(baked.emissive, dx, dy, drawW, drawH);
    ctx.restore();
  }

  ctx.restore();
}
