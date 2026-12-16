export const BACKDROP_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.999, 1.0);
  }
`;

export const BACKDROP_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  varying vec2 vUv;

  uniform float uTime;
  uniform vec2 uResolution;
  uniform vec3 uPalette[14];

  // Axis I: Attentional Coupling & Cybernetic Sweet-Spot Depth Control
  uniform float uAttention;
  uniform float uZoom;
  uniform float uCyberneticFlow;
  uniform float uKaleidoPhase;
  uniform vec2 uGaze;
  uniform vec2 uGaze2;
  uniform float uGaze2Weight;

  // Axis II: Photometric Differential (Outside vs Inside)
  uniform float uChiaroscuro;
  uniform float uGalleryLightness;
  uniform float uSunAngle;

  // Axis III: Harmonized Procedural Wind-Wave Field
  uniform vec2 uWind;
  uniform vec2 uWindDir;
  uniform float uWavePhase;
  uniform float uTurbulence;
  uniform float uTransient;

  // Axis IV: Spatial Entropy
  uniform float uEntropy;

  // Unified Zero-Crossfade Topological Coordinates:
  uniform vec3 uRideWeights;
  uniform float uPolarBend;
  uniform float uLouverStretch;
  uniform float uTileFracture;
  uniform float uColorBloom;
  uniform float uShapeMorph;
  uniform float uColorPhase;

  const float PI = 3.14159265359;
  const float TAU = 6.28318530718;

  mat2 rot2(float a) {
    float c = cos(a);
    float s = sin(a);
    return mat2(c, -s, s, c);
  }

  // Sample Julio Le Parc's 14 pure, unmixed colors
  vec3 sampleLeParcDiscrete(float idx) {
    float w = mod(mod(floor(idx), 14.0) + 14.0, 14.0);
    int i0 = int(w);
    vec3 c = uPalette[0];
    for (int i = 0; i < 14; i++) {
      if (i == i0) c = uPalette[i];
    }
    return c;
  }

  // Razor-sharp 1px anti-aliased color-to-color edge (silkscreen Le Parc crispness!)
  vec3 sampleLeParcCrispEdge(float pos, float aa) {
    float idx = floor(pos);
    float f = fract(pos);
    vec3 cCurr = sampleLeParcDiscrete(idx);
    vec3 cNext = sampleLeParcDiscrete(idx + 1.0);
    return mix(cCurr, cNext, smoothstep(1.0 - aa, 1.0, f));
  }

  // --- LE PARC AUTHENTIC GEOMETRIC SDF PRIMITIVES ---
  float sdBox(vec2 p, vec2 b) {
    vec2 d = abs(p) - b;
    return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0);
  }

  // Image 6: Crisp square with orbiting circular cutout
  float sdCutoutSquare(vec2 p, vec2 halfSize, vec2 holeOffset, float holeRadius) {
    float dSq = sdBox(p, halfSize);
    float dHole = length(p - holeOffset) - holeRadius;
    return max(dSq, -dHole);
  }

  // Image 7: Exact crisp circular pie-wedge fan (zero pinch/kink!)
  float sdPieWedge(vec2 p, float radius, float halfOpenAngle) {
    float dCircle = length(p) - radius;
    vec2 c = vec2(sin(halfOpenAngle), cos(halfOpenAngle));
    vec2 q = vec2(abs(p.x), p.y);
    float l = length(q) - radius;
    float m = length(q - c * clamp(dot(q, c), 0.0, radius));
    return max(l, m * sign(c.y * q.x - c.x * q.y));
  }

  // Smooth environmental perturbation (orderly lattice gently perturbed by wind & acoustics)
  float envPerturbation(vec2 worldPos, vec2 gazeAnchor) {
    float windRipple = sin(dot(worldPos, uWindDir) * 4.0 - uWavePhase) * (0.18 + uTurbulence * 0.42);
    float distG = length(worldPos - gazeAnchor);
    float acousticRing = sin(distG * 9.0 - uTime * 2.4) * exp(-distG * 1.8) * uTransient * 0.45;
    return windRipple + acousticRing;
  }

  void main() {
    vec2 aspect = vec2(uResolution.x / max(1.0, uResolution.y), 1.0);
    vec2 gazeP = (uGaze - 0.5) * aspect;
    vec2 gazeP2 = (uGaze2 - 0.5) * aspect;

    // Cybernetic Sweet-Spot Depth Zoom (anchored calmly near center — minimal X/Y travel!)
    float zoomScale = mix(1.56, 0.48, clamp(uZoom, 0.0, 1.0));
    vec2 rawP = (vUv - 0.5) * aspect;
    vec2 calmAnchor = gazeP * 0.065;
    vec2 p = calmAnchor + (rawP - calmAnchor) * zoomScale;

    // Exact 1.0 physical screen pixel in world units (razor-crisp silkscreen edges!)
    float px = (0.85 / max(1.0, uResolution.y)) * zoomScale;

    // Pure gallery black (more black than gray!) vs crisp modernist white cube
    vec3 darkWall = vec3(0.005, 0.005, 0.008);
    vec3 whiteWall = vec3(0.96, 0.958, 0.95);
    vec3 baseWall = mix(darkWall, whiteWall, uGalleryLightness);

    float b = smoothstep(0.0, 1.0, clamp(uPolarBend, 0.0, 1.0));
    float stretch = smoothstep(0.0, 1.0, clamp(uLouverStretch, 0.0, 1.0));
    float fracture = smoothstep(0.0, 1.0, clamp(uTileFracture, 0.0, 1.0));
    float bloom = smoothstep(0.0, 1.0, clamp(uColorBloom, 0.0, 1.0));

    // =========================================================================
    // ONE UNIFIED TOPOLOGICAL COORDINATE SPACE (ZERO CROSSFADES!)
    //   b = 0 -> Straight Cartesian Matrix & Sinuous Vertical Ondes Ribbons
    //   b = 0.5 -> Image 8: Vertically-Sliced Concentric 14-Color Circle
    //   b = 1 -> 360° Concentric Circular Ribbons / Serene Fractal Kaleidoscope
    // =========================================================================
    float ondesPresence = stretch * (1.0 - b);
    float waveEnv = 0.55 + 0.45 * exp(-p.x * p.x * 1.4);
    float sinuousX = sin(p.y * (5.2 + uEntropy * 2.5) - uWavePhase * 0.65) * 0.095 * ondesPresence * waveEnv;

    // Image 8: Vertical-slice stepping activates ONLY during solid vertical -> circular bend
    float sliceBell = sin(b * PI) * (1.0 - fracture);
    float sliceCol = floor(p.x * 14.0) / 14.0;
    float sliceRadialStep = sin(sliceCol * 18.0 + uTime * 0.2) * 0.045 * sliceBell;

    vec2 qP = vec2(p.x + sinuousX, p.y);
    vec2 toCenter = qP - calmAnchor;

    // Exact isometric arc-bending homotopy
    float bendRad = (1.0 - b) / max(b, 0.002);
    vec2 arcCenter = vec2(-bendRad, 0.0);
    vec2 fromArc = toCenter - arcCenter;
    float arcDist = length(fromArc);
    float linearRadial = (b < 0.004) ? toCenter.x : (arcDist - bendRad);
    float arcTheta = (b < 0.004) ? (toCenter.y / max(bendRad, 1.0)) : atan(fromArc.y, fromArc.x);
    float linearRow = (b < 0.004) ? toCenter.y : (bendRad * arcTheta);

    // Fractal self-similar logarithmic depth as b -> 1 (sub-pixel floor 0.0002 -> ZERO center snap!)
    float kDist = length(toCenter);
    float ringFreq = mix(3.2, 4.6, uEntropy * 0.35);
    float microWind = uWind.x * 0.008 + uTurbulence * 0.01;
    // Signed uKaleidoPhase pushes IN when viewer is far, OUT when viewer is too close!
    float logRadial = log(max(kDist, 0.0002)) * ringFreq + uKaleidoPhase + microWind;

    float colFreq = mix(mix(6.0, 8.5, uEntropy), 11.5, stretch);
    float cartU = (linearRadial + sliceRadialStep) * colFreq + uWavePhase * 0.14 * ondesPresence;
    float u = mix(cartU, logRadial, smoothstep(0.45, 1.0, b));

    float ringId = floor(u);
    float ringFrac = fract(u);

    float rowFreq = mix(mix(6.0, 8.5, uEntropy), 2.4, stretch);
    float cartV = linearRow * rowFreq;

    float ringDir = mod(ringId, 2.0) < 0.5 ? 1.0 : -1.0;
    float ringRot = ringDir * (uTime * 0.014 + uWind.x * 0.007) * smoothstep(0.55, 1.0, b);
    float angle01 = atan(toCenter.y, toCenter.x) / TAU + 0.5;
    float polarV = fract(angle01 + ringRot) * 14.0;
    float polarVNext = fract(angle01 - ringRot) * 14.0;

    float polarVBlend = smoothstep(0.35, 1.0, b);
    float v = mix(cartV, polarV, polarVBlend);

    vec2 tileUv = vec2(ringFrac - 0.5, fract(v) - 0.5);
    vec2 tileId = vec2(ringId, floor(v));

    // True 1-physical-Retina-pixel razor-sharp anti-aliasing via hardware screen-space derivatives!
    float angAA = min(0.18, max(0.0008, fwidth(v) * 0.55));
    float radAA = min(0.18, max(0.0008, fwidth(u) * 0.55));

    // Continuous 14-color ribbon/kaleidoscope hue
    float slowColor = uColorPhase * 0.45;
    float colorU = mix(u * 0.72 + slowColor, v + ringId * 2.0 + slowColor, polarVBlend);
    float colorUNext = mix((u + 1.0) * 0.72 + slowColor, polarVNext + (ringId + 1.0) * 2.0 + slowColor, polarVBlend);

    vec3 currHue = sampleLeParcCrispEdge(colorU, angAA);
    vec3 nextHue = sampleLeParcCrispEdge(colorUNext, angAA);
    vec3 solidRibbonColor = mix(currHue, nextHue, smoothstep(1.0 - radAA, 1.0, ringFrac));

    if (uGaze2Weight > 0.12 && b > 0.6) {
      float kDist2 = length(p - gazeP2 * 0.065);
      float r2 = fract(log(max(kDist2, 0.0002)) * ringFreq + uKaleidoPhase);
      float r2Mask = smoothstep(0.48, 0.495, r2) * (1.0 - smoothstep(0.76, 0.775, r2));
      solidRibbonColor = mix(solidRibbonColor, sampleLeParcCrispEdge(colorU + 7.0, angAA), r2Mask * uGaze2Weight * 0.42 * b);
    }

    // =========================================================================
    // FOUR AUTHENTIC LE PARC FIGURES INSIDE THE PROGRESSIVE MATRIX (uShapeMorph 0..4)
    //   0..1: Image 6 — Crisp squares with orbiting circular cutout
    //   1..2: Image 7 — Opposing progressive 0°↔180° pie-wedge fans
    //   2..3: Image 4 — Studio color-on-color circular dots on 14-color squares
    //   3..4: Image 5 — Concentric 14-color target disks
    // =========================================================================
    vec2 cellWorld = (tileId + 0.5) / vec2(colFreq, rowFreq);
    vec2 evalWorld = vec2(cellWorld.x, cellWorld.y * (1.0 - stretch));
    float orderPhase = (tileId.x * 0.34 + tileId.y * 0.24 * (1.0 - stretch)) - uTime * 0.28 + envPerturbation(evalWorld, calmAnchor);

    // Figure 0 (Image 6): Crisp square with orbiting circular cutout
    vec2 holeOrbit = vec2(cos(orderPhase), sin(orderPhase)) * 0.11;
    float dCutoutSq = sdCutoutSquare(tileUv, vec2(0.38), holeOrbit, 0.13);

    // Figure 1 (Image 7): Paired opposing exact pie-wedges (zero pinch!)
    float diagProg = 0.5 + 0.5 * sin(orderPhase * 0.85);
    float openA = mix(0.06, PI * 0.5, diagProg);
    float openB = mix(0.06, PI * 0.5, 1.0 - diagProg);
    vec2 qWedge = rot2(0.7854 + uSunAngle * 0.15) * tileUv;
    float dWedgeA = sdPieWedge(qWedge, 0.40, openA);
    float dWedgeB = sdPieWedge(-qWedge, 0.40, openB);
    float dOpposingWedges = min(dWedgeA, dWedgeB);

    // Figure 2 (Image 4): Crisp circular dot inside square (Studio 14-color dot progression!)
    float dDotCircle = length(tileUv) - (0.28 + 0.05 * sin(orderPhase));
    float dFullSquare = sdBox(tileUv, vec2(0.45));

    // Figure 3 (Image 5): Crisp concentric target disk
    float dTargetDisk = length(tileUv) - 0.39;

    // Smooth 4-figure shape weights
    float m = mod(uShapeMorph, 4.0);
    float wFig0 = (m < 1.0) ? (1.0 - smoothstep(0.65, 1.0, m)) : (m > 3.65 ? smoothstep(3.65, 4.0, m) : 0.0);
    float wFig1 = smoothstep(0.65, 1.0, m) * (1.0 - smoothstep(1.65, 2.0, m));
    float wFig2 = smoothstep(1.65, 2.0, m) * (1.0 - smoothstep(2.65, 3.0, m));
    float wFig3 = smoothstep(2.65, 3.0, m) * (1.0 - smoothstep(3.65, 4.0, m));
    float wFigSum = max(0.0001, wFig0 + wFig1 + wFig2 + wFig3);
    wFig0 /= wFigSum; wFig1 /= wFigSum; wFig2 /= wFigSum; wFig3 /= wFigSum;

    float dAperture = dCutoutSq * wFig0 + dOpposingWedges * wFig1 + dFullSquare * wFig2 + dTargetDisk * wFig3;

    // Solid ribbons vs fractured discrete figures
    float dFullTile = sdBox(tileUv, vec2(0.52, 0.52));
    float louverForeshorten = mix(0.62, 1.0, abs(cos(sin(tileId.x * 0.45 - uWavePhase * 0.5) * 0.72)));
    float dVerticalSlit = sdBox(tileUv, vec2(0.49 * mix(1.0, louverForeshorten, stretch * (1.0 - b) * (0.25 + uChiaroscuro * 0.45)), 0.54));

    float dSolid = mix(dFullTile, dVerticalSlit, stretch * (1.0 - b));
    float dFinal = mix(dSolid, dAperture, fracture);
    float shapeAA = max(0.0006, fwidth(dFinal) * 0.55);
    float tileMask = 1.0 - smoothstep(-shapeAA, shapeAA, dFinal);

    // Crisp cast shadow only on discrete shapes
    vec2 sunDir = vec2(cos(uSunAngle), sin(uSunAngle));
    vec2 shadowShift = sunDir * (0.08 + uChiaroscuro * 0.06) * fracture * (1.0 - b) * (1.0 - wFig2);
    float dShadAperture =
      sdCutoutSquare(tileUv - shadowShift, vec2(0.38), holeOrbit, 0.13) * wFig0 +
      min(
        sdPieWedge(rot2(0.7854 + uSunAngle * 0.15) * (tileUv - shadowShift), 0.40, openA),
        sdPieWedge(-rot2(0.7854 + uSunAngle * 0.15) * (tileUv - shadowShift), 0.40, openB)
      ) * wFig1 +
      dFullSquare * wFig2 +
      (length(tileUv - shadowShift) - 0.39) * wFig3;
    float shadAA = max(0.0006, fwidth(dShadAperture) * 0.55);
    float shadowMask = (1.0 - smoothstep(-shadAA, shadAA, dShadAperture)) * fracture * (1.0 - b) * (1.0 - wFig2);

    // Authentic Le Parc coloration for each of the 4 figures (ZERO split-color artifact on cutout squares!):
    vec3 monoLight = mix(vec3(0.98, 0.98, 0.97), vec3(0.04, 0.04, 0.05), uGalleryLightness);
    // Figure 1 (Image 7): Paired complementary pure hues on opposing wedges
    vec3 wedgePairCol = (dWedgeA < dWedgeB)
      ? sampleLeParcCrispEdge(tileId.x * 0.5 + uColorPhase * 0.35, 0.015)
      : sampleLeParcCrispEdge(tileId.x * 0.5 + uColorPhase * 0.35 + 7.0, 0.015);
    // Figure 2 (Image 4): Pure 14-color circle dot on contrasting 14-color square!
    float dotAA = max(0.0006, fwidth(dDotCircle) * 0.55);
    float dotMask = 1.0 - smoothstep(-dotAA, dotAA, dDotCircle);
    vec3 dotBgCol = sampleLeParcCrispEdge(tileId.x * 0.55 + tileId.y * 0.25 + uColorPhase * 0.4, 0.015);
    vec3 dotFgCol = sampleLeParcCrispEdge(tileId.x * 0.55 - tileId.y * 0.35 + uColorPhase * 0.4 + 6.0, 0.015);
    vec3 studioDotsCol = mix(dotBgCol, dotFgCol, dotMask);
    // Figure 3 (Image 5): Crisp concentric 14-color target rings inside each disk!
    float targetRing = length(tileUv) * 14.0 - uTime * 0.5 + tileId.x * 0.5 + tileId.y * 0.5;
    float targetAA = min(0.2, max(0.001, fwidth(targetRing) * 0.55));
    vec3 targetCol = sampleLeParcCrispEdge(targetRing + uColorPhase * 0.5, targetAA);

    vec3 apertureColor =
      monoLight * wFig0 +
      wedgePairCol * wFig1 +
      studioDotsCol * wFig2 +
      targetCol * wFig3;

    vec3 tileColor = mix(apertureColor, solidRibbonColor, bloom);

    float louverSheen = mix(1.0, 0.68 + 0.32 * louverForeshorten, stretch * (1.0 - b));
    tileColor *= louverSheen;

    vec3 shadowTint = mix(vec3(0.0, 0.0, 0.002), vec3(0.12, 0.12, 0.14), uGalleryLightness);
    vec3 col = mix(baseWall, shadowTint, shadowMask * (0.85 + uChiaroscuro * 0.15));
    col = mix(col, tileColor, tileMask);

    // Sub-pixel focal convergence at the infinitesimal Kaleidoscope singularity (< 2px)
    float centerSingularity = mix(1.0, smoothstep(px * 0.8, px * 2.8, kDist), smoothstep(0.65, 1.0, b));
    col = mix(darkWall, col, centerSingularity);

    gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
  }
`;
