/**
 * RERUN — 6-Hour Generative Electronic-Orchestral Symphony ("THE ENDLESS SUITE")
 *
 * 6 Grand Acts × 4 Movements = 24 Named Movements (~15 min each = 6 full hours, ~11,700 bars at ~130 BPM).
 * Each movement cycles through 64-bar complete song arcs:
 *   INTRO (4) -> GROOVE (8) -> VERSE (8) -> BUILD (4) -> DROP (12) -> BREAKDOWN (8) -> CLIMAX (12) -> BRIDGE (8)
 * Combined with Circle-of-Fifths key modulations across all 12 keys, 12 lush 7th/9th/11th chord progressions,
 * 12 melodic lead motifs, 8 counter-melody harp patterns, 10 bass grooves, and 8 rhythmic stab/drum templates,
 * yielding over 6 hours of continuously evolving, combat-reactive music inspired by Lumines, Rez & Hans Zimmer.
 */

import type { ArcadeModeId } from './modes';

export type SongSection = 'INTRO' | 'GROOVE' | 'VERSE' | 'BUILD' | 'DROP' | 'BREAKDOWN' | 'CLIMAX' | 'BRIDGE';

export interface MovementDef {
  index: number; // 0..23
  act: number; // 1..6
  actName: string;
  title: string;
  /** Base semitone offset from A2 (110 Hz) */
  rootSemitone: number;
  bpm: number;
  isMajor: boolean;
  progIndex: number;
  altProgIndex: number;
  motifIndex: number;
  counterIndex: number;
  bassIndex: number;
  stabIndex: number;
  arpMode: 'up' | 'down' | 'updown' | 'pulse' | 'sparkle';
  padVoice: 'rhodes' | 'supersaw' | 'glass' | 'strings' | 'choir';
  breakbeat: boolean;
  brightness: number; // 0.6..1.35 filter brightness bias
}

export interface SymphonyFrame {
  movement: MovementDef;
  section: SongSection;
  sectionBar: number; // 0-based bar inside current section
  sectionLen: number; // total bars in current section
  isBuildPeak: boolean; // last bar of BUILD -> snare roll + riser
  isFillBar: boolean; // every 4th/8th bar -> timpani/tom fill
  semitoneShift: number; // total transposition (movement + mode + circle-of-fifths + climax lift)
  bpm: number;
  chord: number[]; // Hz frequencies for current bar
  bassRoot: number; // Hz bass root for current bar
  scale: number[]; // Hz scale notes (2 octaves)
  motif: number[]; // 16-step scale indices (-1 = rest)
  counter: number[]; // 16-step harp/bell counter-melody (-1 = rest)
  bassRhythm: number[]; // 16-step bass groove (0=rest, 1=root, 2=oct, 3=fifth, 4=seventh)
  stabSteps: number[];
  layers: {
    kick: boolean;
    clap: boolean;
    hats: boolean;
    openHat: boolean;
    bass: boolean;
    pad: boolean;
    strings: boolean;
    choir: boolean;
    stabs: boolean;
    arp: boolean;
    lead: boolean;
    brass: boolean;
    harp: boolean;
  };
  displayLabel: string;
}

const SECTION_SCHEDULE: Array<{ name: SongSection; bars: number }> = [
  { name: 'INTRO', bars: 4 },
  { name: 'GROOVE', bars: 8 },
  { name: 'VERSE', bars: 8 },
  { name: 'BUILD', bars: 4 },
  { name: 'DROP', bars: 12 },
  { name: 'BREAKDOWN', bars: 8 },
  { name: 'CLIMAX', bars: 12 },
  { name: 'BRIDGE', bars: 8 },
]; // Total = 64 bars per full song arc (~2 min)

