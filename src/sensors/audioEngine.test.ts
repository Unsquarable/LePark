import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { AudioEngine, classifyAudioCategories } from './audioEngine';

vi.mock('@mediapipe/tasks-audio', () => ({
  FilesetResolver: {
    forAudioTasks: vi.fn().mockRejectedValue(new Error('offline in unit test')),
  },
  AudioClassifier: {
    createFromOptions: vi.fn(),
  },
}));

function createMockWebAudio(bins: number[], timeSamples?: { rms: number }) {
  const createdOscillators: Array<{
    type: string;
    frequency: {
      setValueAtTime: ReturnType<typeof vi.fn>;
      setTargetAtTime: ReturnType<typeof vi.fn>;
    };
    connect: ReturnType<typeof vi.fn>;
    start: ReturnType<typeof vi.fn>;
    stop: ReturnType<typeof vi.fn>;
  }> = [];

  const createdGains: Array<{
    gain: {
      setValueAtTime: ReturnType<typeof vi.fn>;
      setTargetAtTime: ReturnType<typeof vi.fn>;
      exponentialRampToValueAtTime: ReturnType<typeof vi.fn>;
    };
    connect: ReturnType<typeof vi.fn>;
  }> = [];

  const analyserMock = {
    fftSize: 512,
    smoothingTimeConstant: 0.72,
    frequencyBinCount: 256,
    getByteFrequencyData: vi.fn((arr: Uint8Array) => {
      arr.fill(0);
      for (let i = 0; i < Math.min(arr.length, bins.length); i++) {
        arr[i] = bins[i];
      }
    }),
    getFloatTimeDomainData: timeSamples
      ? vi.fn((arr: Float32Array) => {
          arr.fill(timeSamples.rms);
        })
      : undefined,
  };

  class MockAudioContext {
    state = 'running';
    currentTime = 1.0;
    destination = {};
    resume = vi.fn(async () => {
      this.state = 'running';
    });
    suspend = vi.fn(async () => {
      this.state = 'suspended';
    });
    createMediaStreamSource = vi.fn(() => ({
      connect: vi.fn(),
    }));
    createAnalyser = vi.fn(() => analyserMock);
    createOscillator = vi.fn(() => {
      const osc = {
        type: 'sine',
        frequency: {
          setValueAtTime: vi.fn(),
          setTargetAtTime: vi.fn(),
        },
        connect: vi.fn(),
        start: vi.fn(),
        stop: vi.fn(),
      };
      createdOscillators.push(osc);
      return osc;
    });
    createGain = vi.fn(() => {
      const g = {
        gain: {
          setValueAtTime: vi.fn(),
          setTargetAtTime: vi.fn(),
          exponentialRampToValueAtTime: vi.fn(),
        },
        connect: vi.fn(),
      };
      createdGains.push(g);
      return g;
    });
    createBiquadFilter = vi.fn(() => ({
      type: 'lowpass',
      frequency: {
        setValueAtTime: vi.fn(),
        setTargetAtTime: vi.fn(),
      },
      connect: vi.fn(),
    }));
  }

  return { MockAudioContext, analyserMock, createdOscillators, createdGains };
}

function makeSoundscapeState(overrides: Partial<Parameters<AudioEngine['updateSoundscape']>[0]> = {}) {
  return {
    colorPhase: 2.5,
    windIntensity: 0.4,
    wavePhase: 1.2,
    turbulence: 0.2,
    attention: 0.5,
    proximityZoom: 0.5,
    cyberneticFlow: 0.0,
    polarBend: 0.8,
    louverStretch: 0.1,
    tileFracture: 0.1,
    shapeMorph: 0.5,
    entropy: 0.3,
    ride: 'kaleidoscope',
    gazeX: 0.5,
    joy: 0,
    awe: 0,
    viewerCount: 1,
    ...overrides,
  };
}

