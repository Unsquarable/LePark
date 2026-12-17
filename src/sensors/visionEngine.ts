import { FaceLandmarker, FilesetResolver } from '@mediapipe/tasks-vision';

export interface GazePoint {
  /** Normalized screen X in [0..1] (0 = left, 1 = right, mirrored for natural interaction) */
  x: number;
  /** Normalized screen Y in [0..1] (0 = bottom, 1 = top) */
  y: number;
  /** Attention intensity for this viewer [0..1] */
  weight: number;
}

export interface VisionReading {
  active: boolean;
  faceTrackingReady: boolean;
  /** Ambient indoor luminance from camera [0..1] */
  indoorLuminance: number;
  /** Warmth tint [-1 cool .. +1 warm] */
  roomWarmth: number;
  /** Directional optical-flow gust vector */
  flowX: number;
  flowY: number;
  /** Overall motion magnitude [0..1] */
  motionEnergy: number;
  /** Spatial entropy [0..1]: how many distinct regions of the room are moving */
  spatialEntropy: number;
  /** Motion centroid in [0..1] */
  centroidX: number;
  centroidY: number;
  /** Detected viewer attention [0..1] */
  attention: number;
  /** Number of detected faces */
  viewerCount: number;
  /** Apparent viewer proximity [0 = far away .. 0.5 = neutral .. 1 = close up] */
  proximity: number;
  /** Detected collective visual joy / genuine smile across faces [0..1] */
  joy: number;
  /** Detected collective visual awe / wide-eyed wonder across faces [0..1] */
  awe: number;
  /** Active gaze focal points (up to 4 viewers) */
  gazePoints: GazePoint[];
}

export interface BlendshapeCategory {
  categoryName: string;
  score: number;
}

/**
 * Pure helper mapping MediaPipe ARKit face blendshapes to normalized Joy & Awe [0..1].
 * - Joy: Duchenne smile (mouthSmileLeft/Right + cheekSquintLeft/Right)
 * - Awe: Wide-eyed wonder (browInnerUp + eyeWideLeft/Right + jawOpen)
 */
export function extractAffectFromBlendshapes(
  categories: BlendshapeCategory[]
): { joy: number; awe: number } {
  const map: Record<string, number> = {};
  for (const c of categories) {
    map[c.categoryName] = c.score;
  }

  const smile =
    ((map.mouthSmileLeft ?? 0) + (map.mouthSmileRight ?? 0)) * 0.5;
  const cheek =
    ((map.cheekSquintLeft ?? 0) + (map.cheekSquintRight ?? 0)) * 0.5;
  // Genuine smile combines lip corners with gentle cheek lift
  const rawJoy = smile * 0.78 + cheek * 0.42;
  const joy = Math.max(0, Math.min(1, (rawJoy - 0.14) / 0.58));

  const browUp =
    (map.browInnerUp ?? 0) * 0.6 +
    ((map.browOuterUpLeft ?? 0) + (map.browOuterUpRight ?? 0)) * 0.2;
  const eyeWide =
    ((map.eyeWideLeft ?? 0) + (map.eyeWideRight ?? 0)) * 0.5;
  const jawOpen = map.jawOpen ?? 0;
  // Suppress awe slightly when laughing widely with mouth open
  const rawAwe = (browUp * 0.48 + eyeWide * 0.42 + jawOpen * 0.32) * (1 - joy * 0.45);
  const awe = Math.max(0, Math.min(1, (rawAwe - 0.14) / 0.52));

  return { joy, awe };
}

const PROC_W = 96;
const PROC_H = 72;
const GRID_X = 8;
const GRID_Y = 6;

export class VisionEngine {
  private video: HTMLVideoElement | null = null;
  private stream: MediaStream | null = null;
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private prevLuma: Float32Array | null = null;
  private landmarker: FaceLandmarker | null = null;
  private landmarkerLoading = false;
  private lastVideoTime = -1;
  private lastPixelProcessMs = -1000;
  private lastFaceProcessMs = -1000;
  private paused = false;
  private resumeOnFocus = false;

