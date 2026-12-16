import '@testing-library/jest-dom/vitest';
import { afterEach } from 'vitest';
import { cleanup } from '@testing-library/react';

// Ensure DOM is cleaned between every component test
afterEach(() => {
  cleanup();
});

// Polyfill AbortSignal.timeout for Node 16 / jsdom environments where it may be absent
if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout !== 'function') {
  AbortSignal.timeout = (ms: number) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(new DOMException('TimeoutError', 'TimeoutError')), ms);
    if (typeof (timer as unknown as { unref?: () => void }).unref === 'function') {
      (timer as unknown as { unref: () => void }).unref();
    }
    return controller.signal;
  };
}
