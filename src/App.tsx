import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  createFallbackEnvironment,
  fetchIpEnvironment,
  type IpEnvironmentData,
} from './sensors/ipEnvironment';
import { VisionEngine } from './sensors/visionEngine';
import { AudioEngine } from './sensors/audioEngine';
import {
  PerceptualEngine,
  type AtmosphereOverride,
} from './engine/perceptualState';
import {
  LeParcCanvas,
  type TelemetrySnapshot,
} from './renderer/LeParcCanvas';
import { WatermarkIntro } from './components/WatermarkIntro';
import { AboutSheet } from './components/AboutSheet';
import { AudioControl } from './components/AudioControl';

const INITIAL_TELEMETRY: TelemetrySnapshot = {
  attention: 0,
  viewerCount: 0,
  outdoorLuminance: 0.72,
  indoorLuminance: 0.28,
  photometricDiff: 0.44,
  chiaroscuro: 0.62,
  galleryLightness: 0.15,
  entropy: 0.22,
  turbulence: 0.15,
  ride: 'morph-matrix',
  stageFocus: 0,
  ambientNoiseFloor: 0,
  chimePermitted: true,
  faceTrackingReady: false,
};

export const App: React.FC = () => {
  const envRef = useRef<IpEnvironmentData>(createFallbackEnvironment());
  const visionRef = useRef<VisionEngine>(new VisionEngine());
  const audioRef = useRef<AudioEngine>(new AudioEngine());
  const perceptualRef = useRef<PerceptualEngine>(new PerceptualEngine());
  const awakeningRef = useRef(false);

  const [envState, setEnvState] = useState<IpEnvironmentData>(envRef.current);
  const [telemetry, setTelemetry] = useState<TelemetrySnapshot>(INITIAL_TELEMETRY);
  const [settled, setSettled] = useState(false);
  const [awakening, setAwakening] = useState(false);
  const [cameraActive, setCameraActive] = useState(false);
  const [micActive, setMicActive] = useState(false);
  const [chimeEnabled, setChimeEnabled] = useState(false);
  const [portalVolume, setPortalVolume] = useState(0.85);
  const [atmosphere, setAtmosphere] = useState<AtmosphereOverride>('auto');
  const [aboutOpen, setAboutOpen] = useState(false);

  // Fetch IP-based live weather & solar position on mount, refresh every 15m
  useEffect(() => {
    let cancelled = false;
    const loadEnv = async () => {
      const data = await fetchIpEnvironment();
      if (!cancelled) {
        envRef.current = data;
        setEnvState(data);
      }
    };
    void loadEnv();
    const timer = window.setInterval(loadEnv, 15 * 60 * 1000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, []);

  // Cleanup media streams on unmount
  useEffect(() => {
    const vision = visionRef.current;
    const audio = audioRef.current;
    return () => {
      vision.stop();
      audio.dispose();
    };
  }, []);

  // Press Escape to stop camera & sound and return to the central "Enter Le ParC/K" pill
  useEffect(() => {
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      visionRef.current.stop();
      audioRef.current.stopMic();
      audioRef.current.setChimeEnabled(false);
      audioRef.current.setPaused(true);
      setCameraActive(false);
      setMicActive(false);
      setChimeEnabled(false);
      setAboutOpen(false);
      setSettled(false);
    };
    window.addEventListener('keydown', handleEscape);
    return () => window.removeEventListener('keydown', handleEscape);
  }, []);

  // Automatically pause camera and sound whenever the window loses focus or tab is hidden
  // (Guarded by awakeningRef so browser permission popups never prematurely kill the camera!)
  useEffect(() => {
    const handlePause = () => {
      if (awakeningRef.current) return;
      visionRef.current.pause();
      audioRef.current.setPaused(true);
    };

    const handleResume = () => {
      if (awakeningRef.current || document.visibilityState !== 'visible') return;
      audioRef.current.setPaused(false);
      void visionRef.current.resume().then((ok) => {
        if (ok) setCameraActive(true);
      });
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        handlePause();
      } else if (document.hasFocus()) {
        handleResume();
      }
    };

    window.addEventListener('blur', handlePause);
    window.addEventListener('focus', handleResume);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      window.removeEventListener('blur', handlePause);
      window.removeEventListener('focus', handleResume);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, []);

  const handleAwaken = useCallback(async () => {
    if (awakening || awakeningRef.current) return;
    awakeningRef.current = true;
    setAwakening(true);
    // Synchronously unlock Web Audio inside the click gesture before awaiting permissions
    audioRef.current.unlockAudio();
    try {
      // Request Camera + Microphone together in ONE unified permission prompt
      let videoStream: MediaStream | undefined;
      let audioStream: MediaStream | undefined;
      if (
        navigator.mediaDevices &&
        typeof navigator.mediaDevices.getUserMedia === 'function'
      ) {
        try {
          const combined = await navigator.mediaDevices.getUserMedia({
            video: {
              width: { ideal: 320 },
              height: { ideal: 240 },
              facingMode: 'user',
            },
            audio: {
              echoCancellation: true,
              noiseSuppression: false,
              autoGainControl: false,
            },
          });
          const vTracks =
            typeof combined.getVideoTracks === 'function'
              ? combined.getVideoTracks()
              : [];
          const aTracks =
            typeof combined.getAudioTracks === 'function'
              ? combined.getAudioTracks()
              : [];
          if (vTracks.length > 0) {
            videoStream =
              typeof MediaStream !== 'undefined'
                ? new MediaStream(vTracks)
                : combined;
          }
          if (aTracks.length > 0) {
            audioStream =
              typeof MediaStream !== 'undefined'
                ? new MediaStream(aTracks)
                : combined;
          }
        } catch {
          // Combined prompt failed (e.g. device missing cam or mic); fall back gracefully below
        }
      }

      const [camOk, micOk] = await Promise.all([
        visionRef.current.start(videoStream),
        audioRef.current.startMic(audioStream),
      ]);
      setCameraActive(camOk);
      setMicActive(micOk);
      // Enable the calm-only soundscape gracefully when awakening (auto-mutes if room is noisy!)
      audioRef.current.setPaused(false);
      audioRef.current.setChimeEnabled(true);
      setChimeEnabled(true);
    } finally {
      awakeningRef.current = false;
      setAwakening(false);
      setSettled(true);
    }
  }, [awakening]);

  const handleToggleCamera = useCallback(async () => {
    if (cameraActive) {
      visionRef.current.stop();
      setCameraActive(false);
    } else {
      const ok = await visionRef.current.start();
      setCameraActive(ok);
      if (ok) setSettled(true);
    }
  }, [cameraActive]);

  const handleToggleMic = useCallback(async () => {
    if (micActive) {
      audioRef.current.stopMic();
      setMicActive(false);
    } else {
      const ok = await audioRef.current.startMic();
      setMicActive(ok);
      if (ok) setSettled(true);
    }
  }, [micActive]);

  const handleToggleChime = useCallback(() => {
    const next = !chimeEnabled;
    audioRef.current.setChimeEnabled(next);
    setChimeEnabled(next);
    if (next && portalVolume <= 0.01) {
      setPortalVolume(0.85);
      audioRef.current.setVolume(0.85);
    }
  }, [chimeEnabled, portalVolume]);

  const handleChangeVolume = useCallback(
    (vol: number) => {
      setPortalVolume(vol);
      audioRef.current.setVolume(vol);
      if (vol > 0.01 && !chimeEnabled) {
        audioRef.current.setChimeEnabled(true);
        setChimeEnabled(true);
      } else if (vol <= 0.01 && chimeEnabled) {
        audioRef.current.setChimeEnabled(false);
        setChimeEnabled(false);
      }
    },
    [chimeEnabled]
  );

  const handleChangeAtmosphere = useCallback((mode: AtmosphereOverride) => {
    perceptualRef.current.atmosphereOverride = mode;
    setAtmosphere(mode);
  }, []);

  const handleFirstInteract = useCallback(() => {
    if (!settled) setSettled(true);
  }, [settled]);

  return (
    <main
      style={{
        position: 'fixed',
        inset: 0,
        width: '100vw',
        height: '100vh',
        overflow: 'hidden',
      }}
    >
      <LeParcCanvas
        envRef={envRef}
        visionRef={visionRef}
        audioRef={audioRef}
        perceptualRef={perceptualRef}
        onTelemetry={setTelemetry}
        onFirstInteract={handleFirstInteract}
      />

      <WatermarkIntro
        settled={settled}
        sensesActive={cameraActive || micActive}
        awakening={awakening}
        galleryLightness={telemetry.galleryLightness}
        attention={telemetry.attention}
        onAwaken={handleAwaken}
      />

      <AudioControl
        visible={settled}
        enabled={chimeEnabled}
        volume={portalVolume}
        chimePermitted={telemetry.chimePermitted}
        galleryLightness={telemetry.galleryLightness}
        onToggleMute={handleToggleChime}
        onChangeVolume={handleChangeVolume}
      />

      <AboutSheet
        open={aboutOpen}
        onToggleOpen={() => setAboutOpen((v) => !v)}
        env={envState}
        telemetry={telemetry}
        cameraActive={cameraActive}
        micActive={micActive}
        chimeEnabled={chimeEnabled}
        atmosphere={atmosphere}
        onToggleCamera={handleToggleCamera}
        onToggleMic={handleToggleMic}
        onToggleChime={handleToggleChime}
        onChangeAtmosphere={handleChangeAtmosphere}
      />
    </main>
  );
};

export default App;
