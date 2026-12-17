import type { IpEnvironmentData } from '../sensors/ipEnvironment';
import type { VisionReading } from '../sensors/visionEngine';
import type { AudioReading } from '../sensors/audioEngine';
import type { AtmosphereOverride, PointerInput } from './perceptualState';

/**
 * Rolling ring buffer for rejecting single-frame sensor spikes and dropouts.
 */
class RollingBuffer {
  private buf: Float32Array;
  private head = 0;
  private count = 0;
  private sum = 0;

  constructor(private readonly capacity: number, initialValue = 0) {
    this.buf = new Float32Array(capacity);
    this.buf.fill(initialValue);
    this.sum = initialValue * capacity;
    this.count = capacity;
  }

  public push(value: number): number {
    const safe = Number.isFinite(value) ? value : 0;
    this.sum -= this.buf[this.head];
    this.buf[this.head] = safe;
    this.sum += safe;
    this.head = (this.head + 1) % this.capacity;
    if (this.count < this.capacity) this.count++;
    return this.sum / this.count;
  }
}

/**
 * Critically-damped 2nd-order spring integrator (C1 continuous position & velocity).
 * Guarantees smooth natural acceleration/deceleration with zero overshoot or jitter.
 */
class CriticallyDampedChannel {
  public value: number;
  public velocity = 0;

  constructor(initialValue = 0, private readonly omega = 3.2) {
    this.value = initialValue;
  }

  public step(target: number, dt: number): number {
    const safeTarget = Number.isFinite(target) ? target : this.value;
    const h = Math.min(0.05, Math.max(0.001, dt));
    const w = this.omega;
    const x = this.value - safeTarget;
    const exp = Math.exp(-w * h);
    const nextX = (x + (this.velocity + w * x) * h) * exp;
    const nextV = (this.velocity - w * (this.velocity + w * x) * h) * exp;
    this.value = safeTarget + nextX;
    this.velocity = nextV;
    return this.value;
  }
}

export interface HarmonizedInputs {
  attention: number;
  gazeX: number;
  gazeY: number;
  secondaryGazeX: number;
  secondaryGazeY: number;
  secondaryGazeWeight: number;
  viewerCount: number;
  /** Cybernetic zoom [0 = recede/open when close .. 0.5 = sweet spot .. 1 = suck in when far] */
  proximityZoom: number;
  /** Signed cybernetic sweet-spot error [-1 = too close (push out) .. 0 = sweet spot .. +1 = too far (suck in)] */
  cyberneticFlow: number;

  outdoorLuminance: number;
  indoorLuminance: number;
  sunAngleRad: number;

  windX: number;
  windY: number;
  turbulence: number;
  transientPulse: number;
  entropy: number;
  /** Harmonized Joy (smiles + laughter + happy chatting) [0..1] */
  joy: number;
  /** Harmonized Awe (wide-eyed wonder + gasp/sigh) [0..1] */
  awe: number;
  /** Normalized group presence (0 = solo/empty .. 1 = 4 viewers gathered) */
  groupFactor: number;
}

/**
 * 3-Stage Input Harmonization Pipeline:
 * 1. Rolling Ring Buffers (temporal consolidation & spike rejection)
 * 2. Source Arbitration with smooth confidence blending (prevents camera vs. pointer conflicts)
 * 3. Critically-Damped 2nd-Order Spring Integrators (C1 natural acceleration & zero jumps)
 */
export class InputHarmonizer {
  // Stage 1: Wide Temporal Ring Buffers (heavy inertia — eliminates nervous jitter)
  private attBuf = new RollingBuffer(20, 0);
  private gazeXBuf = new RollingBuffer(24, 0.5);
  private gazeYBuf = new RollingBuffer(24, 0.5);
  private proxBuf = new RollingBuffer(26, 0.5);
  private windXBuf = new RollingBuffer(26, 0.15);
  private windYBuf = new RollingBuffer(26, 0.04);
  private turbBuf = new RollingBuffer(24, 0.1);
  private entropyBuf = new RollingBuffer(28, 0.2);
  private lOutBuf = new RollingBuffer(24, 0.72);
  private lInBuf = new RollingBuffer(24, 0.24);
  private joyBuf = new RollingBuffer(18, 0);
  private aweBuf = new RollingBuffer(18, 0);
  private groupBuf = new RollingBuffer(24, 0);

