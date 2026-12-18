/**
 * RERUN — 6-Hour Combat-Reactive Electronic-Orchestral Symphony Synthesizer
 * Inspired by Lumines (PSP), Rez, and cinematic orchestral-electronic scores.
 *
 * - Conducts 6 Grand Acts × 4 Movements = 24 Named Movements (~6.0 hours of evolving music)
 * - 64-bar complete song arcs: INTRO -> GROOVE -> VERSE -> BUILD -> DROP -> BREAKDOWN -> CLIMAX -> BRIDGE
 * - Master DynamicsCompressor glue bus + real sidechain pumping + dotted-8th echo delay bus
 * - Voices: Lush Chorus Pads, Symphonic String Ensemble, Ethereal Formant Choir ("Ahh/Ooh"),
 *   Heroic Brass Fanfare, Crystalline Harp Counter-Melody, Rhodes/Glass Chord Stabs,
 *   Rolling Sub+Acid Bass, Sparkling Arpeggiator, Soaring Lead Hook, Club Kick,
 *   3-Tap Layered Claps, Open/Closed Hi-Hats, Timpani/Tom Fills & Build-Up Snare Rolls + Risers!
 */

import type { ArcadeModeId } from './modes';
import {
  SYMPHONY_MOVEMENTS,
  evaluateSymphonyBar,
  startingMovementForMode,
  type SymphonyFrame,
} from './symphony';

export interface BeatState {
  kickPulse: number; // 0..1 sharp decay on kick drum
  snarePulse: number; // 0..1 sharp decay on snare/clap
  bassEnergy: number; // 0..1 pulsing bass envelope
  barProgress: number; // 0..1 smooth sweep across the 16-step bar (Lumines timeline scanner)
  bpm: number;
  step: number; // 0..15
  justHitKick: boolean;
  justHitBar: boolean;
  trackLabel: string; // e.g. "ACT I • 01 DAWN OF LIGHT"
  section: string; // e.g. "DROP", "BREAKDOWN", "CLIMAX"
  spectrum: Float32Array; // 16 visual equalizer bars (0..1)
}

export class SoundEngine {
  private ctx: AudioContext | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private masterGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private sidechainGain: GainNode | null = null;
  private padFilter: BiquadFilterNode | null = null;
  private choirBus: GainNode | null = null;
  private delayNode: DelayNode | null = null;
  private delaySend: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  muted = false;
  musicEnabled = true;

  private lastShotTime = 0;
  private lastGeomTime = 0;
  private lastHitTime = 0;
  private lastGrazeTime = 0;
  private geomComboStep = 0;

  // 6-hour symphony conductor state
  private stepAccum = 0;
  private stepIndex = 0;
  private barCount = 0;
  private movementOffset = 0;
  private currentFrame: SymphonyFrame = evaluateSymphonyBar(0, 0, 1, 0.2, false, false);
  private bpm = 126;
  private kickPulse = 0;
  private snarePulse = 0;
  private bassEnergy = 0;
  private justHitKick = false;
  private justHitBar = false;
  private spectrum = new Float32Array(16);

  setMode(modeId: ArcadeModeId): void {
    this.movementOffset = startingMovementForMode(modeId);
    this.barCount = 0;
    this.stepIndex = 0;
    this.stepAccum = 0;
    this.currentFrame = evaluateSymphonyBar(0, this.movementOffset, 1, 0.25, false, false);
    this.bpm = this.currentFrame.bpm;
    this.syncDelayTime();
  }

  /** Jump cleanly to the next movement in the 24-movement 6-hour symphony (hotkey N). */
  nextMovement(): string {
    this.movementOffset = (this.movementOffset + 1) % SYMPHONY_MOVEMENTS.length;
    // Start smoothly at bar 4 (GROOVE) so skipping feels punchy right away
    this.barCount = 4;
    this.stepIndex = 0;
    this.stepAccum = 0;
    this.currentFrame = evaluateSymphonyBar(this.barCount, this.movementOffset, 1, 0.4, false, false);
    this.bpm = this.currentFrame.bpm;
    this.syncDelayTime();
    return this.currentFrame.displayLabel;
  }

  private syncDelayTime(): void {
    if (!this.ctx || !this.delayNode) return;
    const dotted8th = (60 / this.bpm) * 0.75;
    this.delayNode.delayTime.setTargetAtTime(Math.min(1.0, dotted8th), this.ctx.currentTime, 0.08);
  }

