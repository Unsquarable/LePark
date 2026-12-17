import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const detectForVideoMock = vi.fn();
const createFromOptionsMock = vi.fn();
const forVisionTasksMock = vi.fn();

vi.mock('@mediapipe/tasks-vision', () => ({
  FilesetResolver: {
    forVisionTasks: (...args: unknown[]) => forVisionTasksMock(...args),
  },
  FaceLandmarker: {
    createFromOptions: (...args: unknown[]) => createFromOptionsMock(...args),
  },
}));

import { VisionEngine, extractAffectFromBlendshapes } from './visionEngine';

function makeSolidFrame(w: number, h: number, r: number, g: number, b: number): Uint8ClampedArray {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    const o = i * 4;
    data[o] = r;
    data[o + 1] = g;
    data[o + 2] = b;
    data[o + 3] = 255;
  }
  return data;
}

function makeFrontalFaceLandmarks(centerX = 0.5, centerY = 0.5, yawShift = 0) {
  const lm = new Array(478).fill(null).map(() => ({ x: centerX, y: centerY, z: 0 }));
  lm[10] = { x: centerX, y: centerY - 0.15, z: 0 }; // forehead
  lm[152] = { x: centerX, y: centerY + 0.15, z: 0 }; // chin
  lm[33] = { x: centerX - 0.1, y: centerY - 0.02, z: 0 }; // left outer eye
  lm[133] = { x: centerX - 0.03, y: centerY - 0.02, z: 0 }; // left inner eye
  lm[362] = { x: centerX + 0.03, y: centerY - 0.02, z: 0 }; // right inner eye
  lm[263] = { x: centerX + 0.1, y: centerY - 0.02, z: 0 }; // right outer eye
  lm[1] = { x: centerX + yawShift, y: centerY + 0.052, z: 0 }; // nose tip
  lm[468] = { x: centerX - 0.065, y: centerY - 0.02, z: 0 }; // left iris
  lm[473] = { x: centerX + 0.065, y: centerY - 0.02, z: 0 }; // right iris
  return lm;
}