// Each chord is expressed as semitone intervals above the current key's tonic (0)
const CHORD_PROGRESSIONS: number[][][] = [
  // 0: Lumines Shinin' (i9 -> VI7 -> VII6 -> v7)
  [[0, 3, 7, 10, 14], [8, 12, 15, 19], [10, 14, 17, 21], [7, 10, 14, 17]],
  // 1: Euphoric Progressive (i9 -> VImaj7 -> III -> VII)
  [[0, 3, 7, 14], [8, 12, 15, 19], [3, 7, 10, 14], [10, 14, 17, 22]],
  // 2: Liquid House Soul (iv9 -> VII13 -> IIImaj7 -> VImaj7)
  [[5, 8, 12, 15, 19], [10, 14, 17, 21], [3, 7, 10, 14], [8, 12, 15, 19]],
  // 3: Cinematic Zimmer (i -> VII -> VI -> Vsus4)
  [[0, 7, 12, 15], [10, 14, 17, 22], [8, 12, 15, 20], [7, 12, 14, 19]],
  // 4: Uplifting Trance Lift (Imaj9 -> vi9 -> IVmaj7 -> V6)
  [[0, 4, 7, 11, 14], [9, 12, 16, 19], [5, 9, 12, 16], [7, 11, 14, 19]],
  // 5: Midnight Eclipse (i11 -> bII -> v7 -> i9)
  [[0, 3, 7, 10, 17], [1, 5, 8, 12], [7, 10, 14, 17], [0, 3, 7, 14]],
  // 6: Cosmic Dorian (i9 -> IV7 -> bVIImaj7 -> IV)
  [[0, 3, 7, 10, 14], [5, 9, 12, 15], [10, 14, 17, 21], [5, 9, 12, 17]],
  // 7: Heroic Fanfare (i -> III -> IV -> VImaj7)
  [[0, 7, 12, 15], [3, 10, 15, 19], [5, 9, 12, 17], [8, 12, 15, 19]],
  // 8: Neon Tokyo (ii9 -> V7 -> Imaj9 -> VI7)
  [[2, 5, 9, 12, 16], [7, 11, 14, 17], [0, 4, 7, 11, 14], [9, 13, 16, 19]],
  // 9: Floating Starlight (VImaj7 -> VII -> i9 -> III)
  [[8, 12, 15, 19], [10, 14, 17, 22], [0, 3, 7, 14], [3, 7, 10, 15]],
  // 10: Hyper Pulse (i -> iv -> VII -> III)
  [[0, 3, 7, 12], [5, 8, 12, 17], [10, 14, 17, 22], [3, 7, 10, 15]],
  // 11: Apotheosis Finale (IVmaj9 -> V -> vi9 -> Imaj7)
  [[5, 9, 12, 16, 19], [7, 11, 14, 19], [9, 12, 16, 19, 23], [0, 4, 7, 11]],
];

const MINOR_SCALE_INTERVALS = [0, 2, 3, 5, 7, 8, 10, 12, 14, 15, 17, 19, 20, 22, 24];
const MAJOR_SCALE_INTERVALS = [0, 2, 4, 5, 7, 9, 11, 12, 14, 16, 17, 19, 21, 23, 24];

const LEAD_MOTIFS: number[][] = [
  [7, -1, 9, 7, -1, 6, 4, -1, 7, -1, 11, -1, 9, 7, 6, -1],
  [4, -1, 7, -1, 9, 11, 9, 7, 6, -1, 4, -1, 2, 4, 6, -1],
  [9, 9, -1, 7, -1, 4, 6, 7, -1, 11, -1, 9, 7, -1, 4, -1],
  [0, -1, 4, -1, 7, -1, 11, -1, 12, -1, 11, 9, 7, -1, 4, -1],
  [7, 6, 4, -1, 2, 4, 7, -1, 9, 7, 6, -1, 4, 6, 7, -1],
  [11, -1, 9, -1, 7, -1, 9, 11, 12, -1, 9, -1, 7, -1, -1, -1],
  [4, 6, 7, 9, -1, 7, 6, 4, 2, -1, 4, 6, 7, -1, 9, -1],
  [12, -1, 11, 9, 7, -1, 4, -1, 7, -1, 9, 11, 9, -1, 7, -1],
  [7, -1, -1, 9, -1, 7, -1, 4, 6, -1, 7, -1, 9, -1, 11, -1],
  [9, 11, 12, -1, 14, -1, 12, 11, 9, -1, 7, -1, 9, 11, 9, -1],
  [2, -1, 4, 6, 7, -1, 9, 7, 6, -1, 4, 2, 0, -1, 4, -1],
  [7, -1, 11, 9, 12, -1, 11, 7, 9, -1, 14, 12, 11, -1, 9, -1],
];

