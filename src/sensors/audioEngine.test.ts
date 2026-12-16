import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { AudioEngine } from './audioEngine';

function createMockWebAudio(bins: number[]) {
  const createdOscillators: Array<{
    type: string;
    frequency: { setValueAtTime: ReturnType<typeof vi.fn> };
    connect: ReturnType<typeof vi.fn>;
    start: ReturnType<typeof vi.fn>;
    stop: ReturnType<typeof vi.fn>;
  }> = [];

  const createdGains: Array<{
    gain: {
      setValueAtTime: ReturnType<typeof vi.fn>;
      exponentialRampToValueAtTime: ReturnType<typeof vi.fn>;
    };
    connect: ReturnType<typeof vi.fn>;
  }> = [];

  const analyserMock = {
    fftSize: 512,
    smoothingTimeConstant: 0.78,
    frequencyBinCount: 256,
    getByteFrequencyData: vi.fn((arr: Uint8Array) => {
      arr.fill(0);
      for (let i = 0; i < Math.min(arr.length, bins.length); i++) {
        arr[i] = bins[i];
      }
    }),
  };

  class MockAudioContext {
    state = 'running';
    currentTime = 1.0;
    destination = {};
    resume = vi.fn(async () => {
      this.state = 'running';
    });
    createMediaStreamSource = vi.fn(() => ({
      connect: vi.fn(),
    }));
    createAnalyser = vi.fn(() => analyserMock);
    createOscillator = vi.fn(() => {
      const osc = {
        type: 'sine',
        frequency: { setValueAtTime: vi.fn() },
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
          exponentialRampToValueAtTime: vi.fn(),
        },
        connect: vi.fn(),
      };
      createdGains.push(g);
      return g;
    });
    createBiquadFilter = vi.fn(() => ({
      type: 'lowpass',
      frequency: { setValueAtTime: vi.fn() },
      connect: vi.fn(),
    }));
  }

  return { MockAudioContext, analyserMock, createdOscillators, createdGains };
}

