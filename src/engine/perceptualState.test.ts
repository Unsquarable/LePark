import { describe, it, expect } from 'vitest';
import { PerceptualEngine, type PointerInput } from './perceptualState';
import { createFallbackEnvironment, type IpEnvironmentData } from '../sensors/ipEnvironment';
import type { VisionReading } from '../sensors/visionEngine';
import type { AudioReading } from '../sensors/audioEngine';

function makeEnv(overrides: Partial<IpEnvironmentData> = {}): IpEnvironmentData {
  return {
    ...createFallbackEnvironment(),
    outdoorLuminance: 0.9,
    windSpeedKmh: 12,
    windDirectionDeg: 90,
    ...overrides,
  };
}

function makeVision(overrides: Partial<VisionReading> = {}): VisionReading {
  return {
    active: false,
    faceTrackingReady: false,
    indoorLuminance: 0.25,
    roomWarmth: 0,
    flowX: 0,
    flowY: 0,
    motionEnergy: 0,
    spatialEntropy: 0.15,
    centroidX: 0.5,
    centroidY: 0.5,
    attention: 0,
    viewerCount: 0,
    proximity: 0.5,
    joy: 0,
    awe: 0,
    gazePoints: [],
    ...overrides,
  };
}

function makeAudio(overrides: Partial<AudioReading> = {}): AudioReading {
  return {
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
    ...overrides,
  };
}

function makePointer(overrides: Partial<PointerInput> = {}): PointerInput {
  return {
    x: 0.5,
    y: 0.5,
    vx: 0,
    vy: 0,
    down: false,
    inside: false,
    lastMoveMs: 0,
    ...overrides,
  };
}

