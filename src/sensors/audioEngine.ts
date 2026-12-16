export interface AudioReading {
  active: boolean;
  /** Low-frequency hum / bass -> macro wind swells [0..1] */
  lowEnergy: number;
  /** Mid-frequency voices / bustle -> rotational eddies [0..1] */
  midEnergy: number;
  /** High-frequency shimmer -> specular sparkle [0..1] */
  highEnergy: number;
  /** Smoothed ambient room noise floor [0..1] */
  ambientNoiseFloor: number;
  /** Spectral density / acoustic busyness -> contributes to Spatial Entropy [0..1] */
  spectralDensity: number;
  /** Sharp acoustic transient onset [0..1] */
  transient: number;
  /** Whether the adaptive chime is currently permitted (true only when room is calm) */
  chimePermitted: boolean;
}

// Pure glass/acrylic pentatonic harmonic frequencies (Hz)
const CHIME_SCALE_HZ = [
  523.25, 587.33, 659.25, 783.99, 880.0,
  1046.5, 1174.66, 1318.51, 1567.98, 1760.0,
];

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private stream: MediaStream | null = null;
  private freqData: Uint8Array<ArrayBuffer> | null = null;
  private prevEnergy = 0;

  // Adaptive calm chime state
  public chimeEnabled = false;
  private lastChimeMs = 0;

  public reading: AudioReading = {
    active: false,
    lowEnergy: 0,
    midEnergy: 0,
    highEnergy: 0,
    ambientNoiseFloor: 0,
    spectralDensity: 0,
    transient: 0,
    chimePermitted: true,
  };

  public async startMic(): Promise<boolean> {
    if (this.reading.active) return true;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      return false;
    }

    try {
      this.stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: false,
          autoGainControl: false,
        },
        video: false,
      });

      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = this.ctx || new AudioCtx();
      if (this.ctx.state === 'suspended') {
        await this.ctx.resume();
      }

      const source = this.ctx.createMediaStreamSource(this.stream);
      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = 512;
      this.analyser.smoothingTimeConstant = 0.78;
      source.connect(this.analyser);

      this.freqData = new Uint8Array(this.analyser.frequencyBinCount);
      this.reading.active = true;
      return true;
    } catch {
      this.stopMic();
      return false;
    }
  }

  public stopMic(): void {
    this.reading.active = false;
    this.reading.lowEnergy = 0;
    this.reading.midEnergy = 0;
    this.reading.highEnergy = 0;
    this.reading.ambientNoiseFloor = 0;
    this.reading.spectralDensity = 0;
    this.reading.transient = 0;
    this.reading.chimePermitted = true;

    if (this.stream) {
      for (const track of this.stream.getTracks()) {
        track.stop();
      }
      this.stream = null;
    }
    this.analyser = null;
    this.freqData = null;
  }

  public setChimeEnabled(enabled: boolean): void {
    this.chimeEnabled = enabled;
    if (enabled && !this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx();
    }
    if (enabled && this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
  }

  public update(): AudioReading {
    if (!this.reading.active || !this.analyser || !this.freqData) {
      // Decay transient smoothly
      this.reading.transient *= 0.88;
      this.reading.chimePermitted = true;
      return this.reading;
    }

    this.analyser.getByteFrequencyData(this.freqData);
    const bins = this.freqData;
    const len = bins.length; // 256 bins

    let low = 0;
    let mid = 0;
    let high = 0;
    let activeBins = 0;

    for (let i = 1; i < len; i++) {
      const v = bins[i] / 255;
      if (v > 0.08) activeBins++;
      if (i < 14) low += v;
      else if (i < 75) mid += v;
      else high += v;
    }

    const lowNorm = Math.min(1, (low / 13) * 1.35);
    const midNorm = Math.min(1, (mid / 61) * 1.55);
    const highNorm = Math.min(1, (high / (len - 75)) * 1.9);
    const overall = lowNorm * 0.35 + midNorm * 0.45 + highNorm * 0.2;

    const delta = Math.max(0, overall - this.prevEnergy);
    this.prevEnergy = this.prevEnergy * 0.72 + overall * 0.28;
    const rawTransient = delta > 0.055 ? Math.min(1, delta * 5.2) : 0;

    this.reading.lowEnergy += (lowNorm - this.reading.lowEnergy) * 0.2;
    this.reading.midEnergy += (midNorm - this.reading.midEnergy) * 0.22;
    this.reading.highEnergy += (highNorm - this.reading.highEnergy) * 0.25;
    // Slow-moving ambient noise floor (over ~2-3 seconds)
    this.reading.ambientNoiseFloor +=
      (overall - this.reading.ambientNoiseFloor) * 0.03;
    this.reading.spectralDensity +=
      (Math.min(1, activeBins / (len * 0.45)) - this.reading.spectralDensity) * 0.1;
    this.reading.transient = Math.max(
      rawTransient,
      this.reading.transient * 0.86
    );

    // Adaptive acoustic politeness:
    // If the room is noisy, NEVER add to the noise.
    // Only allow a calm chime when the room is quiet.
    this.reading.chimePermitted = this.reading.ambientNoiseFloor < 0.13;

    return this.reading;
  }

  /**
   * Play a delicate, sparse glass/acrylic chime ONLY when enabled AND the room is calm.
   */
  public triggerCalmChime(
    colorIndex: number,
    intensity: number,
    nowMs: number
  ): void {
    if (!this.chimeEnabled || !this.reading.chimePermitted) return;
    if (nowMs - this.lastChimeMs < 1350) return;

    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state !== 'running') return;

    this.lastChimeMs = nowMs;

    // Smoothly attenuate further as room approaches the calm threshold
    const calmness = Math.max(
      0,
      1 - this.reading.ambientNoiseFloor / 0.13
    );
    const peakGain = Math.min(0.055, (0.018 + intensity * 0.032) * calmness);
    if (peakGain < 0.004) return;

    const now = this.ctx.currentTime;
    const freq =
      CHIME_SCALE_HZ[
        ((Math.floor(colorIndex) % CHIME_SCALE_HZ.length) + CHIME_SCALE_HZ.length) %
          CHIME_SCALE_HZ.length
      ];

    // Fundamental + delicate glass harmonic
    const osc1 = this.ctx.createOscillator();
    const osc2 = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    const filter = this.ctx.createBiquadFilter();

    osc1.type = 'sine';
    osc1.frequency.setValueAtTime(freq, now);

    osc2.type = 'triangle';
    osc2.frequency.setValueAtTime(freq * 2.003, now);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(2400, now);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(peakGain, now + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 2.4);

    osc1.connect(filter);
    osc2.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);

    osc1.start(now);
    osc2.start(now);
    osc1.stop(now + 2.5);
    osc2.stop(now + 2.5);
  }
}
