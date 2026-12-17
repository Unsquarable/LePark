import type { IpEnvironmentData } from '../sensors/ipEnvironment';
import type { VisionReading } from '../sensors/visionEngine';
import type { AudioReading } from '../sensors/audioEngine';
import { InputHarmonizer } from './inputHarmonizer';

/**
 * Three connected chapters along ONE continuous topological loop (zero opacity crossfades):
 * - 'morph-matrix': Progressive Aperture Matrix (orbiting circular cutouts & opposing 0°↔180° pie-wedge fans)
 * - 'color-louvers': Sinuous 14-Color Ondes Vertical Ribbons (elongated & undulating columns)
 * - 'kaleidoscope': Vertically-Sliced Concentric Circle -> Serene Fractal Kaleidoscope (signed cybernetic in/out flow)
 */
export type RideMode = 'morph-matrix' | 'color-louvers' | 'kaleidoscope';
export type AtmosphereOverride = 'auto' | 'chiaroscuro' | 'whitecube' | 'nocturnal';
export type StageFocus = 0 | 1 | 2 | 3;

export interface PerceptualState {
  time: number;

  // Axis I — Attentional Coupling & Cybernetic Sweet-Spot Depth Control
  attention: number;
  proximityZoom: number;
  cyberneticFlow: number; // +1 = suck in (viewer far), 0 = sweet spot, -1 = push out (viewer close)
  /** Time-integrated signed radial kaleidoscope phase (pushes IN when far, OUT when close, zero jump!) */
  kaleidoPhase: number;
  gazeX: number;
  gazeY: number;
  secondaryGazeX: number;
  secondaryGazeY: number;
  secondaryGazeWeight: number;
  viewerCount: number;

  // Axis II — Photometric Differential (Outside vs. Inside Light)
  outdoorLuminance: number;
  indoorLuminance: number;
  photometricDiff: number;
  chiaroscuro: number;
  galleryLightness: number;
  sunAngleRad: number;

  // Axis III — Harmonized Procedural Wind-Wave Field
  windX: number;
  windY: number;
  windDirX: number;
  windDirY: number;
  windIntensity: number;
  windAccel: number;
  wavePhase: number;
  turbulence: number;
  transientPulse: number;

  // Axis IV — Spatial Entropy & Affective Resonance
  entropy: number;
  joy: number;
  awe: number;
  groupFactor: number;

  // Unified Topological Coordinates (Zero Crossfades!)
  ride: RideMode;
  rideWeights: [number, number, number];
  /** 0 = straight Cartesian grid -> 1 = 360° circular ribbons / Fractal Kaleidoscope */
  polarBend: number;
  /** 0 = discrete cells -> 1 = fused full-height sinuous vertical Ondes ribbons */
  louverStretch: number;
  /** 0 = edge-to-edge solid ribbons -> 1 = fractured discrete aperture shapes */
  tileFracture: number;
  /** 0 = pure white light & deep black shadow -> 1 = pure unmixed Le Parc 14 colors */
  colorBloom: number;
  /** Continuous internal shape-family phase (cutout squares <-> opposing pie-wedges) */
  shapeMorph: number;
  /** Quiet debug override (0 = continuous natural evolution, 1..3 = hold chapter) */
  stageFocus: StageFocus;
  colorPhase: number;
}

export interface PointerInput {
  x: number;
  y: number;
  vx: number;
  vy: number;
  down: boolean;
  inside: boolean;
  lastMoveMs: number;
  zoomOffset?: number;
}

const RIDE_ORDER: readonly RideMode[] = [
  'morph-matrix',
  'color-louvers',
  'kaleidoscope',
];

export class PerceptualEngine {
  public state: PerceptualState = {
    time: 0,
    attention: 0,
    proximityZoom: 0.5,
    cyberneticFlow: 0,
    kaleidoPhase: 0,
    gazeX: 0.5,
    gazeY: 0.5,
    secondaryGazeX: 0.5,
    secondaryGazeY: 0.5,
    secondaryGazeWeight: 0,
    viewerCount: 0,

    outdoorLuminance: 0.72,
    indoorLuminance: 0.24,
    photometricDiff: 0.48,
    chiaroscuro: 0.65,
    galleryLightness: 0.14,
    sunAngleRad: 0.78,

    windX: 0.2,
    windY: 0.05,
    windDirX: 0.96,
    windDirY: 0.28,
    windIntensity: 0.24,
    windAccel: 0,
    wavePhase: 0,
    turbulence: 0.12,
    transientPulse: 0,

    entropy: 0.2,
    joy: 0,
    awe: 0,
    groupFactor: 0,

    ride: 'morph-matrix',
    rideWeights: [1, 0, 0],
    polarBend: 0,
    louverStretch: 0,
    tileFracture: 1,
    colorBloom: 0.12,
    shapeMorph: 0,
    stageFocus: 0,
    colorPhase: 0,
  };

