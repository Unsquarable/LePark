import { describe, it, expect } from 'vitest';
import {
  BACKDROP_VERTEX_SHADER,
  BACKDROP_FRAGMENT_SHADER,
} from './backdropShader';

const EXPECTED_UNIFORMS = [
  'uTime',
  'uResolution',
  'uPalette',
  'uZoom',
  'uKaleidoPhase',
  'uGaze',
  'uGaze2',
  'uGaze2Weight',
  'uChiaroscuro',
  'uGalleryLightness',
  'uSunAngle',
  'uWind',
  'uWindDir',
  'uWavePhase',
  'uTurbulence',
  'uTransient',
  'uEntropy',
  'uPolarBend',
  'uLouverStretch',
  'uTileFracture',
  'uColorBloom',
  'uShapeMorph',
  'uColorPhase',
] as const;

describe('GLSL Backdrop Shader Contract & Zero-Crossfade Guards', () => {
  it('declares valid vertex shader with vUv varying and full-screen quad position', () => {
    expect(BACKDROP_VERTEX_SHADER).toContain('varying vec2 vUv;');
    expect(BACKDROP_VERTEX_SHADER).toContain('gl_Position');
  });

  it('declares and uses every required unified topological uniform', () => {
    for (const uniform of EXPECTED_UNIFORMS) {
      const declRegex = new RegExp(`uniform\\s+\\w+\\s+${uniform}(\\[14\\])?;`);
      expect(BACKDROP_FRAGMENT_SHADER).toMatch(declRegex);

      const occurrences = BACKDROP_FRAGMENT_SHADER.split(uniform).length - 1;
      expect(occurrences).toBeGreaterThanOrEqual(2);
    }
  });

  it('guards against division-by-zero and log(0) singularities with sub-pixel fractal center', () => {
    expect(BACKDROP_FRAGMENT_SHADER).toContain('max(1.0, uResolution.y)');
    expect(BACKDROP_FRAGMENT_SHADER).toContain('log(max(kDist, 0.0002))');
    expect(BACKDROP_FRAGMENT_SHADER).toContain('gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);');
  });

  it('implements Le Parc 14-color closed loop sampling without atan branch-cut seams', () => {
    expect(BACKDROP_FRAGMENT_SHADER).toContain('uniform vec3 uPalette[14];');
    expect(BACKDROP_FRAGMENT_SHADER).toContain('for (int i = 0; i < 14; i++)');
    expect(BACKDROP_FRAGMENT_SHADER).toContain('fract(angle01 + ringRot) * 14.0');
    expect(BACKDROP_FRAGMENT_SHADER).not.toContain('(14.0 / TAU) * 0.25');
  });

  it('uses unified arc-bending topology with zero legacy iris crossfade', () => {
    expect(BACKDROP_FRAGMENT_SHADER).toContain('sdCutoutSquare');
    expect(BACKDROP_FRAGMENT_SHADER).toContain('sdPieWedge');
    expect(BACKDROP_FRAGMENT_SHADER).toContain('arcCenter');
    expect(BACKDROP_FRAGMENT_SHADER).not.toContain('foldMask');
  });
});