describe('PerceptualEngine — Four-Axis Model & Physics Resilience', () => {
  it('Axis I: locks onto primary & secondary viewer gaze in Attention mode, returns to Mirror when absent', () => {
    const engine = new PerceptualEngine();
    const env = makeEnv();
    const audio = makeAudio();
    const pointer = makePointer();

    // Two viewers looking at different screen spots
    const visionLooking = makeVision({
      active: true,
      faceTrackingReady: true,
      viewerCount: 2,
      gazePoints: [
        { x: 0.25, y: 0.75, weight: 0.6 },
        { x: 0.8, y: 0.3, weight: 0.95 },
      ],
    });

    for (let i = 0; i < 240; i++) {
      engine.update(0.033, i * 33, env, visionLooking, audio, pointer);
    }

    // Highest-weight viewer becomes primary gaze focus
    expect(engine.state.attention).toBeGreaterThan(0.8);
    expect(engine.state.gazeX).toBeCloseTo(0.8, 1);
    expect(engine.state.gazeY).toBeCloseTo(0.3, 1);
    expect(engine.state.secondaryGazeWeight).toBeGreaterThan(0.45);
    expect(engine.state.viewerCount).toBe(2);

    // Viewers look away -> decays cleanly back to Room Mirror (A -> 0)
    const visionAway = makeVision({
      active: true,
      faceTrackingReady: true,
      viewerCount: 0,
      gazePoints: [],
    });
    for (let i = 240; i < 480; i++) {
      engine.update(0.033, i * 33, env, visionAway, audio, pointer);
    }
    expect(engine.state.attention).toBeLessThan(0.06);
  });

  it('Axis I fallback: pointer press emulates optical pull when camera is off', () => {
    const engine = new PerceptualEngine();
    const env = makeEnv();
    const vision = makeVision({ active: false });
    const audio = makeAudio();
    const pointer = makePointer({ x: 0.2, y: 0.8, down: true, inside: true, lastMoveMs: 100 });

    for (let i = 0; i < 180; i++) {
      engine.update(0.033, 100 + i * 33, env, vision, audio, pointer);
    }

    expect(engine.state.attention).toBeGreaterThan(0.8);
    expect(engine.state.gazeX).toBeCloseTo(0.2, 1);
    expect(engine.state.gazeY).toBeCloseTo(0.8, 1);
  });

  it('Axis II: bright outside + dark inside triggers strong Chiaroscuro shafts; bright+bright triggers White Cube', () => {
    const engine = new PerceptualEngine();
    const audio = makeAudio();
    const pointer = makePointer();

    // Bright outside (0.95) + dark inside (0.08)
    const brightDay = makeEnv({ outdoorLuminance: 0.95 });
    const darkRoom = makeVision({ active: true, indoorLuminance: 0.08 });
    for (let i = 0; i < 90; i++) {
      engine.update(0.033, i * 33, brightDay, darkRoom, audio, pointer);
    }
    expect(engine.state.photometricDiff).toBeGreaterThan(0.75);
    expect(engine.state.chiaroscuro).toBeGreaterThan(0.85);
    expect(engine.state.galleryLightness).toBeLessThan(0.2);

    // Bright outside (0.95) + bright inside (0.88) -> Modernist White Cube
    const brightRoom = makeVision({ active: true, indoorLuminance: 0.88 });
    for (let i = 90; i < 240; i++) {
      engine.update(0.033, i * 33, brightDay, brightRoom, audio, pointer);
    }
    expect(engine.state.galleryLightness).toBeGreaterThan(0.85);
    expect(engine.state.chiaroscuro).toBeLessThan(0.25);

    // Atmosphere overrides work deterministically
    engine.atmosphereOverride = 'nocturnal';
    for (let i = 240; i < 360; i++) {
      engine.update(0.033, i * 33, brightDay, brightRoom, audio, pointer);
    }
    expect(engine.state.galleryLightness).toBeLessThan(0.12);
    expect(engine.state.chiaroscuro).toBeLessThan(0.1);
  });

  it('Axes III & IV: noisy room + distributed motion elevate turbulence and Spatial Entropy H', () => {
    const engine = new PerceptualEngine();
    const env = makeEnv({ windSpeedKmh: 28, windDirectionDeg: 90 });
    const busyVision = makeVision({
      active: true,
      flowX: 0.8,
      motionEnergy: 0.7,
      spatialEntropy: 0.85,
    });
    const busyAudio = makeAudio({
      active: true,
      lowEnergy: 0.6,
      midEnergy: 0.75,
      highEnergy: 0.5,
      spectralDensity: 0.8,
      transient: 0.9,
    });
    const pointer = makePointer();

    for (let i = 0; i < 120; i++) {
      engine.update(0.033, i * 33, env, busyVision, busyAudio, pointer);
    }

    expect(engine.state.windX).toBeGreaterThan(0.65);
    expect(engine.state.turbulence).toBeGreaterThan(0.6);
    expect(engine.state.entropy).toBeGreaterThan(0.7);
    expect(engine.state.transientPulse).toBeGreaterThan(0.5);
  });

  it('Axis III smooth wind inertia: pointer gust accelerates air gradually rather than jittering instantaneously', () => {
    const engine = new PerceptualEngine();
    const env = makeEnv({ windSpeedKmh: 0 });
    const vision = makeVision();
    const audio = makeAudio();

    // Settle at rest
    for (let i = 0; i < 60; i++) {
      engine.update(0.033, i * 33, env, vision, audio, makePointer());
    }
    const restWind = engine.state.windX;

    // Single sudden pointer gust -> wind responds gently on frame 1 (no harsh snap)
    engine.update(0.033, 2000, env, vision, audio, makePointer({ vx: 2.0, inside: true }));
    const frame1Delta = Math.abs(engine.state.windX - restWind);
    expect(frame1Delta).toBeLessThan(0.05);

    // Sustained air push builds smooth momentum over time
    for (let i = 1; i <= 110; i++) {
      engine.update(0.033, 2000 + i * 33, env, vision, audio, makePointer({ vx: 2.0, inside: true }));
    }
    expect(engine.state.windX).toBeGreaterThan(0.35);
  });

  it('cycles continuous morphing chapters (morph-matrix -> color-louvers -> kaleidoscope) cleanly', () => {
    const engine = new PerceptualEngine();
    expect(engine.state.ride).toBe('morph-matrix');
    expect(engine.cycleRide()).toBe('color-louvers');
    expect(engine.cycleRide()).toBe('kaleidoscope');
    expect(engine.cycleRide()).toBe('morph-matrix');

    engine.setStageFocus(2);
    const env = makeEnv();
    for (let i = 0; i < 400; i++) {
      engine.update(0.033, i * 33, env, makeVision(), makeAudio(), makePointer());
      const sum =
        engine.state.rideWeights[0] +
        engine.state.rideWeights[1] +
        engine.state.rideWeights[2];
      expect(sum).toBeCloseTo(1, 5);
    }
    expect(engine.state.ride).toBe('color-louvers');
    expect(engine.state.rideWeights[1]).toBeGreaterThan(0.95);
    expect(engine.state.rideWeights[0]).toBeLessThan(0.05);
    expect(engine.state.rideWeights[2]).toBeLessThan(0.05);
    expect(engine.state.wavePhase).toBeGreaterThan(1.0);
    expect(engine.state.shapeMorph).toBeGreaterThan(0.2);
  });

  it('applies cybernetic negative-feedback zoom (sucks in when far, recedes when close) and gesture zoomOffset', () => {
    const engine = new PerceptualEngine();
    const env = makeEnv();
    const audio = makeAudio();

    // Viewer steps CLOSE (proximity = 0.95) -> sculpture RECEDES (proximityZoom -> low, flow < 0)
    // AND signed kaleidoPhase reverses negatively (pushes rings OUTWARD!)
    const closeVision = makeVision({
      active: true,
      faceTrackingReady: true,
      viewerCount: 1,
      proximity: 0.95,
    });
    for (let i = 0; i < 220; i++) {
      engine.update(0.033, i * 33, env, closeVision, audio, makePointer());
    }
    expect(engine.state.proximityZoom).toBeLessThan(0.18);
    expect(engine.state.cyberneticFlow).toBeLessThan(-0.6);
    const phaseBeforeOut = engine.state.kaleidoPhase;
    for (let i = 220; i < 260; i++) {
      engine.update(0.033, i * 33, env, closeVision, audio, makePointer());
    }
    expect(engine.state.kaleidoPhase).toBeLessThan(phaseBeforeOut);

    // Viewer steps FAR AWAY (proximity = 0.05) -> sculpture SUCKS YOU IN (proximityZoom -> high, flow > 0)
    // AND signed kaleidoPhase advances positively (pushes rings INWARD!)
    const farVision = makeVision({
      active: true,
      faceTrackingReady: true,
      viewerCount: 1,
      proximity: 0.05,
    });
    for (let i = 260; i < 520; i++) {
      engine.update(0.033, i * 33, env, farVision, audio, makePointer());
    }
    expect(engine.state.proximityZoom).toBeGreaterThan(0.82);
    expect(engine.state.cyberneticFlow).toBeGreaterThan(0.6);
    const phaseBeforeIn = engine.state.kaleidoPhase;
    for (let i = 520; i < 560; i++) {
      engine.update(0.033, i * 33, env, farVision, audio, makePointer());
    }
    expect(engine.state.kaleidoPhase).toBeGreaterThan(phaseBeforeIn);

    // Pinch/wheel zoom gesture still maps directly when camera is off
    for (let i = 560; i < 800; i++) {
      engine.update(0.033, i * 33, env, makeVision(), audio, makePointer({ zoomOffset: 0.45 }));
    }
    expect(engine.state.proximityZoom).toBeGreaterThan(0.82);
  });

  it('remains numerically stable under extreme dt values (tab backgrounding, zero, negative)', () => {
    const engine = new PerceptualEngine();
    const env = makeEnv();
    const vision = makeVision({ active: true, spatialEntropy: 0.5 });
    const audio = makeAudio({ active: true, midEnergy: 0.5, transient: 0.8 });
    const pointer = makePointer({ vx: 100, vy: -100 });

    for (const badDt of [0, -5, 0.00001, 30, 3600]) {
      const s = engine.update(badDt, 1000, env, vision, audio, pointer);
      expect(Number.isFinite(s.attention)).toBe(true);
      expect(Number.isFinite(s.chiaroscuro)).toBe(true);
      expect(Number.isFinite(s.galleryLightness)).toBe(true);
      expect(Number.isFinite(s.entropy)).toBe(true);
      expect(Number.isFinite(s.windX)).toBe(true);
      expect(Number.isFinite(s.colorPhase)).toBe(true);
      expect(s.attention).toBeGreaterThanOrEqual(0);
      expect(s.attention).toBeLessThanOrEqual(1);
      expect(s.entropy).toBeGreaterThanOrEqual(0);
      expect(s.entropy).toBeLessThanOrEqual(1);
    }
  });
});
