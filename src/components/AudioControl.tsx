import React from 'react';

interface AudioControlProps {
  visible: boolean;
  enabled: boolean;
  volume: number;
  chimePermitted: boolean;
  galleryLightness: number;
  onToggleMute: () => void;
  onChangeVolume: (vol: number) => void;
}

/**
 * Minimal top-right audio volume & mute control matching the whisper-quiet
 * corner watermark and bottom "about" aesthetic.
 */
export const AudioControl: React.FC<AudioControlProps> = ({
  visible,
  enabled,
  volume,
  chimePermitted,
  galleryLightness,
  onToggleMute,
  onChangeVolume,
}) => {
  if (!visible) return null;

  const isLight = galleryLightness > 0.52;
  const ink = isLight ? 'rgba(16, 17, 22, 0.62)' : 'rgba(246, 246, 248, 0.62)';
  const muted = !enabled || volume <= 0.01;
  const effectiveLabel = muted
    ? 'Unmute portal audio'
    : chimePermitted
    ? 'Mute portal audio'
    : 'Portal audio auto-muted (busy room)';

  return (
    <div
      style={{
        position: 'fixed',
        top: 18,
        right: 22,
        zIndex: 30,
        display: 'flex',
        alignItems: 'center',
        gap: 8,
        padding: '5px 10px',
        borderRadius: 999,
        color: ink,
        opacity: muted ? 0.55 : 0.78,
        transition: 'opacity 300ms ease, color 500ms ease',
      }}
    >
      <button
        type="button"
        onClick={onToggleMute}
        aria-label={effectiveLabel}
        title={effectiveLabel}
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          width: 24,
          height: 24,
          color: 'inherit',
          cursor: 'pointer',
          padding: 0,
        }}
      >
        <svg
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
          {muted ? (
            <>
              <line x1="23" y1="9" x2="17" y2="15" />
              <line x1="17" y1="9" x2="23" y2="15" />
            </>
          ) : (
            <>
              <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
              {volume > 0.45 && (
                <path d="M19.07 4.93a10 10 0 0 1 0 14.14" opacity="0.65" />
              )}
            </>
          )}
        </svg>
      </button>

      <input
        type="range"
        min={0}
        max={1}
        step={0.05}
        value={enabled ? volume : 0}
        aria-label="Portal audio volume"
        onChange={(e) => onChangeVolume(parseFloat(e.target.value))}
        style={{
          width: 54,
          height: 3,
          accentColor: isLight ? '#121318' : '#f4f2fa',
          cursor: 'pointer',
          opacity: 0.85,
        }}
      />
    </div>
  );
};
