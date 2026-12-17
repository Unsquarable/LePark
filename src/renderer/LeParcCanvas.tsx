import React, { useEffect, useRef } from 'react';
import { KineticScene } from './kineticScene';
import type { IpEnvironmentData } from '../sensors/ipEnvironment';
import type { VisionEngine } from '../sensors/visionEngine';
import type { AudioEngine } from '../sensors/audioEngine';
import type {
  PerceptualEngine,
  PerceptualState,
  PointerInput,
  StageFocus,
} from '../engine/perceptualState';

export interface TelemetrySnapshot {
  attention: number;
  viewerCount: number;
  outdoorLuminance: number;
  indoorLuminance: number;
  photometricDiff: number;
  chiaroscuro: number;
  galleryLightness: number;
  entropy: number;
  turbulence: number;
  ride: string;
  stageFocus: StageFocus;
  ambientNoiseFloor: number;
  chimePermitted: boolean;
  faceTrackingReady: boolean;
  joy?: number;
  awe?: number;
}

interface LeParcCanvasProps {
  envRef: React.MutableRefObject<IpEnvironmentData>;
  visionRef: React.MutableRefObject<VisionEngine>;
  audioRef: React.MutableRefObject<AudioEngine>;
  perceptualRef: React.MutableRefObject<PerceptualEngine>;
  onTelemetry: (snap: TelemetrySnapshot) => void;
  onFirstInteract?: () => void;
}