describe('VisionEngine — On-Device CV & Multi-User Attention Resilience', () => {
  let currentFrame: Uint8ClampedArray;
  let stopTrackMock: ReturnType<typeof vi.fn>;
  let videoTime = 0;

  beforeEach(() => {
    currentFrame = makeSolidFrame(96, 72, 30, 30, 30);
    stopTrackMock = vi.fn();
    videoTime = 0;

    forVisionTasksMock.mockResolvedValue({});
    createFromOptionsMock.mockResolvedValue({
      detectForVideo: detectForVideoMock,
    });
    detectForVideoMock.mockReturnValue({ faceLandmarks: [] });

    // Mock 2D canvas context on offscreen canvas
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
      drawImage: vi.fn(),
      getImageData: vi.fn(() => ({ data: currentFrame })),
    } as unknown as CanvasRenderingContext2D);

    // Mock HTMLVideoElement.play & readyState/videoWidth
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
    Object.defineProperty(HTMLVideoElement.prototype, 'readyState', {
      get: () => 4,
      configurable: true,
    });
    Object.defineProperty(HTMLVideoElement.prototype, 'videoWidth', {
      get: () => 640,
      configurable: true,
    });
    Object.defineProperty(HTMLVideoElement.prototype, 'currentTime', {
      get: () => videoTime,
      configurable: true,
    });

    Object.defineProperty(navigator, 'mediaDevices', {
      value: {
        getUserMedia: vi.fn().mockResolvedValue({
          getTracks: () => [{ stop: stopTrackMock }],
        }),
      },
      configurable: true,
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('gracefully falls back when camera permission is denied', async () => {
    Object.defineProperty(navigator, 'mediaDevices', {
      value: {
        getUserMedia: vi.fn().mockRejectedValue(new Error('PermissionDenied')),
      },
      configurable: true,
    });

    const engine = new VisionEngine();
    expect(await engine.start()).toBe(false);
    expect(engine.reading.active).toBe(false);
  });

  it('measures dark vs bright indoor luminance and warm vs cool room color temperature', async () => {
    const engine = new VisionEngine();
    expect(await engine.start()).toBe(true);

    // Dark room
    currentFrame = makeSolidFrame(96, 72, 12, 12, 14);
    for (let i = 1; i <= 30; i++) {
      videoTime = i * 0.033;
      engine.update(i * 33);
    }
    const darkLuma = engine.reading.indoorLuminance;
    expect(darkLuma).toBeLessThan(0.15);

    // Bright warm room
    currentFrame = makeSolidFrame(96, 72, 245, 220, 175);
    for (let i = 31; i <= 80; i++) {
      videoTime = i * 0.033;
      engine.update(i * 33);
    }
    expect(engine.reading.indoorLuminance).toBeGreaterThan(0.75);
    expect(engine.reading.roomWarmth).toBeGreaterThan(0.15);

    engine.stop();
    expect(stopTrackMock).toHaveBeenCalledTimes(1);
    expect(engine.reading.active).toBe(false);
  });

  it('increases Spatial Entropy H when many regions of the room move simultaneously', async () => {
    const engine = new VisionEngine();
    await engine.start();

    // Baseline static frame
    currentFrame = makeSolidFrame(96, 72, 80, 80, 80);
    videoTime = 0.033;
    engine.update(33);

    // Alternate checkerboard motion across the entire room (high multiplicity)
    for (let step = 2; step <= 25; step++) {
      const f = makeSolidFrame(96, 72, 80, 80, 80);
      const flip = step % 2 === 0 ? 220 : 20;
      for (let y = 0; y < 72; y += 6) {
        for (let x = 0; x < 96; x += 6) {
          const o = (y * 96 + x) * 4;
          f[o] = f[o + 1] = f[o + 2] = flip;
        }
      }
      currentFrame = f;
      videoTime = step * 0.033;
      engine.update(step * 33);
    }

    expect(engine.reading.motionEnergy).toBeGreaterThan(0.1);
    expect(engine.reading.spatialEntropy).toBeGreaterThan(0.45);
  });

  it('detects frontal attention vs turned-away head and supports multi-user gaze', async () => {
    const engine = new VisionEngine();
    await engine.start();
    // Flush async FaceLandmarker initialization microtasks
    await new Promise((r) => setTimeout(r, 0));
    expect(engine.reading.faceTrackingReady).toBe(true);

    // Two frontal viewers looking at the screen
    detectForVideoMock.mockReturnValue({
      faceLandmarks: [
        makeFrontalFaceLandmarks(0.35, 0.45, 0),
        makeFrontalFaceLandmarks(0.7, 0.55, 0),
      ],
    });

    for (let i = 1; i <= 20; i++) {
      videoTime = i * 0.08;
      engine.update(i * 80);
    }

    expect(engine.reading.viewerCount).toBe(2);
    expect(engine.reading.gazePoints.length).toBe(2);
    expect(engine.reading.attention).toBeGreaterThan(0.7);

    // Viewer turns head sharply away -> attention drops toward 0
    detectForVideoMock.mockReturnValue({
      faceLandmarks: [makeFrontalFaceLandmarks(0.5, 0.5, 0.14)],
    });
    for (let i = 21; i <= 60; i++) {
      videoTime = i * 0.08;
      engine.update(i * 80);
    }
    expect(engine.reading.attention).toBeLessThan(0.1);
  });

  it('continues pixel-field CV gracefully if MediaPipe WASM fails to load', async () => {
    forVisionTasksMock.mockRejectedValueOnce(new Error('WASM offline'));

    const engine = new VisionEngine();
    expect(await engine.start()).toBe(true);
    await Promise.resolve();
    await Promise.resolve();

    expect(engine.reading.faceTrackingReady).toBe(false);
    // Pixel luminance update still works without throwing
    currentFrame = makeSolidFrame(96, 72, 200, 200, 200);
    videoTime = 0.05;
    expect(() => engine.update(50)).not.toThrow();
    expect(engine.reading.indoorLuminance).toBeGreaterThan(0.45);
  });

  it('extracts Joy from Duchenne smile blendshapes and Awe from wide-eyed wonder blendshapes', () => {
    const smile = extractAffectFromBlendshapes([
      { categoryName: 'mouthSmileLeft', score: 0.8 },
      { categoryName: 'mouthSmileRight', score: 0.78 },
      { categoryName: 'cheekSquintLeft', score: 0.55 },
      { categoryName: 'cheekSquintRight', score: 0.52 },
    ]);
    expect(smile.joy).toBeGreaterThan(0.75);
    expect(smile.awe).toBeLessThan(0.15);

    const awe = extractAffectFromBlendshapes([
      { categoryName: 'browInnerUp', score: 0.78 },
      { categoryName: 'eyeWideLeft', score: 0.72 },
      { categoryName: 'eyeWideRight', score: 0.7 },
      { categoryName: 'jawOpen', score: 0.55 },
    ]);
    expect(awe.awe).toBeGreaterThan(0.7);
    expect(awe.joy).toBeLessThan(0.1);

    const neutral = extractAffectFromBlendshapes([
      { categoryName: 'mouthSmileLeft', score: 0.05 },
      { categoryName: 'browInnerUp', score: 0.04 },
    ]);
    expect(neutral.joy).toBe(0);
    expect(neutral.awe).toBe(0);
  });
});