describe('AudioEngine — Calibrated Politeness, Clap Reply & Harmonised Soundscape', () => {
  let stopTrackMock: ReturnType<typeof vi.fn>;
  let bins: number[];

  beforeEach(() => {
    bins = new Array(256).fill(0);
    stopTrackMock = vi.fn();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('gracefully handles missing navigator.mediaDevices or denied mic permission', async () => {
    const original = navigator.mediaDevices;
    Object.defineProperty(navigator, 'mediaDevices', {
      value: undefined,
      configurable: true,
    });

    const engine = new AudioEngine();
    expect(await engine.startMic()).toBe(false);
    expect(engine.reading.active).toBe(false);

    Object.defineProperty(navigator, 'mediaDevices', {
      value: {
        getUserMedia: vi.fn().mockRejectedValue(new Error('NotAllowedError')),
      },
      configurable: true,
    });
    expect(await engine.startMic()).toBe(false);
    expect(engine.reading.active).toBe(false);

    Object.defineProperty(navigator, 'mediaDevices', {
      value: original,
      configurable: true,
    });
  });

  it('separates low hum, mid bustle, and high shimmer and stops tracks cleanly', async () => {
    const { MockAudioContext } = createMockWebAudio(bins, { rms: 0.01 });
    vi.stubGlobal('AudioContext', MockAudioContext);
    Object.defineProperty(navigator, 'mediaDevices', {
      value: {
        getUserMedia: vi.fn().mockResolvedValue({
          getTracks: () => [{ stop: stopTrackMock, enabled: true }],
        }),
      },
      configurable: true,
    });

    const engine = new AudioEngine();
    expect(await engine.startMic()).toBe(true);

    // Inject strong low-frequency hum (bins 1..13)
    for (let i = 1; i < 14; i++) bins[i] = 220;
    for (let step = 0; step < 10; step++) engine.update(1000 + step * 16);

    expect(engine.reading.lowEnergy).toBeGreaterThan(0.6);
    expect(engine.reading.midEnergy).toBeLessThan(0.05);
    expect(engine.reading.highEnergy).toBeLessThan(0.05);

    engine.stopMic();
    expect(stopTrackMock).toHaveBeenCalledTimes(1);
    expect(engine.reading.active).toBe(false);
    expect(engine.reading.lowEnergy).toBe(0);
  });

  it('stays audible in a quiet room with realistic laptop mic floor (never falsely mutes)', async () => {
    const timeState = { rms: 0.014 }; // realistic silent-room MacBook mic RMS
    const { MockAudioContext } = createMockWebAudio(bins, timeState);
    vi.stubGlobal('AudioContext', MockAudioContext);
    Object.defineProperty(navigator, 'mediaDevices', {
      value: {
        getUserMedia: vi.fn().mockResolvedValue({
          getTracks: () => [{ stop: stopTrackMock, enabled: true }],
        }),
      },
      configurable: true,
    });

    const engine = new AudioEngine();
    await engine.startMic();
    engine.setChimeEnabled(true);

    // Even with elevated raw FFT floor bytes (~100), true RMS stays calm (0.014)
    bins.fill(100);
    for (let step = 0; step < 120; step++) engine.update(1000 + step * 16);

    expect(engine.reading.ambientNoiseFloor).toBeLessThan(0.03);
    expect(engine.reading.chimePermitted).toBe(true);
  });

  it('NEVER adds to sustained noise: auto-mutes calm soundscape & chimes when room is genuinely noisy', async () => {
    const timeState = { rms: 0.14 }; // genuinely loud sustained room chatter/music
    const { MockAudioContext, createdOscillators } = createMockWebAudio(bins, timeState);
    vi.stubGlobal('AudioContext', MockAudioContext);
    Object.defineProperty(navigator, 'mediaDevices', {
      value: {
        getUserMedia: vi.fn().mockResolvedValue({
          getTracks: () => [{ stop: stopTrackMock, enabled: true }],
        }),
      },
      configurable: true,
    });

    const engine = new AudioEngine();
    await engine.startMic();
    engine.setChimeEnabled(true);

    for (let i = 1; i < 90; i++) bins[i] = 160;
    for (let step = 0; step < 120; step++) engine.update(1000 + step * 16);

    expect(engine.reading.ambientNoiseFloor).toBeGreaterThan(0.065);
    expect(engine.reading.chimePermitted).toBe(false);

    // Attempt to trigger chime during sustained noise — MUST NOT synthesize sound
    engine.triggerCalmChime(3, 0.9, 5000);
    expect(createdOscillators).toHaveLength(0);
  });

  it('detects a crisp hand clap, replies with a 2-note crystalline chime, and suppresses self-echo', async () => {
    const timeState = { rms: 0.01 };
    const { MockAudioContext, createdOscillators } = createMockWebAudio(bins, timeState);
    vi.stubGlobal('AudioContext', MockAudioContext);
    Object.defineProperty(navigator, 'mediaDevices', {
      value: {
        getUserMedia: vi.fn().mockResolvedValue({
          getTracks: () => [{ stop: stopTrackMock, enabled: true }],
        }),
      },
      configurable: true,
    });

    const engine = new AudioEngine();
    await engine.startMic();
    engine.setChimeEnabled(true);

    // Settle calm room baseline
    bins.fill(4);
    for (let step = 0; step < 30; step++) engine.update(1000 + step * 16);
    engine.updateSoundscape(makeSoundscapeState(), 1500); // creates 3 drone oscillators
    const oscBeforeClap = createdOscillators.length;
    expect(oscBeforeClap).toBe(3);

    // Inject crisp broadband mid/high clap spike
    for (let i = 16; i < 120; i++) bins[i] = 210;
    timeState.rms = 0.22;
    const reading = engine.update(2200);
    expect(reading.clapDetected).toBe(true);
    // Single clap must NOT trip the sustained-noise mute
    expect(reading.chimePermitted).toBe(true);

    // updateSoundscape replies with a 2-note chime arpeggio (+4 oscillators)
    engine.updateSoundscape(makeSoundscapeState(), 2200);
    expect(createdOscillators.length).toBe(oscBeforeClap + 4);

    // Immediate speaker echo 120ms later is locked out (no feedback loop!)
    const echoReading = engine.update(2320);
    expect(echoReading.clapDetected).toBe(false);
  });

  it('plays harmonised transition motifs, figure droplets, and disposes cleanly', async () => {
    const timeState = { rms: 0.01 };
    const { MockAudioContext, createdOscillators, createdGains } = createMockWebAudio(bins, timeState);
    vi.stubGlobal('AudioContext', MockAudioContext);
    Object.defineProperty(navigator, 'mediaDevices', {
      value: {
        getUserMedia: vi.fn().mockResolvedValue({
          getTracks: () => [{ stop: stopTrackMock, enabled: true }],
        }),
      },
      configurable: true,
    });

    const engine = new AudioEngine();
    await engine.startMic();
    engine.setChimeEnabled(true);

    bins.fill(2);
    for (let step = 0; step < 15; step++) engine.update(1000 + step * 16);

    // Start in Aperture Matrix (initializes 3 drone oscillators)
    engine.updateSoundscape(
      makeSoundscapeState({ ride: 'morph-matrix', tileFracture: 1, polarBend: 0, shapeMorph: 0.5 }),
      1000
    );
    expect(createdOscillators).toHaveLength(3);

    // Crossing figure boundary (0 -> 1) emits a single figure droplet (+2 oscs)
    engine.updateSoundscape(
      makeSoundscapeState({ ride: 'morph-matrix', tileFracture: 1, polarBend: 0, shapeMorph: 1.1 }),
      2600
    );
    const afterDroplet = createdOscillators.length;
    expect(afterDroplet).toBeGreaterThan(3);

    // Transitioning to Ondes Ribbons plays a 2-note rising motif (+4 oscs)
    engine.updateSoundscape(
      makeSoundscapeState({ ride: 'color-louvers', tileFracture: 0, louverStretch: 1, polarBend: 0 }),
      3000
    );
    expect(createdOscillators.length).toBe(afterDroplet + 4);

    // Noisy room smoothly mutes politeness bus
    timeState.rms = 0.16;
    for (let i = 1; i < 90; i++) bins[i] = 180;
    for (let step = 0; step < 120; step++) engine.update(4000 + step * 16);
    expect(engine.reading.chimePermitted).toBe(false);

    engine.updateSoundscape(makeSoundscapeState(), 9000);
    const politenessCalls = createdGains[0].gain.setTargetAtTime.mock.calls;
    expect(politenessCalls[politenessCalls.length - 1][0]).toBeCloseTo(0.0001, 4);

    // dispose() stops mic tracks and all 3 drone oscillators
    engine.dispose();
    expect(stopTrackMock).toHaveBeenCalledTimes(1);
    expect(createdOscillators[0].stop).toHaveBeenCalled();
    expect(createdOscillators[1].stop).toHaveBeenCalled();
    expect(createdOscillators[2].stop).toHaveBeenCalled();
  });

  it('classifies YAMNet audio categories into Joy (laughter), Awe (gasp), Social Chatter, and Clapping', () => {
    const laugh = classifyAudioCategories([
      { categoryName: 'Laughter', score: 0.62 },
      { categoryName: 'Chatter', score: 0.44 },
    ]);
    expect(laugh.audioJoy).toBeGreaterThan(0.8);
    expect(laugh.happyChatter).toBeCloseTo(0.44, 2);
    expect(laugh.audioAwe).toBe(0);

    const gasp = classifyAudioCategories([
      { categoryName: 'Gasp', score: 0.55 },
      { categoryName: 'Clapping', score: 0.7 },
    ]);
    expect(gasp.audioAwe).toBeGreaterThan(0.8);
    expect(gasp.applauseClap).toBeCloseTo(0.7, 2);
  });
});