export const LeParcCanvas: React.FC<LeParcCanvasProps> = ({
  envRef,
  visionRef,
  audioRef,
  perceptualRef,
  onTelemetry,
  onFirstInteract,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const pointerRef = useRef<PointerInput>({
    x: 0.5,
    y: 0.5,
    vx: 0,
    vy: 0,
    down: false,
    inside: false,
    lastMoveMs: 0,
    zoomOffset: 0,
  });
  const pinchDistRef = useRef<number | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const scene = new KineticScene(container);

    const handleResize = () => {
      scene.resize(window.innerWidth, window.innerHeight);
    };
    window.addEventListener('resize', handleResize);

    // Invisible direct play: keys 1-3 rides, 0 auto, Space next ride, +/- zoom
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) {
        return;
      }
      if (e.key === '1') perceptualRef.current.setStageFocus(1);
      else if (e.key === '2') perceptualRef.current.setStageFocus(2);
      else if (e.key === '3') perceptualRef.current.setStageFocus(3);
      else if (e.key === '4' || e.key === '0') perceptualRef.current.setStageFocus(0);
      else if (e.key === '+' || e.key === '=') {
        const cur = pointerRef.current.zoomOffset ?? 0;
        pointerRef.current.zoomOffset = Math.min(0.5, cur + 0.12);
      } else if (e.key === '-' || e.key === '_') {
        const cur = pointerRef.current.zoomOffset ?? 0;
        pointerRef.current.zoomOffset = Math.max(-0.5, cur - 0.12);
      } else if (e.code === 'Space') {
        e.preventDefault();
        perceptualRef.current.cycleRide();
      }
    };
    window.addEventListener('keydown', handleKeyDown);

    // Non-scrolling wheel & trackpad pinch-to-zoom mapped to proximityZoom
    const handleWheel = (e: WheelEvent) => {
      e.preventDefault();
      const scale = e.ctrlKey ? 0.008 : 0.0016;
      const cur = pointerRef.current.zoomOffset ?? 0;
      pointerRef.current.zoomOffset = Math.max(
        -0.5,
        Math.min(0.5, cur - e.deltaY * scale)
      );
    };
    container.addEventListener('wheel', handleWheel, { passive: false });

    // Two-finger touch pinch-to-zoom mapped to proximityZoom
    const handleTouchMove = (e: TouchEvent) => {
      if (e.touches.length === 2) {
        e.preventDefault();
        const dx = e.touches[0].clientX - e.touches[1].clientX;
        const dy = e.touches[0].clientY - e.touches[1].clientY;
        const dist = Math.hypot(dx, dy);
        if (pinchDistRef.current !== null) {
          const delta = (dist - pinchDistRef.current) * 0.0032;
          const cur = pointerRef.current.zoomOffset ?? 0;
          pointerRef.current.zoomOffset = Math.max(-0.5, Math.min(0.5, cur + delta));
        }
        pinchDistRef.current = dist;
      }
    };
    const handleTouchEnd = () => {
      pinchDistRef.current = null;
    };
    container.addEventListener('touchmove', handleTouchMove, { passive: false });
    container.addEventListener('touchend', handleTouchEnd);
    container.addEventListener('touchcancel', handleTouchEnd);

    let rafId = 0;
    let lastTime = performance.now();
    let lastTelemetryMs = 0;
    let prevAttention = 0;
    let isPaused = document.hidden;

    const handleRenderPause = () => {
      isPaused = true;
    };
    const handleRenderResume = () => {
      if (document.hidden) return;
      isPaused = false;
      lastTime = performance.now();
    };
    const handleVis = () => {
      if (document.hidden) handleRenderPause();
      else if (document.hasFocus()) handleRenderResume();
    };
    window.addEventListener('blur', handleRenderPause);
    window.addEventListener('focus', handleRenderResume);
    document.addEventListener('visibilitychange', handleVis);

    const loop = (now: number) => {
      rafId = requestAnimationFrame(loop);
      if (isPaused || document.hidden) {
        lastTime = now;
        return;
      }
      const dt = (now - lastTime) / 1000;
      lastTime = now;

      const vision = visionRef.current.update(now);
      const audio = audioRef.current.update(now);
      const pointer = pointerRef.current;

      const state: PerceptualState = perceptualRef.current.update(
        dt,
        now,
        envRef.current,
        vision,
        audio,
        pointer
      );

      // Decay pointer velocity smoothly between move events
      pointer.vx *= Math.pow(0.02, dt);
      pointer.vy *= Math.pow(0.02, dt);

      // Continuous calm-only ambient soundscape, view-adaptive timbre,
      // transition cues, figure droplets & clap-to-chime call-and-response
      audioRef.current.updateSoundscape(
        {
          colorPhase: state.colorPhase,
          windIntensity: state.windIntensity,
          wavePhase: state.wavePhase,
          turbulence: state.turbulence,
          attention: state.attention,
          proximityZoom: state.proximityZoom,
          cyberneticFlow: state.cyberneticFlow,
          polarBend: state.polarBend,
          louverStretch: state.louverStretch,
          tileFracture: state.tileFracture,
          shapeMorph: state.shapeMorph,
          entropy: state.entropy,
          ride: state.ride,
          gazeX: state.gazeX,
          joy: state.joy,
          awe: state.awe,
          viewerCount: state.viewerCount,
        },
        now
      );

      // Expressive gesture / gust accent chime when room is calm
      const attentionRise = state.attention - prevAttention;
      prevAttention = state.attention;
      if (
        audio.chimePermitted &&
        (attentionRise > 0.008 ||
          state.transientPulse > 0.35 ||
          Math.hypot(pointer.vx, pointer.vy) > 0.32)
      ) {
        audioRef.current.triggerCalmChime(
          state.colorPhase,
          Math.min(1, state.turbulence + state.attention * 0.5),
          now
        );
      }

      scene.render(dt, state);

      // Throttled UI telemetry (~2.4Hz) so React stays whisper-quiet on CPU
      if (now - lastTelemetryMs > 420) {
        lastTelemetryMs = now;
        onTelemetry({
          attention: state.attention,
          viewerCount: state.viewerCount,
          outdoorLuminance: state.outdoorLuminance,
          indoorLuminance: state.indoorLuminance,
          photometricDiff: state.photometricDiff,
          chiaroscuro: state.chiaroscuro,
          galleryLightness: state.galleryLightness,
          entropy: state.entropy,
          turbulence: state.turbulence,
          ride: state.ride,
          stageFocus: state.stageFocus,
          ambientNoiseFloor: audio.ambientNoiseFloor,
          chimePermitted: audio.chimePermitted,
          faceTrackingReady: vision.faceTrackingReady,
          joy: state.joy,
          awe: state.awe,
        });
      }
    };

    rafId = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('blur', handleRenderPause);
      window.removeEventListener('focus', handleRenderResume);
      document.removeEventListener('visibilitychange', handleVis);
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('keydown', handleKeyDown);
      container.removeEventListener('wheel', handleWheel);
      container.removeEventListener('touchmove', handleTouchMove);
      container.removeEventListener('touchend', handleTouchEnd);
      container.removeEventListener('touchcancel', handleTouchEnd);
      scene.dispose();
    };
  }, [envRef, visionRef, audioRef, perceptualRef, onTelemetry]);

  const updatePointer = (clientX: number, clientY: number) => {
    const w = Math.max(1, window.innerWidth);
    const h = Math.max(1, window.innerHeight);
    const nx = clientX / w;
    const ny = 1 - clientY / h;
    const p = pointerRef.current;
    p.vx = Math.max(-1.5, Math.min(1.5, (nx - p.x) * 28));
    p.vy = Math.max(-1.5, Math.min(1.5, (ny - p.y) * 28));
    p.x = nx;
    p.y = ny;
    p.inside = true;
    p.lastMoveMs = performance.now();
  };

  return (
    <div
      ref={containerRef}
      style={{
        position: 'fixed',
        inset: 0,
        width: '100vw',
        height: '100vh',
        overflow: 'hidden',
        cursor: 'crosshair',
      }}
      onPointerMove={(e) => updatePointer(e.clientX, e.clientY)}
      onPointerDown={(e) => {
        pointerRef.current.down = true;
        updatePointer(e.clientX, e.clientY);
        onFirstInteract?.();
      }}
      onPointerUp={() => {
        pointerRef.current.down = false;
      }}
      onPointerLeave={() => {
        pointerRef.current.down = false;
        pointerRef.current.inside = false;
      }}
      onDoubleClick={() => {
        perceptualRef.current.cycleRide();
      }}
    />
  );
};
