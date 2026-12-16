---
description: Aesthetic, optical, cybernetic, and minimalist UI invariants for Le ParC/K (Julio Le Parc homage & eyejoy.com ubiquitous computing).
---

# Le ParC/K — Design, Aesthetic & Expansion Guidelines

All future expansions to **Le ParC/K** (by Alessio Antonini, `eyejoy.com`) must preserve these aesthetic, kinetic, and interaction invariants.

## 1. Visual Crispness & Julio Le Parc Color Invariants
- **Edge-to-Edge Pure 14 Colors:** Use only the calibrated 14-color closed spectrum (`src/palette/leParc14.ts`, `#FFE600` → `#F7941D`). Colors must sit directly side-by-side—**never add gray spacer stripes, dark outlines, or blurry light-fog gradients**.
- **Pure Black Over Gray:** When darkness or shadow is needed, use deep gallery black (`#020203`) and crisp dark cast shadows rather than washed-out medium grays.
- **1-Physical-Pixel Silkscreen Crispness:** Always anti-alias SDF shapes and color edges with hardware screen-space derivatives (`fwidth(d) * 0.55`). Never use wide fixed-threshold smoothing that looks blurred on Retina displays.
- **Strictly Smooth Color Transitions:** Never snap or jump colors in a single frame. Every color interpolation across integer boundaries must be `C¹`-continuous (never `frac * smooth` with `smooth < 1`, never `floor(uColorPhase)` ticks).

## 2. Zero-Crossfade Topological Transitions ("Mutate, Don't Fade")
- **No Opacity Fades or Iris Crossfades:** Never transition between visual chapters by blending two unrelated images (`mix(viewA, viewB, alpha)`).
- **Physical Shape-to-Shape Mutation:** Transitions must happen inside one unified topological coordinate space where existing shapes stretch, bend, rearrange, or fracture into the next view:
  - *Progressive Aperture Matrix* (orbiting circular-cutout squares, opposing `0°↔180°` pie-wedge fans, studio color-on-color dots, concentric target disks) → elongates vertically into *Sinuous 14-Color Ondes Ribbons* → bends via exact conformal arc-bending (`R = (1-b)/b`) through the *Vertically-Sliced Concentric Circle* → locks into the *Serene Fractal Kaleidoscope* → fractures cleanly back into discrete shapes.
- **See the Effect, Not the Source:** Prefer projecting crisp light shapes and sharp cast shadows from implied off-screen solids rather than rendering colliding floating source hardware.
- **No Misaligned or Clipped Geometry:** Keep vertical louvers mathematically plumb (`0` residual tilt and collapsed Y-perturbation at full stretch) and prevent cell-boundary clipping whenever shapes shift across repeated grid cells.

## 3. Orderly Movement, Heavy Inertia & Cybernetic Control
- **Orderly Progression + Environmental Perturbation:** Life must emerge from strictly ordered mathematical progressions gently perturbed by the environment (mapping wind direction, intensity, and acceleration into continuous traveling wave phases—never jittery particle physics).
- **Unified Input Harmonization Pipeline:** Every external sensor (webcam CV, microphone FFT, IP weather/solar data, pointer/touch) must pass through `InputHarmonizer` (`src/engine/inputHarmonizer.ts`: rolling ring buffers → confidence-weighted conflict arbitration → heavy critically-damped 2nd-order springs) so inputs never conflict or snap.
- **Minimal X/Y Lateral Travel:** Keep the optical axis calmly anchored near the viewport center (`<= 7.5%` gaze offset). Avoid nervous horizontal or vertical shifting.
- **Cybernetic Sweet-Spot Depth Control:** Map viewer proximity with opposite-direction negative feedback—stepping **farther away** magnifies and pushes the kaleidoscope flow **inward** (sucking you in); stepping **too close** opens out and reverses the flow **outward** (guiding you back); standing at the **sweet spot** settles into serene equilibrium. Always integrate radial phase over time (`kaleidoPhase += dt * velocity`) so direction reversals never scrub or jump.
- **Serene Fractal Kaleidoscope:** Keep the Kaleidoscope pure and unobstructed (never overlay rotating solids on top of it), glacial in speed with environmental micro-adjustments only, and fractal down to sub-pixel scale (`0.0002` floor) so the center never snaps.

## 4. Minimalist Interface, Liquid Glass & Acoustic Politeness
- **Strict Single View:** `100vw × 100vh`, `overflow: hidden`, zero scroll, zero headers, zero visible view selectors (keys `1`–`3`/`0` remain undocumented debug-only shortcuts).
- **Kinetic `Le ParC/K` Identity:** Keep `Le Par` tightly kerned to the optical `C/K` emblem (protruding red `K` spine `#E61E25`, yellow `#FFE600` & cyan-blue `#0086C9` diagonal arms, crisp monochrome `C` arc), mirrored in `public/favicon.svg`.
- **Crystal-Clear Liquid Glass Intro:** The central tap-to-awaken pill must be borderless and maximally transparent (`blur(5px)`, near-zero fill alpha, subtle top meniscus highlight). Use **no hover transform** (pointer cursor only); clicking must **shatter it into fading light particles** and settle into a quiet corner watermark.
- **Adaptive Acoustic Politeness:** Never add sound to a noisy room. The optional calm glass chime must automatically mute whenever the room's ambient noise floor rises, sounding sparsely only when the environment is calm.
- **Privacy-First On-Device Sensing:** Keep all vision and audio processing 100% local in-browser with zero raw camera preview shown and full graceful fallback when permissions are denied.
