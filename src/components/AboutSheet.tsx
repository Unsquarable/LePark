import React from 'react';
import { LeParcLogo } from './LeParcLogo';
import { LE_PARC_14_HEX } from '../palette/leParc14';
import type { IpEnvironmentData } from '../sensors/ipEnvironment';
import type { TelemetrySnapshot } from '../renderer/LeParcCanvas';
import type { AtmosphereOverride } from '../engine/perceptualState';

interface AboutSheetProps {
  open: boolean;
  onToggleOpen: () => void;
  env: IpEnvironmentData;
  telemetry: TelemetrySnapshot;
  cameraActive: boolean;
  micActive: boolean;
  chimeEnabled: boolean;
  atmosphere: AtmosphereOverride;
  onToggleCamera: () => void;
  onToggleMic: () => void;
  onToggleChime: () => void;
  onChangeAtmosphere: (mode: AtmosphereOverride) => void;
}

export const AboutSheet: React.FC<AboutSheetProps> = ({
  open,
  onToggleOpen,
  env,
  telemetry,
  cameraActive,
  micActive,
  chimeEnabled,
  atmosphere,
  onToggleCamera,
  onToggleMic,
  onToggleChime,
  onChangeAtmosphere,
}) => {
  const isLight = telemetry.galleryLightness > 0.52;
  const triggerInk = isLight
    ? 'rgba(16, 17, 22, 0.56)'
    : 'rgba(246, 246, 248, 0.52)';

  const surfaceBg = isLight
    ? 'rgba(248, 247, 244, 0.84)'
    : 'rgba(11, 12, 18, 0.82)';
  const surfaceInk = isLight ? '#121318' : '#f3f4f7';
  const mutedInk = isLight ? 'rgba(18, 19, 24, 0.62)' : 'rgba(243, 244, 247, 0.6)';
  const borderCol = isLight
    ? 'rgba(18, 19, 24, 0.12)'
    : 'rgba(255, 255, 255, 0.12)';
  const pillBg = isLight
    ? 'rgba(18, 19, 24, 0.06)'
    : 'rgba(255, 255, 255, 0.07)';

  const modeLabel =
    telemetry.attention > 0.35 ? 'Optical Pull (Lens)' : 'Room Mirror';
  const contrastLabel =
    telemetry.chiaroscuro > 0.45
      ? 'Chiaroscuro Shafts'
      : telemetry.galleryLightness > 0.55
      ? 'White Cube'
      : 'Nocturnal';
  const rideLabel =
    telemetry.ride === 'morph-matrix'
      ? 'Morphing Light'
      : telemetry.ride === 'color-louvers'
      ? 'Color Louvers'
      : 'Kaleidoscope';

  const moodSuffix =
    (telemetry.joy ?? 0) > 0.35
      ? ' · Joy'
      : (telemetry.awe ?? 0) > 0.35
      ? ' · Awe'
      : '';
  const acousticLabel = !micActive
    ? `Listening Off${moodSuffix}`
    : telemetry.chimePermitted
    ? `Calm Room${moodSuffix}`
    : 'Busy · Chime Muted';

  return (
    <>
      {/* Subtle bottom "about" trigger — zero header, zero scroll */}
      <button
        type="button"
        onClick={onToggleOpen}
        className="mono"
        style={{
          position: 'fixed',
          bottom: 18,
          left: '50%',
          transform: 'translateX(-50%)',
          zIndex: 30,
          fontSize: 11,
          letterSpacing: '0.2em',
          textTransform: 'lowercase',
          color: triggerInk,
          padding: '6px 14px',
          borderRadius: 999,
          transition: 'opacity 250ms ease, color 400ms ease',
        }}
        aria-expanded={open}
      >
        {open ? 'close' : 'about'}
      </button>

      {/* Frosted bottom sheet */}
      {open && (
        <aside
          role="dialog"
          aria-label="About Le ParC/K"
          style={{
            position: 'fixed',
            bottom: 54,
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 25,
            width: 'min(440px, calc(100vw - 28px))',
            maxHeight: 'calc(100vh - 90px)',
            overflowY: 'auto',
            padding: '20px 22px',
            borderRadius: 18,
            background: surfaceBg,
            color: surfaceInk,
            backdropFilter: 'blur(20px)',
            WebkitBackdropFilter: 'blur(20px)',
            border: `1px solid ${borderCol}`,
            boxShadow: '0 24px 60px rgba(0, 0, 0, 0.35)',
            animation: 'sheetIn 240ms cubic-bezier(0.16, 1, 0.3, 1)',
          }}
        >
          {/* Header & 14-color Le Parc spectrum bar */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              marginBottom: 10,
            }}
          >
            <LeParcLogo size={20} color={surfaceInk} kinetic={telemetry.attention} />
            <span className="mono" style={{ fontSize: 10, color: mutedInk }}>
              {env.city}
              {env.country ? `, ${env.country}` : ''} · {Math.round(env.windSpeedKmh)} km/h
            </span>
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(14, 1fr)',
              height: 3,
              borderRadius: 2,
              overflow: 'hidden',
              marginBottom: 14,
            }}
          >
            {LE_PARC_14_HEX.map((hex) => (
              <span key={hex} style={{ backgroundColor: hex }} />
            ))}
          </div>

          {/* Manifesto & Narrative System Description */}
          <p
            style={{
              fontSize: 12.5,
              lineHeight: 1.55,
              color: mutedInk,
              marginBottom: 10,
            }}
          >
            A kinetic optical Luna Park by{' '}
            <strong style={{ color: surfaceInk, fontWeight: 500 }}>
              Alessio Antonini
            </strong>{' '}
            (
            <a
              href="https://eyejoy.com"
              target="_blank"
              rel="noreferrer"
              style={{
                color: surfaceInk,
                textDecoration: 'underline',
                textUnderlineOffset: 3,
              }}
            >
              eyejoy.com
            </a>
            ), inspired by{' '}
            <strong style={{ color: surfaceInk, fontWeight: 500 }}>
              Julio Le Parc
            </strong>{' '}
            (<em>Continuel-Mobile</em>, <em>Ondes</em>, <em>La Longue Marche</em>
            )—combining ubiquitous computing, personal computing, and 100%
            on-device computer vision.
          </p>

          <p
            style={{
              fontSize: 12,
              lineHeight: 1.55,
              color: mutedInk,
              marginBottom: 14,
            }}
          >
            <strong style={{ color: surfaceInk, fontWeight: 500 }}>
              How your environment shapes the piece:
            </strong>{' '}
            Outdoor sun angle, cloud cover, and wind are paired with your
            camera’s indoor room brightness and motion—filtered through a heavy
            inertia harmonizer so movements never jitter. When it is bright
            outside and dark inside, deep gallery shadows lengthen; wind and
            room motion send traveling waves across rotating semicircles, cutout
            squares, studio dots, and undulating 14-color ribbons. Stepping
            farther away gently draws the Fractal Kaleidoscope inward, while
            stepping too close opens it outward toward a serene sweet spot. In
            quiet rooms, a soft harmonic soundscape breathes with the geometry
            and replies to a hand clap with a glass chime—silently fading away
            whenever the room grows noisy or the window loses focus.
          </p>

          {/* 4-Axis Live Telemetry */}
          <div
            className="mono"
            style={{
              display: 'grid',
              gridTemplateColumns: '1fr 1fr',
              gap: 8,
              marginBottom: 14,
              fontSize: 10.5,
            }}
          >
            <div
              style={{
                padding: '8px 10px',
                borderRadius: 10,
                background: pillBg,
                border: `1px solid ${borderCol}`,
              }}
            >
              <div style={{ color: mutedInk, marginBottom: 2 }}>
                ATTENTION (A={telemetry.attention.toFixed(2)})
              </div>
              <div>
                {modeLabel}
                {telemetry.viewerCount > 0 ? ` · ${telemetry.viewerCount}` : ''}
              </div>
            </div>

            <div
              style={{
                padding: '8px 10px',
                borderRadius: 10,
                background: pillBg,
                border: `1px solid ${borderCol}`,
              }}
            >
              <div style={{ color: mutedInk, marginBottom: 2 }}>
                LIGHT ΔL ({telemetry.photometricDiff >= 0 ? '+' : ''}
                {telemetry.photometricDiff.toFixed(2)})
              </div>
              <div>{contrastLabel}</div>
            </div>

            <div
              style={{
                padding: '8px 10px',
                borderRadius: 10,
                background: pillBg,
                border: `1px solid ${borderCol}`,
              }}
            >
              <div style={{ color: mutedInk, marginBottom: 2 }}>
                RIDE · H={telemetry.entropy.toFixed(2)}
              </div>
              <div>{rideLabel}</div>
            </div>

            <div
              style={{
                padding: '8px 10px',
                borderRadius: 10,
                background: pillBg,
                border: `1px solid ${borderCol}`,
              }}
            >
              <div style={{ color: mutedInk, marginBottom: 2 }}>
                ACOUSTICS
              </div>
              <div>{acousticLabel}</div>
            </div>
          </div>

          {/* Sensor & Chime Toggles */}
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              gap: 7,
              marginBottom: 12,
            }}
          >
            <ToggleChip
              label={cameraActive ? 'Vision: On' : 'Vision: Off'}
              active={cameraActive}
              onClick={onToggleCamera}
              isLight={isLight}
            />
            <ToggleChip
              label={micActive ? 'Room Mic: On' : 'Room Mic: Off'}
              active={micActive}
              onClick={onToggleMic}
              isLight={isLight}
            />
            <ToggleChip
              label={
                chimeEnabled
                  ? telemetry.chimePermitted
                    ? 'Calm Sound: On'
                    : 'Calm Sound: Auto-Muted'
                  : 'Calm Sound: Off'
              }
              active={chimeEnabled && telemetry.chimePermitted}
              onClick={onToggleChime}
              isLight={isLight}
            />
          </div>

          {/* Atmosphere Override */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 6,
              marginBottom: 12,
            }}
          >
            <span className="mono" style={{ fontSize: 10, color: mutedInk }}>
              LIGHT
            </span>
            <div style={{ display: 'flex', gap: 5 }}>
              {(
                [
                  ['auto', 'Auto'],
                  ['chiaroscuro', 'Shafts'],
                  ['whitecube', 'White'],
                  ['nocturnal', 'Night'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => onChangeAtmosphere(id)}
                  className="mono"
                  style={{
                    fontSize: 10,
                    padding: '4px 8px',
                    borderRadius: 999,
                    background:
                      atmosphere === id
                        ? isLight
                          ? '#121318'
                          : '#f3f4f7'
                        : pillBg,
                    color:
                      atmosphere === id
                        ? isLight
                          ? '#f3f4f7'
                          : '#121318'
                        : surfaceInk,
                    border: `1px solid ${borderCol}`,
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* Subtle gesture hint & quiet link back to landing page */}
          <div
            className="mono"
            style={{
              fontSize: 10,
              color: mutedInk,
              borderTop: `1px solid ${borderCol}`,
              paddingTop: 10,
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: 6,
            }}
          >
            <span>drag = wind · scroll/pinch = zoom</span>
            <a
              href="../"
              style={{
                color: surfaceInk,
                textDecoration: 'underline',
                textUnderlineOffset: 3,
              }}
            >
              project page
            </a>
          </div>
        </aside>
      )}
    </>
  );
};

interface ToggleChipProps {
  label: string;
  active: boolean;
  onClick: () => void;
  isLight: boolean;
}

const ToggleChip: React.FC<ToggleChipProps> = ({
  label,
  active,
  onClick,
  isLight,
}) => (
  <button
    type="button"
    onClick={onClick}
    className="mono"
    style={{
      fontSize: 10.5,
      padding: '6px 11px',
      borderRadius: 999,
      border: active
        ? '1px solid rgba(255, 230, 0, 0.7)'
        : isLight
        ? '1px solid rgba(18, 19, 24, 0.14)'
        : '1px solid rgba(255, 255, 255, 0.14)',
      background: active
        ? isLight
          ? 'rgba(255, 230, 0, 0.25)'
          : 'rgba(255, 230, 0, 0.16)'
        : isLight
        ? 'rgba(18, 19, 24, 0.05)'
        : 'rgba(255, 255, 255, 0.06)',
      transition: 'all 180ms ease',
    }}
  >
    {label}
  </button>
);