const HARP_COUNTERS: number[][] = [
  [0, 2, 4, 7, 9, 7, 4, 2, 0, 4, 7, 11, 9, 7, 4, 2],
  [7, -1, 4, -1, 2, -1, 0, -1, 4, -1, 7, -1, 9, -1, 11, -1],
  [11, 9, 7, 4, 9, 7, 4, 2, 7, 4, 2, 0, 4, 7, 9, 11],
  [0, -1, 7, 4, 9, -1, 7, 2, 4, -1, 11, 9, 7, -1, 4, 0],
  [4, 7, 11, -1, 7, 9, 12, -1, 9, 11, 14, -1, 11, 9, 7, -1],
  [14, -1, 11, 9, -1, 7, 4, -1, 11, -1, 9, 7, -1, 4, 2, -1],
  [0, 4, 7, 9, 11, 9, 7, 4, 2, 6, 9, 11, 12, 11, 9, 6],
  [7, 11, 7, 4, 9, 12, 9, 7, 11, 14, 11, 9, 7, 9, 7, 4],
];

const BASS_RHYTHMS: number[][] = [
  [1, 0, 2, 0, 1, 0, 3, 2, 1, 0, 2, 0, 3, 0, 2, 0],
  [1, 1, 2, 1, 1, 0, 2, 3, 1, 1, 2, 1, 3, 2, 1, 0],
  [1, 0, 0, 1, 0, 2, 1, 0, 1, 0, 3, 0, 2, 0, 1, 0],
  [0, 0, 1, 0, 0, 0, 1, 2, 0, 0, 1, 0, 0, 0, 3, 2], // offbeat pumping trance!
  [1, 0, 2, 1, 0, 1, 2, 0, 1, 0, 2, 1, 3, 2, 1, 2],
  [1, 0, 0, 0, 1, 0, 0, 2, 1, 0, 0, 0, 3, 0, 4, 0],
  [1, 0, 1, 2, 1, 0, 3, 0, 1, 0, 1, 2, 4, 0, 3, 0],
  [1, 0, 3, 0, 2, 0, 3, 0, 1, 0, 3, 0, 2, 0, 4, 0],
  [1, 1, 0, 1, 2, 0, 1, 0, 1, 1, 0, 3, 2, 0, 4, 2],
  [1, 0, 2, 2, 0, 1, 3, 0, 1, 0, 2, 2, 0, 3, 2, 1],
];

const STAB_PATTERNS: number[][] = [
  [0, 3, 6, 10, 14],
  [0, 3, 8, 11, 14],
  [2, 6, 10, 14],
  [0, 6, 12],
  [0, 3, 6, 9, 12, 14],
  [3, 7, 11, 15],
  [0, 4, 10, 14],
  [0, 2, 6, 8, 10, 14],
];

// Circle of fifths transposition cycle (12 unique tonal centers)
const CIRCLE_OF_FIFTHS = [0, 7, 2, 9, 4, 11, 5, 0, 3, 10, 8, 1];

