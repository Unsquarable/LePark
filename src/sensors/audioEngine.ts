import { AudioClassifier, FilesetResolver } from '@mediapipe/tasks-audio';

export interface AudioReading {
  active: boolean;
  /** Low-frequency hum / bass -> macro wind swells [0..1] */
  lowEnergy: number;
  /** Mid-frequency voices / bustle -> rotational eddies [0..1] */
  midEnergy: number;
  /** High-frequency shimmer -> specular sparkle [0..1] */
  highEnergy: number;
  /** Smoothed sustained ambient room noise floor (true RMS [0..1]) */
  ambientNoiseFloor: number;
  /** Spectral density / acoustic busyness -> contributes to Spatial Entropy [0..1] */
  spectralDensity: number;
  /** Sharp acoustic transient onset [0..1] */
  transient: number;
  /** True on frames when a crisp clap or finger snap is detected */
  clapDetected: boolean;
  /** Acoustic joy from local YAMNet (laughter, giggle, cheering, singing) [0..1] */
  audioJoy: number;
  /** Acoustic awe from local YAMNet (gasp, sigh) [0..1] */
  audioAwe: number;
  /** Social chatter / conversation warmth from local YAMNet [0..1] */
  happyChatter: number;
  /** Whether local MediaPipe YAMNet AudioClassifier is ready */
  audioClassifierReady: boolean;
  /** Whether the adaptive soundscape & chimes are currently permitted (true only when room is calm) */
  chimePermitted: boolean;
}

export interface AudioCategoryScore {
  categoryName: string;
  score: number;
}

const JOY_LABELS = new Set([
  'Laughter',
  'Baby laughter',
  'Giggle',
  'Snicker',
  'Belly laugh',
  'Chuckle, chortle',
  'Cheering',
  'Singing',
  'Whistling',
  'Humming',
]);

const AWE_LABELS = new Set(['Gasp', 'Sigh']);
const CHATTER_LABELS = new Set(['Chatter', 'Conversation', 'Speech']);
const CLAP_LABELS = new Set(['Clapping', 'Applause', 'Hands']);

/**
 * Pure helper mapping MediaPipe YAMNet AudioSet categories to Joy, Awe, Social Chatter, and Clap.
 * Never transcribes speech — classifies high-level acoustic events only.
 */
export function classifyAudioCategories(categories: AudioCategoryScore[]): {
  audioJoy: number;
  audioAwe: number;
  happyChatter: number;
  applauseClap: number;
} {
  let audioJoy = 0;
  let audioAwe = 0;
  let happyChatter = 0;
  let applauseClap = 0;

  for (const c of categories) {
    if (JOY_LABELS.has(c.categoryName)) {
      audioJoy = Math.max(audioJoy, c.score);
    } else if (AWE_LABELS.has(c.categoryName)) {
      audioAwe = Math.max(audioAwe, c.score);
    } else if (CHATTER_LABELS.has(c.categoryName)) {
      happyChatter = Math.max(happyChatter, c.score);
    } else if (CLAP_LABELS.has(c.categoryName)) {
      applauseClap = Math.max(applauseClap, c.score);
    }
  }

  return {
    audioJoy: Math.max(0, Math.min(1, audioJoy * 1.6)),
    audioAwe: Math.max(0, Math.min(1, audioAwe * 1.8)),
    happyChatter: Math.max(0, Math.min(1, happyChatter)),
    applauseClap: Math.max(0, Math.min(1, applauseClap)),
  };
}

export interface SoundscapeState {
  colorPhase: number;
  windIntensity: number;
  wavePhase: number;
  turbulence: number;
  attention: number;
  proximityZoom: number;
  cyberneticFlow: number;
  polarBend: number;
  louverStretch: number;
  tileFracture: number;
  shapeMorph: number;
  entropy: number;
  ride: string;
  gazeX: number;
  joy: number;
  awe: number;
  viewerCount: number;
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

// Calibrated true-RMS hysteresis thresholds for Adaptive Acoustic Politeness:
// - Silent/calm room on laptop mic: ~0.004 - 0.025 RMS
// - Sustained conversation / busy room: > 0.065 RMS
const BUSY_RMS_ENTER = 0.065;
const CALM_RMS_EXIT = 0.045;
// Clap impulse detection thresholds & self-echo lockout
const CLAP_MIN_RMS = 0.075;
const CLAP_SPIKE_RATIO = 2.8;
const CLAP_COOLDOWN_MS = 650;
const SELF_ECHO_LOCKOUT_MS = 550;

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private stream: MediaStream | null = null;
  private freqData: Uint8Array<ArrayBuffer> | null = null;
  private timeData: Float32Array<ArrayBuffer> | null = null;
  private prevEnergy = 0;
  private prevRms = 0;

