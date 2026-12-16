import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { LeParcLogo } from './LeParcLogo';
import { WatermarkIntro } from './WatermarkIntro';
import { AboutSheet } from './AboutSheet';
import { createFallbackEnvironment } from '../sensors/ipEnvironment';
import type { TelemetrySnapshot } from '../renderer/LeParcCanvas';

const SAMPLE_TELEMETRY: TelemetrySnapshot = {
  attention: 0.82,
  viewerCount: 2,
  outdoorLuminance: 0.92,
  indoorLuminance: 0.14,
  photometricDiff: 0.78,
  chiaroscuro: 0.85,
  galleryLightness: 0.15,
  entropy: 0.64,
  turbulence: 0.4,
  ride: 'light-mobile',
  stageFocus: 0,
  ambientNoiseFloor: 0.22,
  chimePermitted: false,
  faceTrackingReady: true,
};

describe('UI Components (LeParcLogo, WatermarkIntro, AboutSheet)', () => {
  it('renders LeParcLogo SVG with optical C/K glyph and kinetic pivot', () => {
    const { container } = render(<LeParcLogo size={32} color="#ffffff" kinetic={0.5} />);
    const svg = screen.getByLabelText('Le ParC/K');
    expect(svg).toBeInTheDocument();
    expect(container.querySelector('circle[fill="#FFE600"]')).toBeInTheDocument();
  });

  it('WatermarkIntro invites awakening initially and recedes into a quiet watermark when settled', () => {
    const onAwaken = vi.fn();
    const { rerender } = render(
      <WatermarkIntro
        settled={false}
        sensesActive={false}
        awakening={false}
        galleryLightness={0.1}
        attention={0}
        onAwaken={onAwaken}
      />
    );

    const btn = screen.getByRole('button', { name: /tap to awaken/i });
    fireEvent.click(btn);
    expect(onAwaken).toHaveBeenCalledTimes(1);

    // Settled state removes the interactive prompt button and leaves a non-blocking watermark
    rerender(
      <WatermarkIntro
        settled={true}
        sensesActive={true}
        awakening={false}
        galleryLightness={0.8}
        attention={0.5}
        onAwaken={onAwaken}
      />
    );
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Le ParC/K')).toBeInTheDocument();
  });

  it('AboutSheet renders Julio Le Parc tribute, eyejoy.com link, 14-color bar, telemetry, and auto-muted chime status', () => {
    const onToggleOpen = vi.fn();
    const onToggleCamera = vi.fn();
    const onToggleMic = vi.fn();
    const onToggleChime = vi.fn();
    const onChangeAtmosphere = vi.fn();

    render(
      <AboutSheet
        open={true}
        onToggleOpen={onToggleOpen}
        env={{ ...createFallbackEnvironment(), city: 'Paris', country: 'FR', windSpeedKmh: 14 }}
        telemetry={SAMPLE_TELEMETRY}
        cameraActive={true}
        micActive={true}
        chimeEnabled={true}
        atmosphere="auto"
        onToggleCamera={onToggleCamera}
        onToggleMic={onToggleMic}
        onToggleChime={onToggleChime}
        onChangeAtmosphere={onChangeAtmosphere}
      />
    );

    expect(screen.getByRole('dialog', { name: /About Le ParC\/K/i })).toBeInTheDocument();
    expect(screen.getByText(/Alessio Antonini/i)).toBeInTheDocument();
    expect(screen.getByText(/Julio Le Parc/i)).toBeInTheDocument();
    const eyejoyLink = screen.getByRole('link', { name: /eyejoy\.com/i });
    expect(eyejoyLink).toHaveAttribute('href', 'https://eyejoy.com');

    // Telemetry reflects Attention Lens, Chiaroscuro Shafts, Busy/Muted acoustics
    expect(screen.getByText(/Optical Pull \(Lens\) · 2/i)).toBeInTheDocument();
    expect(screen.getByText(/Chiaroscuro Shafts/i)).toBeInTheDocument();
    expect(screen.getByText(/Busy · Chime Muted/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Calm Chime: Auto-Muted/i })).toBeInTheDocument();

    // Toggles fire callbacks cleanly
    fireEvent.click(screen.getByRole('button', { name: /Vision: On/i }));
    expect(onToggleCamera).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: /Room Mic: On/i }));
    expect(onToggleMic).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: /Calm Chime: Auto-Muted/i }));
    expect(onToggleChime).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: 'Shafts' }));
    expect(onChangeAtmosphere).toHaveBeenCalledWith('chiaroscuro');

    fireEvent.click(screen.getByRole('button', { name: 'close' }));
    expect(onToggleOpen).toHaveBeenCalledTimes(1);
  });
});