export const SYMPHONY_MOVEMENTS: MovementDef[] = [
  // ACT I — AWAKENING (00:00 - 01:00)
  { index: 0, act: 1, actName: 'ACT I', title: 'DAWN OF LIGHT', rootSemitone: 5, bpm: 126, isMajor: false, progIndex: 0, altProgIndex: 9, motifIndex: 0, counterIndex: 0, bassIndex: 0, stabIndex: 0, arpMode: 'up', padVoice: 'rhodes', breakbeat: false, brightness: 1.0 },
  { index: 1, act: 1, actName: 'ACT I', title: 'GLASS RAIN', rootSemitone: 3, bpm: 124, isMajor: false, progIndex: 2, altProgIndex: 0, motifIndex: 2, counterIndex: 1, bassIndex: 2, stabIndex: 2, arpMode: 'sparkle', padVoice: 'glass', breakbeat: false, brightness: 1.1 },
  { index: 2, act: 1, actName: 'ACT I', title: 'SHINING PULSE', rootSemitone: 8, bpm: 128, isMajor: true, progIndex: 4, altProgIndex: 8, motifIndex: 3, counterIndex: 6, bassIndex: 0, stabIndex: 0, arpMode: 'updown', padVoice: 'rhodes', breakbeat: false, brightness: 1.2 },
  { index: 3, act: 1, actName: 'ACT I', title: 'FIRST ORBIT', rootSemitone: 0, bpm: 129, isMajor: false, progIndex: 1, altProgIndex: 6, motifIndex: 1, counterIndex: 3, bassIndex: 3, stabIndex: 1, arpMode: 'up', padVoice: 'strings', breakbeat: false, brightness: 1.05 },

  // ACT II — HORIZON (01:00 - 02:00)
  { index: 4, act: 2, actName: 'ACT II', title: 'SOLAR DRIFT', rootSemitone: 7, bpm: 132, isMajor: false, progIndex: 6, altProgIndex: 1, motifIndex: 4, counterIndex: 2, bassIndex: 3, stabIndex: 1, arpMode: 'updown', padVoice: 'supersaw', breakbeat: false, brightness: 1.15 },
  { index: 5, act: 2, actName: 'ACT II', title: 'AZURE HIGHWAY', rootSemitone: 2, bpm: 134, isMajor: true, progIndex: 4, altProgIndex: 11, motifIndex: 5, counterIndex: 4, bassIndex: 1, stabIndex: 4, arpMode: 'pulse', padVoice: 'supersaw', breakbeat: false, brightness: 1.25 },
  { index: 6, act: 2, actName: 'ACT II', title: 'CELLO IN THE VOID', rootSemitone: 10, bpm: 126, isMajor: false, progIndex: 3, altProgIndex: 9, motifIndex: 6, counterIndex: 5, bassIndex: 5, stabIndex: 3, arpMode: 'down', padVoice: 'strings', breakbeat: false, brightness: 0.9 },
  { index: 7, act: 2, actName: 'ACT II', title: 'VELOCITY', rootSemitone: 5, bpm: 136, isMajor: false, progIndex: 10, altProgIndex: 7, motifIndex: 7, counterIndex: 7, bassIndex: 6, stabIndex: 7, arpMode: 'up', padVoice: 'supersaw', breakbeat: false, brightness: 1.2 },

  // ACT III — ECLIPSE (02:00 - 03:00)
  { index: 8, act: 3, actName: 'ACT III', title: 'UMBRA RISING', rootSemitone: 1, bpm: 128, isMajor: false, progIndex: 5, altProgIndex: 3, motifIndex: 8, counterIndex: 1, bassIndex: 7, stabIndex: 3, arpMode: 'down', padVoice: 'strings', breakbeat: false, brightness: 0.8 },
  { index: 9, act: 3, actName: 'ACT III', title: 'OBSIDIAN TIDE', rootSemitone: 9, bpm: 130, isMajor: false, progIndex: 3, altProgIndex: 10, motifIndex: 10, counterIndex: 2, bassIndex: 8, stabIndex: 5, arpMode: 'pulse', padVoice: 'choir', breakbeat: false, brightness: 0.85 },
  { index: 10, act: 3, actName: 'ACT III', title: 'NOCTURNE MATRIX', rootSemitone: 4, bpm: 124, isMajor: false, progIndex: 2, altProgIndex: 5, motifIndex: 2, counterIndex: 3, bassIndex: 2, stabIndex: 2, arpMode: 'sparkle', padVoice: 'glass', breakbeat: false, brightness: 0.95 },
  { index: 11, act: 3, actName: 'ACT III', title: 'IRON CITADEL', rootSemitone: 11, bpm: 135, isMajor: false, progIndex: 7, altProgIndex: 3, motifIndex: 9, counterIndex: 7, bassIndex: 9, stabIndex: 1, arpMode: 'updown', padVoice: 'supersaw', breakbeat: false, brightness: 1.05 },

  // ACT IV — SUPERNOVA (03:00 - 04:00)
  { index: 12, act: 4, actName: 'ACT IV', title: 'IGNITION BREAK', rootSemitone: 6, bpm: 140, isMajor: false, progIndex: 10, altProgIndex: 1, motifIndex: 7, counterIndex: 0, bassIndex: 4, stabIndex: 4, arpMode: 'sparkle', padVoice: 'supersaw', breakbeat: true, brightness: 1.3 },
  { index: 13, act: 4, actName: 'ACT IV', title: 'CRIMSON STAR', rootSemitone: 0, bpm: 142, isMajor: false, progIndex: 7, altProgIndex: 9, motifIndex: 11, counterIndex: 4, bassIndex: 1, stabIndex: 7, arpMode: 'up', padVoice: 'strings', breakbeat: true, brightness: 1.25 },
  { index: 14, act: 4, actName: 'ACT IV', title: 'RADIANT FLARE', rootSemitone: 5, bpm: 138, isMajor: true, progIndex: 11, altProgIndex: 4, motifIndex: 3, counterIndex: 6, bassIndex: 3, stabIndex: 0, arpMode: 'updown', padVoice: 'rhodes', breakbeat: false, brightness: 1.35 },
  { index: 15, act: 4, actName: 'ACT IV', title: 'PLASMA CATHEDRAL', rootSemitone: 10, bpm: 136, isMajor: false, progIndex: 1, altProgIndex: 7, motifIndex: 5, counterIndex: 5, bassIndex: 6, stabIndex: 4, arpMode: 'pulse', padVoice: 'choir', breakbeat: false, brightness: 1.2 },

  // ACT V — SINGULARITY (04:00 - 05:00)
  { index: 16, act: 5, actName: 'ACT V', title: 'EVENT HORIZON', rootSemitone: 3, bpm: 130, isMajor: false, progIndex: 9, altProgIndex: 6, motifIndex: 8, counterIndex: 5, bassIndex: 5, stabIndex: 6, arpMode: 'sparkle', padVoice: 'choir', breakbeat: false, brightness: 0.95 },
  { index: 17, act: 5, actName: 'ACT V', title: 'SPAGHETTIFICATION', rootSemitone: 8, bpm: 138, isMajor: false, progIndex: 5, altProgIndex: 10, motifIndex: 6, counterIndex: 2, bassIndex: 9, stabIndex: 5, arpMode: 'down', padVoice: 'supersaw', breakbeat: true, brightness: 1.15 },
  { index: 18, act: 5, actName: 'ACT V', title: 'HAWKING ECHO', rootSemitone: 1, bpm: 125, isMajor: false, progIndex: 2, altProgIndex: 9, motifIndex: 0, counterIndex: 1, bassIndex: 2, stabIndex: 2, arpMode: 'sparkle', padVoice: 'glass', breakbeat: false, brightness: 1.05 },
  { index: 19, act: 5, actName: 'ACT V', title: 'GRAVITY WALTZ', rootSemitone: 6, bpm: 134, isMajor: false, progIndex: 6, altProgIndex: 3, motifIndex: 4, counterIndex: 3, bassIndex: 7, stabIndex: 3, arpMode: 'updown', padVoice: 'strings', breakbeat: false, brightness: 1.1 },

  // ACT VI — APOTHEOSIS (05:00 - 06:00)
  { index: 20, act: 6, actName: 'ACT VI', title: 'ASCENSION', rootSemitone: 11, bpm: 136, isMajor: true, progIndex: 8, altProgIndex: 11, motifIndex: 9, counterIndex: 4, bassIndex: 3, stabIndex: 0, arpMode: 'up', padVoice: 'strings', breakbeat: false, brightness: 1.25 },
  { index: 21, act: 6, actName: 'ACT VI', title: 'STARLIGHT HYMN', rootSemitone: 4, bpm: 132, isMajor: true, progIndex: 11, altProgIndex: 4, motifIndex: 11, counterIndex: 6, bassIndex: 0, stabIndex: 6, arpMode: 'sparkle', padVoice: 'choir', breakbeat: false, brightness: 1.3 },
  { index: 22, act: 6, actName: 'ACT VI', title: 'INFINITE RUNNER', rootSemitone: 9, bpm: 142, isMajor: false, progIndex: 1, altProgIndex: 11, motifIndex: 7, counterIndex: 7, bassIndex: 4, stabIndex: 4, arpMode: 'updown', padVoice: 'supersaw', breakbeat: true, brightness: 1.35 },
  { index: 23, act: 6, actName: 'ACT VI', title: 'ETERNA FINALE', rootSemitone: 2, bpm: 136, isMajor: true, progIndex: 11, altProgIndex: 0, motifIndex: 11, counterIndex: 0, bassIndex: 1, stabIndex: 7, arpMode: 'up', padVoice: 'choir', breakbeat: false, brightness: 1.35 },
];