  // Stage 2: Smooth arbitration confidences (prevent sudden source handoff snaps)
  private camGazeConfidence = new CriticallyDampedChannel(0, 1.3);
  private lastKnownCamGazeX = 0.5;
  private lastKnownCamGazeY = 0.5;
  private lastKnownCamProx = 0.5;

  // Stage 3: Heavy Critically-Damped Spring Output Channels (slow, natural, museum inertia)
  private attentionCh = new CriticallyDampedChannel(0, 1.5);
  private gazeXCh = new CriticallyDampedChannel(0.5, 1.15);
  private gazeYCh = new CriticallyDampedChannel(0.5, 1.15);
  private secGazeXCh = new CriticallyDampedChannel(0.5, 1.0);
  private secGazeYCh = new CriticallyDampedChannel(0.5, 1.0);
  private secWeightCh = new CriticallyDampedChannel(0, 1.2);
  private proxZoomCh = new CriticallyDampedChannel(0.5, 1.1);
  private cyberFlowCh = new CriticallyDampedChannel(0, 1.0);

  private lOutCh = new CriticallyDampedChannel(0.72, 1.0);
  private lInCh = new CriticallyDampedChannel(0.24, 1.0);
  private sunAngleCh = new CriticallyDampedChannel(0.78, 0.85);
  private joyCh = new CriticallyDampedChannel(0, 1.25);
  private aweCh = new CriticallyDampedChannel(0, 1.1);
  private groupCh = new CriticallyDampedChannel(0, 0.9);

  private windXCh = new CriticallyDampedChannel(0.15, 0.95);
  private windYCh = new CriticallyDampedChannel(0.04, 0.95);
  private turbCh = new CriticallyDampedChannel(0.1, 1.0);
  private transientCh = new CriticallyDampedChannel(0, 2.2);
  private entropyCh = new CriticallyDampedChannel(0.2, 0.9);

