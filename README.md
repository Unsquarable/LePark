# Le ParC/K

**A living kinetic optical Luna Park inspired by Julio Le Parc and created by [Alessio Antonini](https://www.eyejoy.com) (`eyejoy.com`).**

Le ParC/K turns any browser into an ambient, zero-chrome kinetic instrument—demonstrating the quiet power of **ubiquitous computing**, **personal computing**, and **100% on-device computer vision**.

---

## Philosophy & Artistic Lineage

- **Julio Le Parc Homage:** Rooted in Le Parc’s 14-color closed spectral system (*Série 14*, *La Longue Marche*), *Continuel-Mobile*, *Continuel-Lumière*, and Tate Modern’s *Light. Colour. Action.* retrospective—pure unmixed colors sitting edge-to-edge, deep gallery black over gray, 1-physical-pixel silkscreen crispness (`fwidth`), and life emerging from orderly mathematical progressions gently perturbed by the environment.
- **eyejoy.com Collection:** Part of Alessio Antonini’s [eyejoy.com](https://www.eyejoy.com) repository of projects (alongside [EyeReader](https://www.eyejoy.com/eyereader/)) exploring software that perceives your room’s light, sound, and presence strictly on-device with zero cloud uploads, zero raw camera previews, and zero interface clutter.

---

## Key Features

- **Zero-Crossfade Topological Continuum ("Mutate, Don't Fade"):**
  - *Progressive Aperture Matrix* (orbiting circular-cutout squares, opposing `0°↔180°` pie-wedge fans, studio color-on-color dots, concentric target disks) → elongates vertically into *Sinuous 14-Color Ondes Ribbons* → bends via exact conformal arc-bending (`R = (1 − b) / b`) through a *Vertically-Sliced Concentric Circle* → locks into the *Serene Fractal Kaleidoscope* (sub-pixel `0.0002` center) → fractures cleanly back into discrete shapes.
- **Cybernetic Sweet-Spot Depth Control:** Negative-feedback proximity mapping via local MediaPipe `FaceLandmarker` (and pinch/wheel zoom gestures)—stepping farther away magnifies and pulls the fractal kaleidoscope inward; stepping too close opens outward and reverses the flow; standing at the sweet spot settles into equilibrium.
- **3-Stage Input Harmonizer (`src/engine/inputHarmonizer.ts`):** Rolling temporal ring buffers → confidence-weighted conflict arbitration → heavy critically-damped 2nd-order springs for smooth, museum-grade inertia.
- **Outside vs. Inside Photometric Contrast:** Combines IP-geolocated live weather & astronomical solar elevation (Open-Meteo) with camera-sensed indoor room luminance.
- **Adaptive Acoustic Politeness:** Listen-first microphone FFT sensing paired with an optional calm glass chime that **automatically mutes whenever the room is noisy**, sounding sparsely only when the environment is calm.
- **Crystal-Clear Liquid Glass Intro:** Borderless translucent pill that shatters into fading light particles on click and recedes to a whisper-quiet corner watermark.

---

## Project Structure

```text
├── index.html                  # eyejoy.com-inspired landing page (/lepark/)
├── play/index.html             # Full-viewport zero-chrome experience (/lepark/play/)
├── public/favicon.svg          # Optical C/K emblem
├── AGENTS.md                   # Aesthetic, optical & cybernetic design invariants
└── src/
    ├── palette/leParc14.ts     # Calibrated 14-color closed spectral loop
    ├── sensors/
    │   ├── ipEnvironment.ts    # IP geolocation + Open-Meteo + solar astronomy
    │   ├── visionEngine.ts     # 100% local optical flow, luminance, entropy & face proximity
    │   └── audioEngine.ts      # Listen-first FFT + calm-only adaptive chime
    ├── engine/
    │   ├── inputHarmonizer.ts  # Ring buffers, conflict arbitration & 2nd-order springs
    │   └── perceptualState.ts  # 4-axis perceptual model & topological continuum
    ├── renderer/
    │   ├── backdropShader.ts   # Unified zero-crossfade GLSL topological shader
    │   ├── kineticScene.ts     # Three.js WebGL surface
    │   └── LeParcCanvas.tsx    # 60fps loop, pointer/touch/wheel gestures & telemetry
    ├── components/             # LeParcLogo, WatermarkIntro (shatter), AboutSheet
    └── landing/                # Landing page styles & scroll-spy
```

---

## Development & Testing

```bash
# Install dependencies
npm install

# Run local dev server (Landing: http://127.0.0.1:5173/ · Experience: /play/)
npm run dev

# Run full Vitest unit, resilience & integration test suite (43 tests)
npm test

# Run tests with V8 coverage report
npm run test:coverage

# Build production multi-page bundle into dist/
npm run build
```

---

## Deployment (Subfolder Hosting, e.g. Aruba)

`vite.config.ts` uses `base: './'` so all asset paths are relative. Run `npm run build` and upload the contents of `dist/` into your webserver subfolder (e.g. `https://www.eyejoy.com/lepark/`):

- `/lepark/` → Landing page (`dist/index.html`)
- `/lepark/play/` → Interactive WebGL experience (`dist/play/index.html`)

---

## License & Credits

Created by **Alessio Antonini** ([eyejoy.com](https://www.eyejoy.com)).
Licensed under **Creative Commons Attribution 4.0 International (CC BY 4.0)** — see [LICENSE](./LICENSE).