  public atmosphereOverride: AtmosphereOverride = 'auto';
  public autoCycleRides = true;
  private manualRideTimer = 0;

  private harmonizer = new InputHarmonizer();
  private prevWindMag = 0.2;

  public cycleRide(): RideMode {
    const idx = RIDE_ORDER.indexOf(this.state.ride);
    const next = RIDE_ORDER[(idx + 1) % RIDE_ORDER.length];
    this.state.ride = next;
    this.state.stageFocus = 0;
    this.manualRideTimer = 45;
    return next;
  }

  public setStageFocus(focus: StageFocus): void {
    this.state.stageFocus = focus;
    if (focus === 1) this.state.ride = 'morph-matrix';
    else if (focus === 2) this.state.ride = 'color-louvers';
    else if (focus === 3) this.state.ride = 'kaleidoscope';
  }

  public update(
    dt: number,
    nowMs: number,
    env: IpEnvironmentData,
    vision: VisionReading,
    audio: AudioReading,
    pointer: PointerInput
  ): PerceptualState {
    const clampedDt = Math.min(0.05, Math.max(0.001, dt));
    this.state.time += clampedDt;

    const h = this.harmonizer.process(
      clampedDt,
      nowMs,
      this.state.time,
      env,
      vision,
      audio,
      pointer,
      this.atmosphereOverride
    );

    // --- 1. AXIS I: Harmonized Attention, Gaze & Cybernetic Sweet-Spot Depth ---
    this.state.attention = h.attention;
    this.state.proximityZoom = h.proximityZoom;
    this.state.cyberneticFlow = h.cyberneticFlow;
    this.state.gazeX = h.gazeX;
    this.state.gazeY = h.gazeY;
    this.state.secondaryGazeX = h.secondaryGazeX;
    this.state.secondaryGazeY = h.secondaryGazeY;
    this.state.secondaryGazeWeight = h.secondaryGazeWeight;
    this.state.viewerCount = h.viewerCount;

    // True signed cybernetic kaleidoscope flow:
    // Viewer FAR (cyberneticFlow > 0) -> positive velocity -> rings flow INWARD (sucks you in)
    // Viewer CLOSE (cyberneticFlow < 0) -> negative velocity -> rings flow OUTWARD (guides you back)
    // Sweet spot (cyberneticFlow ~ 0) -> serene glacial micro-drift; Awe deepens gentle inward pull
    const kaleidoVel =
      (this.state.cyberneticFlow * 0.24 + 0.012 + h.awe * 0.04) *
      (1 - h.awe * 0.35);
    this.state.kaleidoPhase += clampedDt * kaleidoVel;

    // --- 2. AXIS II: Harmonized Photometric Differential ---
    this.state.outdoorLuminance = h.outdoorLuminance;
    this.state.indoorLuminance = h.indoorLuminance;
    const diff = h.outdoorLuminance - h.indoorLuminance;
    this.state.photometricDiff = diff;
    this.state.chiaroscuro = Math.max(
      0,
      Math.min(1, Math.max(0, diff) * 1.45 * (0.4 + h.outdoorLuminance * 0.6))
    );
    this.state.galleryLightness = Math.max(
      0,
      Math.min(
        1,
        h.outdoorLuminance * h.indoorLuminance * 1.35 +
          (h.indoorLuminance > 0.65 ? (h.indoorLuminance - 0.65) * 0.9 : 0)
      )
    );
    this.state.sunAngleRad = h.sunAngleRad;

    // --- 3. AXIS III: Harmonized Wind -> Procedural Wave Phase ---
    this.state.windX = h.windX;
    this.state.windY = h.windY;
    this.state.turbulence = h.turbulence;
    this.state.transientPulse = h.transientPulse;

    const windMag = Math.hypot(h.windX, h.windY);
    if (windMag > 0.03) {
      const targetDirX = h.windX / windMag;
      const targetDirY = h.windY / windMag;
      this.state.windDirX += (targetDirX - this.state.windDirX) * Math.min(1, clampedDt * 1.6);
      this.state.windDirY += (targetDirY - this.state.windDirY) * Math.min(1, clampedDt * 1.6);
      const norm = Math.hypot(this.state.windDirX, this.state.windDirY) || 1;
      this.state.windDirX /= norm;
      this.state.windDirY /= norm;
    }

    const rawAccel = Math.max(0, (windMag - this.prevWindMag) / clampedDt);
    this.prevWindMag = windMag;
    this.state.windAccel +=
      (Math.min(1, rawAccel * 0.45) - this.state.windAccel) * Math.min(1, clampedDt * 1.8);

    this.state.windIntensity = Math.min(
      1,
      windMag * 0.65 + this.state.turbulence * 0.45 + this.state.windAccel * 0.25
    );

    // Joy gently enlivens the wave progression; Awe suspends it into breath-held stillness
    const affectWaveScale = (1 + h.joy * 0.35) * (1 - h.awe * 0.45);
    const waveSpeed =
      (0.5 + this.state.windIntensity * 1.15 + this.state.windAccel * 0.45) *
      affectWaveScale;
    this.state.wavePhase = (this.state.wavePhase + clampedDt * waveSpeed) % 6283.185;

    // --- 4. AXIS IV: Spatial Entropy & Affective Resonance ---
    this.state.entropy = h.entropy;
    this.state.joy = h.joy;
    this.state.awe = h.awe;
    this.state.groupFactor = h.groupFactor;

    // --- 5. UNIFIED TOPOLOGICAL TRANSITION COORDINATES (ZERO FADES!) ---
    // Serene chapter timing:
    // - morph-matrix gets 44s so all 4 figures (Cutout Squares, Rotating Semicircles,
    //   Dots in Squares, Target Disks) each develop fully (~11s each) before stretching!
    // - color-louvers (Ondes Ribbons) gets 28s
    // - kaleidoscope gets 32s
    if (this.state.stageFocus === 0) {
      if (this.manualRideTimer > 0) {
        this.manualRideTimer -= clampedDt;
      } else if (this.autoCycleRides) {
        const cyclePos = this.state.time % 104;
        if (cyclePos < 44) {
          this.state.ride = 'morph-matrix';
        } else if (cyclePos < 72) {
          this.state.ride = 'color-louvers';
        } else {
          this.state.ride = 'kaleidoscope';
        }
      }
    }

    const rTarget: [number, number, number] =
      this.state.ride === 'morph-matrix'
        ? [1, 0, 0]
        : this.state.ride === 'color-louvers'
        ? [0, 1, 0]
        : [0, 0, 1];

    const morphRate = Math.min(1, clampedDt * 0.275);
    let wSum = 0;
    for (let i = 0; i < 3; i++) {
      this.state.rideWeights[i] += (rTarget[i] - this.state.rideWeights[i]) * morphRate;
      wSum += this.state.rideWeights[i];
    }
    if (wSum > 0.0001) {
      this.state.rideWeights[0] /= wSum;
      this.state.rideWeights[1] /= wSum;
      this.state.rideWeights[2] /= wSum;
    }

    // Derive pure, unobstructed topological mutation targets for each chapter
    // (Attention drives cybernetic depth & focal lock without hijacking the Matrix figures!)
    // - morph-matrix:  polarBend=0, louverStretch=0, tileFracture=1, colorBloom=0.0
    // - color-louvers: polarBend=0, louverStretch=1, tileFracture=0, colorBloom=1.0
    // - kaleidoscope:  polarBend=1, louverStretch=0, tileFracture=0, colorBloom=1.0
    const targetPolarBend = rTarget[2];
    const targetLouverStretch = rTarget[1];
    const targetTileFracture = rTarget[0];
    const targetColorBloom = rTarget[1] + rTarget[2];

    const geomRate = Math.min(1, clampedDt * 0.29);
    this.state.polarBend += (targetPolarBend - this.state.polarBend) * geomRate;
    this.state.louverStretch += (targetLouverStretch - this.state.louverStretch) * geomRate;
    this.state.tileFracture += (targetTileFracture - this.state.tileFracture) * geomRate;
    this.state.colorBloom += (targetColorBloom - this.state.colorBloom) * geomRate;

    // Advance the 4 Matrix figures primarily while in morph-matrix (~11s per figure -> all 4 fully developed!):
    // 0..1: Orbiting Cutout Squares -> 1..2: Rotating Semicircles
    // 2..3: Studio Color-on-Color Dots in Squares -> 3..4: Concentric Target Disks
    const shapeSpeed = this.state.tileFracture > 0.5 ? 0.091 : 0.015;
    this.state.shapeMorph = (this.state.shapeMorph + clampedDt * shapeSpeed) % 4.0;

    // Slow, serene 14-color drift (warmed & lifted gently by Joy)
    const phaseSpeed =
      (0.08 + this.state.windIntensity * 0.12 + this.state.joy * 0.1) *
      (1 - this.state.awe * 0.3);
    this.state.colorPhase = (this.state.colorPhase + clampedDt * phaseSpeed) % 1400;

    return this.state;
  }
}
