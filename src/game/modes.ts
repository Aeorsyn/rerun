export type ArcadeModeId = 'endless' | 'conquest' | 'hunter' | 'overdrive';

export interface ArcadeModeDef {
  id: ArcadeModeId;
  name: string;
  skinName: string;
  tag: string;
  desc: string;
  accent: string;
  baseHue: number;
  bpm: number;
  maxBpm: number;
  /** 4-bar chord progression (each chord is an array of Hz frequencies) */
  chords: number[][];
  /** 4-bar bass root Hz matching each chord */
  bassRoots: number[];
  /** Scale notes (Hz) for arpeggios, lead hooks, and delay-drenched enemy kill chimes */
  scale: number[];
  /** Catchy 16-step lead motif (index into `scale`, or -1 for rest) */
  leadMotif: number[];
  /** 16-step bass groove: 0=rest, 1=root, 2=octave, 3=fifth */
  bassRhythm: number[];
  /** 16th-note steps that trigger syncopated Lumines-style chord stabs */
  stabSteps: number[];
  padVoice: 'rhodes' | 'supersaw' | 'glass';
  breakbeat: boolean;
}

export const ARCADE_MODES: ArcadeModeDef[] = [
  {
    id: 'endless',
    name: 'ENDLESS',
    skinName: "SHININ' VOID",
    tag: 'CLASSIC',
    desc: 'Infinite survival. Evolve past Lv.25, expand the Sector 15+ arena, chase the global record.',
    accent: '#38bdf8',
    baseHue: 198,
    bpm: 128,
    maxBpm: 146,
    // Dm9 -> Bbmaj7 -> C6/9 -> Am7 (classic uplifting Lumines progressive house!)
    chords: [
      [146.83, 174.61, 220.0, 261.63, 329.63],
      [116.54, 174.61, 220.0, 293.66],
      [130.81, 164.81, 220.0, 293.66, 392.0],
      [110.0, 164.81, 196.0, 261.63],
    ],
    bassRoots: [73.42, 58.27, 65.41, 55.0],
    scale: [293.66, 329.63, 349.23, 440.0, 523.25, 587.33, 659.25, 698.46, 880.0, 1046.5],
    leadMotif: [5, -1, 7, 5, -1, 4, 3, -1, 5, -1, 8, -1, 7, 5, 4, -1],
    bassRhythm: [1, 0, 2, 0, 1, 0, 3, 2, 1, 0, 2, 0, 3, 0, 2, 0],
    stabSteps: [0, 3, 6, 10, 14],
    padVoice: 'rhodes',
    breakbeat: false,
  },
  {
    id: 'conquest',
    name: 'CONQUEST',
    skinName: 'SOLAR CITADEL',
    tag: 'ZONES',
    desc: 'Capture shifting Beacon Zones to trigger EMP shockwaves, heal Shield, and stack zone bonuses.',
    accent: '#f59e0b',
    baseHue: 28,
    bpm: 134,
    maxBpm: 150,
    // Am9 -> Fmaj7 -> G6 -> Em7 (driving golden electro-trance!)
    chords: [
      [110.0, 130.81, 164.81, 196.0, 246.94],
      [87.31, 130.81, 164.81, 220.0],
      [98.0, 123.47, 164.81, 246.94],
      [82.41, 123.47, 146.83, 196.0],
    ],
    bassRoots: [55.0, 43.65, 49.0, 41.2],
    scale: [220.0, 261.63, 293.66, 329.63, 392.0, 440.0, 523.25, 587.33, 659.25, 783.99],
    leadMotif: [5, 6, 7, -1, 8, -1, 7, 6, 5, -1, 3, -1, 4, 5, 6, -1],
    bassRhythm: [1, 1, 2, 1, 1, 0, 2, 3, 1, 1, 2, 1, 3, 2, 1, 0],
    stabSteps: [0, 3, 8, 11, 14],
    padVoice: 'supersaw',
    breakbeat: false,
  },
  {
    id: 'hunter',
    name: 'HUNTER',
    skinName: 'NEON TOKYO',
    tag: 'BOUNTY',
    desc: 'Track & eliminate marked HVT Elites before the timer expires for instant FEVER & massive XP.',
    accent: '#ec4899',
    baseHue: 318,
    bpm: 124,
    maxBpm: 140,
    // Cm9 -> Abmaj7 -> Bb6 -> Gm7 (liquid soulful synth-house!)
    chords: [
      [130.81, 155.56, 196.0, 233.08, 293.66],
      [103.83, 155.56, 196.0, 261.63],
      [116.54, 146.83, 196.0, 293.66],
      [98.0, 146.83, 174.61, 233.08],
    ],
    bassRoots: [65.41, 51.91, 58.27, 49.0],
    scale: [261.63, 293.66, 311.13, 392.0, 466.16, 523.25, 587.33, 622.25, 783.99, 932.33],
    leadMotif: [7, -1, 6, 5, -1, 3, -1, 4, 5, -1, 7, 8, -1, 7, 5, -1],
    bassRhythm: [1, 0, 0, 1, 0, 2, 1, 0, 1, 0, 3, 0, 2, 0, 1, 0],
    stabSteps: [2, 6, 10, 14],
    padVoice: 'glass',
    breakbeat: false,
  },
  {
    id: 'overdrive',
    name: 'OVERDRIVE',
    skinName: 'HYPER PULSE',
    tag: '2:00 BLITZ',
    desc: 'Start at Gun Lv.6! 2× FEVER charge, double swarms, +1.5s per heavy kill. Max score before 00:00!',
    accent: '#a855f7',
    baseHue: 272,
    bpm: 142,
    maxBpm: 158,
    // F#m9 -> Dmaj7 -> E6 -> C#m7 (euphoric high-energy breakbeat trance!)
    chords: [
      [185.0, 220.0, 277.18, 329.63, 415.3],
      [146.83, 220.0, 277.18, 369.99],
      [164.81, 207.65, 277.18, 415.3],
      [138.59, 207.65, 246.94, 329.63],
    ],
    bassRoots: [92.5, 73.42, 82.41, 69.3],
    scale: [369.99, 440.0, 493.88, 554.37, 659.25, 739.99, 880.0, 987.77, 1108.73, 1318.51],
    leadMotif: [5, 7, 8, -1, 9, 8, 7, 5, 6, 7, 8, -1, 7, 6, 5, 4],
    bassRhythm: [1, 0, 2, 1, 0, 1, 2, 0, 1, 0, 2, 1, 3, 2, 1, 2],
    stabSteps: [0, 3, 6, 9, 12, 14],
    padVoice: 'supersaw',
    breakbeat: true,
  },
];

export function getArcadeMode(id: ArcadeModeId): ArcadeModeDef {
  return ARCADE_MODES.find((m) => m.id === id) ?? ARCADE_MODES[0];
}