  // Smoothed face/attention/affect state
  private rawAttention = 0;
  private rawProximity = 0.5;
  private rawJoy = 0;
  private rawAwe = 0;
  private gazePoints: GazePoint[] = [];
  private viewerCount = 0;

  public reading: VisionReading = {
    active: false,
    faceTrackingReady: false,
    indoorLuminance: 0.45,
    roomWarmth: 0,
    flowX: 0,
    flowY: 0,
    motionEnergy: 0,
    spatialEntropy: 0.12,
    centroidX: 0.5,
    centroidY: 0.5,
    attention: 0,
    viewerCount: 0,
    proximity: 0.5,
    joy: 0,
    awe: 0,
    gazePoints: [],
  };

  constructor() {
    this.canvas = document.createElement('canvas');
    this.canvas.width = PROC_W;
    this.canvas.height = PROC_H;
    const ctx = this.canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('Could not create offscreen CV canvas');
    this.ctx = ctx;
  }

  public async start(existingStream?: MediaStream): Promise<boolean> {
    this.paused = false;
    this.resumeOnFocus = false;
    if (this.reading.active) return true;
    if (!existingStream && (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia)) {
      return false;
    }

    try {
      this.stream =
        existingStream ??
        (await navigator.mediaDevices.getUserMedia({
          video: {
            width: { ideal: 320 },
            height: { ideal: 240 },
            facingMode: 'user',
          },
          audio: false,
        }));

      const video = document.createElement('video');
      video.srcObject = this.stream;
      video.muted = true;
      video.playsInline = true;
      await video.play();

      this.video = video;
      this.prevLuma = null;
      this.reading.active = true;

      // Load MediaPipe FaceLandmarker asynchronously (100% on-device WASM)
      void this.initFaceLandmarker();
      return true;
    } catch {
      this.stop();
      return false;
    }
  }

  private async initFaceLandmarker(): Promise<void> {
    if (this.landmarker || this.landmarkerLoading) return;
    this.landmarkerLoading = true;
    try {
      const vision = await FilesetResolver.forVisionTasks(
        'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm'
      );
      this.landmarker = await FaceLandmarker.createFromOptions(vision, {
        baseOptions: {
          modelAssetPath:
            'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task',
          delegate: 'GPU',
        },
        runningMode: 'VIDEO',
        numFaces: 4,
        minFaceDetectionConfidence: 0.45,
        minFacePresenceConfidence: 0.45,
        minTrackingConfidence: 0.45,
        outputFaceBlendshapes: true,
        outputFacialTransformationMatrixes: false,
      });
      this.reading.faceTrackingReady = true;
    } catch {
      // Graceful fallback: pixel-field CV continues uninterrupted
      this.reading.faceTrackingReady = false;
    } finally {
      this.landmarkerLoading = false;
    }
  }

  public stop(): void {
    this.resumeOnFocus = false;
    this.releaseStream();
  }

  /**
   * Pauses camera capture when the window loses focus, turning off the hardware stream
   * while remembering whether to resume automatically when focus returns.
   */
  public pause(): void {
    if (this.paused) return;
    this.paused = true;
    if (this.reading.active) {
      this.resumeOnFocus = true;
      this.releaseStream();
    }
  }

  /**
   * Resumes camera capture when the window regains focus if it was active prior to pause.
   */
  public async resume(): Promise<boolean> {
    if (!this.paused) return this.reading.active;
    this.paused = false;
    if (this.resumeOnFocus) {
      this.resumeOnFocus = false;
      return this.start();
    }
    return false;
  }