// Each arcade mode opens on a signature Act/Movement matching its skin!
export function startingMovementForMode(mode: ArcadeModeId): number {
  switch (mode) {
    case 'conquest':
      return 4; // Act II — Solar Drift
    case 'hunter':
      return 1; // Act I — Glass Rain (Tokyo vibe)
    case 'overdrive':
      return 12; // Act IV — Ignition Break
    default:
      return 0; // Act I — Dawn of Light
  }
}

function semiToHz(semitonesFromA2: number): number {
  return 110 * Math.pow(2, semitonesFromA2 / 12);
}

/**
 * Computes the exact musical arrangement for any global bar index across the 6-hour symphony.
 * 480 bars per movement ≈ 14.8 minutes × 24 movements ≈ 6.0 hours of evolving music!
 */
export function evaluateSymphonyBar(
  totalBar: number,
  movementOffset: number,
  sector: number,
  combatIntensity: number, // 0..1
  hasBoss: boolean,
  fever: boolean
): SymphonyFrame {
  const BARS_PER_MOVEMENT = 480;
  const rawMoveIdx = Math.floor(totalBar / BARS_PER_MOVEMENT) + movementOffset;
  const movIdx = ((rawMoveIdx % SYMPHONY_MOVEMENTS.length) + SYMPHONY_MOVEMENTS.length) % SYMPHONY_MOVEMENTS.length;
  const movement = SYMPHONY_MOVEMENTS[movIdx];

  const barInMovement = ((totalBar % BARS_PER_MOVEMENT) + BARS_PER_MOVEMENT) % BARS_PER_MOVEMENT;
  const arcIndex = Math.floor(barInMovement / 64); // 0..7 song arcs per movement!
  const barInArc = barInMovement % 64;

  // Locate current song section inside the 64-bar arc
  let cursor = 0;
  let section: SongSection = 'INTRO';
  let sectionBar = 0;
  let sectionLen = 4;
  for (const s of SECTION_SCHEDULE) {
    if (barInArc < cursor + s.bars) {
      section = s.name;
      sectionBar = barInArc - cursor;
      sectionLen = s.bars;
      break;
    }
    cursor += s.bars;
  }

  // Smooth Circle-of-Fifths modulation every 2 arcs (~4 min), plus euphoric +2 semitone lift on CLIMAX!
  const cofShift = CIRCLE_OF_FIFTHS[Math.floor(arcIndex / 2) % CIRCLE_OF_FIFTHS.length];
  const climaxLift = section === 'CLIMAX' ? 2 : 0;
  const semitoneShift = movement.rootSemitone + (cofShift > 6 ? cofShift - 12 : cofShift) + climaxLift;

  // Alternate between primary and secondary chord progression + evolving motif per arc
  const useAlt = arcIndex % 2 === 1 || section === 'BRIDGE' || section === 'CLIMAX';
  const prog = CHORD_PROGRESSIONS[useAlt ? movement.altProgIndex : movement.progIndex];
  const chordIntervals = prog[barInArc % prog.length];
  const chord = chordIntervals.map((iv) => semiToHz(semitoneShift + iv));
  const bassRoot = semiToHz(semitoneShift + chordIntervals[0] - 12);

  const scaleIntervals = movement.isMajor ? MAJOR_SCALE_INTERVALS : MINOR_SCALE_INTERVALS;
  const scale = scaleIntervals.map((iv) => semiToHz(semitoneShift + 12 + iv));

  const motif = LEAD_MOTIFS[(movement.motifIndex + arcIndex) % LEAD_MOTIFS.length];
  const counter = HARP_COUNTERS[(movement.counterIndex + Math.floor(arcIndex / 2)) % HARP_COUNTERS.length];
  const bassRhythm = BASS_RHYTHMS[(movement.bassIndex + (arcIndex % 3)) % BASS_RHYTHMS.length];
  const stabSteps = STAB_PATTERNS[(movement.stabIndex + (arcIndex % 2)) % STAB_PATTERNS.length];

  const isBuildPeak = section === 'BUILD' && sectionBar === sectionLen - 1;
  const isFillBar = sectionBar === sectionLen - 1 && (section === 'GROOVE' || section === 'VERSE' || section === 'DROP' || section === 'BRIDGE');

  const highEnergy = fever || combatIntensity > 0.55 || sector >= 3;
  const bpm = Math.min(156, movement.bpm + Math.min(10, (sector - 1) * 0.9) + (fever ? 4 : 0) + (section === 'CLIMAX' ? 2 : 0));

  // Dynamic orchestral arrangement per section + combat intensity
  const layers = {
    kick: section !== 'BREAKDOWN' && !(section === 'BUILD' && sectionBar >= 2),
    clap: section === 'GROOVE' || section === 'VERSE' || section === 'DROP' || section === 'CLIMAX' || section === 'BRIDGE',
    hats: section !== 'INTRO' && section !== 'BREAKDOWN',
    openHat: section === 'DROP' || section === 'CLIMAX' || (section === 'VERSE' && highEnergy),
    bass: section !== 'INTRO' && section !== 'BREAKDOWN',
    pad: true,
    strings: section === 'VERSE' || section === 'BREAKDOWN' || section === 'CLIMAX' || section === 'BRIDGE' || hasBoss || combatIntensity > 0.4,
    choir: section === 'BREAKDOWN' || section === 'CLIMAX' || section === 'BUILD' || fever || movement.padVoice === 'choir',
    stabs: section === 'GROOVE' || section === 'VERSE' || section === 'DROP' || section === 'CLIMAX' || section === 'BRIDGE',
    arp: section === 'VERSE' || section === 'BUILD' || section === 'DROP' || section === 'CLIMAX' || fever || sector >= 2,
    lead: section === 'DROP' || section === 'CLIMAX' || (section === 'VERSE' && highEnergy && sectionBar >= 4) || fever,
    brass: section === 'DROP' || section === 'CLIMAX' || hasBoss || fever,
    harp: section === 'INTRO' || section === 'VERSE' || section === 'BREAKDOWN' || section === 'BRIDGE',
  };

  const num = String(movement.index + 1).padStart(2, '0');
  const displayLabel = `${movement.actName} • ${num} ${movement.title}`;

  return {
    movement,
    section,
    sectionBar,
    sectionLen,
    isBuildPeak,
    isFillBar,
    semitoneShift,
    bpm,
    chord,
    bassRoot,
    scale,
    motif,
    counter,
    bassRhythm,
    stabSteps,
    layers,
    displayLabel,
  };
}
