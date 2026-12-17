import * as THREE from 'three';
import { LE_PARC_14_VEC3 } from '../palette/leParc14';
import type { PerceptualState } from '../engine/perceptualState';
import {
  BACKDROP_VERTEX_SHADER,
  BACKDROP_FRAGMENT_SHADER,
} from './backdropShader';

/**
 * Unified full-viewport optical WebGL renderer.
 * All geometric chapters live inside ONE continuous topological shader surface
 * (zero opacity crossfades): Progressive Aperture Matrix -> Sinuous 14-Color
 * Ondes Ribbons -> Vertically-Sliced Concentric Circle -> Serene Fractal Kaleidoscope.
 */
export class KineticScene {
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.OrthographicCamera;
  private uniforms: Record<string, THREE.IUniform>;

  private computeOptimalDpr(width: number, height: number): number {
    const raw = window.devicePixelRatio || 1;
    // Cap pixel density on large 4K/5K desktop displays to keep GPU cool
    // while preserving crisp analytical fwidth() silkscreen edges
    const maxDpr = width * height > 1_800_000 ? 1.35 : 1.5;
    return Math.min(raw, maxDpr);
  }

  constructor(container: HTMLElement) {
    // Fullscreen quad uses analytical fwidth() AA in GLSL — hardware MSAA is redundant
    // and wastes 4x framebuffer bandwidth on 4K/5K Retina displays.
    this.renderer = new THREE.WebGLRenderer({
      antialias: false,
      alpha: false,
      powerPreference: 'low-power',
    });
    this.renderer.setPixelRatio(
      this.computeOptimalDpr(container.clientWidth, container.clientHeight)
    );
    this.renderer.setSize(container.clientWidth, container.clientHeight);
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

    this.uniforms = {
      uTime: { value: 0 },
      uResolution: {
        value: new THREE.Vector2(container.clientWidth, container.clientHeight),
      },
      uPalette: { value: LE_PARC_14_VEC3 },
      uAttention: { value: 0 },
      uZoom: { value: 0.5 },
      uCyberneticFlow: { value: 0 },
      uKaleidoPhase: { value: 0 },
      uGaze: { value: new THREE.Vector2(0.5, 0.5) },
      uGaze2: { value: new THREE.Vector2(0.5, 0.5) },
      uGaze2Weight: { value: 0 },
      uChiaroscuro: { value: 0.6 },
      uGalleryLightness: { value: 0.14 },
      uSunAngle: { value: 0.78 },
      uWind: { value: new THREE.Vector2(0.2, 0.05) },
      uWindDir: { value: new THREE.Vector2(0.96, 0.28) },
      uWavePhase: { value: 0 },
      uTurbulence: { value: 0.12 },
      uTransient: { value: 0 },
      uEntropy: { value: 0.2 },
      uRideWeights: { value: new THREE.Vector3(1, 0, 0) },
      uPolarBend: { value: 0 },
      uLouverStretch: { value: 0 },
      uTileFracture: { value: 1 },
      uColorBloom: { value: 0.12 },
      uShapeMorph: { value: 0 },
      uColorPhase: { value: 0 },
    };

    const geo = new THREE.PlaneGeometry(2, 2);
    const mat = new THREE.ShaderMaterial({
      vertexShader: BACKDROP_VERTEX_SHADER,
      fragmentShader: BACKDROP_FRAGMENT_SHADER,
      uniforms: this.uniforms,
      depthWrite: false,
      depthTest: false,
    });
    this.scene.add(new THREE.Mesh(geo, mat));
  }

  public resize(width: number, height: number): void {
    const w = Math.max(1, width);
    const h = Math.max(1, height);
    this.renderer.setPixelRatio(this.computeOptimalDpr(w, h));
    this.renderer.setSize(w, h);
    this.uniforms.uResolution.value.set(w, h);
  }

  public render(_dt: number, state: PerceptualState): void {
    const [wMatrix, wLouvers, wKaleido] = state.rideWeights;

    this.uniforms.uTime.value = state.time;
    this.uniforms.uAttention.value = state.attention;
    this.uniforms.uZoom.value = state.proximityZoom;
    this.uniforms.uCyberneticFlow.value = state.cyberneticFlow;
    this.uniforms.uKaleidoPhase.value = state.kaleidoPhase;
    this.uniforms.uGaze.value.set(state.gazeX, state.gazeY);
    this.uniforms.uGaze2.value.set(state.secondaryGazeX, state.secondaryGazeY);
    this.uniforms.uGaze2Weight.value = state.secondaryGazeWeight;
    this.uniforms.uChiaroscuro.value = state.chiaroscuro;
    this.uniforms.uGalleryLightness.value = state.galleryLightness;
    this.uniforms.uSunAngle.value = state.sunAngleRad;
    this.uniforms.uWind.value.set(state.windX, state.windY);
    this.uniforms.uWindDir.value.set(state.windDirX, state.windDirY);
    this.uniforms.uWavePhase.value = state.wavePhase;
    this.uniforms.uTurbulence.value = state.turbulence;
    this.uniforms.uTransient.value = state.transientPulse;
    this.uniforms.uEntropy.value = state.entropy;
    this.uniforms.uRideWeights.value.set(wMatrix, wLouvers, wKaleido);
    this.uniforms.uPolarBend.value = state.polarBend;
    this.uniforms.uLouverStretch.value = state.louverStretch;
    this.uniforms.uTileFracture.value = state.tileFracture;
    this.uniforms.uColorBloom.value = state.colorBloom;
    this.uniforms.uShapeMorph.value = state.shapeMorph;
    this.uniforms.uColorPhase.value = state.colorPhase;

    this.renderer.render(this.scene, this.camera);
  }

  public dispose(): void {
    this.renderer.dispose();
    if (this.renderer.domElement.parentElement) {
      this.renderer.domElement.parentElement.removeChild(
        this.renderer.domElement
      );
    }
  }
}