describe('AudioEngine & Adaptive Acoustic Politeness', () => {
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
    const { MockAudioContext } = createMockWebAudio(bins);
    vi.stubGlobal('AudioContext', MockAudioContext);
    Object.defineProperty(navigator, 'mediaDevices', {
      value: {
        getUserMedia: vi.fn().mockResolvedValue({
          getTracks: () => [{ stop: stopTrackMock }],
        }),
      },
      configurable: true,
    });

    const engine = new AudioEngine();
    expect(await engine.startMic()).toBe(true);

    // Inject strong low-frequency hum (bins 1..13)
    for (let i = 1; i < 14; i++) bins[i] = 220;
    for (let step = 0; step < 10; step++) engine.update();

    expect(engine.reading.lowEnergy).toBeGreaterThan(0.6);
    expect(engine.reading.midEnergy).toBeLessThan(0.05);
    expect(engine.reading.highEnergy).toBeLessThan(0.05);

    engine.stopMic();
    expect(stopTrackMock).toHaveBeenCalledTimes(1);
    expect(engine.reading.active).toBe(false);
    expect(engine.reading.lowEnergy).toBe(0);
  });

  it('NEVER adds to noise: auto-mutes calm chime when room is noisy', async () => {
    const { MockAudioContext, createdOscillators } = createMockWebAudio(bins);
    vi.stubGlobal('AudioContext', MockAudioContext);
    Object.defineProperty(navigator, 'mediaDevices', {
      value: {
        getUserMedia: vi.fn().mockResolvedValue({
          getTracks: () => [{ stop: stopTrackMock }],
        }),
      },
      configurable: true,
    });

    const engine = new AudioEngine();
    await engine.startMic();
    engine.setChimeEnabled(true);

    // Simulate a bustling / noisy room across mid & low bands
    for (let i = 1; i < 90; i++) bins[i] = 160;
    for (let step = 0; step < 80; step++) engine.update();

    expect(engine.reading.ambientNoiseFloor).toBeGreaterThan(0.13);
    expect(engine.reading.chimePermitted).toBe(false);

    // Attempt to trigger chime during noise — MUST NOT synthesize sound
    engine.triggerCalmChime(3, 0.9, 5000);
    expect(createdOscillators).toHaveLength(0);
  });

  it('plays a delicate, throttled chime ONLY when enabled and room is calm', async () => {
    const { MockAudioContext, createdOscillators, createdGains } = createMockWebAudio(bins);
    vi.stubGlobal('AudioContext', MockAudioContext);
    Object.defineProperty(navigator, 'mediaDevices', {
      value: {
        getUserMedia: vi.fn().mockResolvedValue({
          getTracks: () => [{ stop: stopTrackMock }],
        }),
      },
      configurable: true,
    });

    const engine = new AudioEngine();
    await engine.startMic();
    engine.setChimeEnabled(true);

    // Quiet room (ambient floor near 0)
    bins.fill(2);
    for (let step = 0; step < 20; step++) engine.update();
    expect(engine.reading.chimePermitted).toBe(true);

    // First calm chime succeeds (dual oscillator: sine + triangle)
    engine.triggerCalmChime(-5, 0.6, 2000);
    expect(createdOscillators).toHaveLength(2);
    expect(createdGains).toHaveLength(1);

    // Verify gain is strictly gentle (<= 0.055)
    const rampCalls = createdGains[0].gain.exponentialRampToValueAtTime.mock.calls;
    expect(rampCalls[0][0]).toBeLessThanOrEqual(0.055);
    expect(rampCalls[0][0]).toBeGreaterThan(0.004);

    // Immediate second trigger within 1350ms cooldown is ignored (no spam)
    engine.triggerCalmChime(2, 0.8, 2500);
    expect(createdOscillators).toHaveLength(2);

    // After cooldown expires, another gentle chime is permitted
    engine.triggerCalmChime(2, 0.8, 4000);
    expect(createdOscillators).toHaveLength(4);
  });

  it('runs a continuous calm harmonic soundscape + autonomous chime cadence and mutes cleanly when noisy', async () => {
    const { MockAudioContext, createdOscillators, createdGains } = createMockWebAudio(bins);
    vi.stubGlobal('AudioContext', MockAudioContext);
    Object.defineProperty(navigator, 'mediaDevices', {
      value: {
        getUserMedia: vi.fn().mockResolvedValue({
          getTracks: () => [{ stop: stopTrackMock }],
        }),
      },
      configurable: true,
    });

    const engine = new AudioEngine();
    await engine.startMic();
    engine.setChimeEnabled(true);

    // Calm room
    bins.fill(1);
    for (let step = 0; step < 15; step++) engine.update();

    const baseState = {
      colorPhase: 2.5,
      windIntensity: 0.4,
      wavePhase: 1.2,
      turbulence: 0.2,
      attention: 0.5,
      proximityZoom: 0.5,
      polarBend: 0.8,
      louverStretch: 0.1,
      entropy: 0.3,
      ride: 'kaleidoscope',
      gazeX: 0.5,
    };

    // Initializes the 3 continuous harmonic bed oscillators
    engine.updateSoundscape(baseState, 1000);
    expect(createdOscillators).toHaveLength(3);

    // Autonomous chime fires after calm cadence (~1.4s initial wait)
    engine.updateSoundscape(baseState, 2600);
    expect(createdOscillators.length).toBeGreaterThan(3);

    // Noisy room immediately drives politeness bus down to silence (0.0001) and blocks new chimes
    const oscCountBeforeNoise = createdOscillators.length;
    for (let i = 1; i < 90; i++) bins[i] = 180;
    for (let step = 0; step < 80; step++) engine.update();
    expect(engine.reading.chimePermitted).toBe(false);

    engine.updateSoundscape(baseState, 9000);
    expect(createdOscillators).toHaveLength(oscCountBeforeNoise);
    const politenessGainCalls = createdGains[0].gain.setValueAtTime.mock.calls;
    expect(politenessGainCalls[politenessGainCalls.length - 1][0]).toBeCloseTo(0.0001, 4);

    // dispose() stops both mic tracks and the 3 continuous drone oscillators
    engine.dispose();
    expect(stopTrackMock).toHaveBeenCalledTimes(1);
    expect(createdOscillators[0].stop).toHaveBeenCalled();
    expect(createdOscillators[1].stop).toHaveBeenCalled();
    expect(createdOscillators[2].stop).toHaveBeenCalled();
  });
});