  // Adaptive calm soundscape, clap response, affective YAMNet & transition cues
  public chimeEnabled = false;
  public volume = 0.85;
  private paused = false;
  private lastChimeMs = 0;
  private lastSoundEmitMs = 0;
  private lastClapMs = 0;
  private lastJoySparkleMs = 0;
  private nextAutoChimeMs = 0;
  private prevRide = '';
  private prevShapeIndex = -1;
  private prevPolarHalfCrossed = false;

  // Local on-device YAMNet AudioClassifier (100% browser WASM, zero cloud)
  private classifier: AudioClassifier | null = null;
  private classifierLoading = false;
  private pcmRing: Float32Array | null = null;
  private pcmWritePos = 0;
  private lastClassifyMs = 0;
  private rawAudioJoy = 0;
  private rawAudioAwe = 0;
  private rawHappyChatter = 0;

  // Continuous ambient harmonic bed + politeness bus + compressor
  private politenessBus: GainNode | null = null;
  private echoInput: GainNode | null = null;
  private droneGain: GainNode | null = null;
  private droneFilter: BiquadFilterNode | null = null;
  private droneOscRoot: OscillatorNode | null = null;
  private droneOscFifth: OscillatorNode | null = null;
  private droneOscAir: OscillatorNode | null = null;
  private droneAirGain: GainNode | null = null;
  private droneStarted = false;

  public reading: AudioReading = {
    active: false,
    lowEnergy: 0,
    midEnergy: 0,
    highEnergy: 0,
    ambientNoiseFloor: 0,
    spectralDensity: 0,
    transient: 0,
    clapDetected: false,
    audioJoy: 0,
    audioAwe: 0,
    happyChatter: 0,
    audioClassifierReady: false,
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

  public async startMic(existingStream?: MediaStream): Promise<boolean> {
    this.paused = false;
    if (this.reading.active) return true;
    if (!existingStream && (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia)) {
      return false;
    }

    try {
      this.stream =
        existingStream ??
        (await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: false,
            autoGainControl: false,
          },
          video: false,
        }));

      const ctx = this.ensureContext();
      if (!ctx) return false;
      if (ctx.state === 'suspended') {
        await ctx.resume();
      }

      const source = ctx.createMediaStreamSource(this.stream);
      this.analyser = ctx.createAnalyser();
      this.analyser.fftSize = 512;
      this.analyser.smoothingTimeConstant = 0.72;
      source.connect(this.analyser);

