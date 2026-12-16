import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import {
  LE_PARC_14_HEX,
  LE_PARC_14_COLORS,
  LE_PARC_14_VEC3,
  sampleLeParc14,
} from './leParc14';

describe('Julio Le Parc 14-Color Closed Spectral System', () => {
  it('defines exactly 14 unique pure hex hues', () => {
    expect(LE_PARC_14_HEX).toHaveLength(14);
    expect(LE_PARC_14_COLORS).toHaveLength(14);
    expect(LE_PARC_14_VEC3).toHaveLength(14);

    const unique = new Set(LE_PARC_14_HEX);
    expect(unique.size).toBe(14);

    for (const hex of LE_PARC_14_HEX) {
      expect(hex).toMatch(/^#[0-9A-F]{6}$/);
    }
  });

  it('maintains pure high-chroma hues (no black, white, or muddy neutrals)', () => {
    const hsl = { h: 0, s: 0, l: 0 };
    for (const color of LE_PARC_14_COLORS) {
      color.getHSL(hsl);
      expect(hsl.s).toBeGreaterThanOrEqual(0.5);
      expect(hsl.l).toBeGreaterThan(0.12);
      expect(hsl.l).toBeLessThan(0.75);
    }
  });

  it('starts at Yellow (#FFE600) and loops seamlessly across the spectrum', () => {
    expect(LE_PARC_14_HEX[0]).toBe('#FFE600');
    const c0 = sampleLeParc14(0, new THREE.Color(), 0);
    const c14 = sampleLeParc14(14, new THREE.Color(), 0);
    const cNeg14 = sampleLeParc14(-14, new THREE.Color(), 0);
    expect(c0.getHex()).toBe(c14.getHex());
    expect(c0.getHex()).toBe(cNeg14.getHex());
  });

  it('handles negative and very large phase indices without throwing or NaN', () => {
    const out = new THREE.Color();
    for (const phase of [-1000.3, -14.01, -0.5, 0, 7.25, 13.99, 1400, 999999.7]) {
      sampleLeParc14(phase, out, 0.5);
      expect(Number.isFinite(out.r)).toBe(true);
      expect(Number.isFinite(out.g)).toBe(true);
      expect(Number.isFinite(out.b)).toBe(true);
      expect(out.r).toBeGreaterThanOrEqual(0);
      expect(out.r).toBeLessThanOrEqual(1);
    }
  });

  it('respects discrete stepping (smooth=0) vs continuous interpolation (smooth=1)', () => {
    const discrete = sampleLeParc14(0.5, new THREE.Color(), 0);
    expect(discrete.getHex()).toBe(LE_PARC_14_COLORS[0].getHex());

    const blended = sampleLeParc14(0.5, new THREE.Color(), 1);
    const expected = LE_PARC_14_COLORS[0].clone().lerp(LE_PARC_14_COLORS[1], 0.5);
    expect(blended.r).toBeCloseTo(expected.r, 5);
    expect(blended.g).toBeCloseTo(expected.g, 5);
    expect(blended.b).toBeCloseTo(expected.b, 5);
  });

  it('transitions smoothly across integer boundaries with zero color jump when smooth > 0', () => {
    const before = sampleLeParc14(0.995, new THREE.Color(), 0.35);
    const after = sampleLeParc14(1.005, new THREE.Color(), 0.35);
    expect(Math.abs(before.r - after.r)).toBeLessThan(0.05);
    expect(Math.abs(before.g - after.g)).toBeLessThan(0.05);
    expect(Math.abs(before.b - after.b)).toBeLessThan(0.05);
  });
});
