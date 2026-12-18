/**
 * Lumines-Inspired Procedural Web Audio Synthesizer & Multi-Skin Sequencer for RERUN
 * Features:
 * - 4 distinct skin-specific electronic tracks (Progressive House, Electro-Trance, Liquid House, Breakbeat)
 * - Master DynamicsCompressor glue bus + real sidechain pumping on every kick drum
 * - Tempo-synced dotted-8th feedback echo delay bus with warm low-pass damping
 * - Lush detuned chord pads (7th/9th jazz-house progressions), syncopated Rhodes/glass stabs,
 *   3-tap layered club claps, open/closed hi-hats, octave basslines, sparkling arps & lead hooks
 * - Enemy kills & pickups trigger delay-drenched chimes locked to the active track's scale!
 */

import { getArcadeMode, type ArcadeModeDef, type ArcadeModeId } from './modes';

export interface BeatState {
  kickPulse: number; // 0..1 sharp decay on kick drum
  snarePulse: number; // 0..1 sharp decay on snare/clap
  bassEnergy: number; // 0..1 pulsing bass envelope
  barProgress: number; // 0..1 smooth sweep across the 16-step bar (for Lumines timeline scanner!)
  bpm: number;
  step: number; // 0..15
  justHitKick: boolean;
  justHitBar: boolean;
  spectrum: Float32Array; // 16 visual equalizer bars (0..1)
}

export class SoundEngine {
  private ctx: AudioContext | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private masterGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private sidechainGain: GainNode | null = null;
  private padFilter: BiquadFilterNode | null = null;
  private delayNode: DelayNode | null = null;
  private delaySend: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  private mode: ArcadeModeDef = getArcadeMode('endless');

  muted = false;
  musicEnabled = true;

  private lastShotTime = 0;
  private lastGeomTime = 0;
  private lastHitTime = 0;
  private lastGrazeTime = 0;
  private geomComboStep = 0;

  // Sequencer state
  private stepAccum = 0;
  private stepIndex = 0;
  private barCount = 0;
  private bpm = 128;
  private kickPulse = 0;
  private snarePulse = 0;
  private bassEnergy = 0;
  private justHitKick = false;
  private justHitBar = false;
  private spectrum = new Float32Array(16);

  setMode(modeId: ArcadeModeId): void {
    this.mode = getArcadeMode(modeId);
    this.bpm = this.mode.bpm;
    this.stepIndex = 0;
    this.barCount = 0;
    this.stepAccum = 0;
    this.syncDelayTime();
  }