  private releaseStream(): void {
    this.reading.active = false;
    this.reading.attention = 0;
    this.reading.viewerCount = 0;
    this.reading.proximity = 0.5;
    this.reading.joy = 0;
    this.reading.awe = 0;
    this.reading.gazePoints = [];
    this.reading.flowX = 0;
    this.reading.flowY = 0;
    this.reading.motionEnergy = 0;
    this.rawAttention = 0;
    this.rawProximity = 0.5;
    this.rawJoy = 0;
    this.rawAwe = 0;
    this.gazePoints = [];
    this.viewerCount = 0;

    if (this.stream) {
      for (const track of this.stream.getTracks()) {
        track.stop();
      }
      this.stream = null;
    }
    if (this.video) {
      this.video.srcObject = null;
      this.video = null;
    }
    this.prevLuma = null;
  }

  public update(nowMs: number): VisionReading {
    if (
      !this.reading.active ||
      !this.video ||
      this.video.readyState < 2 ||
      this.video.videoWidth === 0
    ) {
      return this.reading;
    }

    if (this.video.currentTime === this.lastVideoTime) {
      return this.reading;
    }
    this.lastVideoTime = this.video.currentTime;

    // 1. Pixel-field CV throttled to ~11fps (90ms) — springs smooth everything seamlessly
    if (nowMs - this.lastPixelProcessMs >= 90) {
      this.lastPixelProcessMs = nowMs;
      this.ctx.drawImage(this.video, 0, 0, PROC_W, PROC_H);
    const frame = this.ctx.getImageData(0, 0, PROC_W, PROC_H).data;
    const totalPixels = PROC_W * PROC_H;
    const luma = new Float32Array(totalPixels);

    let sumLuma = 0;
    let sumR = 0;
    let sumB = 0;

    for (let i = 0; i < totalPixels; i++) {
      const o = i * 4;
      const r = frame[o] / 255;
      const g = frame[o + 1] / 255;
      const b = frame[o + 2] / 255;
      const y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      luma[i] = y;
      sumLuma += y;
      sumR += r;
      sumB += b;
    }

    const avgLuma = sumLuma / totalPixels;
    const warmth = Math.max(-1, Math.min(1, ((sumR - sumB) / totalPixels) * 3.5));

      // Smooth indoor luminance & warmth (scaled for 11fps pixel-field cadence)
      this.reading.indoorLuminance += (avgLuma - this.reading.indoorLuminance) * 0.2;
      this.reading.roomWarmth += (warmth - this.reading.roomWarmth) * 0.16;

    if (this.prevLuma) {
      const cellW = PROC_W / GRID_X;
      const cellH = PROC_H / GRID_Y;
      const cellEnergy = new Float32Array(GRID_X * GRID_Y);

      let sumDiff = 0;
      let sumFlowX = 0;
      let sumFlowY = 0;
      let weightSum = 0;
      let cxSum = 0;
      let cySum = 0;

      // Stride 2 for fast spatial-temporal gradient (Horn-Schunck-like local flow)
      for (let y = 2; y < PROC_H - 2; y += 2) {
        const gy = Math.min(GRID_Y - 1, Math.floor(y / cellH));
        for (let x = 2; x < PROC_W - 2; x += 2) {
          const idx = y * PROC_W + x;
          const dt = luma[idx] - this.prevLuma[idx];
          const absDt = Math.abs(dt);

          if (absDt > 0.032) {
            const dx = (luma[idx + 1] - luma[idx - 1]) * 0.5;
            const dy = (luma[idx + PROC_W] - luma[idx - PROC_W]) * 0.5;
            const gradSq = dx * dx + dy * dy + 0.002;
            // Mirror X so moving right in front of screen pushes right on screen
            const vx = -(-dt * dx) / gradSq;
            const vy = -(-dt * dy) / gradSq;

            sumFlowX += Math.max(-1, Math.min(1, vx)) * absDt;
            sumFlowY += Math.max(-1, Math.min(1, vy)) * absDt;
            sumDiff += absDt;

            const gx = Math.min(GRID_X - 1, Math.floor(x / cellW));
            cellEnergy[gy * GRID_X + gx] += absDt;

            // Mirror X, flip Y (0 = bottom, 1 = top)
            const nx = 1 - x / PROC_W;
            const ny = 1 - y / PROC_H;
            cxSum += nx * absDt;
            cySum += ny * absDt;
            weightSum += absDt;
          }
        }
      }

      const normSamples = (PROC_W * PROC_H) / 4;
      const rawMotion = Math.min(1, (sumDiff / normSamples) * 14);

      // Compute Spatial Entropy H: how many distinct grid zones have active motion
      let activeCells = 0;
      let totalCellEnergy = 0;
      for (let i = 0; i < cellEnergy.length; i++) {
        if (cellEnergy[i] > 0.45) activeCells++;
        totalCellEnergy += cellEnergy[i];
      }

      // Shannon-inspired spatial spread across cells
      let shannon = 0;
      if (totalCellEnergy > 0.5) {
        for (let i = 0; i < cellEnergy.length; i++) {
          if (cellEnergy[i] > 0.01) {
            const p = cellEnergy[i] / totalCellEnergy;
            shannon -= p * Math.log(p);
          }
        }
        shannon /= Math.log(cellEnergy.length); // Normalize 0..1
      }

      const cellCoverage = activeCells / cellEnergy.length;
      const targetEntropy = Math.min(1, shannon * 0.55 + cellCoverage * 0.85);

      const flowScale = weightSum > 0.01 ? 1 / weightSum : 0;
      const targetFlowX = Math.max(-1, Math.min(1, sumFlowX * flowScale * 2.2));
      const targetFlowY = Math.max(-1, Math.min(1, sumFlowY * flowScale * 2.2));

      this.reading.flowX += (targetFlowX - this.reading.flowX) * 0.22;
      this.reading.flowY += (targetFlowY - this.reading.flowY) * 0.22;
      this.reading.motionEnergy += (rawMotion - this.reading.motionEnergy) * 0.18;
      this.reading.spatialEntropy += (targetEntropy - this.reading.spatialEntropy) * 0.08;

      if (weightSum > 0.2) {
        const targetCx = cxSum / weightSum;
        const targetCy = cySum / weightSum;
        this.reading.centroidX += (targetCx - this.reading.centroidX) * 0.14;
        this.reading.centroidY += (targetCy - this.reading.centroidY) * 0.14;
      }
    }

      this.prevLuma = luma;
    }

    // 2. Multi-User On-Device Attention & Affect (throttled ~6.7fps / 150ms for cool iMac thermals)
    if (this.landmarker && nowMs - this.lastFaceProcessMs >= 150) {
      this.lastFaceProcessMs = nowMs;
      this.processFaceAttention(nowMs);
    }

    this.reading.attention += (this.rawAttention - this.reading.attention) * 0.12;
    this.reading.proximity += (this.rawProximity - this.reading.proximity) * 0.1;
    this.reading.joy += (this.rawJoy - this.reading.joy) * 0.14;
    this.reading.awe += (this.rawAwe - this.reading.awe) * 0.12;
    this.reading.viewerCount = this.viewerCount;
    this.reading.gazePoints = this.gazePoints;

    return this.reading;
  }