  unlock(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    this.ctx = new AudioCtx();

    // Master mastering compressor (glues orchestral + electronic + SFX cleanly with zero clipping)
    this.compressor = this.ctx.createDynamicsCompressor();
    this.compressor.threshold.value = -13;
    this.compressor.knee.value = 20;
    this.compressor.ratio.value = 4.5;
    this.compressor.attack.value = 0.005;
    this.compressor.release.value = 0.16;
    this.compressor.connect(this.ctx.destination);

    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = this.muted ? 0 : 0.27;
    this.masterGain.connect(this.compressor);

    this.musicGain = this.ctx.createGain();
    this.musicGain.gain.value = this.musicEnabled && !this.muted ? 0.58 : 0;
    this.musicGain.connect(this.compressor);

    // Sidechain ducking bus (pumps pads, bass, stabs, strings, and echo around every kick!)
    this.sidechainGain = this.ctx.createGain();
    this.sidechainGain.gain.value = 1.0;
    this.sidechainGain.connect(this.musicGain);

    // Warm evolving low-pass filter for lush pads & strings
    this.padFilter = this.ctx.createBiquadFilter();
    this.padFilter.type = 'lowpass';
    this.padFilter.frequency.value = 1150;
    this.padFilter.Q.value = 1.3;
    this.padFilter.connect(this.sidechainGain);

    // Dual-formant vocal choir filter bus ("Ahh" vocal shimmer at 600Hz + 1150Hz!)
    this.choirBus = this.ctx.createGain();
    this.choirBus.gain.value = 1.0;
    const f1 = this.ctx.createBiquadFilter();
    f1.type = 'bandpass';
    f1.frequency.value = 600;
    f1.Q.value = 3.2;
    const f2 = this.ctx.createBiquadFilter();
    f2.type = 'bandpass';
    f2.frequency.value = 1180;
    f2.Q.value = 3.8;
    const choirMix = this.ctx.createGain();
    choirMix.gain.value = 0.72;
    this.choirBus.connect(f1);
    this.choirBus.connect(f2);
    f1.connect(choirMix);
    f2.connect(choirMix);
    choirMix.connect(this.sidechainGain);

    // Tempo-synced dotted-8th echo delay bus (gives lush hall-reverb-like space!)
    this.delayNode = this.ctx.createDelay(1.5);
    this.delayNode.delayTime.value = (60 / this.bpm) * 0.75;
    const delayFilter = this.ctx.createBiquadFilter();
    delayFilter.type = 'lowpass';
    delayFilter.frequency.value = 2650;
    const delayFeedback = this.ctx.createGain();
    delayFeedback.gain.value = 0.38;
    const delayReturn = this.ctx.createGain();
    delayReturn.gain.value = 0.44;

    this.delaySend = this.ctx.createGain();
    this.delaySend.gain.value = 1.0;
    this.delaySend.connect(this.delayNode);
    this.delayNode.connect(delayFilter);
    delayFilter.connect(delayFeedback);
    delayFeedback.connect(this.delayNode);
    delayFilter.connect(delayReturn);
    delayReturn.connect(this.sidechainGain);
    choirMix.connect(this.delaySend);

    const sampleRate = this.ctx.sampleRate;
    const len = Math.floor(sampleRate * 0.8);
    const buf = this.ctx.createBuffer(1, len, sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buf;
  }

  toggleMute(): boolean {
    this.muted = !this.muted;
    this.syncGains();
    return this.muted;
  }

  toggleMusic(): boolean {
    this.musicEnabled = !this.musicEnabled;
    this.syncGains();
    return this.musicEnabled;
  }

  private syncGains(): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (this.masterGain) {
      this.masterGain.gain.setTargetAtTime(this.muted ? 0 : 0.27, now, 0.02);
    }
    if (this.musicGain) {
      this.musicGain.gain.setTargetAtTime(this.musicEnabled && !this.muted ? 0.58 : 0, now, 0.04);
    }
  }

