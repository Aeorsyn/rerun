/**
 * Procedural Web Audio Synthesizer & Beat-Synced Synthwave Sequencer for RERUN
 * Inspired by PSP classics (Everyday Shooter / Lumines / Rez) + Geometry Wars:
 * - Real-time 16-step procedural electro/synthwave soundtrack (124 -> 148 BPM)
 * - Exposes live kickPulse, snarePulse, bassEnergy, and 16-band visualizer spectrum
 * - Enemy kills trigger scale-quantized harmonic synth chimes!
 */

export interface BeatState {
  kickPulse: number; // 0..1 sharp decay on kick drum
  snarePulse: number; // 0..1 sharp decay on snare/clap
  bassEnergy: number; // 0..1 pulsing bass envelope
  bpm: number;
  step: number; // 0..15
  justHitKick: boolean;
  justHitBar: boolean;
  spectrum: Float32Array; // 16 visual equalizer bars (0..1)
}

// D minor pentatonic / cyber-synthwave frequencies
const BASS_PATTERN_A = [73.42, 73.42, 0, 73.42, 87.31, 0, 98.0, 0, 73.42, 73.42, 0, 110.0, 98.0, 0, 87.31, 65.41];
const BASS_PATTERN_B = [58.27, 58.27, 0, 58.27, 65.41, 0, 73.42, 0, 87.31, 87.31, 0, 98.0, 87.31, 0, 73.42, 65.41];
const ARP_NOTES = [293.66, 349.23, 440.0, 523.25, 587.33, 698.46, 880.0, 1046.5];
const KILL_HARMONIC_SCALE = [293.66, 349.23, 392.0, 440.0, 523.25, 587.33, 698.46, 783.99, 880.0];

