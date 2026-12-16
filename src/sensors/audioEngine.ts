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
  /** Whether the adaptive soundscape & chimes are currently permitted (true only when room is calm) */
  chimePermitted: boolean;
}

export interface SoundscapeState {
  colorPhase: number;
  windIntensity: number;
  wavePhase: number;
  turbulence: number;
  attention: number;
  proximityZoom: number;
  polarBend: number;
  louverStretch: number;
  entropy: number;
  ride: string;
  gazeX: number;
}

// 14-note Lydian pentatonic glass/acrylic scale — one pitch per Julio Le Parc color
const CHIME_SCALE_HZ = [
  261.63, // C4
  293.66, // D4
  329.63, // E4
  392.0,  // G4
  440.0,  // A4
  493.88, // B4
  523.25, // C5
  587.33, // D5
  659.25, // E5
  739.99, // F#5 (Lydian shimmer)
  783.99, // G5
  880.0,  // A5
  987.77, // B5
  1046.5, // C6
];

// Warm low harmonic roots that drift gently across the 14-color cycle
const DRONE_ROOTS_HZ = [
  130.81, // C3
  146.83, // D3
  164.81, // E3
  196.0,  // G3
];

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private stream: MediaStream | null = null;
  private freqData: Uint8Array<ArrayBuffer> | null = null;
  private prevEnergy = 0;

  // Adaptive calm soundscape & chime state
  public chimeEnabled = false;
  private paused = false;
  private lastChimeMs = 0;
  private nextAutoChimeMs = 0;
  private prevRide = '';

  // Continuous ambient harmonic bed + politeness bus
  private politenessBus: GainNode | null = null;
  private echoInput: GainNode | null = null;
  private droneGain: GainNode | null = null;
  private droneFilter: BiquadFilterNode | null = null;
  private droneOscRoot: OscillatorNode | null = null;
  private droneOscFifth: OscillatorNode | null = null;
  private droneOscAir: OscillatorNode | null = null;
  private droneStarted = false;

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

  private ensureContext(): AudioContext | null {
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    return this.ctx;
  }

  /**
   * Synchronously unlock Web Audio inside a user gesture before any async awaits.
   */
  public unlockAudio(): void {
    const ctx = this.ensureContext();
    if (ctx && ctx.state === 'suspended') {
      void ctx.resume();
    }
  }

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

      const ctx = this.ensureContext();
      if (!ctx) return false;
      if (ctx.state === 'suspended') {
        await ctx.resume();
      }

      const source = ctx.createMediaStreamSource(this.stream);
      this.analyser = ctx.createAnalyser();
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

  public dispose(): void {
    this.stopMic();
    this.stopDrone();
  }

  private stopDrone(): void {
    if (!this.droneStarted) return;
    try {
      this.droneOscRoot?.stop();
      this.droneOscFifth?.stop();
      this.droneOscAir?.stop();
    } catch {
      // ignore if already stopped
    }
    this.droneOscRoot = null;
    this.droneOscFifth = null;
    this.droneOscAir = null;
    this.droneGain = null;
    this.droneFilter = null;
    this.politenessBus = null;
    this.echoInput = null;
    this.droneStarted = false;
  }

  public setChimeEnabled(enabled: boolean): void {
    this.chimeEnabled = enabled;
    if (enabled) {
      const ctx = this.ensureContext();
      if (ctx && ctx.state === 'suspended') {
        void ctx.resume();
      }
    } else if (this.politenessBus && this.ctx) {
      const now = this.ctx.currentTime;
      if (typeof this.politenessBus.gain.setTargetAtTime === 'function') {
        this.politenessBus.gain.setTargetAtTime(0.0001, now, 0.25);
      } else {
        this.politenessBus.gain.setValueAtTime(0.0001, now);
      }
    }
  }

  /**
   * Pauses or resumes all audio output and microphone capture when the window loses/regains focus.
   */
  public setPaused(paused: boolean): void {
    if (this.paused === paused) return;
    this.paused = paused;

    if (this.stream) {
      for (const track of this.stream.getTracks()) {
        track.enabled = !paused;
      }
    }

    if (paused) {
      if (this.politenessBus && this.ctx) {
        const now = this.ctx.currentTime;
        if (typeof this.politenessBus.gain.setTargetAtTime === 'function') {
          this.politenessBus.gain.setTargetAtTime(0.0001, now, 0.08);
        } else {
          this.politenessBus.gain.setValueAtTime(0.0001, now);
        }
      }
      if (
        this.ctx &&
        this.ctx.state === 'running' &&
        typeof this.ctx.suspend === 'function'
      ) {
        void this.ctx.suspend();
      }
    } else {
      if (
        this.ctx &&
        (this.chimeEnabled || this.reading.active) &&
        this.ctx.state === 'suspended' &&
        typeof this.ctx.resume === 'function'
      ) {
        void this.ctx.resume();
      }
    }
  }

  public update(): AudioReading {
    if (this.paused || !this.reading.active || !this.analyser || !this.freqData) {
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
      (Math.min(1, activeBins / (len * 0.45)) - this.reading.spectralDensity) *
      0.1;
    this.reading.transient = Math.max(
      rawTransient,
      this.reading.transient * 0.86
    );

    // Adaptive acoustic politeness:
    // If the room is noisy, NEVER add to the noise.
    // Only allow the calm soundscape & chimes when the room is quiet.
    this.reading.chimePermitted = this.reading.ambientNoiseFloor < 0.13;

    return this.reading;
  }

  /**
   * Lazily constructs the politeness master bus, spatial shimmer delay, and
   * continuous harmonic gallery resonance pad.
   */
  private ensureSoundscapeGraph(): boolean {
    const ctx = this.ensureContext();
    if (!ctx || ctx.state !== 'running') return false;
    if (this.droneStarted) return true;

    const now = ctx.currentTime;

    // Master politeness bus — fades smoothly to silence whenever the room gets noisy
    const bus = ctx.createGain();
    bus.gain.setValueAtTime(0.0001, now);
    bus.connect(ctx.destination);
    this.politenessBus = bus;

    // Optional spatial gallery echo (soft lowpass feedback delay for depth & warmth)
    if (typeof ctx.createDelay === 'function') {
      const echoIn = ctx.createGain();
      echoIn.gain.setValueAtTime(0.32, now);

      const delayA = ctx.createDelay(1.0);
      delayA.delayTime.setValueAtTime(0.41, now);

      const delayFilter = ctx.createBiquadFilter();
      delayFilter.type = 'lowpass';
      delayFilter.frequency.setValueAtTime(1650, now);

      const feedback = ctx.createGain();
      feedback.gain.setValueAtTime(0.36, now);

      echoIn.connect(delayA);
      delayA.connect(delayFilter);
      delayFilter.connect(feedback);
      feedback.connect(delayA);
      delayFilter.connect(bus);

      this.echoInput = echoIn;
    }

    // Continuous harmonic drone (3 pure warm oscillators)
    const droneFilter = ctx.createBiquadFilter();
    droneFilter.type = 'lowpass';
    droneFilter.frequency.setValueAtTime(340, now);

    const droneGain = ctx.createGain();
    droneGain.gain.setValueAtTime(0.0001, now);

    const oscRoot = ctx.createOscillator();
    oscRoot.type = 'sine';
    oscRoot.frequency.setValueAtTime(130.81, now);

    const oscFifth = ctx.createOscillator();
    oscFifth.type = 'sine';
    oscFifth.frequency.setValueAtTime(196.35, now); // +0.35 Hz organic acoustic shimmer

    const oscAir = ctx.createOscillator();
    oscAir.type = 'triangle';
    oscAir.frequency.setValueAtTime(293.66, now);

    const airGain = ctx.createGain();
    airGain.gain.setValueAtTime(0.28, now);

    oscRoot.connect(droneFilter);
    oscFifth.connect(droneFilter);
    oscAir.connect(airGain);
    airGain.connect(droneFilter);

    droneFilter.connect(droneGain);
    droneGain.connect(bus);

    oscRoot.start(now);
    oscFifth.start(now);
    oscAir.start(now);

    this.droneFilter = droneFilter;
    this.droneGain = droneGain;
    this.droneOscRoot = oscRoot;
    this.droneOscFifth = oscFifth;
    this.droneOscAir = oscAir;
    this.droneStarted = true;
    return true;
  }

  /**
   * Drives the continuous living ambient soundscape and autonomous kinetic chime cadence.
   * Respects Adaptive Acoustic Politeness: silently fades to 0 when the room is noisy.
   */
  public updateSoundscape(state: SoundscapeState, nowMs: number): void {
    if (this.paused) return;
    const calmness = Math.max(0, 1 - this.reading.ambientNoiseFloor / 0.13);
    const shouldSound =
      this.chimeEnabled && this.reading.chimePermitted && calmness > 0.05;

    if (!shouldSound) {
      if (this.politenessBus && this.ctx) {
        const now = this.ctx.currentTime;
        if (typeof this.politenessBus.gain.setTargetAtTime === 'function') {
          this.politenessBus.gain.setTargetAtTime(0.0001, now, 0.45);
        } else {
          this.politenessBus.gain.setValueAtTime(0.0001, now);
        }
      }
      this.prevRide = state.ride;
      return;
    }

    if (!this.ensureSoundscapeGraph() || !this.ctx) return;

    const now = this.ctx.currentTime;

    // 1. Master politeness volume smoothly tracks room calmness
    if (this.politenessBus) {
      if (typeof this.politenessBus.gain.setTargetAtTime === 'function') {
        this.politenessBus.gain.setTargetAtTime(calmness, now, 0.55);
      } else {
        this.politenessBus.gain.setValueAtTime(calmness, now);
      }
    }

    // 2. Modulate continuous harmonic gallery resonance with kinetic state
    const rootIdx =
      ((Math.floor(state.colorPhase * 0.25) % DRONE_ROOTS_HZ.length) +
        DRONE_ROOTS_HZ.length) %
      DRONE_ROOTS_HZ.length;
    const rootHz = DRONE_ROOTS_HZ[rootIdx];
    const fifthHz = rootHz * 1.498 + 0.35; // gentle harmonic beating
    // Air voice rises subtly with polarBend (Kaleidoscope bloom) and wavePhase
    const airRatio = state.polarBend > 0.5 ? 2.245 : 2.0; // Maj 9th in kaleidoscope, octave in matrix
    const airHz = rootHz * airRatio;

    const smoothFreq = (osc: OscillatorNode | null, hz: number, tau: number) => {
      if (!osc) return;
      if (typeof osc.frequency.setTargetAtTime === 'function') {
        osc.frequency.setTargetAtTime(hz, now, tau);
      } else {
        osc.frequency.setValueAtTime(hz, now);
      }
    };

    smoothFreq(this.droneOscRoot, rootHz, 1.8);
    smoothFreq(this.droneOscFifth, fifthHz, 1.8);
    smoothFreq(this.droneOscAir, airHz, 1.4);

    // Filter breathes with wind wave + cybernetic zoom + attention
    const waveBreath = 0.5 + 0.5 * Math.sin(state.wavePhase * 0.45);
    const cutoff =
      240 +
      waveBreath * 180 +
      state.windIntensity * 170 +
      state.polarBend * 130 +
      state.proximityZoom * 110;

    if (this.droneFilter) {
      if (typeof this.droneFilter.frequency.setTargetAtTime === 'function') {
        this.droneFilter.frequency.setTargetAtTime(cutoff, now, 0.4);
      } else {
        this.droneFilter.frequency.setValueAtTime(cutoff, now);
      }
    }

    // Serene breathing bed level (0.042..0.072)
    const bedLevel =
      0.042 + waveBreath * 0.014 + state.polarBend * 0.012 + state.attention * 0.008;
    if (this.droneGain) {
      if (typeof this.droneGain.gain.setTargetAtTime === 'function') {
        this.droneGain.gain.setTargetAtTime(bedLevel, now, 0.5);
      } else {
        this.droneGain.gain.setValueAtTime(bedLevel, now);
      }
    }

    // 3. Chapter transition harmonic swell (when geometry mutates into a new chapter)
    if (this.prevRide && this.prevRide !== state.ride) {
      this.triggerCalmChime(
        state.colorPhase,
        0.72,
        nowMs,
        true
      );
    }
    this.prevRide = state.ride;

    // 4. Autonomous suspended-mobile chime cadence (alive even while simply watching!)
    if (this.nextAutoChimeMs === 0) {
      this.nextAutoChimeMs = nowMs + 1400;
    }
    if (nowMs >= this.nextAutoChimeMs) {
      // Pacing adapts to wind & entropy: 2.1s (breezy) to 4.1s (still)
      const intervalMs =
        3900 -
        Math.min(1, state.windIntensity * 0.65 + state.entropy * 0.35) * 1650 +
        Math.sin(state.wavePhase * 1.3) * 350;
      this.nextAutoChimeMs = nowMs + Math.max(1900, intervalMs);

      const noteDegree =
        state.colorPhase + Math.sin(state.wavePhase * 0.7) * 3.0;
      this.triggerCalmChime(
        noteDegree,
        0.38 + state.windIntensity * 0.35 + state.attention * 0.2,
        nowMs,
        false
      );
    }
  }

  /**
   * Play a delicate glass/acrylic chime ONLY when enabled AND the room is calm.
   * When harmonicPair is true (e.g. chapter transitions), plays a luminous 2-note interval.
   */
  public triggerCalmChime(
    colorIndex: number,
    intensity: number,
    nowMs: number,
    harmonicPair = false
  ): void {
    if (this.paused || !this.chimeEnabled || !this.reading.chimePermitted) return;
    if (nowMs - this.lastChimeMs < 1350) return;

    const ctx = this.ensureContext();
    if (!ctx || ctx.state !== 'running') return;

    this.lastChimeMs = nowMs;

    // Smoothly attenuate further as room approaches the calm threshold
    const calmness = Math.max(0, 1 - this.reading.ambientNoiseFloor / 0.13);
    const peakGain = Math.min(0.055, (0.024 + intensity * 0.031) * calmness);
    if (peakGain < 0.004) return;

    const now = ctx.currentTime;
    const scaleLen = CHIME_SCALE_HZ.length;
    const baseIdx =
      ((Math.floor(colorIndex) % scaleLen) + scaleLen) % scaleLen;
    const freq = CHIME_SCALE_HZ[baseIdx];

    this.scheduleChimeVoice(ctx, freq, peakGain, now, 3.1);

    if (harmonicPair) {
      const pairIdx = (baseIdx + 4) % scaleLen;
      this.scheduleChimeVoice(
        ctx,
        CHIME_SCALE_HZ[pairIdx],
        peakGain * 0.68,
        now + 0.16,
        3.4
      );
    }
  }

  private scheduleChimeVoice(
    ctx: AudioContext,
    freq: number,
    peakGain: number,
    startTime: number,
    decaySec: number
  ): void {
    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const gain = ctx.createGain();
    const filter = ctx.createBiquadFilter();

    osc1.type = 'sine';
    osc1.frequency.setValueAtTime(freq, startTime);

    osc2.type = 'triangle';
    osc2.frequency.setValueAtTime(freq * 2.002, startTime);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(2600, startTime);

    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.exponentialRampToValueAtTime(peakGain, startTime + 0.035);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + decaySec);

    osc1.connect(filter);
    osc2.connect(filter);
    filter.connect(gain);

    // Route through politeness bus + spatial echo when available, else direct destination
    const target = this.politenessBus ?? ctx.destination;
    gain.connect(target);
    if (this.echoInput) {
      gain.connect(this.echoInput);
    }

    osc1.start(startTime);
    osc2.start(startTime);
    osc1.stop(startTime + decaySec + 0.15);
    osc2.stop(startTime + decaySec + 0.15);
  }
}