  /**
   * Advances the 6-hour combat-reactive symphony conductor each frame.
   */
  updateMusic(
    dt: number,
    active: boolean,
    sector: number,
    _gunLevel: number,
    fever = false,
    combatIntensity = 0.35,
    hasBoss = false
  ): BeatState {
    this.justHitKick = false;
    this.justHitBar = false;

    this.kickPulse = Math.max(0, this.kickPulse - dt * 4.0);
    this.snarePulse = Math.max(0, this.snarePulse - dt * 4.8);
    this.bassEnergy = Math.max(0, this.bassEnergy - dt * 2.5);
    for (let i = 0; i < 16; i++) {
      this.spectrum[i] = Math.max(0, this.spectrum[i] - dt * 2.4);
    }

    if (!active) {
      return this.getBeatState();
    }

    if (Math.abs(this.currentFrame.bpm - this.bpm) > 0.25) {
      this.bpm = this.currentFrame.bpm;
      this.syncDelayTime();
    }

    const stepDur = 60 / this.bpm / 4;
    this.stepAccum += dt;

    // Evolving filter sweep across each section + combat intensity + BUILD tension!
    if (this.ctx && this.padFilter && this.musicEnabled && !this.muted) {
      const f = this.currentFrame;
      const sectionProg = (f.sectionBar + this.stepIndex / 16) / Math.max(1, f.sectionLen);
      let baseCut = 620 + combatIntensity * 850 + (fever ? 1200 : 0) + (hasBoss ? 320 : 0);
      if (f.section === 'BUILD') {
        baseCut += sectionProg * 2800; // soaring build-up filter sweep!
      } else if (f.section === 'BREAKDOWN') {
        baseCut = 900 + Math.sin(sectionProg * Math.PI) * 1100; // lush intimate swell
      } else if (f.section === 'DROP' || f.section === 'CLIMAX') {
        baseCut += 1100 + Math.sin(sectionProg * Math.PI * 2) * 550;
      } else {
        baseCut += (0.5 - 0.5 * Math.cos(sectionProg * Math.PI * 2)) * 750;
      }
      this.padFilter.frequency.setTargetAtTime(Math.min(5400, baseCut * f.movement.brightness), this.ctx.currentTime, 0.05);
    }

    while (this.stepAccum >= stepDur) {
      this.stepAccum -= stepDur;
      if (this.stepIndex === 0) {
        this.currentFrame = evaluateSymphonyBar(
          this.barCount,
          this.movementOffset,
          sector,
          combatIntensity,
          hasBoss,
          fever
        );
      }
      this.triggerStep(this.stepIndex, this.currentFrame, fever, stepDur);
      this.stepIndex = (this.stepIndex + 1) % 16;
      if (this.stepIndex === 0) this.barCount++;
    }

    return this.getBeatState();
  }

  getBeatState(): BeatState {
    const stepDur = 60 / Math.max(60, this.bpm) / 4;
    const barProgress = ((this.stepIndex + Math.min(0.99, this.stepAccum / stepDur)) / 16) % 1;
    return {
      kickPulse: this.kickPulse,
      snarePulse: this.snarePulse,
      bassEnergy: this.bassEnergy,
      barProgress,
      bpm: this.bpm,
      step: this.stepIndex,
      justHitKick: this.justHitKick,
      justHitBar: this.justHitBar,
      trackLabel: this.currentFrame.displayLabel,
      section: this.currentFrame.section,
      spectrum: this.spectrum,
    };
  }

