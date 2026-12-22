/**
 * 100% procedural Web Audio API sound effects + cheerful looping background music
 * (zero external audio files). Supports independent Music and SFX toggles.
 */

const MUSIC_PREF_KEY = 'life_runner_music_enabled_v1';

// Cheerful 16-bar cozy adventure melody (C major / A minor / F major / G major pentatonic feel)
// Frequencies in Hz (0 = rest)
const MELODY_NOTES: number[] = [
  523.25, 0, 659.25, 783.99, 659.25, 0, 587.33, 523.25,
  440.0, 0, 523.25, 659.25, 587.33, 0, 0, 0,
  349.23, 0, 440.0, 523.25, 659.25, 0, 587.33, 523.25,
  587.33, 0, 659.25, 783.99, 880.0, 0, 783.99, 0,
  1046.5, 0, 880.0, 783.99, 659.25, 0, 523.25, 659.25,
  587.33, 0, 523.25, 440.0, 523.25, 0, 0, 0,
  659.25, 0, 783.99, 880.0, 783.99, 0, 659.25, 587.33,
  523.25, 0, 587.33, 659.25, 523.25, 0, 0, 0,
];

// Soft warm bouncy bass line (one note every 4 eighth-note steps)
const BASS_NOTES: number[] = [
  130.81, 196.0, 110.0, 164.81,
  174.61, 130.81, 196.0, 146.83,
  130.81, 196.0, 110.0, 164.81,
  174.61, 196.0, 130.81, 196.0,
];

// Soft accompaniment chord stabs (every 4 steps)
const CHORD_VOICINGS: number[][] = [
  [261.63, 329.63, 392.0], // C
  [261.63, 329.63, 392.0], // C
  [220.0, 261.63, 329.63], // Am
  [220.0, 261.63, 329.63], // Am
  [174.61, 220.0, 261.63], // F
  [174.61, 220.0, 261.63], // F
  [196.0, 246.94, 293.66], // G
  [196.0, 246.94, 293.66], // G
  [261.63, 329.63, 392.0], // C
  [261.63, 329.63, 392.0], // C
  [220.0, 261.63, 329.63], // Am
  [220.0, 261.63, 329.63], // Am
  [174.61, 220.0, 261.63], // F
  [196.0, 246.94, 293.66], // G
  [261.63, 329.63, 392.0], // C
  [261.63, 329.63, 392.0], // C
];

function loadMusicPref(): boolean {
  try {
    const val = window.localStorage.getItem(MUSIC_PREF_KEY);
    return val === null ? true : val === '1';
  } catch {
    return true;
  }
}

export class SoundEffects {
  private ctx: AudioContext | null = null;
  private musicMasterGain: GainNode | null = null;
  private rainGain: GainNode | null = null;
  private rainSource: AudioBufferSourceNode | null = null;
  private targetRainLevel = 0;
  private sfxMuted = false;
  private musicEnabled = loadMusicPref();
  private musicRunning = false;
  private musicStep = 0;
  private musicTimerId: number | null = null;
  private isPausedByTab = false;
  private boundVisibilityChange: () => void;
  private boundFirstGesture: () => void;

  constructor() {
    this.boundVisibilityChange = () => {
      this.isPausedByTab = document.hidden;
      if (this.isPausedByTab) {
        this.stopMusicLoop();
      } else if (this.musicEnabled && this.ctx && this.ctx.state === 'running') {
        this.startMusicLoop();
      }
    };
    this.boundFirstGesture = () => {
      if (this.musicEnabled) {
        this.unlock(true);
      }
      if (this.ctx && this.ctx.state === 'running') {
        this.removeFirstGestureListeners();
      }
    };

    document.addEventListener('visibilitychange', this.boundVisibilityChange);
    window.addEventListener('pointerdown', this.boundFirstGesture, { passive: true });
    window.addEventListener('touchstart', this.boundFirstGesture, { passive: true });
    window.addEventListener('keydown', this.boundFirstGesture, { passive: true });

    // Try starting background music immediately on first load (works right away when browser allows autoplay,
    // and seamlessly activates on the very first touch/click if the browser initially suspends AudioContext)
    if (this.musicEnabled) {
      this.unlock(true);
    }
  }

  private removeFirstGestureListeners(): void {
    window.removeEventListener('pointerdown', this.boundFirstGesture);
    window.removeEventListener('touchstart', this.boundFirstGesture);
    window.removeEventListener('keydown', this.boundFirstGesture);
  }

  public setMuted(muted: boolean): void {
    this.sfxMuted = muted;
    this.updateRainAudioGain();
  }

  public isMuted(): boolean {
    return this.sfxMuted;
  }

  public setRainLevel(level: number): void {
    this.targetRainLevel = Math.max(0, Math.min(1, level));
    if (this.targetRainLevel > 0.02 && this.ctx && this.ctx.state === 'running') {
      this.ensureRainNode();
    }
    this.updateRainAudioGain();
  }

