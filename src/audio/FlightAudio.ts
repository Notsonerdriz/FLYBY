/**
 * Lightweight procedural Web Audio soundscape for FLYBY.
 * Zero external audio assets; safely no-ops when Web Audio is unavailable.
 */
export class FlightAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private jetOsc: OscillatorNode | null = null;
  private jetGain: GainNode | null = null;
  private abGain: GainNode | null = null;
  private muted = false;
  private initialized = false;

  get isMuted(): boolean {
    return this.muted;
  }

  unlock(): void {
    if (this.initialized) {
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }
    if (typeof window === 'undefined') return;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;

    try {
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 0.22;
      this.masterGain.connect(this.ctx.destination);

      // Subtle continuous turbine hum
      this.jetOsc = this.ctx.createOscillator();
      this.jetOsc.type = 'sawtooth';
      this.jetOsc.frequency.value = 68;

      const jetFilter = this.ctx.createBiquadFilter();
      jetFilter.type = 'lowpass';
      jetFilter.frequency.value = 260;

      this.jetGain = this.ctx.createGain();
      this.jetGain.gain.value = 0.0;

      this.jetOsc.connect(jetFilter);
      jetFilter.connect(this.jetGain);
      this.jetGain.connect(this.masterGain);
      this.jetOsc.start();

      // Afterburner roar (filtered noise loop)
      const bufferSize = this.ctx.sampleRate * 1.5;
      const noiseBuffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
      const data = noiseBuffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i += 1) {
        data[i] = Math.random() * 2 - 1;
      }
      const noise = this.ctx.createBufferSource();
      noise.buffer = noiseBuffer;
      noise.loop = true;

      const abFilter = this.ctx.createBiquadFilter();
      abFilter.type = 'bandpass';
      abFilter.frequency.value = 180;
      abFilter.Q.value = 0.6;

      this.abGain = this.ctx.createGain();
      this.abGain.gain.value = 0.0;

      noise.connect(abFilter);
      abFilter.connect(this.abGain);
      this.abGain.connect(this.masterGain);
      noise.start();

      this.initialized = true;
    } catch {
      this.ctx = null;
    }
  }

  toggleMute(): boolean {
    return this.setMuted(!this.muted);
  }

  setMuted(muted: boolean): boolean {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(
        this.muted ? 0 : 0.22,
        this.ctx.currentTime,
        0.04,
      );
    }
    return this.muted;
  }

  updateEngine(spool: number, afterburnerLevel: number, crashed: boolean): void {
    if (!this.ctx || !this.jetOsc || !this.jetGain || !this.abGain) return;
    const now = this.ctx.currentTime;
    if (crashed) {
      this.jetGain.gain.setTargetAtTime(0, now, 0.08);
      this.abGain.gain.setTargetAtTime(0, now, 0.05);
      return;
    }
    const clampedSpool = Math.max(0, Math.min(1, spool));
    const clampedAb = Math.max(0, Math.min(1, afterburnerLevel));

    this.jetOsc.frequency.setTargetAtTime(64 + clampedSpool * 145, now, 0.06);
    this.jetGain.gain.setTargetAtTime(0.03 + clampedSpool * 0.16, now, 0.06);
    this.abGain.gain.setTargetAtTime(clampedAb * 0.28, now, 0.05);
  }

  playStealthToggle(enabled: boolean): void {
    this.unlock();
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(enabled ? 680 : 380, now);
    osc.frequency.exponentialRampToValueAtTime(enabled ? 320 : 660, now + 0.18);
    gain.gain.setValueAtTime(0.18, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.24);
  }

  playWaypointCaptured(): void {
    this.unlock();
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    for (const [offset, freq] of [
      [0, 587.3],
      [0.09, 880],
    ] as const) {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.16, now + offset);
      gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.16);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now + offset);
      osc.stop(now + offset + 0.18);
    }
  }

  playTouchdown(quality: 'SMOOTH' | 'FIRM' | 'HARD'): void {
    this.unlock();
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(quality === 'HARD' ? 110 : 85, now);
    osc.frequency.exponentialRampToValueAtTime(32, now + 0.18);
    gain.gain.setValueAtTime(quality === 'HARD' ? 0.35 : quality === 'FIRM' ? 0.24 : 0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.24);
  }

  playSplash(): void {
    this.unlock();
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(140, now);
    osc.frequency.exponentialRampToValueAtTime(28, now + 0.45);
    gain.gain.setValueAtTime(0.32, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.5);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.52);
  }

  dispose(): void {
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
    this.initialized = false;
  }
}