  private triggerStep(step: number, f: SymphonyFrame, fever: boolean, stepDur: number): void {
    const m = f.movement;
    const L = f.layers;

    const isKick = L.kick && (m.breakbeat ? step === 0 || step === 3 || step === 10 : step % 4 === 0);
    const isClap = L.clap && (m.breakbeat ? step === 4 || step === 12 || step === 15 : step === 4 || step === 12);
    const isBuildRoll = f.section === 'BUILD' && ((f.sectionBar === 2 && step % 2 === 0) || f.sectionBar === 3);
    const isOpenHat = L.openHat && step % 4 === 2;
    const isClosedHat = L.hats && step % 2 === 1;

    const bassCode = L.bass ? f.bassRhythm[step] : 0;
    const bassFreq =
      bassCode === 1
        ? f.bassRoot
        : bassCode === 2
          ? f.bassRoot * 2
          : bassCode === 3
            ? f.bassRoot * 1.498
            : bassCode === 4
              ? f.bassRoot * 1.782
              : 0;

    if (isKick) {
      this.kickPulse = 1.0;
      this.justHitKick = true;
      if (step === 0) this.justHitBar = true;
      this.spectrum[0] = 1.0;
      this.spectrum[1] = 0.94;
      this.spectrum[2] = 0.78;
      this.spectrum[14] = 0.82;
      this.spectrum[15] = 0.98;
    } else if (step === 0 && f.section === 'BREAKDOWN') {
      // Gentle visual downbeat pulse during beatless breakdowns
      this.kickPulse = Math.max(this.kickPulse, 0.35);
      this.justHitBar = true;
    }
    if (isClap || isBuildRoll) {
      this.snarePulse = 1.0;
      this.spectrum[6] = Math.max(this.spectrum[6], 0.88);
      this.spectrum[7] = Math.max(this.spectrum[7], 0.95);
      this.spectrum[8] = Math.max(this.spectrum[8], 0.95);
      this.spectrum[9] = Math.max(this.spectrum[9], 0.88);
    }
    if (bassFreq > 0) {
      this.bassEnergy = Math.max(this.bassEnergy, 0.88);
      const bIdx = 3 + (step % 3);
      this.spectrum[bIdx] = Math.max(this.spectrum[bIdx], 0.76);
      this.spectrum[15 - bIdx] = Math.max(this.spectrum[15 - bIdx], 0.72);
    }
    if (isOpenHat || isClosedHat) {
      const hIdx = 10 + (step % 4);
      this.spectrum[hIdx] = Math.max(this.spectrum[hIdx], isOpenHat ? 0.58 : 0.35);
    }

    if (!this.ctx || !this.musicGain || !this.sidechainGain || !this.padFilter || !this.delaySend) return;
    if (!this.musicEnabled || this.muted) return;
    const now = this.ctx.currentTime;
    const barDur = stepDur * 16;

    // 1. Lush Detuned Chord Pad + Symphonic Strings + Formant Choir (once per bar on step 0)
    if (step === 0) {
      const notes = f.chord.slice(0, 4);
      for (let ni = 0; ni < notes.length; ni++) {
        const freq = notes[ni];
        // Main Pad Voice
        const oscA = this.ctx.createOscillator();
        const oscB = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        const isSaw = m.padVoice === 'supersaw' || m.padVoice === 'strings';
        oscA.type = isSaw ? 'sawtooth' : m.padVoice === 'glass' ? 'triangle' : 'sine';
        oscB.type = isSaw ? 'sawtooth' : 'triangle';
        oscA.frequency.setValueAtTime(freq, now);
        oscB.frequency.setValueAtTime(freq * 1.0048, now);
        const peak = isSaw ? 0.042 : 0.062;
        g.gain.setValueAtTime(0.001, now);
        g.gain.linearRampToValueAtTime(peak, now + 0.28);
        g.gain.setValueAtTime(peak * 0.88, now + barDur * 0.74);
        g.gain.exponentialRampToValueAtTime(0.001, now + barDur + 0.14);
        oscA.connect(g);
        oscB.connect(g);
        g.connect(this.padFilter);
        oscA.start(now);
        oscB.start(now);
        oscA.stop(now + barDur + 0.18);
        oscB.stop(now + barDur + 0.18);

        // Symphonic High Violin / Cello Swell (slow attack, octave-lifted upper voices)
        if (L.strings && ni < 3) {
          const str = this.ctx.createOscillator();
          const sg = this.ctx.createGain();
          str.type = 'sawtooth';
          str.frequency.setValueAtTime(ni === 0 ? freq * 0.5 : freq * 2, now);
          const sPeak = f.section === 'BREAKDOWN' || f.section === 'CLIMAX' ? 0.036 : 0.022;
          sg.gain.setValueAtTime(0.001, now);
          sg.gain.linearRampToValueAtTime(sPeak, now + barDur * 0.42);
          sg.gain.exponentialRampToValueAtTime(0.001, now + barDur + 0.2);
          str.connect(sg);
          sg.connect(this.padFilter);
          str.start(now);
          str.stop(now + barDur + 0.24);
        }

        // Ethereal Formant Vocal Choir Pad ("Ahh/Ooh" Lumines/Rez shimmer!)
        if (L.choir && this.choirBus && ni >= 1 && ni <= 3) {
          const ch = this.ctx.createOscillator();
          const cg = this.ctx.createGain();
          ch.type = 'sawtooth';
          ch.frequency.setValueAtTime(freq * 2, now);
          const cPeak = f.section === 'BREAKDOWN' ? 0.048 : 0.03;
          cg.gain.setValueAtTime(0.001, now);
          cg.gain.linearRampToValueAtTime(cPeak, now + barDur * 0.35);
          cg.gain.exponentialRampToValueAtTime(0.001, now + barDur + 0.22);
          ch.connect(cg);
          cg.connect(this.choirBus);
          ch.start(now);
          ch.stop(now + barDur + 0.26);
        }
      }

      // Heroic Symphonic Brass Swell on DROP / CLIMAX / Boss!
      if (L.brass && (f.sectionBar % 2 === 0)) {
        const bFreq = f.chord[0] * 0.5;
        const brA = this.ctx.createOscillator();
        const brB = this.ctx.createOscillator();
        const brFilt = this.ctx.createBiquadFilter();
        const brG = this.ctx.createGain();
        brA.type = 'sawtooth';
        brB.type = 'sawtooth';
        brA.frequency.setValueAtTime(bFreq, now);
        brB.frequency.setValueAtTime(bFreq * 1.498, now); // heroic fifth!
        brFilt.type = 'lowpass';
        brFilt.frequency.setValueAtTime(340, now);
        brFilt.frequency.exponentialRampToValueAtTime(1650, now + 0.24);
        brFilt.frequency.exponentialRampToValueAtTime(480, now + barDur * 0.85);
        brG.gain.setValueAtTime(0.001, now);
        brG.gain.linearRampToValueAtTime(0.075, now + 0.12);
        brG.gain.exponentialRampToValueAtTime(0.001, now + barDur * 0.9);
        brA.connect(brFilt);
        brB.connect(brFilt);
        brFilt.connect(brG);
        brG.connect(this.sidechainGain);
        brA.start(now);
        brB.start(now);
        brA.stop(now + barDur * 0.95);
        brB.stop(now + barDur * 0.95);
      }

      // Rising White-Noise Riser Sweep on peak bar of BUILD!
      if (f.isBuildPeak && this.noiseBuffer) {
        const src = this.ctx.createBufferSource();
        src.buffer = this.noiseBuffer;
        src.loop = true;
        const rf = this.ctx.createBiquadFilter();
        rf.type = 'bandpass';
        rf.Q.value = 2.4;
        rf.frequency.setValueAtTime(320, now);
        rf.frequency.exponentialRampToValueAtTime(5200, now + barDur);
        const rg = this.ctx.createGain();
        rg.gain.setValueAtTime(0.01, now);
        rg.gain.exponentialRampToValueAtTime(0.24, now + barDur * 0.96);
        rg.gain.exponentialRampToValueAtTime(0.001, now + barDur);
        src.connect(rf);
        rf.connect(rg);
        rg.connect(this.musicGain);
        src.start(now);
        src.stop(now + barDur + 0.02);
      }
    }

    // 2. Punchy Club Kick + Sidechain Pump
    if (isKick) {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(155, now);
      osc.frequency.exponentialRampToValueAtTime(42, now + 0.11);
      g.gain.setValueAtTime(0.68, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
      osc.connect(g);
      g.connect(this.musicGain);
      osc.start(now);
      osc.stop(now + 0.24);

      const click = this.ctx.createOscillator();
      const cg = this.ctx.createGain();
      click.type = 'triangle';
      click.frequency.setValueAtTime(920, now);
      click.frequency.exponentialRampToValueAtTime(120, now + 0.018);
      cg.gain.setValueAtTime(0.18, now);
      cg.gain.exponentialRampToValueAtTime(0.001, now + 0.02);
      click.connect(cg);
      cg.connect(this.musicGain);
      click.start(now);
      click.stop(now + 0.025);

      this.sidechainGain.gain.cancelScheduledValues(now);
      this.sidechainGain.gain.setValueAtTime(0.32, now);
      this.sidechainGain.gain.exponentialRampToValueAtTime(1.0, now + stepDur * 2.8);
    }

    // 3. Layered 3-Tap House Clap OR Accelerating Build Snare Roll
    if ((isClap || isBuildRoll) && this.noiseBuffer) {
      const taps = isBuildRoll ? [0] : [0, 0.011, 0.022];
      const rollGain = isBuildRoll ? 0.08 + (step / 16) * 0.22 : 0.22;
      for (const offset of taps) {
        const src = this.ctx.createBufferSource();
        src.buffer = this.noiseBuffer;
        const filter = this.ctx.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.setValueAtTime(isBuildRoll ? 1400 + step * 180 : 1650 + offset * 24000, now + offset);
        filter.Q.value = 1.1;
        const g = this.ctx.createGain();
        const peak = offset === 0.022 || isBuildRoll ? rollGain : 0.13;
        g.gain.setValueAtTime(peak, now + offset);
        g.gain.exponentialRampToValueAtTime(0.001, now + offset + (offset === 0.022 || isBuildRoll ? 0.12 : 0.035));
        src.connect(filter);
        filter.connect(g);
        g.connect(this.musicGain);
        if (offset === 0.022) g.connect(this.delaySend);
        src.start(now + offset);
        src.stop(now + offset + 0.14);
      }
    }

    // 4. Concert Timpani / Tom Drum Fills on transition bars (steps 12, 13, 14, 15)
    if (f.isFillBar && step >= 12 && step % 1 === 0) {
      const tom = this.ctx.createOscillator();
      const tg = this.ctx.createGain();
      const pitch = 190 - (step - 12) * 32;
      tom.type = 'sine';
      tom.frequency.setValueAtTime(pitch * 1.4, now);
      tom.frequency.exponentialRampToValueAtTime(pitch * 0.65, now + 0.14);
      tg.gain.setValueAtTime(0.24, now);
      tg.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
      tom.connect(tg);
      tg.connect(this.musicGain);
      tom.start(now);
      tom.stop(now + 0.18);
    }

    // 5. Crisp Open & Closed Hi-Hats
    if ((isOpenHat || isClosedHat) && this.noiseBuffer) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'highpass';
      filter.frequency.setValueAtTime(isOpenHat ? 7200 : 8800, now);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(isOpenHat ? 0.095 : 0.045, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + (isOpenHat ? 0.12 : 0.03));
      src.connect(filter);
      filter.connect(g);
      g.connect(this.musicGain);
      src.start(now);
      src.stop(now + (isOpenHat ? 0.14 : 0.04));
    }

    // 6. Rolling Club/Acid Synth Bassline
    if (bassFreq > 0) {
      const osc = this.ctx.createOscillator();
      const sub = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const g = this.ctx.createGain();
      osc.type = 'sawtooth';
      sub.type = 'sine';
      osc.frequency.setValueAtTime(bassFreq, now);
      sub.frequency.setValueAtTime(bassFreq * 0.5, now);
      filter.type = 'lowpass';
      filter.Q.value = fever || f.section === 'CLIMAX' ? 4.4 : 2.2;
      filter.frequency.setValueAtTime((480 + (fever ? 750 : 0) + (f.section === 'DROP' ? 450 : 0)) * m.brightness, now);
      filter.frequency.exponentialRampToValueAtTime(145, now + stepDur * 1.4);
      g.gain.setValueAtTime(0.24, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + stepDur * 1.65);
      osc.connect(filter);
      sub.connect(g);
      filter.connect(g);
      g.connect(this.sidechainGain);
      osc.start(now);
      sub.start(now);
      osc.stop(now + stepDur * 1.8);
      sub.stop(now + stepDur * 1.8);
    }

    // 7. Syncopated Lumines Electric-Piano / Rhodes Chord Stabs
    if (L.stabs && f.stabSteps.includes(step)) {
      const stabNotes = f.chord.slice(1, 4);
      for (const freq of stabNotes) {
        const osc = this.ctx.createOscillator();
        const bell = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'sine';
        bell.type = 'triangle';
        osc.frequency.setValueAtTime(freq * 2, now);
        bell.frequency.setValueAtTime(freq * 4, now);
        const bg = this.ctx.createGain();
        bg.gain.setValueAtTime(0.22, now);
        bg.gain.exponentialRampToValueAtTime(0.001, now + 0.045);
        bell.connect(bg);
        bg.connect(g);
        osc.connect(g);
        g.gain.setValueAtTime(0.044, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
        g.connect(this.sidechainGain);
        g.connect(this.delaySend);
        osc.start(now);
        bell.start(now);
        osc.stop(now + 0.24);
        bell.stop(now + 0.06);
      }
      this.spectrum[4] = Math.max(this.spectrum[4], 0.7);
      this.spectrum[11] = Math.max(this.spectrum[11], 0.7);
    }

    // 8. Crystalline Harp / Bell Counter-Melody (delicate shimmer during INTRO/VERSE/BREAKDOWN/BRIDGE)
    if (L.harp) {
      const hIdx = f.counter[step];
      if (hIdx >= 0) {
        const hFreq = f.scale[hIdx % f.scale.length];
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(hFreq, now);
        g.gain.setValueAtTime(0.001, now);
        g.gain.linearRampToValueAtTime(f.section === 'BREAKDOWN' ? 0.085 : 0.055, now + 0.008);
        g.gain.exponentialRampToValueAtTime(0.001, now + stepDur * 2.2);
        osc.connect(g);
        g.connect(this.delaySend);
        g.connect(this.sidechainGain);
        osc.start(now);
        osc.stop(now + stepDur * 2.3);
      }
    }

    // 9. Sparkling Arpeggiator
    if (L.arp && (step % 2 === 0 || f.section === 'DROP' || f.section === 'CLIMAX' || fever)) {
      const sLen = f.scale.length;
      const idx =
        m.arpMode === 'down'
          ? (sLen - 1 - ((step + this.barCount) % sLen))
          : m.arpMode === 'updown'
            ? (step % 8 < 4 ? step % 4 : 4 - (step % 4)) + (this.barCount % 4)
            : (step + this.barCount * 3) % sLen;
      const note = f.scale[Math.abs(idx) % sLen];
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = fever || f.section === 'CLIMAX' ? 'sawtooth' : 'triangle';
      osc.frequency.setValueAtTime(note * (m.arpMode === 'sparkle' && step % 4 === 0 ? 2 : 1), now);
      g.gain.setValueAtTime(fever ? 0.055 : 0.068, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + stepDur * 1.15);
      osc.connect(g);
      g.connect(this.sidechainGain);
      g.connect(this.delaySend);
      osc.start(now);
      osc.stop(now + stepDur * 1.25);
      const aIdx = 4 + ((step + this.barCount) % 8);
      this.spectrum[aIdx] = Math.max(this.spectrum[aIdx], 0.65);
    }

    // 10. Soaring Melodic Lead Hook (drenched in dotted-8th delay!)
    if (L.lead) {
      const motifIdx = f.motif[step];
      if (motifIdx >= 0) {
        const freq = f.scale[motifIdx % f.scale.length];
        const osc = this.ctx.createOscillator();
        const osc2 = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'triangle';
        osc2.type = 'sine';
        osc.frequency.setValueAtTime(freq, now);
        osc2.frequency.setValueAtTime(freq * 1.0035, now);
        g.gain.setValueAtTime(0.001, now);
        g.gain.linearRampToValueAtTime(0.092, now + 0.015);
        g.gain.exponentialRampToValueAtTime(0.001, now + stepDur * 1.9);
        osc.connect(g);
        osc2.connect(g);
        g.connect(this.sidechainGain);
        g.connect(this.delaySend);
        osc.start(now);
        osc2.start(now);
        osc.stop(now + stepDur * 2.0);
        osc2.stop(now + stepDur * 2.0);
      }
    }
  }

  playShot(gunLevel: number, overclock: boolean): void {
    if (this.muted || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    if (now - this.lastShotTime < 0.045) return;
    this.lastShotTime = now;

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    const baseFreq = 260 + Math.min(gunLevel, 25) * 14 + (overclock ? 90 : 0) + (Math.random() - 0.5) * 24;

    osc.type = gunLevel >= 12 ? 'sawtooth' : 'triangle';
    osc.frequency.setValueAtTime(baseFreq * 1.6, now);
    osc.frequency.exponentialRampToValueAtTime(baseFreq * 0.35, now + 0.065);

    gain.gain.setValueAtTime(0.095, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.07);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.075);
  }

  playEnemyKill(heavy: boolean): void {
    if (this.muted || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    if (!heavy && now - this.lastHitTime < 0.036) return;
    this.lastHitTime = now;

    // Delay-drenched harmonic chime locked to the active 6-hour symphony movement's scale!
    const scale = this.currentFrame.scale;
    const note = scale[(this.stepIndex + Math.floor(Math.random() * 3)) % scale.length];
    const pluck = this.ctx.createOscillator();
    const pluckGain = this.ctx.createGain();
    pluck.type = heavy ? 'sawtooth' : 'sine';
    pluck.frequency.setValueAtTime(heavy ? note * 0.5 : note, now);
    pluck.frequency.exponentialRampToValueAtTime(heavy ? note * 0.25 : note * 1.015, now + (heavy ? 0.32 : 0.16));
    pluckGain.gain.setValueAtTime(heavy ? 0.22 : 0.13, now);
    pluckGain.gain.exponentialRampToValueAtTime(0.001, now + (heavy ? 0.34 : 0.18));
    pluck.connect(pluckGain);
    pluckGain.connect(this.masterGain);
    if (this.delaySend && this.musicEnabled) {
      pluckGain.connect(this.delaySend);
    }
    pluck.start(now);
    pluck.stop(now + (heavy ? 0.36 : 0.2));

    const idx = Math.floor(Math.random() * 12) + 2;
    this.spectrum[idx] = Math.min(1, this.spectrum[idx] + (heavy ? 0.65 : 0.28));

    if (heavy) {
      this.playSubDrop(now, 96, 22, 0.42, 0.45);
      this.playNoiseBurst(now, 900, 0.28, 0.22);
    }
  }

  private playSubDrop(now: number, startHz: number, endHz: number, dur: number, peak: number): void {
    if (!this.ctx || !this.masterGain) return;
    const sub = this.ctx.createOscillator();
    const subGain = this.ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(startHz, now);
    sub.frequency.exponentialRampToValueAtTime(endHz, now + dur);
    subGain.gain.setValueAtTime(peak, now);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    sub.connect(subGain);
    subGain.connect(this.masterGain);
    sub.start(now);
    sub.stop(now + dur + 0.02);
  }

  private playNoiseBurst(now: number, filterHz: number, dur: number, peak: number): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(filterHz, now);
    filter.frequency.exponentialRampToValueAtTime(140, now + dur);
    filter.Q.value = 1.2;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(peak, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start(now);
    src.stop(now + dur + 0.02);
  }

  playGraze(): void {
    if (this.muted || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    if (now - this.lastGrazeTime < 0.14) return;
    this.lastGrazeTime = now;

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1280, now);
    osc.frequency.exponentialRampToValueAtTime(2420, now + 0.08);
    gain.gain.setValueAtTime(0.12, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.095);
  }

  playGeomPickup(): void {
    if (this.muted || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    if (now - this.lastGeomTime < 0.03) return;
    if (now - this.lastGeomTime > 0.65) {
      this.geomComboStep = 0;
    } else {
      this.geomComboStep = Math.min(this.geomComboStep + 1, 12);
    }
    this.lastGeomTime = now;

    const scale = [587.33, 698.46, 783.99, 880.0, 1046.5, 1174.66, 1396.91, 1567.98, 1760.0, 2093.0, 2349.32, 2793.83, 3135.96];
    const freq = scale[this.geomComboStep];

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.exponentialRampToValueAtTime(freq * 1.12, now + 0.06);

    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.075);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.08);
  }

  playLevelUp(): void {
    if (this.muted || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const notes = [440, 523.25, 587.33, 880, 1174.66];
    notes.forEach((freq, idx) => {
      if (!this.ctx || !this.masterGain) return;
      const t = now + idx * 0.05;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.18, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.25);
    });
  }

  playPowerup(): void {
    if (this.muted || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(360, now);
    osc.frequency.exponentialRampToValueAtTime(1180, now + 0.22);
    gain.gain.setValueAtTime(0.22, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.26);
  }

  playDash(): void {
    if (this.muted || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(560, now);
    osc.frequency.exponentialRampToValueAtTime(110, now + 0.14);
    gain.gain.setValueAtTime(0.17, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.16);
  }

  playSmartBomb(): void {
    if (this.muted || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    this.playSubDrop(now, 145, 20, 0.78, 0.65);
    this.playNoiseBurst(now, 1400, 0.55, 0.38);

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(220, now);
    osc.frequency.exponentialRampToValueAtTime(26, now + 0.72);
    gain.gain.setValueAtTime(0.36, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.76);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.78);
  }

  playPlayerDamage(fatal: boolean): void {
    if (this.muted || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    this.playSubDrop(now, fatal ? 120 : 100, 22, fatal ? 0.65 : 0.3, 0.5);
    this.playNoiseBurst(now, 650, fatal ? 0.45 : 0.2, 0.28);
  }

  playFeverStart(): void {
    if (this.muted || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const chord = [293.66, 440.0, 587.33, 880.0, 1174.66];
    chord.forEach((freq, i) => {
      if (!this.ctx || !this.masterGain) return;
      const t = now + i * 0.045;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = i % 2 === 0 ? 'sawtooth' : 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      osc.frequency.exponentialRampToValueAtTime(freq * 1.06, t + 0.36);
      gain.gain.setValueAtTime(0.11, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.38);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.4);
    });
    this.playSubDrop(now, 140, 34, 0.45, 0.36);
  }

  playPhaseSlash(): void {
    if (this.muted || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(1650, now);
    osc.frequency.exponentialRampToValueAtTime(240, now + 0.11);
    gain.gain.setValueAtTime(0.16, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.13);
  }

  playVolatileDetonate(): void {
    if (this.muted || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    this.playSubDrop(now, 130, 24, 0.55, 0.52);
    this.playNoiseBurst(now, 1400, 0.42, 0.32);
    for (let i = 0; i < this.spectrum.length; i++) {
      this.spectrum[i] = Math.min(1, this.spectrum[i] + 0.75);
    }
  }
}
