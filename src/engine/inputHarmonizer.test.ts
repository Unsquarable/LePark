import { describe, it, expect } from 'vitest';
import { InputHarmonizer } from './inputHarmonizer';
import { createFallbackEnvironment } from '../sensors/ipEnvironment';
import type { VisionReading } from '../sensors/visionEngine';
import type { AudioReading } from '../sensors/audioEngine';
import type { PointerInput } from './perceptualState';

const BASE_ENV = createFallbackEnvironment();
const BASE_VISION: VisionReading = {
  active: false,
  faceTrackingReady: false,
  indoorLuminance: 0.25,
  roomWarmth: 0,
  flowX: 0,
  flowY: 0,
  motionEnergy: 0,
  spatialEntropy: 0.2,
  centroidX: 0.5,
  centroidY: 0.5,
  attention: 0,
  viewerCount: 0,
  proximity: 0.5,
  joy: 0,
  awe: 0,
  gazePoints: [],
};
const BASE_AUDIO: AudioReading = {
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
const BASE_POINTER: PointerInput = {
  x: 0.5,
  y: 0.5,
  vx: 0,
  vy: 0,
  down: false,
  inside: false,
  lastMoveMs: 0,
  zoomOffset: 0,
};

describe('InputHarmonizer — Ring-Buffer Consolidation & Conflict Resolution', () => {
  it('rejects single-frame sensor spikes so output never jumps abruptly', () => {
    const h = new InputHarmonizer();
    // Settle baseline
    for (let i = 0; i < 40; i++) {
      h.process(0.033, i * 33, i * 0.033, BASE_ENV, BASE_VISION, BASE_AUDIO, BASE_POINTER, 'auto');
    }
    const before = h.process(0.033, 2000, 2.0, BASE_ENV, BASE_VISION, BASE_AUDIO, BASE_POINTER, 'auto');

    // Inject a massive single-frame spike in vision motion, audio, and pointer
    const spiked = h.process(
      0.033,
      2033,
      2.033,
      BASE_ENV,
      { ...BASE_VISION, active: true, flowX: 1, motionEnergy: 1, spatialEntropy: 1 },
      { ...BASE_AUDIO, active: true, midEnergy: 1, spectralDensity: 1 },
      { ...BASE_POINTER, vx: 5, down: true, x: 0.95, y: 0.95 },
      'auto'
    );

    // Per-frame delta must remain small and natural (no jump!)
    expect(Math.abs(spiked.attention - before.attention)).toBeLessThan(0.05);
    expect(Math.abs(spiked.gazeX - before.gazeX)).toBeLessThan(0.05);
    expect(Math.abs(spiked.windX - before.windX)).toBeLessThan(0.08);
    expect(Math.abs(spiked.entropy - before.entropy)).toBeLessThan(0.05);
  });

  it('arbitrates smoothly between conflicting camera gaze and pointer position without snapping', () => {
    const h = new InputHarmonizer();
    const pointerLeft: PointerInput = {
      ...BASE_POINTER,
      x: 0.15,
      y: 0.2,
      down: true,
      inside: true,
      lastMoveMs: 100,
    };

    // Establish pointer focus on left (with heavy museum inertia)
    for (let i = 0; i < 200; i++) {
      h.process(0.033, 100 + i * 33, i * 0.033, BASE_ENV, BASE_VISION, BASE_AUDIO, pointerLeft, 'auto');
    }
    const beforeHandoff = h.process(0.033, 6800, 6.8, BASE_ENV, BASE_VISION, BASE_AUDIO, pointerLeft, 'auto');
    expect(beforeHandoff.gazeX).toBeLessThan(0.25);

    // Camera suddenly acquires viewer looking at right (0.85, 0.8) while pointer is still on left
    const camRight: VisionReading = {
      ...BASE_VISION,
      active: true,
      faceTrackingReady: true,
      viewerCount: 1,
      gazePoints: [{ x: 0.85, y: 0.8, weight: 0.95 }],
    };

    // Frame 1 of handoff MUST NOT jump across the screen
    const firstFrame = h.process(0.033, 6833, 6.833, BASE_ENV, camRight, BASE_AUDIO, pointerLeft, 'auto');
    expect(Math.abs(firstFrame.gazeX - beforeHandoff.gazeX)).toBeLessThan(0.03);

    // Over ~7 seconds of smooth heavy inertia, hands off to camera gaze on the right
    let latest = firstFrame;
    for (let i = 1; i <= 240; i++) {
      latest = h.process(0.033, 6833 + i * 33, 6.833 + i * 0.033, BASE_ENV, camRight, BASE_AUDIO, pointerLeft, 'auto');
    }
    expect(latest.gazeX).toBeGreaterThan(0.75);
  });
});