export class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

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
  private bpm = 124;
  private kickPulse = 0;
  private snarePulse = 0;
  private bassEnergy = 0;
  private justHitKick = false;
  private justHitBar = false;
  private spectrum = new Float32Array(16);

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

    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = this.muted ? 0 : 0.3;
    this.masterGain.connect(this.ctx.destination);

    this.musicGain = this.ctx.createGain();
    this.musicGain.gain.value = this.musicEnabled && !this.muted ? 0.36 : 0;
    this.musicGain.connect(this.ctx.destination);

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
      this.masterGain.gain.setTargetAtTime(this.muted ? 0 : 0.3, now, 0.02);
    }
    if (this.musicGain) {
      this.musicGain.gain.setTargetAtTime(this.musicEnabled && !this.muted ? 0.36 : 0, now, 0.03);
    }
  }

  /**
   * Advances the procedural beat sequencer each frame.
   * Even when muted, the visual beat clock runs cleanly so enemies & background stay synced!
   */
  updateMusic(dt: number, active: boolean, sector: number, gunLevel: number): BeatState {
    this.justHitKick = false;
    this.justHitBar = false;

    // Smoothly decay visual beat envelopes & spectrum bars
    this.kickPulse = Math.max(0, this.kickPulse - dt * 4.2);
    this.snarePulse = Math.max(0, this.snarePulse - dt * 5.0);
    this.bassEnergy = Math.max(0, this.bassEnergy - dt * 2.8);
    for (let i = 0; i < 16; i++) {
      this.spectrum[i] = Math.max(0, this.spectrum[i] - dt * 2.6);
    }

    if (!active) {
      return this.getBeatState();
    }

    // BPM escalates smoothly from 124 -> 148 as Sector climbs
    this.bpm = Math.min(148, 124 + (sector - 1) * 2.0);
    const stepDur = 60 / this.bpm / 4; // 16th-note duration
    this.stepAccum += dt;

    while (this.stepAccum >= stepDur) {
      this.stepAccum -= stepDur;
      this.triggerStep(this.stepIndex, sector, gunLevel);
      this.stepIndex = (this.stepIndex + 1) % 16;
      if (this.stepIndex === 0) this.barCount++;
    }

    return this.getBeatState();
  }

  getBeatState(): BeatState {
    return {
      kickPulse: this.kickPulse,
      snarePulse: this.snarePulse,
      bassEnergy: this.bassEnergy,
      bpm: this.bpm,
      step: this.stepIndex,
      justHitKick: this.justHitKick,
      justHitBar: this.justHitBar,
      spectrum: this.spectrum,
    };
  }

  private triggerStep(step: number, sector: number, gunLevel: number): void {
    const isKick = step % 4 === 0;
    const isSnare = step === 4 || step === 12;
    const isHat = step % 2 === 1;
    const pattern = this.barCount % 4 < 2 ? BASS_PATTERN_A : BASS_PATTERN_B;
    const bassFreq = pattern[step];

    if (isKick) {
      this.kickPulse = 1.0;
      this.justHitKick = true;
      if (step === 0) this.justHitBar = true;
      this.spectrum[0] = 1.0;
      this.spectrum[1] = 0.92;
      this.spectrum[2] = 0.78;
      this.spectrum[14] = 0.82;
      this.spectrum[15] = 0.96;
    }
    if (isSnare) {
      this.snarePulse = 1.0;
      this.spectrum[6] = Math.max(this.spectrum[6], 0.88);
      this.spectrum[7] = Math.max(this.spectrum[7], 0.95);
      this.spectrum[8] = Math.max(this.spectrum[8], 0.95);
      this.spectrum[9] = Math.max(this.spectrum[9], 0.88);
    }
    if (bassFreq > 0) {
      this.bassEnergy = Math.max(this.bassEnergy, 0.85);
      const bIdx = 3 + (step % 3);
      this.spectrum[bIdx] = Math.max(this.spectrum[bIdx], 0.76);
      this.spectrum[15 - bIdx] = Math.max(this.spectrum[15 - bIdx], 0.72);
    }
    if (isHat) {
      const hIdx = 10 + (step % 4);
      this.spectrum[hIdx] = Math.max(this.spectrum[hIdx], 0.45);
    }

    if (!this.ctx || !this.musicGain || !this.musicEnabled || this.muted) return;
    const now = this.ctx.currentTime;

    // 1. Punchy 4-on-the-floor Synthwave Kick
    if (isKick) {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(148, now);
      osc.frequency.exponentialRampToValueAtTime(38, now + 0.13);
      g.gain.setValueAtTime(0.68, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
      osc.connect(g);
      g.connect(this.musicGain);
      osc.start(now);
      osc.stop(now + 0.17);
    }

    // 2. Crisp Cyber Snare / Clap (beats 2 & 4)
    if (isSnare && this.noiseBuffer) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(1900, now);
      filter.Q.value = 1.1;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.28, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
      src.connect(filter);
      filter.connect(g);
      g.connect(this.musicGain);
      src.start(now);
      src.stop(now + 0.12);
    }

    // 3. Offbeat Hi-Hat
    if (isHat && this.noiseBuffer) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'highpass';
      filter.frequency.setValueAtTime(6800, now);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.09, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.04);
      src.connect(filter);
      filter.connect(g);
      g.connect(this.musicGain);
      src.start(now);
      src.stop(now + 0.045);
    }

    // 4. Driving Cyber-Synth Bassline
    if (bassFreq > 0) {
      const osc = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const g = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(bassFreq, now);
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(420 + Math.min(900, sector * 85), now);
      filter.frequency.exponentialRampToValueAtTime(160, now + 0.14);
      g.gain.setValueAtTime(0.26, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
      osc.connect(filter);
      filter.connect(g);
      g.connect(this.musicGain);
      osc.start(now);
      osc.stop(now + 0.17);
    }

    // 5. Shimmering Cyber Arpeggio (layers in from Sector 2+ or Gun Lv.3+)
    if ((sector >= 2 || gunLevel >= 3) && (step % 2 === 0 || sector >= 5)) {
      const note = ARP_NOTES[(step + this.barCount * 3) % ARP_NOTES.length];
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(note, now);
      g.gain.setValueAtTime(0.11, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
      osc.connect(g);
      g.connect(this.musicGain);
      osc.start(now);
      osc.stop(now + 0.12);
      const aIdx = 4 + ((step + this.barCount) % 8);
      this.spectrum[aIdx] = Math.max(this.spectrum[aIdx], 0.65);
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

    gain.gain.setValueAtTime(0.12, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.07);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.075);
  }

  playEnemyKill(heavy: boolean): void {
    if (this.muted || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    if (!heavy && now - this.lastHitTime < 0.032) return;
    this.lastHitTime = now;

    // Scale-quantized harmonic synth pluck (Everyday Shooter / Rez musical kill feel!)
    const note = KILL_HARMONIC_SCALE[(this.stepIndex + Math.floor(Math.random() * 3)) % KILL_HARMONIC_SCALE.length];
    const pluck = this.ctx.createOscillator();
    const pluckGain = this.ctx.createGain();
    pluck.type = heavy ? 'sawtooth' : 'triangle';
    pluck.frequency.setValueAtTime(heavy ? note * 0.5 : note, now);
    pluck.frequency.exponentialRampToValueAtTime(heavy ? note * 0.25 : note * 1.03, now + (heavy ? 0.28 : 0.12));
    pluckGain.gain.setValueAtTime(heavy ? 0.24 : 0.13, now);
    pluckGain.gain.exponentialRampToValueAtTime(0.001, now + (heavy ? 0.3 : 0.14));
    pluck.connect(pluckGain);
    pluckGain.connect(this.masterGain);
    pluck.start(now);
    pluck.stop(now + (heavy ? 0.32 : 0.15));

    // Boost spectrum bar on musical kill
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