  private ensureRainNode(): void {
    if (this.rainSource || !this.ctx) return;
    const sampleRate = this.ctx.sampleRate;
    const bufferLength = sampleRate * 2;
    const buffer = this.ctx.createBuffer(1, bufferLength, sampleRate);
    const data = buffer.getChannelData(0);
    let lastOut = 0;
    for (let i = 0; i < bufferLength; i++) {
      const white = Math.random() * 2 - 1;
      // Soft pink-ish filtered noise for gentle cozy rain patter
      data[i] = (lastOut + 0.06 * white) / 1.06;
      lastOut = data[i];
      data[i] *= 2.4;
    }

    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 1150;
    filter.Q.value = 0.65;

    const gain = this.ctx.createGain();
    gain.gain.value = 0.0001;

    source.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);
    source.start();

    this.rainSource = source;
    this.rainGain = gain;
  }

  private updateRainAudioGain(): void {
    if (!this.ctx || !this.rainGain) return;
    const target = this.sfxMuted || this.isPausedByTab ? 0 : this.targetRainLevel * 0.115;
    this.rainGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.28);
  }

  public playThunder(): void {
    if (this.sfxMuted || this.isPausedByTab) return;
    this.unlock(false);
    if (!this.ctx || this.ctx.state !== 'running') return;

    const now = this.ctx.currentTime;
    const duration = 1.65;
    const sampleRate = this.ctx.sampleRate;
    const length = Math.floor(sampleRate * duration);
    const buffer = this.ctx.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);

    // Deep rolling thunder noise with subtle double-rumble modulation
    let last = 0;
    for (let i = 0; i < length; i++) {
      const t = i / length;
      const white = Math.random() * 2 - 1;
      last = (last + 0.04 * white) / 1.04;
      const rumbleMod = 0.72 + 0.28 * Math.sin(t * 22);
      const env = Math.pow(1 - t, 1.85);
      data[i] = last * 3.8 * rumbleMod * env;
    }

    const src = this.ctx.createBufferSource();
    src.buffer = buffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(240, now);
    filter.frequency.exponentialRampToValueAtTime(72, now + duration);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.28, now + 0.06);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);
    src.start(now);
    src.stop(now + duration + 0.05);
  }

  public isMusicEnabled(): boolean {
    return this.musicEnabled;
  }

  public setMusicEnabled(enabled: boolean): void {
    this.musicEnabled = enabled;
    try {
      window.localStorage.setItem(MUSIC_PREF_KEY, enabled ? '1' : '0');
    } catch {
      // ignore storage errors
    }

    if (enabled) {
      this.unlock(true);
      this.startMusicLoop();
    } else {
      this.stopMusicLoop();
    }
  }

  public unlock(startMusicIfEnabled = true): void {
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
        this.musicMasterGain = this.ctx.createGain();
        this.musicMasterGain.gain.value = 0.24;
        this.musicMasterGain.connect(this.ctx.destination);
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume().then(() => {
        if (startMusicIfEnabled && this.musicEnabled && !this.isPausedByTab) {
          this.startMusicLoop();
        }
      });
    } else if (startMusicIfEnabled && this.musicEnabled && !this.isPausedByTab) {
      this.startMusicLoop();
    }
  }

  private startMusicLoop(): void {
    if (this.musicRunning || !this.musicEnabled || !this.ctx || !this.musicMasterGain) return;
    if (this.isPausedByTab) return;

    this.musicRunning = true;
    const stepMs = 195; // ~153 BPM eighth-notes -> bouncy joyful runner feel

    const playStep = () => {
      if (!this.musicRunning || !this.musicEnabled || !this.ctx || !this.musicMasterGain) return;
      if (this.ctx.state !== 'running') return;

      const now = this.ctx.currentTime + 0.015;
      const step = this.musicStep % MELODY_NOTES.length;
      const melFreq = MELODY_NOTES[step];

      // 1. Warm kalimba / marimba melody voice
      if (melFreq > 0) {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(melFreq, now);

        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.linearRampToValueAtTime(0.24, now + 0.014);
        gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.24);

        osc.connect(gain);
        gain.connect(this.musicMasterGain);
        osc.start(now);
        osc.stop(now + 0.25);
      }

      // 2. Bouncy soft bass + warm chord pluck on every quarter-bar (every 4 steps)
      if (step % 4 === 0) {
        const barIdx = Math.floor(step / 4) % BASS_NOTES.length;
        const bassFreq = BASS_NOTES[barIdx];

        const bassOsc = this.ctx.createOscillator();
        const bassGain = this.ctx.createGain();
        bassOsc.type = 'sine';
        bassOsc.frequency.setValueAtTime(bassFreq, now);

        bassGain.gain.setValueAtTime(0.0001, now);
        bassGain.gain.linearRampToValueAtTime(0.28, now + 0.02);
        bassGain.gain.exponentialRampToValueAtTime(0.001, now + 0.42);

        bassOsc.connect(bassGain);
        bassGain.connect(this.musicMasterGain);
        bassOsc.start(now);
        bassOsc.stop(now + 0.44);
      }

      // Off-beat light chord pluck (step % 4 === 2) for lively bunny-hop bounce
      if (step % 4 === 2) {
        const barIdx = Math.floor(step / 4) % CHORD_VOICINGS.length;
        const chord = CHORD_VOICINGS[barIdx];
        for (const freq of chord) {
          const cOsc = this.ctx.createOscillator();
          const cGain = this.ctx.createGain();
          cOsc.type = 'sine';
          cOsc.frequency.setValueAtTime(freq, now);

          cGain.gain.setValueAtTime(0.0001, now);
          cGain.gain.linearRampToValueAtTime(0.065, now + 0.015);
          cGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.22);

          cOsc.connect(cGain);
          cGain.connect(this.musicMasterGain);
          cOsc.start(now);
          cOsc.stop(now + 0.23);
        }
      }

      this.musicStep = (this.musicStep + 1) % MELODY_NOTES.length;
    };

    playStep();
    this.musicTimerId = window.setInterval(playStep, stepMs);
  }

  private stopMusicLoop(): void {
    this.musicRunning = false;
    if (this.musicTimerId !== null) {
      window.clearInterval(this.musicTimerId);
      this.musicTimerId = null;
    }
  }

  public playJump(): void {
    if (this.sfxMuted) return;
    this.unlock();
    if (!this.ctx) return;

    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(240, now);
    osc.frequency.exponentialRampToValueAtTime(520, now + 0.14);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.14, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);

    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.17);
  }

  public playLaneShift(): void {
    if (this.sfxMuted) return;
    this.unlock();
    if (!this.ctx) return;

    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(340, now);
    osc.frequency.exponentialRampToValueAtTime(220, now + 0.075);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.075, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);

    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.085);
  }

  public playSlide(): void {
    if (this.sfxMuted) return;
    this.unlock();
    if (!this.ctx) return;

    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(310, now);
    osc.frequency.exponentialRampToValueAtTime(140, now + 0.14);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.1, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);

    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.16);
  }

  public playCollect(points: number): void {
    if (this.sfxMuted) return;
    this.unlock();
    if (!this.ctx) return;

    const now = this.ctx.currentTime;
    const notes =
      points >= 25 ? [587.33, 783.99, 1046.5] : points >= 10 ? [523.25, 659.25] : [440, 554.37];

    notes.forEach((freq, idx) => {
      if (!this.ctx) return;
      const start = now + idx * 0.055;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = points >= 25 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, start);

      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.12, start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.15);

      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(start);
      osc.stop(start + 0.16);
    });
  }

  public playEasterEgg(): void {
    if (this.sfxMuted) return;
    this.unlock();
    if (!this.ctx) return;

    const now = this.ctx.currentTime;
    const notes = [659.25, 880, 1174.66];
    notes.forEach((freq, idx) => {
      if (!this.ctx) return;
      const start = now + idx * 0.05;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);

      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.11, start + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.22);

      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(start);
      osc.stop(start + 0.23);
    });
  }

  public playBoost(): void {
    if (this.sfxMuted) return;
    this.unlock();
    if (!this.ctx) return;

    const now = this.ctx.currentTime;
    // Energetic ascending turbo synth sweep
    const notes = [392.0, 523.25, 659.25, 783.99];
    notes.forEach((freq, idx) => {
      if (!this.ctx) return;
      const start = now + idx * 0.045;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, start);
      osc.frequency.exponentialRampToValueAtTime(freq * 1.25, start + 0.14);

      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.085, start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.16);

      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(start);
      osc.stop(start + 0.17);
    });
  }

  public playFriendlyCat(): void {
    if (this.sfxMuted) return;
    this.unlock();
    if (!this.ctx) return;

    const now = this.ctx.currentTime;
    // Sweet ascending happy chime for hugging the orange sibling cat (+30!)
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, idx) => {
      if (!this.ctx) return;
      const start = now + idx * 0.055;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, start);

      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.13, start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.24);

      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(start);
      osc.stop(start + 0.25);
    });
  }

  public playGameOver(): void {
    if (this.sfxMuted) return;
    this.unlock();
    if (!this.ctx) return;

    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(190, now);
    osc.frequency.exponentialRampToValueAtTime(68, now + 0.26);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.14, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);

    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.29);
  }

  public dispose(): void {
    document.removeEventListener('visibilitychange', this.boundVisibilityChange);
    this.removeFirstGestureListeners();
    this.stopMusicLoop();
    if (this.rainSource) {
      try {
        this.rainSource.stop();
      } catch {
        // ignore if already stopped
      }
      this.rainSource = null;
      this.rainGain = null;
    }
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
      this.musicMasterGain = null;
    }
  }
}