  private syncDelayTime(): void {
    if (!this.ctx || !this.delayNode) return;
    // Dotted-8th note delay (classic Lumines / trance shimmer!)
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

    // Master mastering compressor (glues lush pads, drums, and SFX smoothly with zero clipping)
    this.compressor = this.ctx.createDynamicsCompressor();
    this.compressor.threshold.value = -14;
    this.compressor.knee.value = 18;
    this.compressor.ratio.value = 4;
    this.compressor.attack.value = 0.005;
    this.compressor.release.value = 0.16;
    this.compressor.connect(this.ctx.destination);

    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = this.muted ? 0 : 0.28;
    this.masterGain.connect(this.compressor);

    this.musicGain = this.ctx.createGain();
    this.musicGain.gain.value = this.musicEnabled && !this.muted ? 0.56 : 0;
    this.musicGain.connect(this.compressor);

    // Sidechain ducking bus (pumps pads, bass, stabs, and delay around every kick!)
    this.sidechainGain = this.ctx.createGain();
    this.sidechainGain.gain.value = 1.0;
    this.sidechainGain.connect(this.musicGain);

    // Warm evolving low-pass filter for lush pads
    this.padFilter = this.ctx.createBiquadFilter();
    this.padFilter.type = 'lowpass';
    this.padFilter.frequency.value = 1100;
    this.padFilter.Q.value = 1.4;
    this.padFilter.connect(this.sidechainGain);

    // Tempo-synced dotted-8th stereo-style echo delay bus
    this.delayNode = this.ctx.createDelay(1.5);
    this.delayNode.delayTime.value = (60 / this.bpm) * 0.75;
    const delayFilter = this.ctx.createBiquadFilter();
    delayFilter.type = 'lowpass';
    delayFilter.frequency.value = 2600;
    const delayFeedback = this.ctx.createGain();
    delayFeedback.gain.value = 0.36;
    const delayReturn = this.ctx.createGain();
    delayReturn.gain.value = 0.42;

    this.delaySend = this.ctx.createGain();
    this.delaySend.gain.value = 1.0;
    this.delaySend.connect(this.delayNode);
    this.delayNode.connect(delayFilter);
    delayFilter.connect(delayFeedback);
    delayFeedback.connect(this.delayNode);
    delayFilter.connect(delayReturn);
    delayReturn.connect(this.sidechainGain);

    const sampleRate = this.ctx.sampleRate;
    const len = Math.floor(sampleRate * 0.6);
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
      this.masterGain.gain.setTargetAtTime(this.muted ? 0 : 0.28, now, 0.02);
    }
    if (this.musicGain) {
      this.musicGain.gain.setTargetAtTime(this.musicEnabled && !this.muted ? 0.56 : 0, now, 0.04);
    }
  }

  /**
   * Advances the Lumines-style procedural beat sequencer each frame.
   * Visual beat clock runs smoothly even when muted so enemies & timeline stay locked!
   */
  updateMusic(dt: number, active: boolean, sector: number, gunLevel: number, fever = false): BeatState {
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

    const targetBpm = Math.min(this.mode.maxBpm, this.mode.bpm + (sector - 1) * 1.4 + (fever ? 4 : 0));
    if (Math.abs(targetBpm - this.bpm) > 0.25) {
      this.bpm = targetBpm;
      this.syncDelayTime();
    }

    const stepDur = 60 / this.bpm / 4;
    this.stepAccum += dt;

    // Slowly breathe pad filter cutoff over an 8-bar phrase (brighter in high sectors / FEVER!)
    if (this.ctx && this.padFilter && this.musicEnabled && !this.muted) {
      const phrasePhase = ((this.barCount % 8) + this.stepIndex / 16) / 8;
      const sweep = 0.5 - 0.5 * Math.cos(phrasePhase * Math.PI * 2);
      const baseCut = 680 + Math.min(1100, sector * 120) + (fever ? 1200 : 0);
      this.padFilter.frequency.setTargetAtTime(baseCut + sweep * 1450, this.ctx.currentTime, 0.05);
    }

    while (this.stepAccum >= stepDur) {
      this.stepAccum -= stepDur;
      this.triggerStep(this.stepIndex, sector, gunLevel, fever, stepDur);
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
      spectrum: this.spectrum,
    };
  }

  private triggerStep(step: number, sector: number, gunLevel: number, fever: boolean, stepDur: number): void {
    const m = this.mode;
    const barIdx = this.barCount % m.chords.length;
    const chord = m.chords[barIdx];
    const root = m.bassRoots[barIdx];

    const isKick = m.breakbeat ? step === 0 || step === 3 || step === 10 : step % 4 === 0;
    const isClap = m.breakbeat ? step === 4 || step === 12 || step === 15 : step === 4 || step === 12;
    const isOpenHat = step % 4 === 2;
    const isClosedHat = step % 2 === 1;
    const bassCode = m.bassRhythm[step];
    const bassFreq = bassCode === 1 ? root : bassCode === 2 ? root * 2 : bassCode === 3 ? root * 1.498 : 0;

    if (isKick) {
      this.kickPulse = 1.0;
      this.justHitKick = true;
      if (step === 0) this.justHitBar = true;
      this.spectrum[0] = 1.0;
      this.spectrum[1] = 0.94;
      this.spectrum[2] = 0.78;
      this.spectrum[14] = 0.82;
      this.spectrum[15] = 0.98;
    }
    if (isClap) {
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

    // 1. Lush Detuned Warm Chord Pad (triggered once per bar on step 0)
    if (step === 0) {
      const barDur = stepDur * 16;
      const notes = chord.slice(0, 4);
      for (const freq of notes) {
        const oscA = this.ctx.createOscillator();
        const oscB = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        if (m.padVoice === 'supersaw') {
          oscA.type = 'sawtooth';
          oscB.type = 'sawtooth';
        } else if (m.padVoice === 'glass') {
          oscA.type = 'triangle';
          oscB.type = 'sine';
        } else {
          oscA.type = 'sine';
          oscB.type = 'triangle';
        }
        oscA.frequency.setValueAtTime(freq, now);
        oscB.frequency.setValueAtTime(freq * 1.0045, now); // silky chorus detune!
        const peak = m.padVoice === 'supersaw' ? 0.048 : 0.068;
        g.gain.setValueAtTime(0.001, now);
        g.gain.linearRampToValueAtTime(peak, now + 0.22);
        g.gain.setValueAtTime(peak * 0.9, now + barDur * 0.72);
        g.gain.exponentialRampToValueAtTime(0.001, now + barDur + 0.12);
        oscA.connect(g);
        oscB.connect(g);
        g.connect(this.padFilter);
        oscA.start(now);
        oscB.start(now);
        oscA.stop(now + barDur + 0.16);
        oscB.stop(now + barDur + 0.16);
      }
    }

    // 2. Punchy Club Kick + Sidechain Pump!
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

      // Subtle punch click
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

      // Classic Lumines / club sidechain pump on pads, bass & echo
      this.sidechainGain.gain.cancelScheduledValues(now);
      this.sidechainGain.gain.setValueAtTime(0.32, now);
      this.sidechainGain.gain.exponentialRampToValueAtTime(1.0, now + stepDur * 2.8);
    }

    // 3. Layered 3-Tap House Clap (beats 2 & 4)
    if (isClap && this.noiseBuffer) {
      for (const offset of [0, 0.011, 0.022]) {
        const src = this.ctx.createBufferSource();
        src.buffer = this.noiseBuffer;
        const filter = this.ctx.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.setValueAtTime(1650 + offset * 24000, now + offset);
        filter.Q.value = 1.1;
        const g = this.ctx.createGain();
        const peak = offset === 0.022 ? 0.22 : 0.13;
        g.gain.setValueAtTime(peak, now + offset);
        g.gain.exponentialRampToValueAtTime(0.001, now + offset + (offset === 0.022 ? 0.14 : 0.035));
        src.connect(filter);
        filter.connect(g);
        g.connect(this.musicGain);
        if (offset === 0.022) g.connect(this.delaySend);
        src.start(now + offset);
        src.stop(now + offset + 0.16);
      }
    }

    // 4. Crisp Open & Closed Hi-Hats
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

    // 5. Rolling Club/Acid Synth Bassline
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
      filter.Q.value = fever ? 4.2 : 2.2;
      filter.frequency.setValueAtTime(520 + Math.min(1100, sector * 110) + (fever ? 700 : 0), now);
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

    // 6. Syncopated Lumines Electric-Piano / Rhodes Chord Stabs (with dotted-8th delay!)
    if (m.stabSteps.includes(step)) {
      const stabNotes = chord.slice(1, 4);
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
        g.gain.setValueAtTime(0.045, now);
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

    // 7. Sparkling Arpeggio (layers in from Sector 2+ or Gun Lv.3+ or FEVER)
    if ((sector >= 2 || gunLevel >= 3 || fever) && (step % 2 === 0 || sector >= 4 || fever)) {
      const note = m.scale[(step + this.barCount * 3) % m.scale.length];
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = fever ? 'sawtooth' : 'triangle';
      osc.frequency.setValueAtTime(note * (fever && step % 4 === 0 ? 2 : 1), now);
      g.gain.setValueAtTime(fever ? 0.065 : 0.075, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + stepDur * 1.15);
      osc.connect(g);
      g.connect(this.sidechainGain);
      g.connect(this.delaySend);
      osc.start(now);
      osc.stop(now + stepDur * 1.25);
      const aIdx = 4 + ((step + this.barCount) % 8);
      this.spectrum[aIdx] = Math.max(this.spectrum[aIdx], 0.65);
    }

    // 8. Soaring Melodic Lead Hook (enters on Sector 2+ or FEVER, alternating 2-bar phrases!)
    if ((sector >= 2 || fever) && this.barCount % 4 >= 2) {
      const motifIdx = m.leadMotif[step];
      if (motifIdx >= 0) {
        const freq = m.scale[motifIdx % m.scale.length];
        const osc = this.ctx.createOscillator();
        const osc2 = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'triangle';
        osc2.type = 'sine';
        osc.frequency.setValueAtTime(freq, now);
        osc2.frequency.setValueAtTime(freq * 1.003, now);
        g.gain.setValueAtTime(0.001, now);
        g.gain.linearRampToValueAtTime(0.095, now + 0.015);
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

    gain.gain.setValueAtTime(0.1, now);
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

    // Delay-drenched harmonic synth chime locked to the active Lumines track's scale!
    const scale = this.mode.scale;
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
