import * as THREE from 'three';

/**
 * Julio Le Parc's iconic 14-color closed spectral loop (1959–present):
 * Pure, unmixed hues progressing seamlessly from Yellow -> Green -> Blue ->
 * Violet -> Red -> Orange -> returning to Yellow.
 */
export const LE_PARC_14_HEX: readonly string[] = [
  '#FFE600', // 01 Yellow (Jaune) — Origin
  '#B5D900', // 02 Yellow-Green
  '#4BBF26', // 03 Light Green
  '#009E49', // 04 Pure Green (Vert)
  '#00958F', // 05 Blue-Green / Teal
  '#0086C9', // 06 Cyan-Blue
  '#0055B8', // 07 Pure Blue (Bleu)
  '#2E3192', // 08 Indigo / Blue-Violet
  '#662D91', // 09 Violet
  '#A81E78', // 10 Magenta / Red-Violet
  '#D4145A', // 11 Crimson / Carmine
  '#E61E25', // 12 Pure Red (Rouge)
  '#F15A24', // 13 Red-Orange (Vermilion)
  '#F7941D', // 14 Orange-Yellow (Ambre)
] as const;

export const LE_PARC_14_COLORS: THREE.Color[] = LE_PARC_14_HEX.map(
  (hex) => new THREE.Color(hex)
);

export const LE_PARC_14_VEC3: THREE.Vector3[] = LE_PARC_14_COLORS.map(
  (c) => new THREE.Vector3(c.r, c.g, c.b)
);

/**
 * Sample the closed 14-color ring with either discrete Le Parc stepping
 * (smooth = 0) or C1-continuous smooth transitions across every boundary
 * (smooth in (0..1] — guaranteed zero jump when frac wraps 1 -> 0!).
 */
export function sampleLeParc14(
  phase: number,
  target: THREE.Color,
  smooth = 0
): THREE.Color {
  const safePhase = Number.isFinite(phase) ? phase : 0;
  const wrapped = ((safePhase % 14) + 14) % 14;
  const idx0 = Math.floor(wrapped) % 14;
  const idx1 = (idx0 + 1) % 14;
  const frac = wrapped - Math.floor(wrapped);
  if (smooth <= 0.001) {
    return target.copy(LE_PARC_14_COLORS[idx0]);
  }
  // C1 smoothstep centered on the boundary window so t=0 at frac=0 and t=1 at frac=1 (zero discontinuity!)
  const w = Math.max(0.02, Math.min(1, smooth));
  const lo = 0.5 - w * 0.5;
  const hi = 0.5 + w * 0.5;
  const u = Math.max(0, Math.min(1, (frac - lo) / (hi - lo)));
  const t = u * u * (3 - 2 * u);
  return target
    .copy(LE_PARC_14_COLORS[idx0])
    .lerp(LE_PARC_14_COLORS[idx1], t);
}