      this.freqData = new Uint8Array(this.analyser.frequencyBinCount);
      this.timeData = new Float32Array(this.analyser.fftSize);
      // Native YAMNet 16 kHz ring buffer (0.975s = 15,600 samples) — avoids main-thread 48k->16k resampling!
      this.pcmRing = new Float32Array(15600);
      this.pcmWritePos = 0;
      this.reading.active = true;
      void this.initAudioClassifier();
      return true;
    } catch {
      this.stopMic();
      return false;
    }
  }

  private async initAudioClassifier(): Promise<void> {
    if (this.classifier || this.classifierLoading) return;
    this.classifierLoading = true;
    try {
      const audio = await FilesetResolver.forAudioTasks(
        'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-audio@0.10.14/wasm'
      );
      this.classifier = await AudioClassifier.createFromOptions(audio, {
        baseOptions: {
          modelAssetPath:
            'https://storage.googleapis.com/mediapipe-models/audio_classifier/yamnet/float32/1/yamnet.tflite',
        },
        maxResults: 6,
        scoreThreshold: 0.14,
      });
      this.reading.audioClassifierReady = true;
    } catch {
      // Graceful fallback: RMS clap detection & FFT continue uninterrupted
      this.reading.audioClassifierReady = false;
    } finally {
      this.classifierLoading = false;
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
    this.reading.clapDetected = false;
    this.reading.audioJoy = 0;
    this.reading.audioAwe = 0;
    this.reading.happyChatter = 0;
    this.reading.chimePermitted = true;
    this.rawAudioJoy = 0;
    this.rawAudioAwe = 0;
    this.rawHappyChatter = 0;
    this.pcmRing = null;

    if (this.stream) {
      for (const track of this.stream.getTracks()) {
        track.stop();
      }
      this.stream = null;
    }
    this.analyser = null;
    this.freqData = null;
    this.timeData = null;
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
    this.droneAirGain = null;
    this.droneGain = null;
    this.droneFilter = null;
    this.politenessBus = null;
    this.echoInput = null;
    this.droneStarted = false;
  }

  public setVolume(vol: number): void {
    this.volume = Math.max(0, Math.min(1, vol));
    if (this.politenessBus && this.ctx && !this.paused) {
      const now = this.ctx.currentTime;
      const target =
        this.chimeEnabled && this.reading.chimePermitted
          ? Math.max(0.0001, this.getCalmness() * this.volume)
          : 0.0001;
      if (typeof this.politenessBus.gain.setTargetAtTime === 'function') {
        this.politenessBus.gain.setTargetAtTime(target, now, 0.12);
      } else {
        this.politenessBus.gain.setValueAtTime(target, now);
      }
    }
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

  public update(nowMs: number = performance.now()): AudioReading {
    this.reading.clapDetected = false;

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
    const overallFft = lowNorm * 0.35 + midNorm * 0.45 + highNorm * 0.2;

    // True time-domain RMS (calibrated dBFS loudness) so quiet laptop mics never falsely mute!
    let instantRms = overallFft * 0.12;
    let hasTimeDomain = false;
    if (
      this.timeData &&
      typeof this.analyser.getFloatTimeDomainData === 'function'
    ) {
      this.analyser.getFloatTimeDomainData(this.timeData);
      let sumSq = 0;
      for (let i = 0; i < this.timeData.length; i++) {
        const s = this.timeData[i];
        sumSq += s * s;
      }
      const rms = Math.sqrt(sumSq / this.timeData.length);
      if (Number.isFinite(rms)) {
        instantRms = rms;
        hasTimeDomain = true;
      }

      // Feed decimated 16 kHz mono PCM ring buffer for local YAMNet (~0.8 Hz / 1200ms)
      if (this.pcmRing && this.classifier && this.ctx) {
        const ring = this.pcmRing;
        const rLen = ring.length;
        const srcRate = this.ctx.sampleRate || 48000;
        const decimate = Math.max(1, Math.round(srcRate / 16000));
        for (let i = 0; i < this.timeData.length; i += decimate) {
          ring[this.pcmWritePos] = this.timeData[i];
          this.pcmWritePos = (this.pcmWritePos + 1) % rLen;
        }
        if (nowMs - this.lastClassifyMs >= 1200) {
          this.lastClassifyMs = nowMs;
          try {
            const results = this.classifier.classify(ring, 16000);
            const cats = results?.[0]?.classifications?.[0]?.categories;
            if (cats && cats.length > 0) {
              const affective = classifyAudioCategories(cats);
              this.rawAudioJoy = affective.audioJoy;
              this.rawAudioAwe = affective.audioAwe;
              this.rawHappyChatter = affective.happyChatter;
              if (
                affective.applauseClap > 0.35 &&
                nowMs - this.lastSoundEmitMs >= SELF_ECHO_LOCKOUT_MS &&
                nowMs - this.lastClapMs >= CLAP_COOLDOWN_MS
              ) {
                this.reading.clapDetected = true;
                this.lastClapMs = nowMs;
              }
            }
          } catch {
            // Ignore single-frame classification hiccup
          }
        }
      }
    }

    this.reading.audioJoy += (this.rawAudioJoy - this.reading.audioJoy) * 0.14;
    this.reading.audioAwe += (this.rawAudioAwe - this.reading.audioAwe) * 0.14;
    this.reading.happyChatter +=
      (this.rawHappyChatter - this.reading.happyChatter) * 0.1;

    const deltaFft = Math.max(0, overallFft - this.prevEnergy);
    this.prevEnergy = this.prevEnergy * 0.72 + overallFft * 0.28;
    const deltaRms = Math.max(0, instantRms - this.prevRms);
    this.prevRms = this.prevRms * 0.72 + instantRms * 0.28;

    const rawTransient =
      deltaFft > 0.055 || deltaRms > 0.035
        ? Math.min(1, Math.max(deltaFft * 5.2, deltaRms * 9.0))
        : 0;

    this.reading.lowEnergy += (lowNorm - this.reading.lowEnergy) * 0.2;
    this.reading.midEnergy += (midNorm - this.reading.midEnergy) * 0.22;
    this.reading.highEnergy += (highNorm - this.reading.highEnergy) * 0.25;
    this.reading.spectralDensity +=
      (Math.min(1, activeBins / (len * 0.45)) - this.reading.spectralDensity) *
      0.1;
    this.reading.transient = Math.max(
      rawTransient,
      this.reading.transient * 0.86
    );

    // Clap / finger-snap impulse detection:
    // Crisp rise above sustained room floor + mid/high brightness (rejects low bass/desk thumps),
    // with a 550ms self-echo lockout so our own chimes never re-trigger themselves.
    const floorRef = Math.max(0.015, this.reading.ambientNoiseFloor);
    const inEchoLockout = nowMs - this.lastSoundEmitMs < SELF_ECHO_LOCKOUT_MS;
    const inClapCooldown = nowMs - this.lastClapMs < CLAP_COOLDOWN_MS;
    const brightPercussive = midNorm + highNorm > lowNorm * 0.75;
    const isSharpSpike = hasTimeDomain
      ? instantRms > CLAP_MIN_RMS &&
        instantRms > floorRef * CLAP_SPIKE_RATIO &&
        deltaRms > 0.032
      : deltaFft > 0.18 && midNorm + highNorm > 0.35;

    if (!inEchoLockout && !inClapCooldown && brightPercussive && isSharpSpike) {
      this.reading.clapDetected = true;
      this.lastClapMs = nowMs;
      this.reading.transient = Math.max(this.reading.transient, 0.9);
    }

    // Sustained room noise floor:
    // Cap brief clap impulses from inflating the sustained noise floor so a clap
    // is treated as an invitation, never as sustained background chatter!
    const sustainedSample = this.reading.clapDetected
      ? this.reading.ambientNoiseFloor
      : hasTimeDomain
      ? Math.min(instantRms, this.reading.ambientNoiseFloor + 0.04)
      : overallFft * 0.14;
    this.reading.ambientNoiseFloor +=
      (sustainedSample - this.reading.ambientNoiseFloor) * 0.025;

    // Adaptive Acoustic Politeness with hysteresis:
    // Quiet room stays calm & audible; genuine sustained noise smoothly mutes all sound.
    if (this.reading.chimePermitted) {
      if (this.reading.ambientNoiseFloor > BUSY_RMS_ENTER) {
        this.reading.chimePermitted = false;
      }
    } else if (this.reading.ambientNoiseFloor < CALM_RMS_EXIT) {
      this.reading.chimePermitted = true;
    }

    return this.reading;
  }

  /**
   * Lazily constructs the politeness master bus, soft limiter, spatial gallery delay,
   * and continuous view-adaptive harmonic resonance pad.
   */
  private ensureSoundscapeGraph(): boolean {
    const ctx = this.ensureContext();
    if (!ctx || ctx.state !== 'running') return false;
    if (this.droneStarted) return true;

    const now = ctx.currentTime;

    // Soft limiter / compressor prevents clipping when chimes + echo overlap
    let outputNode: AudioNode = ctx.destination;
    if (typeof ctx.createDynamicsCompressor === 'function') {
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.setValueAtTime(-16, now);
      comp.knee.setValueAtTime(18, now);
      comp.ratio.setValueAtTime(4, now);
      comp.attack.setValueAtTime(0.01, now);
      comp.release.setValueAtTime(0.25, now);
      comp.connect(ctx.destination);
      outputNode = comp;
    }

    // Master politeness bus — fades smoothly to silence whenever the room gets genuinely noisy
    const bus = ctx.createGain();
    bus.gain.setValueAtTime(0.0001, now);
    bus.connect(outputNode);
    this.politenessBus = bus;

    // Warm gallery feedback delay for luminous spatial depth
    if (typeof ctx.createDelay === 'function') {
      const echoIn = ctx.createGain();
      echoIn.gain.setValueAtTime(0.36, now);

      const delayA = ctx.createDelay(1.0);
      delayA.delayTime.setValueAtTime(0.41, now);

      const delayFilter = ctx.createBiquadFilter();
      delayFilter.type = 'lowpass';
      delayFilter.frequency.setValueAtTime(1750, now);

      const feedback = ctx.createGain();
      feedback.gain.setValueAtTime(0.38, now);

      echoIn.connect(delayA);
      delayA.connect(delayFilter);
      delayFilter.connect(feedback);
      feedback.connect(delayA);
      delayFilter.connect(bus);

      this.echoInput = echoIn;
    }

    // Continuous view-adaptive harmonic bed (3 warm pure oscillators)
    const droneFilter = ctx.createBiquadFilter();
    droneFilter.type = 'lowpass';
    droneFilter.frequency.setValueAtTime(360, now);

    const droneGain = ctx.createGain();
    droneGain.gain.setValueAtTime(0.0001, now);

    const oscRoot = ctx.createOscillator();
    oscRoot.type = 'sine';
    oscRoot.frequency.setValueAtTime(130.81, now);

    const oscFifth = ctx.createOscillator();
    oscFifth.type = 'sine';
    oscFifth.frequency.setValueAtTime(196.35, now); // +0.35 Hz gentle organic shimmer

    const oscAir = ctx.createOscillator();
    oscAir.type = 'triangle';
    oscAir.frequency.setValueAtTime(261.63, now);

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
    this.droneAirGain = airGain;
    this.droneStarted = true;
    return true;
  }

  /**
   * Computes smooth calmness factor [0..1] from calibrated true-RMS room floor.
   * Quiet rooms (< 0.025 RMS) sit at a full 1.0 so sound is comfortably audible.
   */
  private getCalmness(): number {
    if (!this.reading.chimePermitted) return 0;
    const floor = this.reading.ambientNoiseFloor;
    if (floor <= 0.025) return 1;
    return Math.max(0, Math.min(1, 1 - (floor - 0.025) / (BUSY_RMS_ENTER - 0.025)));
  }

  /**
   * Drives the continuous living ambient soundscape, view-adaptive timbre,
   * transition cues, figure-morph droplets, clap replies, and autonomous cadence.
   */
  public updateSoundscape(state: SoundscapeState, nowMs: number): void {
    if (this.paused) return;

    const calmness = this.getCalmness();
    const effectiveGain = calmness * this.volume;
    const shouldSound =
      this.chimeEnabled && this.reading.chimePermitted && effectiveGain > 0.01;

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

    // 1. Master politeness volume smoothly tracks calibrated room calmness * user portal volume
    if (this.politenessBus) {
      if (typeof this.politenessBus.gain.setTargetAtTime === 'function') {
        this.politenessBus.gain.setTargetAtTime(effectiveGain, now, 0.35);
      } else {
        this.politenessBus.gain.setValueAtTime(effectiveGain, now);
      }
    }

    // 2. View-Adaptive Harmonic Bed:
    //    - Aperture Matrix (tileFracture): crisp, airy octave
    //    - Ondes Ribbons (louverStretch): undulating aeolian wave shimmer
    //    - Fractal Kaleidoscope (polarBend): warm major-9th cathedral bloom shaped by cyberneticFlow
    const rootIdx =
      ((Math.floor(state.colorPhase * 0.25) % DRONE_ROOTS_HZ.length) +
        DRONE_ROOTS_HZ.length) %
      DRONE_ROOTS_HZ.length;
    const rootHz = DRONE_ROOTS_HZ[rootIdx];
    const fifthHz = rootHz * 1.498 + 0.35 + state.louverStretch * 0.25;
    const airRatio =
      state.polarBend > 0.55
        ? 2.245 // Lydian Major 9th bloom in Kaleidoscope
        : state.louverStretch > 0.55
        ? 1.875 // Suspended 7th/aeolian ribbon shimmer in Ondes
        : 2.0;  // Pure crystalline octave in Aperture Matrix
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

    // Filter breathes with wind wave, Ondes undulation, cybernetic depth, and Joy/Awe affect
    const waveBreath = 0.5 + 0.5 * Math.sin(state.wavePhase * 0.45);
    const depthWarmth = -state.cyberneticFlow * 90; // far (pulling in) -> deeper/warmer; close -> brighter
    const affectFilter = state.joy * 210 - state.awe * 120;
    const cutoff = Math.max(
      200,
      280 +
        waveBreath * (160 + state.louverStretch * 140) +
        state.windIntensity * 180 +
        state.polarBend * 140 +
        depthWarmth +
        affectFilter
    );

    if (this.droneFilter) {
      if (typeof this.droneFilter.frequency.setTargetAtTime === 'function') {
        this.droneFilter.frequency.setTargetAtTime(cutoff, now, 0.35);
      } else {
        this.droneFilter.frequency.setValueAtTime(cutoff, now);
      }
    }

    if (this.droneAirGain) {
      const airMix = 0.22 + state.polarBend * 0.16 + state.louverStretch * 0.1;
      if (typeof this.droneAirGain.gain.setTargetAtTime === 'function') {
        this.droneAirGain.gain.setTargetAtTime(airMix, now, 0.4);
      } else {
        this.droneAirGain.gain.setValueAtTime(airMix, now);
      }
    }

    // Refined, audible gallery bed level (0.075..0.115)
    const bedLevel =
      0.075 +
      waveBreath * 0.018 +
      state.polarBend * 0.014 +
      state.louverStretch * 0.008 +
      state.attention * 0.008;
    if (this.droneGain) {
      if (typeof this.droneGain.gain.setTargetAtTime === 'function') {
        this.droneGain.gain.setTargetAtTime(bedLevel, now, 0.45);
      } else {
        this.droneGain.gain.setValueAtTime(bedLevel, now);
      }
    }

    // 3. Clap-to-Chime Call & Response (~70ms natural gallery reply!)
    if (this.reading.clapDetected) {
      this.playClapReply(state.colorPhase, nowMs);
    }

    // 3b. Joy / Laughter Sparkle: playful rising 3-note Lydian shimmer (throttled cleanly)
    if (state.joy > 0.52 && nowMs - this.lastJoySparkleMs > 5500) {
      this.lastJoySparkleMs = nowMs;
      this.playTransitionMotif(state.colorPhase + 2, [0, 2, 4], 0.14, 0.11, nowMs);
    }

    // 4. Topological Transition Sound Cues (Zero-Crossfade Acoustic Mutation)
    if (this.prevRide && this.prevRide !== state.ride) {
      if (state.ride === 'color-louvers') {
        // Matrix -> Ondes Elongation: rising luminous fifth
        this.playTransitionMotif(state.colorPhase, [0, 4], 0.15, 0.18, nowMs);
      } else if (state.ride === 'kaleidoscope') {
        // Ondes -> Kaleidoscope Conformal Arc-Bend: open 3-note Lydian bloom
        this.playTransitionMotif(state.colorPhase, [0, 4, 8], 0.16, 0.2, nowMs);
      } else {
        // Kaleidoscope -> Matrix Fracture: delicate descending crystalline cascade
        this.playTransitionMotif(state.colorPhase + 7, [0, -3, -6], 0.14, 0.15, nowMs);
      }
    }
    // Inflection shimmer when conformal bending passes the vertically-sliced circle (polarBend ~ 0.5)
    const polarOverHalf = state.polarBend >= 0.5;
    if (
      this.prevRide !== '' &&
      polarOverHalf &&
      !this.prevPolarHalfCrossed &&
      state.ride === 'kaleidoscope'
    ) {
      this.playTransitionMotif(state.colorPhase + 3, [0, 4], 0.11, 0.16, nowMs);
    }
    this.prevPolarHalfCrossed = polarOverHalf;
    this.prevRide = state.ride;

    // 5. Aperture Matrix 4-Figure Micro-Droplet (Cutout Squares -> Wedges -> Dots -> Target Disks)
    const shapeIdx = Math.floor(((state.shapeMorph % 4) + 4) % 4);
    if (
      this.prevShapeIndex !== -1 &&
      shapeIdx !== this.prevShapeIndex &&
      state.tileFracture > 0.55
    ) {
      this.triggerCalmChime(state.colorPhase + shapeIdx * 2, 0.45, nowMs, false);
    }
    this.prevShapeIndex = shapeIdx;

    // 6. Autonomous suspended-mobile chime cadence (alive even while simply watching!)
    if (this.nextAutoChimeMs === 0) {
      this.nextAutoChimeMs = nowMs + 1600;
    }
    if (nowMs >= this.nextAutoChimeMs) {
      const intervalMs =
        4200 -
        Math.min(1, state.windIntensity * 0.65 + state.entropy * 0.35) * 1650 +
        Math.sin(state.wavePhase * 1.3) * 380;
      this.nextAutoChimeMs = nowMs + Math.max(2100, intervalMs);

      const noteDegree =
        state.colorPhase + Math.sin(state.wavePhase * 0.7) * 3.0;
      // Group presence (2-4 viewers) enriches solo chimes into warm 2-note harmonic intervals!
      this.triggerCalmChime(
        noteDegree,
        0.45 + state.windIntensity * 0.3 + state.attention * 0.2 + state.joy * 0.18,
        nowMs,
        state.viewerCount >= 2
      );
    }
  }

  /**
   * Plays a crisp, luminous 2-note crystalline glass arpeggio ~70ms after a hand clap.
   */
  public playClapReply(colorIndex: number, nowMs: number): void {
    if (this.paused || !this.chimeEnabled || !this.reading.chimePermitted) return;
    const ctx = this.ensureContext();
    if (!ctx || ctx.state !== 'running') return;

    const calmness = this.getCalmness();
    if (calmness < 0.05) return;

    this.lastSoundEmitMs = nowMs;
    this.lastChimeMs = nowMs;

    const now = ctx.currentTime + 0.07; // 70ms natural acoustic call-and-response feel
    const scaleLen = CHIME_SCALE_HZ.length;
    const baseIdx =
      ((Math.floor(colorIndex) % scaleLen) + scaleLen) % scaleLen;
    const replyIdx = (baseIdx + 4) % scaleLen; // Luminous 5th/Lydian interval
    const peakGain = Math.min(0.22, 0.17 * calmness);

    this.scheduleChimeVoice(ctx, CHIME_SCALE_HZ[baseIdx], peakGain, now, 3.0);
    this.scheduleChimeVoice(
      ctx,
      CHIME_SCALE_HZ[replyIdx],
      peakGain * 0.82,
      now + 0.11,
      3.5
    );
  }

  private playTransitionMotif(
    colorIndex: number,
    offsets: number[],
    baseGain: number,
    stepSec: number,
    nowMs: number
  ): void {
    const ctx = this.ensureContext();
    if (!ctx || ctx.state !== 'running') return;
    const calmness = this.getCalmness();
    if (calmness < 0.05) return;

    this.lastSoundEmitMs = nowMs;
    const now = ctx.currentTime;
    const scaleLen = CHIME_SCALE_HZ.length;
    const rootIdx = ((Math.floor(colorIndex) % scaleLen) + scaleLen) % scaleLen;

    offsets.forEach((offset, i) => {
      const idx = (((rootIdx + offset) % scaleLen) + scaleLen) % scaleLen;
      const gain = Math.min(0.2, baseGain * calmness * (1 - i * 0.12));
      this.scheduleChimeVoice(
        ctx,
        CHIME_SCALE_HZ[idx],
        gain,
        now + i * stepSec,
        3.2 + i * 0.25
      );
    });
  }

  /**
   * Play a delicate glass/acrylic chime ONLY when enabled AND the room is calm.
   * When harmonicPair is true, plays a luminous 2-note interval.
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
    this.lastSoundEmitMs = nowMs;

    const calmness = this.getCalmness();
    const peakGain = Math.min(0.18, (0.085 + intensity * 0.085) * calmness);
    if (peakGain < 0.008) return;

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
        peakGain * 0.72,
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
    filter.frequency.setValueAtTime(2800, startTime);

    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.exponentialRampToValueAtTime(peakGain, startTime + 0.03);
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