  private processFaceAttention(nowMs: number): void {
    if (!this.landmarker || !this.video) return;
    try {
      const result = this.landmarker.detectForVideo(this.video, nowMs);
      const faces = result.faceLandmarks || [];
      this.viewerCount = faces.length;

      if (faces.length === 0) {
        this.rawAttention = 0;
        this.rawProximity = 0.5;
        this.rawJoy = 0;
        this.rawAwe = 0;
        this.gazePoints = [];
        return;
      }

      // Extract collective Joy & Awe across all detected faces (0 extra bytes — built into FaceLandmarker!)
      const blendshapes = result.faceBlendshapes || [];
      let peakJoy = 0;
      let peakAwe = 0;
      for (const bs of blendshapes) {
        if (bs.categories && bs.categories.length > 0) {
          const { joy, awe } = extractAffectFromBlendshapes(bs.categories);
          if (joy > peakJoy) peakJoy = joy;
          if (awe > peakAwe) peakAwe = awe;
        }
      }
      this.rawJoy = peakJoy;
      this.rawAwe = peakAwe;

      const nextGazes: GazePoint[] = [];
      let maxAttention = 0;
      let maxFaceSize = 0;

      for (const lm of faces) {
        // Key MediaPipe FaceMesh indices:
        // 1 = nose tip, 33 = left eye outer, 133 = left eye inner,
        // 362 = right eye inner, 263 = right eye outer,
        // 468 = left iris center, 473 = right iris center, 10 = forehead, 152 = chin
        const nose = lm[1];
        const lOuter = lm[33];
        const lInner = lm[133];
        const rInner = lm[362];
        const rOuter = lm[263];
        const forehead = lm[10];
        const chin = lm[152];
        if (!nose || !lOuter || !rOuter || !forehead || !chin) continue;

        const eyeCenterX = (lOuter.x + rOuter.x) * 0.5;
        const eyeCenterY = (lOuter.y + rOuter.y) * 0.5;
        const faceWidth = Math.max(0.05, Math.abs(rOuter.x - lOuter.x));
        const faceHeight = Math.max(0.05, Math.abs(chin.y - forehead.y));
        const apparentSize = (faceWidth + faceHeight * 0.72) * 0.5;
        if (apparentSize > maxFaceSize) maxFaceSize = apparentSize;

        // Head yaw & pitch proxy (0 = looking straight at camera)
        const yawOffset = (nose.x - eyeCenterX) / faceWidth;
        const pitchOffset = ((nose.y - eyeCenterY) / faceHeight) - 0.24;

        // Iris gaze offset relative to eye sockets (if iris landmarks 468 & 473 are present)
        let irisShiftX = 0;
        let irisShiftY = 0;
        const lIris = lm[468];
        const rIris = lm[473];
        if (lIris && rIris && lInner && rInner) {
          const lEyeMidX = (lOuter.x + lInner.x) * 0.5;
          const rEyeMidX = (rOuter.x + rInner.x) * 0.5;
          const lEyeW = Math.max(0.01, Math.abs(lInner.x - lOuter.x));
          const rEyeW = Math.max(0.01, Math.abs(rOuter.x - rInner.x));
          const lRelX = (lIris.x - lEyeMidX) / lEyeW;
          const rRelX = (rIris.x - rEyeMidX) / rEyeW;
          irisShiftX = (lRelX + rRelX) * 0.5;

          const lEyeMidY = (lOuter.y + lInner.y) * 0.5;
          const rEyeMidY = (rOuter.y + rInner.y) * 0.5;
          irisShiftY = ((lIris.y - lEyeMidY) / lEyeW + (rIris.y - rEyeMidY) / rEyeW) * 0.5;
        }

        // Attention score: high when head is oriented toward screen
        const yawScore = Math.max(0, 1 - Math.abs(yawOffset) * 2.4);
        const pitchScore = Math.max(0, 1 - Math.abs(pitchOffset) * 2.8);
        const weight = Math.max(0, Math.min(1, yawScore * pitchScore));

        // Project gaze point onto screen (mirrored X, bottom-up Y)
        const gazeX = Math.max(
          0.08,
          Math.min(0.92, 1 - eyeCenterX - yawOffset * 1.1 - irisShiftX * 1.35)
        );
        const gazeY = Math.max(
          0.08,
          Math.min(0.92, 1 - eyeCenterY - pitchOffset * 1.0 - irisShiftY * 1.1)
        );

        if (weight > 0.15) {
          nextGazes.push({ x: gazeX, y: gazeY, weight });
          if (weight > maxAttention) maxAttention = weight;
        }
      }

      this.rawAttention = maxAttention;
      // Map apparent face size (~0.06 far .. ~0.36 close) into normalized proximity [0..1]
      this.rawProximity = Math.max(0, Math.min(1, (maxFaceSize - 0.06) / 0.3));
      this.gazePoints = nextGazes;
    } catch {
      // Ignore single-frame detection hiccup
    }
  }
}
