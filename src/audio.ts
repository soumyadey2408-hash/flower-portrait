export interface AudioMetrics {
  bass: number;
  mid: number;
  treble: number;
  energy: number;
  beatPulse: number;
  isPlaying: boolean;
}

export class RomanticAudioEngine {
  private audioEl: HTMLAudioElement;
  private ctx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private gainNode: GainNode | null = null;
  private freqData: Uint8Array<ArrayBuffer> | null = null;
  private initialized = false;
  private isPlaying = false;

  private avgBass = 0.2;
  private lastBeatTime = 0;
  private beatPulse = 0;

  constructor(url: string) {
    this.audioEl = new Audio(url);
    this.audioEl.loop = true;
    this.audioEl.preload = 'auto';
    this.audioEl.crossOrigin = 'anonymous';
  }

  private ensureGraph(): void {
    if (this.initialized) return;
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    this.ctx = new AudioCtx();
    const source = this.ctx.createMediaElementSource(this.audioEl);
    this.analyser = this.ctx.createAnalyser();
    this.analyser.fftSize = 256;
    this.analyser.smoothingTimeConstant = 0.82;

    this.gainNode = this.ctx.createGain();
    this.gainNode.gain.setValueAtTime(0.001, this.ctx.currentTime);

    source.connect(this.analyser);
    this.analyser.connect(this.gainNode);
    this.gainNode.connect(this.ctx.destination);

    this.freqData = new Uint8Array(new ArrayBuffer(this.analyser.frequencyBinCount));
    this.initialized = true;
  }

  async play(): Promise<void> {
    this.ensureGraph();
    if (this.ctx && this.ctx.state === 'suspended') {
      await this.ctx.resume().catch(() => undefined);
    }
    try {
      await this.audioEl.play();
      this.isPlaying = true;
      if (this.gainNode && this.ctx) {
        const now = this.ctx.currentTime;
        this.gainNode.gain.cancelScheduledValues(now);
        this.gainNode.gain.setValueAtTime(Math.max(0.001, this.gainNode.gain.value), now);
        this.gainNode.gain.exponentialRampToValueAtTime(0.88, now + 1.8);
      }
    } catch {
      this.isPlaying = false;
    }
  }

  pause(): void {
    if (this.gainNode && this.ctx) {
      const now = this.ctx.currentTime;
      this.gainNode.gain.cancelScheduledValues(now);
      this.gainNode.gain.setValueAtTime(Math.max(0.001, this.gainNode.gain.value), now);
      this.gainNode.gain.exponentialRampToValueAtTime(0.001, now + 0.35);
      window.setTimeout(() => {
        if (!this.isPlaying) this.audioEl.pause();
      }, 360);
    } else {
      this.audioEl.pause();
    }
    this.isPlaying = false;
  }

  async toggle(): Promise<boolean> {
    if (this.isPlaying) {
      this.pause();
      return false;
    }
    await this.play();
    return this.isPlaying;
  }

  update(elapsedSec: number, dt: number): AudioMetrics {
    let bass = 0;
    let mid = 0;
    let treble = 0;

    if (this.analyser && this.freqData && this.isPlaying) {
      this.analyser.getByteFrequencyData(this.freqData);
      const n = this.freqData.length;
      const bEnd = Math.min(10, n);
      const mEnd = Math.min(48, n);
      for (let i = 0; i < bEnd; i++) bass += this.freqData[i];
      for (let i = bEnd; i < mEnd; i++) mid += this.freqData[i];
      for (let i = mEnd; i < n; i++) treble += this.freqData[i];
      bass /= bEnd * 255;
      mid /= Math.max(1, mEnd - bEnd) * 255;
      treble /= Math.max(1, n - mEnd) * 255;

      // Adaptive beat detection
      this.avgBass = this.avgBass * 0.96 + bass * 0.04;
      if (bass > Math.max(0.32, this.avgBass * 1.24) && elapsedSec - this.lastBeatTime > 0.42) {
        this.beatPulse = 1.0;
        this.lastBeatTime = elapsedSec;
      }
    } else {
      // Gentle rhythmic fallback breath so garden ripples gracefully even when muted
      const synthetic = Math.pow(0.5 + 0.5 * Math.sin(elapsedSec * 1.45), 4);
      bass = 0.22 + synthetic * 0.28;
      mid = 0.2 + 0.14 * Math.sin(elapsedSec * 0.9 + 1.1);
      treble = 0.18 + 0.1 * Math.cos(elapsedSec * 1.7);
      if (synthetic > 0.96 && elapsedSec - this.lastBeatTime > 1.8) {
        this.beatPulse = 0.72;
        this.lastBeatTime = elapsedSec;
      }
    }

    this.beatPulse = Math.max(0, this.beatPulse - dt * 1.55);
    const energy = Math.min(1, bass * 0.5 + mid * 0.32 + treble * 0.18);

    return { bass, mid, treble, energy, beatPulse: this.beatPulse, isPlaying: this.isPlaying };
  }
}
