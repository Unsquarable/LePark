import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

const startVisionMock = vi.fn().mockResolvedValue(true);
const stopVisionMock = vi.fn();
const pauseVisionMock = vi.fn();
const resumeVisionMock = vi.fn().mockResolvedValue(true);
const startMicMock = vi.fn().mockResolvedValue(true);
const stopMicMock = vi.fn();
const disposeAudioMock = vi.fn();
const unlockAudioMock = vi.fn();
const setPausedAudioMock = vi.fn();
const setChimeEnabledMock = vi.fn();
const setVolumeMock = vi.fn();

vi.mock('./sensors/visionEngine', () => ({
  VisionEngine: vi.fn().mockImplementation(() => ({
    start: startVisionMock,
    stop: stopVisionMock,
    pause: pauseVisionMock,
    resume: resumeVisionMock,
    update: vi.fn(),
  })),
}));

vi.mock('./sensors/audioEngine', () => ({
  AudioEngine: vi.fn().mockImplementation(() => ({
    unlockAudio: unlockAudioMock,
    startMic: startMicMock,
    stopMic: stopMicMock,
    dispose: disposeAudioMock,
    setPaused: setPausedAudioMock,
    setChimeEnabled: setChimeEnabledMock,
    setVolume: setVolumeMock,
    update: vi.fn(),
    updateSoundscape: vi.fn(),
  })),
}));

vi.mock('./sensors/ipEnvironment', async () => {
  const actual = await vi.importActual<typeof import('./sensors/ipEnvironment')>(
    './sensors/ipEnvironment'
  );
  return {
    ...actual,
    fetchIpEnvironment: vi.fn().mockResolvedValue({
      ...actual.createFallbackEnvironment(),
      city: 'Mendoza',
      country: 'AR',
      windSpeedKmh: 19,
      source: 'live',
    }),
  };
});

// Mock WebGL canvas wrapper so App integration tests run cleanly in jsdom
vi.mock('./renderer/LeParcCanvas', () => ({
  LeParcCanvas: ({ onFirstInteract }: { onFirstInteract?: () => void }) => (
    <div data-testid="mock-canvas" onPointerDown={onFirstInteract} />
  ),
}));

import { App } from './App';

describe('App Integration — Single-View Layout, Sensor Lifecycle & Cleanup', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders strictly one main view with no header, awakens senses, and cleans up streams on unmount', async () => {
    const { container, unmount } = render(<App />);

    // Strict zero-header layout
    expect(container.querySelector('header')).toBeNull();
    expect(container.querySelector('main')).not.toBeNull();
    expect(screen.getByTestId('mock-canvas')).toBeInTheDocument();

    // Tap watermark intro to awaken camera & mic
    const awakenBtn = screen.getByRole('button', { name: /tap to awaken/i });
    fireEvent.click(awakenBtn);

    await waitFor(() => {
      expect(startVisionMock).toHaveBeenCalledTimes(1);
      expect(startMicMock).toHaveBeenCalledTimes(1);
      expect(setChimeEnabledMock).toHaveBeenCalledWith(true);
    });

    // Intro settles after awakening
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: /tap to awaken/i })).not.toBeInTheDocument();
    });

    // Open bottom "about" sheet and verify live IP location loaded
    fireEvent.click(screen.getByRole('button', { name: 'about' }));
    await waitFor(() => {
      expect(screen.getByText(/Mendoza, AR · 19 km\/h/i)).toBeInTheDocument();
    });

    // Toggle camera off from About sheet
    fireEvent.click(screen.getByRole('button', { name: /Vision: On/i }));
    expect(stopVisionMock).toHaveBeenCalledTimes(1);

    // Window blur pauses camera & sound; window focus resumes both
    fireEvent(window, new Event('blur'));
    expect(pauseVisionMock).toHaveBeenCalledTimes(1);
    expect(setPausedAudioMock).toHaveBeenCalledWith(true);

    fireEvent(window, new Event('focus'));
    expect(resumeVisionMock).toHaveBeenCalledTimes(1);
    expect(setPausedAudioMock).toHaveBeenCalledWith(false);

    // Pressing Escape stops camera & sound and brings back the central "tap to awaken" pill
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(stopMicMock).toHaveBeenCalled();
    expect(setChimeEnabledMock).toHaveBeenCalledWith(false);
    expect(screen.getByRole('button', { name: /tap to awaken/i })).toBeInTheDocument();

    // Unmount releases both vision and audio streams cleanly
    unmount();
    expect(stopVisionMock).toHaveBeenCalledTimes(3);
    expect(disposeAudioMock).toHaveBeenCalledTimes(1);
  });
});
