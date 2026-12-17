import React, { useEffect, useRef, useState } from 'react';
import { LeParcLogo } from './LeParcLogo';
import { LE_PARC_14_HEX } from '../palette/leParc14';

interface WatermarkIntroProps {
  /** Whether the user has awakened senses or dismissed the intro prompt */
  settled: boolean;
  /** Whether camera or mic is currently active */
  sensesActive: boolean;
  /** Loading state while requesting permissions */
  awakening: boolean;
  /** Gallery lightness [0..1] for adaptive ink contrast */
  galleryLightness: number;
  /** Attention level [0..1] for subtle optical glyph shift */
  attention: number;
  onAwaken: () => void;
}

interface LightShard {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  rot: number;
  vRot: number;
  alpha: number;
  life: number;
  maxLife: number;
  color: string;
}

export const WatermarkIntro: React.FC<WatermarkIntroProps> = ({
  settled,
  sensesActive,
  awakening,
  galleryLightness,
  attention,
  onAwaken,
}) => {
  const pillRef = useRef<HTMLButtonElement | null>(null);
  const burstCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [shattering, setShattering] = useState(false);
  const [burstOrigin, setBurstOrigin] = useState<DOMRect | null>(null);

  const isLight = galleryLightness > 0.52;
  const ink = isLight ? 'rgba(14, 15, 20, 0.92)' : 'rgba(250, 250, 252, 0.96)';
  const subInk = isLight ? 'rgba(14, 15, 20, 0.64)' : 'rgba(246, 247, 250, 0.72)';

  useEffect(() => {
    if (!shattering || !burstOrigin) return;
    const canvas = burstCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      setShattering(false);
      return;
    }

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = window.innerWidth;
    const h = window.innerHeight;
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const cx = burstOrigin.left + burstOrigin.width * 0.5;
    const cy = burstOrigin.top + burstOrigin.height * 0.5;

    // Spawn crisp light shards originating directly across the shattered glass pill
    const shards: LightShard[] = [];
    const count = 88;
    for (let i = 0; i < count; i++) {
      const px = burstOrigin.left + Math.random() * burstOrigin.width;
      const py = burstOrigin.top + Math.random() * burstOrigin.height;
      const dx = px - cx;
      const dy = py - cy;
      const angle = Math.atan2(dy, dx) + (Math.random() - 0.5) * 0.55;
      const speed = 75 + Math.random() * 240;
      const isPureLight = i % 3 !== 0;

      shards.push({
        x: px,
        y: py,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 18 * Math.random(),
        size: 1.8 + Math.random() * 4.4,
        rot: Math.random() * Math.PI * 2,
        vRot: (Math.random() - 0.5) * 4.5,
        alpha: 0.75 + Math.random() * 0.25,
        life: 0,
        maxLife: 0.65 + Math.random() * 0.55,
        color: isPureLight
          ? '#FFFFFF'
          : LE_PARC_14_HEX[i % LE_PARC_14_HEX.length],
      });
    }

    let rafId = 0;
    let last = performance.now();

    const tick = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
      last = now;

      ctx.clearRect(0, 0, w, h);
      let alive = 0;

      for (const s of shards) {
        s.life += dt;
        if (s.life >= s.maxLife) continue;
        alive++;

        // Smooth viscous air drag so shards float & dissolve naturally
        const drag = Math.pow(0.14, dt);
        s.vx *= drag;
        s.vy *= drag;
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        s.rot += s.vRot * dt;

        const progress = s.life / s.maxLife;
        const fade = (1 - progress) * (1 - progress);
        const curSize = s.size * (1 - progress * 0.55);

        ctx.save();
        ctx.translate(s.x, s.y);
        ctx.rotate(s.rot);
        ctx.globalAlpha = s.alpha * fade;
        ctx.fillStyle = s.color;
        ctx.shadowColor = s.color;
        ctx.shadowBlur = 10;
        ctx.fillRect(-curSize * 0.5, -curSize * 0.5, curSize, curSize);
        ctx.restore();
      }

      if (alive > 0) {
        rafId = requestAnimationFrame(tick);
      } else {
        ctx.clearRect(0, 0, w, h);
        setShattering(false);
        setBurstOrigin(null);
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [shattering, burstOrigin]);

  useEffect(() => {
    if (!settled) {
      setShattering(false);
      setBurstOrigin(null);
    }
  }, [settled]);

  const handleClick = () => {
    if (awakening || shattering) return;
    const rect = pillRef.current?.getBoundingClientRect() ?? null;
    if (rect) {
      setBurstOrigin(rect);
      setShattering(true);
    }
    onAwaken();
  };

  return (
    <>
      {/* Shattered light-particle overlay (vanishes completely when done) */}
      {shattering && (
        <canvas
          ref={burstCanvasRef}
          aria-hidden="true"
          style={{
            position: 'fixed',
            inset: 0,
            width: '100vw',
            height: '100vh',
            zIndex: 20,
            pointerEvents: 'none',
          }}
        />
      )}

      {/* Once settled, recede into a whisper-quiet corner watermark linking to the landing page */}
      {settled ? (
        <a
          href="../"
          target="_blank"
          rel="noreferrer"
          aria-label="Open Le ParC/K project page in a new tab"
          title="Open Le ParC/K project page"
          style={{
            position: 'fixed',
            top: 22,
            left: 24,
            zIndex: 30,
            pointerEvents: 'auto',
            cursor: 'pointer',
            display: 'inline-flex',
            alignItems: 'center',
            textDecoration: 'none',
            opacity: isLight ? 0.38 : 0.32,
            transition: 'opacity 900ms ease, color 600ms ease',
          }}
        >
          <LeParcLogo size={17} color={ink} kinetic={attention} />
        </a>
      ) : (
        <div
          style={{
            position: 'fixed',
            left: '50%',
            top: '50%',
            transform: 'translate(-50%, -50%)',
            zIndex: 15,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            pointerEvents: 'none',
            opacity: shattering ? 0 : 1,
            transition: 'opacity 180ms ease',
          }}
        >
          <button
            ref={pillRef}
            type="button"
            onClick={handleClick}
            disabled={awakening}
            className="liquid-glass-pill"
            style={{
              pointerEvents: shattering ? 'none' : 'auto',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: 11,
              padding: '22px 34px',
              background: isLight
                ? 'radial-gradient(120% 140% at 28% 12%, rgba(255, 255, 255, 0.16) 0%, rgba(255, 255, 255, 0.04) 55%, rgba(255, 255, 255, 0.08) 100%)'
                : 'radial-gradient(120% 140% at 28% 12%, rgba(255, 255, 255, 0.08) 0%, rgba(255, 255, 255, 0.015) 55%, rgba(255, 255, 255, 0.04) 100%)',
              boxShadow: isLight
                ? [
                    'inset 0 1.5px 1.5px rgba(255, 255, 255, 0.72)',
                    'inset 0 -1.5px 4px rgba(0, 0, 0, 0.04)',
                    'inset 1px 0 1.5px rgba(255, 255, 255, 0.32)',
                    '0 14px 36px rgba(0, 0, 0, 0.08)',
                  ].join(', ')
                : [
                    'inset 0 1.5px 1.5px rgba(255, 255, 255, 0.38)',
                    'inset 0 -1.5px 4px rgba(255, 255, 255, 0.08)',
                    'inset 1px 0 1.5px rgba(255, 255, 255, 0.16)',
                    'inset -1px 0 1.5px rgba(255, 255, 255, 0.1)',
                    '0 18px 44px rgba(0, 0, 0, 0.24)',
                  ].join(', '),
            }}
            title="Awaken local camera & room acoustics"
          >
            <LeParcLogo size={32} color={ink} kinetic={attention} />
            <span
              className="mono"
              style={{
                fontSize: 10.5,
                letterSpacing: '0.18em',
                textTransform: 'uppercase',
                color: subInk,
                textShadow: isLight ? 'none' : '0 1px 6px rgba(0, 0, 0, 0.45)',
                animation: 'subtlePulse 3.2s ease-in-out infinite',
              }}
            >
              {awakening
                ? 'awakening senses…'
                : sensesActive
                ? 'senses awake'
                : 'tap to awaken vision & room sound'}
            </span>
          </button>
        </div>
      )}
    </>
  );
};