  public process(
    dt: number,
    nowMs: number,
    time: number,
    env: IpEnvironmentData,
    vision: VisionReading,
    audio: AudioReading,
    pointer: PointerInput,
    atmosphereOverride: AtmosphereOverride
  ): HarmonizedInputs {
    const clampedDt = Math.min(0.05, Math.max(0.001, dt));

    // --- A. ARBITRATE CAMERA GAZE vs POINTER ATTENTION (NO CONFLICT SNAPS) ---
    const hasCamFace =
      vision.active && vision.faceTrackingReady && vision.gazePoints.length > 0;
    const hasViewer =
      vision.active && vision.faceTrackingReady && vision.viewerCount > 0;
    const camConf = this.camGazeConfidence.step(hasCamFace ? 1 : 0, clampedDt);

    if (hasViewer) {
      this.lastKnownCamProx = vision.proximity;
    }

    let camAtt = 0;
    let secX = 0.5;
    let secY = 0.5;
    let secW = 0;
    if (hasCamFace) {
      const sorted = [...vision.gazePoints].sort((a, b) => b.weight - a.weight);
      camAtt = sorted[0].weight;
      this.lastKnownCamGazeX = sorted[0].x;
      this.lastKnownCamGazeY = sorted[0].y;
      this.lastKnownCamProx = vision.proximity;
      if (sorted.length > 1) {
        secX = sorted[1].x;
        secY = sorted[1].y;
        secW = sorted[1].weight;
      }
    }

    // Pointer attention candidate
    const idleSec = (nowMs - pointer.lastMoveMs) / 1000;
    let ptrAtt = 0;
    if (pointer.down) {
      ptrAtt = 0.94;
    } else if (pointer.inside && idleSec > 0.7 && idleSec < 9.0) {
      ptrAtt = Math.min(0.76, (idleSec - 0.7) * 0.26);
    }

    // Smooth confidence-weighted arbitration between camera & pointer
    const blendedAtt = camAtt * camConf + ptrAtt * (1 - camConf);
    const blendedGazeX =
      this.lastKnownCamGazeX * camConf +
      (pointer.inside || pointer.down ? pointer.x : 0.5) * (1 - camConf);
    const blendedGazeY =
      this.lastKnownCamGazeY * camConf +
      (pointer.inside || pointer.down ? pointer.y : 0.5) * (1 - camConf);

    const bufferedAtt = this.attBuf.push(blendedAtt);
    const bufferedGazeX = this.gazeXBuf.push(blendedGazeX);
    const bufferedGazeY = this.gazeYBuf.push(blendedGazeY);

    // Cybernetic Sweet-Spot Control (Negative Feedback on Proximity):
    // Moving FAR (proximity -> 0) -> SUCKS YOU IN (targetZoom -> 1, cyberError > 0)
    // Moving CLOSE (proximity -> 1) -> RECEDES / OPENS OUT (targetZoom -> 0, cyberError < 0)
    // Ideal sweet spot at proximity = 0.5 -> serene equilibrium!
    const rawProx = hasViewer ? vision.proximity : this.lastKnownCamProx * camConf + 0.5 * (1 - camConf);
    const cyberneticZoom = 1.0 - rawProx;
    const targetProx = Math.max(0, Math.min(1, cyberneticZoom + (pointer.zoomOffset ?? 0)));
    const bufferedProx = this.proxBuf.push(targetProx);
    const targetCyberFlow = Math.max(-1, Math.min(1, (bufferedProx - 0.5) * 2.0));

    // --- B. PHOTOMETRIC INPUT HARMONIZATION ---
    let rawOut = env.outdoorLuminance;
    let rawIn = vision.active ? vision.indoorLuminance : 0.22;
    if (atmosphereOverride === 'chiaroscuro') {
      rawOut = 0.95;
      rawIn = 0.08;
    } else if (atmosphereOverride === 'whitecube') {
      rawOut = 0.92;
      rawIn = 0.88;
    } else if (atmosphereOverride === 'nocturnal') {
      rawOut = 0.06;
      rawIn = 0.08;
    }

    const bufferedOut = this.lOutBuf.push(rawOut);
    const bufferedIn = this.lInBuf.push(rawIn);

    // --- C. UNIFIED WIND, ACOUSTIC & MOTION HARMONIZATION (ENERGY-BUDGETED) ---
    const windRad = (env.windDirectionDeg * Math.PI) / 180;
    const baseWindMag = Math.min(1, Math.max(0.12, env.windSpeedKmh / 35));
    const ipWindX = Math.sin(windRad) * baseWindMag * 0.52;
    const ipWindY = Math.cos(windRad) * baseWindMag * 0.32;

    const ptrPushX = Math.max(-0.75, Math.min(0.75, pointer.vx * 0.36));
    const ptrPushY = Math.max(-0.75, Math.min(0.75, pointer.vy * 0.36));
    const cvPushX = vision.active ? vision.flowX * 0.8 : 0;
    const cvPushY = vision.active ? vision.flowY * 0.8 : 0;
    const audioSwell = audio.active ? audio.lowEnergy * 0.45 : 0;

    // Soft-tanh saturation ensures combined external forces harmonize cleanly without clipping
    const rawWindX = Math.tanh(
      ipWindX + cvPushX + ptrPushX + Math.sin(time * 0.28) * audioSwell
    );
    const rawWindY = Math.tanh(
      ipWindY + cvPushY + ptrPushY + Math.cos(time * 0.24) * audioSwell * 0.5
    );

    const bufferedWindX = this.windXBuf.push(rawWindX);
    const bufferedWindY = this.windYBuf.push(rawWindY);

    const rawTurb = Math.min(
      1,
      baseWindMag * 0.2 +
        (audio.active ? audio.midEnergy * 0.6 + audio.highEnergy * 0.25 : 0) +
        (vision.active ? vision.motionEnergy * 0.5 : 0) +
        Math.min(0.28, Math.hypot(pointer.vx, pointer.vy) * 0.24)
    );
    const bufferedTurb = this.turbBuf.push(rawTurb);

    const rawTransient = Math.max(
      audio.active ? audio.transient * 0.65 : 0,
      Math.min(0.35, Math.hypot(pointer.vx, pointer.vy) * 0.2)
    );

    const rawGroup = vision.active
      ? Math.max(0, Math.min(1, (vision.viewerCount - 1) / 3))
      : 0;
    const bufferedGroup = this.groupBuf.push(rawGroup);

    const visualJoy = vision.active ? vision.joy ?? 0 : 0;
    const visualAwe = vision.active ? vision.awe ?? 0 : 0;
    const acousticJoy = audio.active ? audio.audioJoy ?? 0 : 0;
    const acousticAwe = audio.active ? audio.audioAwe ?? 0 : 0;
    const chatterWarmth = audio.active
      ? (audio.happyChatter ?? 0) * (0.25 + visualJoy * 0.75)
      : 0;

    const rawJoy = Math.max(
      0,
      Math.min(1, Math.max(visualJoy, acousticJoy) + chatterWarmth * 0.35)
    );
    const rawAwe = Math.max(0, Math.min(1, Math.max(visualAwe, acousticAwe)));
    const bufferedJoy = this.joyBuf.push(rawJoy);
    const bufferedAwe = this.aweBuf.push(rawAwe);

    const rawEntropy = Math.max(
      0.1,
      Math.min(
        1,
        (vision.active ? vision.spatialEntropy : 0.2) * 0.75 +
          (audio.active ? audio.spectralDensity * 0.45 : 0) +
          bufferedGroup * 0.28 +
          Math.min(0.35, Math.hypot(pointer.vx, pointer.vy) * 0.35)
      )
    );
    const bufferedEntropy = this.entropyBuf.push(rawEntropy);

    // --- D. STAGE 3: CRITICALLY-DAMPED SPRING INTEGRATION (C1 SMOOTH) ---
    return {
      attention: Math.max(0, Math.min(1, this.attentionCh.step(bufferedAtt, clampedDt))),
      gazeX: Math.max(0.05, Math.min(0.95, this.gazeXCh.step(bufferedGazeX, clampedDt))),
      gazeY: Math.max(0.05, Math.min(0.95, this.gazeYCh.step(bufferedGazeY, clampedDt))),
      secondaryGazeX: this.secGazeXCh.step(secX, clampedDt),
      secondaryGazeY: this.secGazeYCh.step(secY, clampedDt),
      secondaryGazeWeight: Math.max(0, Math.min(1, this.secWeightCh.step(secW, clampedDt))),
      viewerCount: vision.active ? vision.viewerCount : 0,
      proximityZoom: Math.max(0, Math.min(1, this.proxZoomCh.step(bufferedProx, clampedDt))),
      cyberneticFlow: Math.max(-1, Math.min(1, this.cyberFlowCh.step(targetCyberFlow, clampedDt))),

      outdoorLuminance: Math.max(0, Math.min(1, this.lOutCh.step(bufferedOut, clampedDt))),
      indoorLuminance: Math.max(0, Math.min(1, this.lInCh.step(bufferedIn, clampedDt))),
      sunAngleRad: this.sunAngleCh.step(env.solarAzimuthRad * 0.5 + 0.35, clampedDt),

      windX: this.windXCh.step(bufferedWindX, clampedDt),
      windY: this.windYCh.step(bufferedWindY, clampedDt),
      turbulence: Math.max(0, Math.min(1, this.turbCh.step(bufferedTurb, clampedDt))),
      transientPulse: Math.max(0, Math.min(1, this.transientCh.step(rawTransient, clampedDt))),
      entropy: Math.max(0.08, Math.min(1, this.entropyCh.step(bufferedEntropy, clampedDt))),
      joy: Math.max(0, Math.min(1, this.joyCh.step(bufferedJoy, clampedDt))),
      awe: Math.max(0, Math.min(1, this.aweCh.step(bufferedAwe, clampedDt))),
      groupFactor: Math.max(0, Math.min(1, this.groupCh.step(bufferedGroup, clampedDt))),
    };
  }
}
