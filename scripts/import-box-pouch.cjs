/**
 * Deterministic generator & Draco compressor for LabelLab3D's photorealistic
 * 8-Side Seal Flat-Bottom Aluminum Foil Zip Pouch (Traditional Press-to-Close Zipper).
 *
 * Calibrated directly against real commercial 8-side seal flat-bottom foil pouches:
 * - Sleek trapezoidal side profile: widest at the flat rectangular base (G), tapering
 *   cleanly and nearly linearly up to the flat pinched zipper header (NEVER bulbous/bloated!).
 * - Straight rectangular front/back silhouette with crisp narrow 4-corner heat-seal fins
 *   and subtle flared standing bottom seal lip resting flush on Y = 0.
 * - Authentic flat-winged accordion V-pleat side gussets + crisp lower inverted-triangle
 *   corner fold above the flat bottom (zero ballooned metal cheeks).
 * - Flexible laminated aluminum foil micro-realism: subtle asymmetric diagonal tension
 *   ripples across the front/back face and fine vertical gathers directly beneath the zipper.
 * - Base GLB authored at 250 g (130 x 200 x 70 mm), morphing cleanly across all 5 Bộ A sizes.
 *
 * Produces:
 * - public/models/pouches/box-pouch-zip.glb (Draco-compressed glTF 2.0)
 * - public/models/pouches/box-pouch-zip.manifest.json (5-size specs + SHA-256 proof)
 * - public/assets/dielines/pouch-box-zip-{100g,250g,340g,500g,1kg}.svg (1:1 mm 5-panel SVG guides)
 */

const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { writeGlb, hash } = require('./lib/bottle-compression.cjs');
const { compressDraco } = require('./lib/draco-bottle-compression.cjs');

const ROOT = path.resolve(__dirname, '..');
const OUT_GLB = path.join(ROOT, 'public/models/pouches/box-pouch-zip.glb');
const OUT_MANIFEST = path.join(ROOT, 'public/models/pouches/box-pouch-zip.manifest.json');
const DIELINE_DIR = path.join(ROOT, 'public/assets/dielines');

/**
 * 5 commercial 8-side seal flat-bottom aluminum foil zip pouch capacities (Bộ A).
 * Narrow crisp industrial corner heat seals (4.5 - 6.0 mm) match real retail pouches.
 */
const BOX_POUCH_SPECS = [
  {
    id: 'pouch-box-zip-100g',
    weightGrams: 100,
    weightLabel: '100 g',
    volumeMl: 450,
    widthMm: 100,
    heightMm: 160,
    gussetMm: 60,
    sideSealMm: 4.5,
    bottomSealMm: 4.5,
    topSealMm: 9.0,
    zipFromTopMm: 25.0,
    notchFromTopMm: 15.5,
  },
  {
    id: 'pouch-box-zip-250g',
    weightGrams: 250,
    weightLabel: '250 g',
    volumeMl: 1000,
    widthMm: 130,
    heightMm: 200,
    gussetMm: 70,
    sideSealMm: 5.0,
    bottomSealMm: 5.0,
    topSealMm: 9.5,
    zipFromTopMm: 27.0,
    notchFromTopMm: 16.5,
    popular: true,
  },
  {
    id: 'pouch-box-zip-340g',
    weightGrams: 340,
    weightLabel: '340 g',
    volumeMl: 1250,
    widthMm: 130,
    heightMm: 215,
    gussetMm: 80,
    sideSealMm: 5.0,
    bottomSealMm: 5.0,
    topSealMm: 9.5,
    zipFromTopMm: 27.0,
    notchFromTopMm: 16.5,
    popular: true,
  },
  {
    id: 'pouch-box-zip-500g',
    weightGrams: 500,
    weightLabel: '500 g',
    volumeMl: 1750,
    widthMm: 135,
    heightMm: 265,
    gussetMm: 80,
    sideSealMm: 5.5,
    bottomSealMm: 5.5,
    topSealMm: 10.5,
    zipFromTopMm: 29.0,
    notchFromTopMm: 17.5,
    popular: true,
  },
  {
    id: 'pouch-box-zip-1kg',
    weightGrams: 1000,
    weightLabel: '1 kg',
    volumeMl: 3200,
    widthMm: 145,
    heightMm: 330,
    gussetMm: 95,
    sideSealMm: 6.0,
    bottomSealMm: 6.0,
    topSealMm: 11.5,
    zipFromTopMm: 31.0,
    notchFromTopMm: 18.5,
    popular: true,
  },
];

const BASE_SPEC = BOX_POUCH_SPECS.find((s) => s.id === 'pouch-box-zip-250g');

// Shared physical constants (mm) — keep strictly identical with lib/labellab/box-pouch-morph.ts ('foil')
const FOIL_THICK_MM = 0.20;         // Thin laminated aluminum foil wall (MOPP/AL/PE)
const TOP_HALF_GAP_MM = 0.18;       // Crisp thin vertical fused top seal half-thickness (total ~0.76 mm at top edge)
const ZIP_HALF_BAND_MM = 3.5;       // Press-to-close zipper track half-height (7.0 mm band)
const NOTCH_HALF_H_MM = 1.30;       // Crisp V-tear notch half-height (2.6 mm)
const NOTCH_DEPTH_MM = 2.45;        // Crisp V-tear notch depth into side seal (mm)
const TOP_CORNER_RADIUS_MM = 1.5;   // Crisp die-cut micro-rounding at top outer corners (mm)
const BOTTOM_RECESS_MM = 2.2;       // Recessed flat bottom floor height above standing rim (mm)
const BOTTOM_RIM_THICK_MM = 0.42;   // Thin standing bottom rim foil fold thickness (mm)

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const smoothstep = (e0, e1, x) => {
  const t = clamp((x - e0) / Math.max(1e-8, e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
};

function computeDielineMetrics(spec) {
  const frameWidthMm = Number((2 * spec.widthMm + 2 * spec.gussetMm).toFixed(1));
  const frameHeightMm = Number((spec.heightMm + spec.gussetMm).toFixed(1));
  return {
    frameWidthMm,
    frameHeightMm,
    leftGussetX0: 0,
    frontX0: spec.gussetMm,
    rightGussetX0: spec.gussetMm + spec.widthMm,
    backX0: 2 * spec.gussetMm + spec.widthMm,
    bottomY0: spec.heightMm,
  };
}

function getVerticalZones(spec) {
  const H = spec.heightMm;
  const sb = spec.bottomSealMm;
  const st = spec.topSealMm;
  const yTopSealBot = H - st;
  const yNotch = H - spec.notchFromTopMm;
  const yZipCenter = H - spec.zipFromTopMm;
  const yZipTop = yZipCenter + ZIP_HALF_BAND_MM;
  const yShoulderTop = yZipCenter - ZIP_HALF_BAND_MM;
  const yBodySpan = yShoulderTop - sb;
  const yTriApex = sb + 0.34 * spec.gussetMm; // Subtle lower inverted-triangle fold crease apex
  return {
    H,
    sb,
    st,
    yTopSealBot,
    yNotch,
    yNotchBot: yNotch - NOTCH_HALF_H_MM,
    yNotchTop: yNotch + NOTCH_HALF_H_MM,
    yZipCenter,
    yZipTop,
    yShoulderTop,
    yBodySpan,
    yTriApex,
  };
}

/** Smooth C∞ standing-box-to-trapezoid knee (0 at v=0 -> 1 at v=1). */
function softTrapezoidTaper(v, vKnee = 0.44, kneeR = 0.14) {
  const raw = (x) => Math.hypot(x - vKnee, kneeR) + (x - vKnee);
  const r0 = raw(0);
  const r1 = raw(1);
  return clamp((raw(v) - r0) / Math.max(1e-6, r1 - r0), 0, 1);
}

/**
 * Evaluate realistic 8-side seal flat-bottom foil pouch slice kinematics at height yMm (mm).
 *
 * Calibrated directly against real commercial retail photos & studio renders:
 * 1. Exact rectangular standing footprint (W x G) at Y = 0 with crisp subtle flared bottom lip.
 * 2. Lower ~20% stands crisp and upright (box-bottom stance); upper ~80% slopes cleanly and
 *    linearly inward into the razor-crisp horizontal zipper hinge (NEVER bulges past G!).
 * 3. Top header above the zipper stands straight, crisp, and thin (~1.0-1.4 mm total thickness).
 * 4. Side gussets fold cleanly inward along flat accordion V-wings above the lower inverted triangle.
 */
function evaluateSlice(yMm, spec) {
  const z = getVerticalZones(spec);
  const W = spec.widthMm;
  const G = spec.gussetMm;
  const sv = spec.sideSealMm;
  const halfW = W * 0.5;
  const halfG = G * 0.5;
  const halfWInner = halfW - sv;

  // Body progress vBody in [0, 1] from bottom rim seal (sb) to zipper base (yShoulderTop)
  const vBody = clamp((yMm - z.sb) / Math.max(1, z.yBodySpan), 0, 1);

  // 1. Sleek box-base-to-trapezoid side depth profile zWall(y):
  //    - Y = 0 sits at exact halfG (70.0 mm on 250g), stepping cleanly inward by 0.75 mm over 0..sb
  //      to form the authentic flared standing heat-seal foot lip without widening outer G.
  //    - Lower ~20% stands nearly vertical, then slopes cleanly and linearly inward to zZipBot = 1.45 mm.
  //    - Above zipper base, crisp flat vertical header (~1.4 -> 0.76 mm outer thickness).
  let zWall;
  const footStep = smoothstep(0, z.sb, yMm);
  if (yMm <= z.sb) {
    zWall = halfG - 0.55 * footStep;
  } else if (yMm <= z.yShoulderTop) {
    const zBaseTop = halfG - 0.55;
    const zZipBot = 1.45;
    const frac = 1 - softTrapezoidTaper(vBody, 0.44, 0.14);
    zWall = zZipBot + (zBaseTop - zZipBot) * frac;
  } else if (yMm <= z.yZipTop) {
    const t = smoothstep(z.yShoulderTop, z.yZipTop, yMm);
    zWall = 1.45 * (1 - t) + 0.52 * t;
  } else if (yMm <= z.yTopSealBot) {
    const t = smoothstep(z.yZipTop, z.yTopSealBot, yMm);
    zWall = 0.52 * (1 - t) + 0.30 * t;
  } else {
    const t = smoothstep(z.yTopSealBot, z.H, yMm);
    zWall = 0.30 * (1 - t) + TOP_HALF_GAP_MM * t;
  }

  // 2. Subtle front/back center fullness (strictly contained inside base G — NEVER bloated!)
  //    Peaks gently in the upper-middle body where zWall has already tapered, keeping maxDepth <= G!
  const bellyEnv =
    vBody <= 0 || vBody >= 1
      ? 0
      : Math.pow(Math.sin(Math.PI * Math.pow(vBody, 0.95)), 1.45);
  const bellyAmp = clamp(0.022 * G, 1.1, 2.0) * bellyEnv;

  // 3. Crisp front silhouette: exact full width W at Y = 0, tiny bottom foot lip step (0.35 mm),
  //    plus authentic subtle upward narrowing (~1.3 mm/side) toward the vertical top header!
  const topTaperX = clamp(0.0105 * W, 1.0, 1.65) * smoothstep(0.32, 1.0, vBody);
  const xInner = halfWInner - 0.32 * footStep - topTaperX;

  // 4. Outer fin tip X (exact halfW at Y = 0 + crisp straight edge + soft top corner + V tear notch)
  let xFinTip = halfW - 0.40 * footStep - topTaperX;
  if (yMm > z.H - TOP_CORNER_RADIUS_MM) {
    const dy = (yMm - (z.H - TOP_CORNER_RADIUS_MM)) / TOP_CORNER_RADIUS_MM;
    const rInset = TOP_CORNER_RADIUS_MM * (1 - Math.sqrt(Math.max(0, 1 - dy * dy)));
    xFinTip -= rInset;
  }
  const dyNotch = Math.abs(yMm - z.yNotch);
  let notchCut = 0;
  if (dyNotch < NOTCH_HALF_H_MM) {
    const rawTri = 1 - dyNotch / NOTCH_HALF_H_MM;
    const softTri =
      rawTri > 0.86
        ? 0.86 + 0.14 * Math.sin(((rawTri - 0.86) / 0.14) * (Math.PI / 2))
        : rawTri;
    notchCut = NOTCH_DEPTH_MM * softTri;
    xFinTip -= notchCut;
  }

  // 5. Crisp narrow vertical corner fins angled cleanly along the corner seam
  const openRatio = clamp((zWall - TOP_HALF_GAP_MM) / Math.max(1, halfG - TOP_HALF_GAP_MM), 0, 1);
  const finFlareMask = smoothstep(0, z.sb + 6, yMm) * smoothstep(0.05, 0.35, openRatio);
  const zFinTipInner = zWall * (1 - 0.024 * finFlareMask);

  // 6. Crisp traditional press-to-close zipper double-track relief + sharp horizontal hinge crease
  const dZip = yMm - z.yZipCenter;
  const zipCenterBead = 0.46 * Math.exp(-Math.pow(dZip / 0.98, 2));
  const zipUpperShoulder = 0.22 * Math.exp(-Math.pow((dZip - 1.90) / 0.72, 2));
  const zipLowerShoulder = 0.22 * Math.exp(-Math.pow((dZip + 1.90) / 0.72, 2));
  const zipPinchGroove =
    -0.16 * Math.exp(-Math.pow((dZip - 3.35) / 0.62, 2)) -
    0.24 * Math.exp(-Math.pow((dZip + 3.55) / 0.72, 2));
  const zipRelief = zipCenterBead + zipUpperShoulder + zipLowerShoulder + zipPinchGroove;

  // 7. Top heat seal & bottom rim seal embossing masks
  const topSealMask =
    smoothstep(z.yTopSealBot - 0.4, z.yTopSealBot + 0.5, yMm) *
    (1 - smoothstep(z.H - 0.8, z.H - 0.2, yMm));
  const topJawStep = Math.exp(-Math.pow((yMm - z.yTopSealBot) / 0.48, 2));
  const botSealMask =
    smoothstep(0.3, 1.0, yMm) * (1 - smoothstep(z.sb - 0.5, z.sb + 0.4, yMm));
  const botJawStep = Math.exp(-Math.pow((yMm - z.sb) / 0.52, 2));

  // 8. Pure continuous inextensible-film accordion V-pleat inward tuck of side gussets!
  //    Lower ~45% stays open & nearly flat rectangular (just a crisp subtle vertical center crease),
  //    then smoothly & monotonically folds INWARD (lõm vào trong) from the origami knee up to the zipper
  //    with ZERO abrupt shelf/ledge step!
  const zRatio = clamp(zWall / Math.max(1, halfG), 0, 1);
  const rawDeficit = Math.max(0, 1 - zRatio * zRatio);
  const baseOpenEase = smoothstep(z.sb, z.sb + 26, yMm);
  const gussetTuck = Math.min(
    halfG * 0.91,
    halfG * 0.91 * Math.pow(rawDeficit, 0.85) * baseOpenEase,
  );

  // 9. Flexible foil gather, diagonal stress fold & lower crease envelopes
  const zipGatherEnv =
    smoothstep(0.79, 0.925, vBody) *
    (1 - smoothstep(0.968, 1.0, vBody));
  const lowerCreaseEnv =
    smoothstep(0.015, 0.08, vBody) *
    (1 - smoothstep(0.24, 0.42, vBody));
  const headerWaveEnv =
    smoothstep(z.yZipTop - 0.8, z.yZipTop + 3.0, yMm) *
    (1 - smoothstep(z.H - 1.5, z.H, yMm));

  return {
    yMm,
    z,
    halfW,
    halfG,
    halfWInner,
    sv,
    vBody,
    bellyEnv,
    bellyAmp,
    zWall,
    xInner,
    xFinTip,
    notchCut,
    openRatio,
    zFinTipInner,
    zipRelief,
    topSealMask,
    topJawStep,
    botSealMask,
    botJawStep,
    gussetTuck,
    zipGatherEnv,
    lowerCreaseEnv,
    headerWaveEnv,
  };
}

/**
 * Evaluate exact 3D position (mm) on Front (`zSign = +1`) or Back (`zSign = -1`) panel.
 * Sculpted flexible laminated foil folds (vertical pinch gathers under the zipper, sweeping
 * asymmetric diagonal tension creases, soft lower fill-line settle buckle, and subtle header
 * wave) give genuine studio-grade flexible-film realism with zero "sheet metal" stiffness.
 */
function evaluateFrontBackPoint(xFlatMm, yMm, zSign, spec, slice = evaluateSlice(yMm, spec)) {
  const {
    halfWInner,
    sv,
    bellyAmp,
    zWall,
    xInner,
    xFinTip,
    openRatio,
    zFinTipInner,
    zipRelief,
    topSealMask,
    topJawStep,
    botSealMask,
    botJawStep,
    zipGatherEnv,
    lowerCreaseEnv,
    headerWaveEnv,
    vBody,
    z,
  } = slice;

  const absFlat = Math.abs(xFlatMm);
  const xDir = xFlatMm < 0 ? -1 : 1;

  let xMm;
  let zMag;
  let sharedHeaderWave = 0;

  if (absFlat <= halfWInner) {
    const xNorm = xFlatMm / Math.max(1e-4, halfWInner);
    const absNorm = Math.abs(xNorm);
    xMm = xNorm * xInner;

    // Gentle flat-taut foil arch (soft cushion, NOT inflated balloon!)
    const acrossArch = Math.pow(Math.max(0, 1 - xNorm * xNorm), 0.56);
    // Crisp narrow heat-seal bead step where the flexible panel meets the flat vertical corner fin
    const verticalSealEnv = smoothstep(z.sb * 0.4, z.sb + 3.0, yMm) * smoothstep(0.05, 0.35, openRatio);
    const sideSealStep = 0.20 * (1 - smoothstep(0.92, 0.996, absNorm)) * verticalSealEnv;
    const sideWeldCrease =
      -0.14 *
      Math.exp(-Math.pow((0.982 - absNorm) / 0.014, 2)) *
      smoothstep(0, 0.008, 1 - absNorm) *
      verticalSealEnv;

    zMag = zWall + FOIL_THICK_MM + bellyAmp * acrossArch + sideSealStep + sideWeldCrease;

    // Crisp horizontal press-to-close zipper track embossing
    const zipMaskX = 1 - smoothstep(0.88, 0.995, absNorm);
    zMag += zipRelief * zipMaskX;

    // Crisp horizontal jaw impression lines at top heat seal & bottom standing rim
    const jawFadeX = 1 - smoothstep(0.96, 1.0, absNorm);
    zMag -= (0.14 * topJawStep + 0.16 * botJawStep) * jawFadeX;

    // Subtle fine foil thermal embossing on top seal & bottom standing lip
    if (topSealMask > 1e-4 || botSealMask > 1e-4) {
      const crimpFadeX = 1 - smoothstep(0.96, 1.0, absNorm);
      const hRib = Math.sin(yMm * 3.0);
      const vRib = Math.sin(xMm * 2.6);
      const foilCrimp = 0.032 * (0.65 * hRib + 0.35 * hRib * vRib);
      zMag += (topSealMask + 0.85 * botSealMask) * crimpFadeX * foilCrimp;
    }

    // --- SCULPTED FLEXIBLE FOIL TENSION FOLDS (calibrated from studio & real retail photos) ---
    const faceInterior = smoothstep(0.03, 0.20, 1 - absNorm);
    const foldScale = clamp(spec.gussetMm / 70, 0.78, 1.24);
    const sideSeed = zSign > 0 ? 1 : -1;

    // A. Silky asymmetric vertical pinch gathers directly beneath the rigid zipper track
    if (zipGatherEnv > 1e-4) {
      const u1 = xNorm - (0.25 + 0.05 * (1 - vBody)) * sideSeed;
      const g1 =
        -0.82 * Math.exp(-Math.pow(u1 / 0.13, 2)) +
        0.40 * Math.exp(-Math.pow((u1 - 0.16 * sideSeed) / 0.14, 2)) +
        0.32 * Math.exp(-Math.pow((u1 + 0.17 * sideSeed) / 0.145, 2));

      const u2 = xNorm - (-0.39 - 0.04 * (1 - vBody)) * sideSeed;
      const g2 =
        -0.64 * Math.exp(-Math.pow(u2 / 0.145, 2)) +
        0.30 * Math.exp(-Math.pow((u2 + 0.18 * sideSeed) / 0.145, 2));

      const g3 =
        -0.36 * Math.exp(-Math.pow((xNorm + 0.74) / 0.115, 2)) -
        0.34 * Math.exp(-Math.pow((xNorm - 0.74) / 0.115, 2));

      zMag += zipGatherEnv * faceInterior * foldScale * (g1 + g2 + g3);
    }

    // B. Sweeping asymmetric diagonal tension folds from upper corners (keeps center label clean!)
    const bodyMask = smoothstep(0.05, 0.16, vBody) * (1 - smoothstep(0.92, 0.995, vBody));
    if (bodyMask > 1e-4) {
      // Main sweeping right-shoulder-to-lower-center crease (ridge beside smooth valley)
      const p1 = clamp((vBody - 0.22) / 0.70, 0, 1);
      const xPath1 = sideSeed * (0.18 + 0.76 * Math.pow(p1, 0.84));
      const d1 = (xNorm - xPath1) * sideSeed;
      const m1 = smoothstep(0.20, 0.38, vBody) * (1 - smoothstep(0.84, 0.97, vBody));
      const diag1 =
        m1 *
        (-0.98 * Math.exp(-Math.pow(d1 / 0.17, 2)) +
          0.76 * Math.exp(-Math.pow((d1 - 0.195) / 0.16, 2)));

      // Complementary softer left-shoulder diagonal fold
      const p2 = clamp((vBody - 0.40) / 0.46, 0, 1);
      const xPath2 = -sideSeed * (0.34 + 0.60 * Math.pow(p2, 0.90));
      const d2 = (xNorm - xPath2) * -sideSeed;
      const m2 = smoothstep(0.36, 0.52, vBody) * (1 - smoothstep(0.76, 0.92, vBody));
      const diag2 =
        m2 *
        (-0.66 * Math.exp(-Math.pow(d2 / 0.17, 2)) +
          0.48 * Math.exp(-Math.pow((d2 - 0.19) / 0.16, 2)));

      // Subtle low-frequency film softness so flat areas never read as stamped steel
      const softDrift =
        0.14 * Math.sin(xNorm * 3.2 + vBody * 4.5 + sideSeed * 0.9) +
        0.08 * Math.cos(xNorm * 5.2 - vBody * 3.2 - sideSeed * 0.5);

      zMag += bodyMask * faceInterior * foldScale * (diag1 + diag2 + softDrift);
    }

    // C. Gentle lower fill-line settle cushion + strictly corner-confined bottom pull creases
    if (lowerCreaseEnv > 1e-4) {
      const dv = vBody - (0.25 - 0.036 * xNorm * sideSeed);
      const fillBuckle =
        (0.26 * Math.exp(-Math.pow(dv / 0.105, 2)) -
          0.18 * Math.exp(-Math.pow((dv + 0.11) / 0.10, 2))) *
        Math.exp(-Math.pow(xNorm / 0.85, 2));

      // Scale-invariant bottom corner pulls confined near outer corners (NEVER crosses center on tall 1kg!)
      const cornerZone = smoothstep(0.48, 0.74, absNorm) * (1 - smoothstep(0.10, 0.20, vBody));
      const diagL = (xNorm + 0.82) - 1.35 * vBody;
      const diagR = (xNorm - 0.82) + 1.35 * vBody;
      const pullL = 0.20 * Math.exp(-Math.pow(diagL / 0.115, 2));
      const pullR = 0.20 * Math.exp(-Math.pow(diagR / 0.115, 2));

      zMag += lowerCreaseEnv * faceInterior * foldScale * (fillBuckle + cornerZone * (pullL + pullR));
    }

    // D. Crisp flat laminated top header with barely perceptible broad organic relaxation (zero corrugation!)
    if (headerWaveEnv > 1e-4) {
      const hdrFadeX = 1 - smoothstep(0.84, 0.995, absNorm);
      sharedHeaderWave =
        headerWaveEnv *
        hdrFadeX *
        0.07 *
        Math.sin(xNorm * 1.45 * Math.PI + 0.55);
    }

    // Subtle 4-layer tucked gusset thickness step inside the flat top header
    if (yMm > z.yShoulderTop && yMm < z.yTopSealBot + 2) {
      const xGussetEnd = xInner - slice.halfG;
      if (xGussetEnd > 4) {
        const headerTuckStep = 0.06 * smoothstep(xGussetEnd - 2.2, xGussetEnd + 1.4, Math.abs(xMm));
        zMag += headerTuckStep * smoothstep(z.yShoulderTop, z.yZipTop, yMm);
      }
    }
  } else {
    // Crisp narrow vertical corner heat-seal fin outer face
    const f = clamp((absFlat - halfWInner) / Math.max(1e-4, sv), 0, 1);
    xMm = xDir * (xInner + f * (xFinTip - xInner));
    const zBase = zWall + (zFinTipInner - zWall) * f;
    const finCrimpEnv = smoothstep(0.10, 0.24, f) * (1 - smoothstep(0.84, 0.96, f));
    const finGroove = 0.032 * Math.sin(yMm * 3.0) * finCrimpEnv;
    zMag = zBase + FOIL_THICK_MM + finGroove;
  }

  return [xMm, yMm, zSign * zMag + sharedHeaderWave];
}

/**
 * Evaluate exact 3D position (mm) on Left (`xSign = -1`) or Right (`xSign = +1`) Side Gusset.
 *
 * Pure continuous inextensible-film origami calibrated directly against zoomed-in real photos:
 * - Lower ~45% stands open & nearly flat rectangular (just a delicate factory vertical center
 *   fold line + subtle flush inverted-triangle bottom crease — ZERO abrupt shelf/ledge step!).
 * - From the origami knee (~45% height) up to the zipper, the center crease folds smoothly,
 *   continuously, and deeply INWARD (lõm vào trong) along two clean flat accordion V-wings.
 */
function evaluateGussetPoint(s, yMm, xSign, spec, slice = evaluateSlice(yMm, spec)) {
  const { xInner, zWall, gussetTuck, botSealMask, vBody, z } = slice;
  const absS = Math.abs(s);

  // Crisp, natural vertical center V-crease (smoothly continuous from bottom to zipper — ZERO shelf!)
  const rCrease = 0.024;
  const vFold = (Math.hypot(absS, rCrease) - rCrease) / (Math.hypot(1, rCrease) - rCrease);
  const xVFold = xInner - gussetTuck * (1 - vFold);
  const zMm = s * zWall;

  // Delicate flush factory vertical pre-fold crease along the flat lower wall (matches real RED/TEAL photos!)
  const lowerFlatMask =
    smoothstep(z.yTriApex - 4, z.yTriApex + 10, yMm) * (1 - smoothstep(0.42, 0.62, vBody));
  const lowerCenterCrease = -0.28 * lowerFlatMask * Math.exp(-Math.pow(absS / 0.038, 2));

  // Subtle flush lower inverted-triangle fold crease right above bottom seam (y in [sb .. yTriApex])
  // Lies flush in the flat side wall (NO protruding step or horizontal shelf!)
  const triProgress = clamp((yMm - z.sb) / Math.max(8, z.yTriApex - z.sb), 0, 1);
  const distDiag = absS + triProgress - 1.0;
  const triDiagCrease =
    yMm > z.sb * 0.8 && yMm < z.yTriApex + 6
      ? -0.22 *
        Math.exp(-Math.pow(distDiag / 0.065, 2)) *
        smoothstep(0.04, 0.18, triProgress) *
        (1 - smoothstep(0.86, 1.0, absS)) *
        smoothstep(0.02, 0.12, absS)
      : 0;

  // Subtle realistic soft-foil tension ripple on the gusset wings (keeps specular shading flexible, not rigid tin)
  const wingInterior =
    Math.sin(Math.PI * absS) * smoothstep(0.06, 0.22, vBody) * (1 - smoothstep(0.88, 0.99, vBody));
  const softFoilWave =
    wingInterior *
    (0.22 * Math.sin(vBody * 6.0 + s * 2.8 + (xSign > 0 ? 0.6 : 2.2)) +
      0.12 * Math.cos(vBody * 9.8 - s * 4.2));

  // Bottom rim horizontal seal embossing on side gusset base
  const sideBotCrimp =
    botSealMask * (1 - smoothstep(0.92, 1.0, absS)) * 0.030 * Math.sin(yMm * 3.0);

  const xMag = xVFold + lowerCenterCrease + triDiagCrease + softFoilWave + sideBotCrimp;

  // Join PouchFinInner seamlessly at corner seam (absS -> 1)
  const cornerBlend = smoothstep(0.96, 1.0, absS);
  const xFinal = xMag * (1 - cornerBlend) + xInner * cornerBlend;

  return [xSign * xFinal, yMm, zMm];
}

function evaluateBottomFloorPoint(xNorm, zNorm, spec) {
  const halfWInner = spec.widthMm * 0.5 - spec.sideSealMm - BOTTOM_RIM_THICK_MM;
  const halfGInner = spec.gussetMm * 0.5 - BOTTOM_RIM_THICK_MM;
  const xMm = xNorm * halfWInner;
  const zMm = zNorm * halfGInner;

  const archX = Math.max(0, 1 - xNorm * xNorm);
  const archZ = Math.max(0, 1 - zNorm * zNorm);
  const centerSag = 0.85 * Math.pow(archX * archZ, 0.65);

  const absX = Math.abs(xMm);
  const absZ = Math.abs(zMm);
  const xCreaseJunction = Math.max(0, halfWInner - halfGInner);
  let creaseRelief = 0;
  if (absX >= xCreaseJunction - 2) {
    const diagDist = Math.abs(absX - xCreaseJunction - absZ) * Math.SQRT1_2;
    const endFade = smoothstep(0, 3.0, halfGInner - absZ) * smoothstep(0, 3.0, halfWInner - absX);
    creaseRelief += 0.26 * Math.exp(-Math.pow(diagDist / 0.85, 2)) * endFade;
  }
  if (absX <= xCreaseJunction + 2) {
    const midFade = smoothstep(0, 4.0, xCreaseJunction + 2 - absX);
    creaseRelief += 0.20 * Math.exp(-Math.pow(absZ / 0.85, 2)) * midFade;
  }

  const yMm = BOTTOM_RECESS_MM - centerSag + creaseRelief;
  return [xMm, yMm, zMm];
}

function buildAdaptiveYRows(spec) {
  const z = getVerticalZones(spec);
  const ys = [];
  const pushLin = (y0, y1, steps, includeStart = false) => {
    for (let i = includeStart ? 0 : 1; i <= steps; i++) {
      ys.push(y0 + ((y1 - y0) * i) / steps);
    }
  };
  pushLin(0, z.sb, 6, true);
  pushLin(z.sb, z.yTriApex, 16);
  pushLin(z.yTriApex, z.yShoulderTop - 32, 28);
  pushLin(z.yShoulderTop - 32, z.yShoulderTop, 16);
  pushLin(z.yShoulderTop, z.yZipTop, 12);
  pushLin(z.yZipTop, z.yNotchBot, 5);
  pushLin(z.yNotchBot, z.yNotch, 4);
  pushLin(z.yNotch, z.yNotchTop, 4);
  pushLin(z.yNotchTop, z.yTopSealBot, 5);
  pushLin(z.yTopSealBot, z.H - TOP_CORNER_RADIUS_MM, 7);
  pushLin(z.H - TOP_CORNER_RADIUS_MM, z.H, 4);
  return ys;
}

function buildAdaptiveFrontBackX(spec) {
  const halfW = spec.widthMm * 0.5;
  const halfWInner = halfW - spec.sideSealMm;
  const xs = [];
  const pushLin = (x0, x1, steps, includeStart = false) => {
    for (let i = includeStart ? 0 : 1; i <= steps; i++) {
      xs.push(x0 + ((x1 - x0) * i) / steps);
    }
  };
  pushLin(-halfW, -halfWInner, 5, true);
  pushLin(-halfWInner, -halfWInner + 10, 6);
  pushLin(-halfWInner + 10, halfWInner - 10, 46);
  pushLin(halfWInner - 10, halfWInner, 6);
  pushLin(halfWInner, halfW, 5);
  return xs;
}

function buildAdaptiveGussetS() {
  const ss = [];
  const pushLin = (a, b, steps, includeStart = false) => {
    for (let i = includeStart ? 0 : 1; i <= steps; i++) {
      ss.push(a + ((b - a) * i) / steps);
    }
  };
  pushLin(-1.0, -0.88, 3, true);
  pushLin(-0.88, -0.08, 12);
  pushLin(-0.08, 0.0, 6);
  pushLin(0.0, 0.08, 6);
  pushLin(0.08, 0.88, 12);
  pushLin(0.88, 1.0, 3);
  return ss;
}

function computeSmoothNormals(pos, indices) {
  const norm = new Float32Array(pos.length);
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i] * 3;
    const b = indices[i + 1] * 3;
    const c = indices[i + 2] * 3;
    const abx = pos[b] - pos[a], aby = pos[b + 1] - pos[a + 1], abz = pos[b + 2] - pos[a + 2];
    const acx = pos[c] - pos[a], acy = pos[c + 1] - pos[a + 1], acz = pos[c + 2] - pos[a + 2];
    const nx = aby * acz - abz * acy;
    const ny = abz * acx - abx * acz;
    const nz = abx * acy - aby * acx;
    norm[a] += nx; norm[a + 1] += ny; norm[a + 2] += nz;
    norm[b] += nx; norm[b + 1] += ny; norm[b + 2] += nz;
    norm[c] += nx; norm[c + 1] += ny; norm[c + 2] += nz;
  }
  for (let i = 0; i < norm.length; i += 3) {
    const l = Math.hypot(norm[i], norm[i + 1], norm[i + 2]) || 1;
    norm[i] /= l;
    norm[i + 1] /= l;
    norm[i + 2] /= l;
  }
  return norm;
}

function buildFrontBackMesh(spec, yRows, slices) {
  const m = computeDielineMetrics(spec);
  const xs = buildAdaptiveFrontBackX(spec);
  const nRows = yRows.length - 1;
  const nCols = xs.length - 1;
  const stride = xs.length;

  const posList = [];
  const uvList = [];
  const idxList = [];

  for (const panel of [
    { zSign: 1, uStartMm: m.frontX0, reverseX: false },
    { zSign: -1, uStartMm: m.backX0, reverseX: true },
  ]) {
    const baseV = posList.length / 3;
    for (let r = 0; r <= nRows; r++) {
      const yMm = yRows[r];
      const slice = slices[r];
      const v = (spec.heightMm - yMm) / m.frameHeightMm;
      for (let c = 0; c <= nCols; c++) {
        const xFlatMm = panel.reverseX ? -xs[c] : xs[c];
        const [xMm, yOut, zMm] = evaluateFrontBackPoint(xFlatMm, yMm, panel.zSign, spec, slice);
        const uLocalMm = xs[c] + spec.widthMm * 0.5;
        const u = (panel.uStartMm + uLocalMm) / m.frameWidthMm;
        posList.push(xMm / 1000, yOut / 1000, zMm / 1000);
        uvList.push(u, v);
      }
    }
    for (let r = 0; r < nRows; r++) {
      for (let c = 0; c < nCols; c++) {
        const a = baseV + r * stride + c;
        const b = a + 1;
        const d = baseV + (r + 1) * stride + c;
        const e = d + 1;
        idxList.push(a, b, e, a, e, d);
      }
    }
  }

  const pos = new Float32Array(posList);
  const uv = new Float32Array(uvList);
  const indices = new Uint32Array(idxList);
  const norm = computeSmoothNormals(pos, indices);
  return { name: 'PouchFrontBack', pos, norm, uv, indices };
}

function buildGussetsMesh(spec, yRows, slices) {
  const m = computeDielineMetrics(spec);
  const ss = buildAdaptiveGussetS();
  const nRows = yRows.length - 1;
  const nCols = ss.length - 1;
  const stride = ss.length;

  const posList = [];
  const uvList = [];
  const idxList = [];

  for (const side of [
    { xSign: -1, uStartMm: m.leftGussetX0, flipS: false },
    { xSign: 1, uStartMm: m.rightGussetX0, flipS: true },
  ]) {
    const baseV = posList.length / 3;
    for (let r = 0; r <= nRows; r++) {
      const yMm = yRows[r];
      const slice = slices[r];
      const v = (spec.heightMm - yMm) / m.frameHeightMm;
      for (let c = 0; c <= nCols; c++) {
        const s = side.flipS ? -ss[c] : ss[c];
        const [xMm, yOut, zMm] = evaluateGussetPoint(s, yMm, side.xSign, spec, slice);
        const uLocalMm = (ss[c] + 1) * 0.5 * spec.gussetMm;
        const u = (side.uStartMm + uLocalMm) / m.frameWidthMm;
        posList.push(xMm / 1000, yOut / 1000, zMm / 1000);
        uvList.push(u, v);
      }
    }
    for (let r = 0; r < nRows; r++) {
      for (let c = 0; c < nCols; c++) {
        const a = baseV + r * stride + c;
        const b = a + 1;
        const d = baseV + (r + 1) * stride + c;
        const e = d + 1;
        idxList.push(a, b, e, a, e, d);
      }
    }
  }

  const pos = new Float32Array(posList);
  const uv = new Float32Array(uvList);
  const indices = new Uint32Array(idxList);
  const norm = computeSmoothNormals(pos, indices);
  return { name: 'PouchGussets', pos, norm, uv, indices };
}

function buildFinInnerMesh(spec, yRows, slices) {
  const m = computeDielineMetrics(spec);
  const nRows = yRows.length - 1;
  const N_INNER_STEPS = 4;
  const colsPerFin = 2 + N_INNER_STEPS;
  const stride = colsPerFin + 1;

  const posList = [];
  const uvList = [];
  const idxList = [];

  const corners = [
    { xSign: -1, zSign: 1, uvGussetEdgeMm: m.leftGussetX0 + spec.gussetMm, uvDir: -1, flipWinding: true },
    { xSign: 1, zSign: 1, uvGussetEdgeMm: m.rightGussetX0, uvDir: 1, flipWinding: false },
    { xSign: 1, zSign: -1, uvGussetEdgeMm: m.rightGussetX0 + spec.gussetMm, uvDir: -1, flipWinding: true },
    { xSign: -1, zSign: -1, uvGussetEdgeMm: m.leftGussetX0, uvDir: 1, flipWinding: false },
  ];

  for (const corner of corners) {
    const baseV = posList.length / 3;
    for (let r = 0; r <= nRows; r++) {
      const yMm = yRows[r];
      const slice = slices[r];
      const v = (spec.heightMm - yMm) / m.frameHeightMm;
      const [tipX, , tipZ] = evaluateFrontBackPoint(
        corner.xSign * spec.widthMm * 0.5,
        yMm,
        corner.zSign,
        spec,
        slice,
      );
      const xTipAbs = Math.abs(tipX);
      const zTipOuterAbs = Math.abs(tipZ);
      const zTipInnerAbs = slice.zFinTipInner;

      for (let c = 0; c <= colsPerFin; c++) {
        let xAbs;
        let zAbs;
        let fEdge;
        if (c === 0) {
          xAbs = xTipAbs;
          zAbs = zTipOuterAbs;
          fEdge = 1.0;
        } else if (c === 1) {
          xAbs = xTipAbs + 0.04;
          zAbs = (zTipOuterAbs + zTipInnerAbs) * 0.5;
          fEdge = 1.0;
        } else {
          const t = (c - 2) / N_INNER_STEPS;
          fEdge = 1 - t;
          xAbs = xTipAbs + (slice.xInner - xTipAbs) * t;
          zAbs = zTipInnerAbs + (slice.zWall - zTipInnerAbs) * t;
        }
        const uEdgeMm = clamp(
          corner.uvGussetEdgeMm + corner.uvDir * (1 - fEdge) * Math.min(spec.sideSealMm, spec.gussetMm * 0.12),
          0.001,
          m.frameWidthMm - 0.001,
        );
        posList.push((corner.xSign * xAbs) / 1000, yMm / 1000, (corner.zSign * zAbs) / 1000);
        uvList.push(uEdgeMm / m.frameWidthMm, v);
      }
    }
    for (let r = 0; r < nRows; r++) {
      for (let c = 0; c < colsPerFin; c++) {
        const a = baseV + r * stride + c;
        const b = a + 1;
        const d = baseV + (r + 1) * stride + c;
        const e = d + 1;
        if (corner.flipWinding) idxList.push(a, e, b, a, d, e);
        else idxList.push(a, b, e, a, e, d);
      }
    }
  }

  const pos = new Float32Array(posList);
  const uv = new Float32Array(uvList);
  const indices = new Uint32Array(idxList);
  const norm = computeSmoothNormals(pos, indices);
  return { name: 'PouchFinInner', pos, norm, uv, indices };
}

function buildBottomMesh(spec, bottomSlice) {
  const m = computeDielineMetrics(spec);
  const posList = [];
  const uvList = [];
  const idxList = [];

  const halfWInner = bottomSlice.xInner;
  const halfGWall = bottomSlice.zWall;
  const halfGOuter = halfGWall + FOIL_THICK_MM;

  const NX = 28;
  const NZ = 18;
  const floorBase = posList.length / 3;
  const strideX = NX + 1;
  for (let iz = 0; iz <= NZ; iz++) {
    const zFrac = iz / NZ;
    const zNorm = 1 - 2 * zFrac;
    const v = (m.bottomY0 + zFrac * spec.gussetMm) / m.frameHeightMm;
    for (let ix = 0; ix <= NX; ix++) {
      const xFrac = ix / NX;
      const xNorm = 2 * xFrac - 1;
      const [xMm, yMm, zMm] = evaluateBottomFloorPoint(xNorm, zNorm, spec);
      const u = (m.frontX0 + spec.sideSealMm + xFrac * (spec.widthMm - 2 * spec.sideSealMm)) / m.frameWidthMm;
      posList.push(xMm / 1000, yMm / 1000, zMm / 1000);
      uvList.push(u, v);
    }
  }
  for (let iz = 0; iz < NZ; iz++) {
    for (let ix = 0; ix < NX; ix++) {
      const a = floorBase + iz * strideX + ix;
      const b = a + 1;
      const c = floorBase + (iz + 1) * strideX + ix;
      const d = c + 1;
      idxList.push(a, d, b, a, c, d);
    }
  }

  const perimPts = [];
  for (let i = 0; i <= NX; i++) {
    const f = i / NX;
    const xNorm = 2 * f - 1;
    const [xf, yf, zf] = evaluateBottomFloorPoint(xNorm, 1, spec);
    perimPts.push({
      xOut: xNorm * halfWInner,
      zOut: halfGOuter,
      xIn: xf,
      zIn: zf,
      yFloor: yf,
      u: (m.frontX0 + spec.sideSealMm + f * (spec.widthMm - 2 * spec.sideSealMm)) / m.frameWidthMm,
      v: m.bottomY0 / m.frameHeightMm,
    });
  }
  for (let i = 1; i <= NZ; i++) {
    const f = i / NZ;
    const zNorm = 1 - 2 * f;
    const [xf, yf, zf] = evaluateBottomFloorPoint(1, zNorm, spec);
    perimPts.push({
      xOut: halfWInner,
      zOut: zNorm * halfGWall,
      xIn: xf,
      zIn: zf,
      yFloor: yf,
      u: (m.frontX0 + spec.widthMm - spec.sideSealMm) / m.frameWidthMm,
      v: (m.bottomY0 + f * spec.gussetMm) / m.frameHeightMm,
    });
  }
  for (let i = 1; i <= NX; i++) {
    const f = i / NX;
    const xNorm = 1 - 2 * f;
    const [xf, yf, zf] = evaluateBottomFloorPoint(xNorm, -1, spec);
    perimPts.push({
      xOut: xNorm * halfWInner,
      zOut: -halfGOuter,
      xIn: xf,
      zIn: zf,
      yFloor: yf,
      u: (m.frontX0 + spec.sideSealMm + (1 - f) * (spec.widthMm - 2 * spec.sideSealMm)) / m.frameWidthMm,
      v: (m.bottomY0 + spec.gussetMm) / m.frameHeightMm,
    });
  }
  for (let i = 1; i <= NZ; i++) {
    const f = i / NZ;
    const zNorm = -1 + 2 * f;
    const [xf, yf, zf] = evaluateBottomFloorPoint(-1, zNorm, spec);
    perimPts.push({
      xOut: -halfWInner,
      zOut: zNorm * halfGWall,
      xIn: xf,
      zIn: zf,
      yFloor: yf,
      u: (m.frontX0 + spec.sideSealMm) / m.frameWidthMm,
      v: (m.bottomY0 + (1 - f) * spec.gussetMm) / m.frameHeightMm,
    });
  }

  const rimBase = posList.length / 3;
  const P = perimPts.length;
  for (let ring = 0; ring < 3; ring++) {
    for (let i = 0; i < P; i++) {
      const p = perimPts[i];
      const xMm = ring === 0 ? p.xOut : p.xIn;
      const zMm = ring === 0 ? p.zOut : p.zIn;
      const yMm = ring === 2 ? p.yFloor : 0;
      posList.push(xMm / 1000, yMm / 1000, zMm / 1000);
      uvList.push(p.u, p.v);
    }
  }
  for (let ring = 0; ring < 2; ring++) {
    for (let i = 0; i < P - 1; i++) {
      const a = rimBase + ring * P + i;
      const b = a + 1;
      const c = rimBase + (ring + 1) * P + i;
      const d = c + 1;
      idxList.push(a, d, b, a, c, d);
    }
  }

  const finCorners = [
    { xSign: -1, zSign: 1, uMm: m.frontX0 + spec.sideSealMm * 0.5 },
    { xSign: 1, zSign: 1, uMm: m.frontX0 + spec.widthMm - spec.sideSealMm * 0.5 },
    { xSign: 1, zSign: -1, uMm: m.backX0 + spec.sideSealMm * 0.5 },
    { xSign: -1, zSign: -1, uMm: m.backX0 + spec.widthMm - spec.sideSealMm * 0.5 },
  ];
  const vBot = spec.heightMm / m.frameHeightMm;
  for (const fc of finCorners) {
    const x0 = fc.xSign * halfWInner;
    const x1 = fc.xSign * bottomSlice.xFinTip;
    const zOut = fc.zSign * (bottomSlice.zWall + FOIL_THICK_MM);
    const zIn = fc.zSign * bottomSlice.zWall;
    const base = posList.length / 3;
    const u = fc.uMm / m.frameWidthMm;
    const xMin = Math.min(x0, x1);
    const xMax = Math.max(x0, x1);
    const zMin = Math.min(zIn, zOut);
    const zMax = Math.max(zIn, zOut);
    posList.push(
      xMin / 1000, 0, zMax / 1000,
      xMax / 1000, 0, zMax / 1000,
      xMax / 1000, 0, zMin / 1000,
      xMin / 1000, 0, zMin / 1000,
    );
    uvList.push(u, vBot, u, vBot, u, vBot, u, vBot);
    idxList.push(base, base + 2, base + 1, base, base + 3, base + 2);
  }

  const pos = new Float32Array(posList);
  const uv = new Float32Array(uvList);
  const indices = new Uint32Array(idxList);
  const norm = computeSmoothNormals(pos, indices);
  return { name: 'PouchBottom', pos, norm, uv, indices };
}

function buildTopCapMesh(spec, topSlice) {
  const m = computeDielineMetrics(spec);
  const xs = buildAdaptiveFrontBackX(spec);
  const nCols = xs.length - 1;
  const posList = [];
  const uvList = [];
  const idxList = [];

  for (let side = 0; side < 2; side++) {
    const zSign = side === 0 ? 1 : -1;
    for (let c = 0; c <= nCols; c++) {
      const xFlatMm = xs[c];
      const [xMm, yMm, zMm] = evaluateFrontBackPoint(xFlatMm, spec.heightMm, zSign, spec, topSlice);
      const u = (m.frontX0 + (xFlatMm + spec.widthMm * 0.5)) / m.frameWidthMm;
      posList.push(xMm / 1000, yMm / 1000, zMm / 1000);
      uvList.push(u, 0);
    }
  }
  const stride = xs.length;
  for (let c = 0; c < nCols; c++) {
    const f0 = c;
    const f1 = c + 1;
    const b0 = stride + c;
    const b1 = stride + c + 1;
    idxList.push(f0, f1, b1, f0, b1, b0);
  }

  const pos = new Float32Array(posList);
  const uv = new Float32Array(uvList);
  const indices = new Uint32Array(idxList);
  const norm = computeSmoothNormals(pos, indices);
  return { name: 'PouchTopCap', pos, norm, uv, indices };
}

function buildBoxPouchDielineSvg(spec) {
  const m = computeDielineMetrics(spec);
  const W = spec.widthMm;
  const H = spec.heightMm;
  const G = spec.gussetMm;
  const sv = spec.sideSealMm;
  const sb = spec.bottomSealMm;
  const st = spec.topSealMm;
  const FW = m.frameWidthMm;
  const FH = m.frameHeightMm;

  const yTopSeal = st;
  const yNotch = spec.notchFromTopMm;
  const yZipTop = spec.zipFromTopMm - ZIP_HALF_BAND_MM;
  const yZipBot = spec.zipFromTopMm + ZIP_HALF_BAND_MM;
  const yBotSeal = H - sb;

  const cutPath = [
    `M0.3,0.3`,
    `L${(FW - 0.3).toFixed(2)},0.3`,
    `L${(FW - 0.3).toFixed(2)},${H.toFixed(2)}`,
    `L${m.rightGussetX0.toFixed(2)},${H.toFixed(2)}`,
    `L${m.rightGussetX0.toFixed(2)},${(FH - 0.3).toFixed(2)}`,
    `L${m.frontX0.toFixed(2)},${(FH - 0.3).toFixed(2)}`,
    `L${m.frontX0.toFixed(2)},${H.toFixed(2)}`,
    `L0.3,${H.toFixed(2)}`,
    'Z',
  ].join(' ');

  const foldLines = [
    `<line class="fold" x1="${m.frontX0}" y1="0" x2="${m.frontX0}" y2="${H}"/>`,
    `<line class="fold" x1="${m.rightGussetX0}" y1="0" x2="${m.rightGussetX0}" y2="${H}"/>`,
    `<line class="fold" x1="${m.backX0}" y1="0" x2="${m.backX0}" y2="${H}"/>`,
    `<line class="fold" x1="${m.frontX0}" y1="${H}" x2="${m.rightGussetX0}" y2="${H}"/>`,
    `<line class="crease" x1="${(G * 0.5).toFixed(2)}" y1="0" x2="${(G * 0.5).toFixed(2)}" y2="${H}"/>`,
    `<line class="crease" x1="${(m.rightGussetX0 + G * 0.5).toFixed(2)}" y1="0" x2="${(m.rightGussetX0 + G * 0.5).toFixed(2)}" y2="${H}"/>`,
    `<line class="crease" x1="${m.frontX0}" y1="${H}" x2="${(m.frontX0 + G * 0.5).toFixed(2)}" y2="${(H + G * 0.5).toFixed(2)}"/>`,
    `<line class="crease" x1="${m.frontX0}" y1="${FH}" x2="${(m.frontX0 + G * 0.5).toFixed(2)}" y2="${(H + G * 0.5).toFixed(2)}"/>`,
    `<line class="crease" x1="${m.rightGussetX0}" y1="${H}" x2="${(m.rightGussetX0 - G * 0.5).toFixed(2)}" y2="${(H + G * 0.5).toFixed(2)}"/>`,
    `<line class="crease" x1="${m.rightGussetX0}" y1="${FH}" x2="${(m.rightGussetX0 - G * 0.5).toFixed(2)}" y2="${(H + G * 0.5).toFixed(2)}"/>`,
    `<line class="crease" x1="${(m.frontX0 + G * 0.5).toFixed(2)}" y1="${(H + G * 0.5).toFixed(2)}" x2="${(m.rightGussetX0 - G * 0.5).toFixed(2)}" y2="${(H + G * 0.5).toFixed(2)}"/>`,
  ];

  const sealZones = [
    `<rect class="seal" x="0" y="0" width="${FW}" height="${yTopSeal}"/>`,
    `<rect class="seal" x="0" y="${yBotSeal}" width="${FW}" height="${sb}"/>`,
    `<rect class="seal" x="${m.frontX0}" y="0" width="${sv}" height="${H}"/>`,
    `<rect class="seal" x="${(m.rightGussetX0 - sv).toFixed(2)}" y="0" width="${sv}" height="${H}"/>`,
    `<rect class="seal" x="${m.backX0}" y="0" width="${sv}" height="${H}"/>`,
    `<rect class="seal" x="${(FW - sv).toFixed(2)}" y="0" width="${sv}" height="${H}"/>`,
    `<rect class="zip" x="${(m.frontX0 + sv).toFixed(2)}" y="${yZipTop.toFixed(2)}" width="${(W - 2 * sv).toFixed(2)}" height="${(yZipBot - yZipTop).toFixed(2)}"/>`,
    `<rect class="zip" x="${(m.backX0 + sv).toFixed(2)}" y="${yZipTop.toFixed(2)}" width="${(W - 2 * sv).toFixed(2)}" height="${(yZipBot - yZipTop).toFixed(2)}"/>`,
  ];

  const notchMarks = [
    [m.frontX0, 1],
    [m.rightGussetX0, -1],
    [m.backX0, 1],
    [FW, -1],
  ].map(
    ([xEdge, dir]) =>
      `<polyline class="notch" points="${xEdge.toFixed(2)},${(yNotch - NOTCH_HALF_H_MM).toFixed(2)} ${(xEdge + dir * NOTCH_DEPTH_MM).toFixed(2)},${yNotch.toFixed(2)} ${xEdge.toFixed(2)},${(yNotch + NOTCH_HALF_H_MM).toFixed(2)}"/>`,
  );

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${FW}" height="${FH}" preserveAspectRatio="none" viewBox="0 0 ${FW} ${FH}">`,
    '<defs><style>',
    '.cut{fill:none;stroke:#ff0080;stroke-miterlimit:10;stroke-width:0.65px;}',
    '.seal{fill:#ff0080;fill-opacity:0.06;stroke:#ff0080;stroke-opacity:0.42;stroke-dasharray:2.5 2;stroke-width:0.42px;}',
    '.zip{fill:#ff0080;fill-opacity:0.10;stroke:#ff0080;stroke-opacity:0.65;stroke-dasharray:4 2;stroke-width:0.5px;}',
    '.fold{fill:none;stroke:#ff0080;stroke-opacity:0.62;stroke-dasharray:3.5 2;stroke-width:0.5px;}',
    '.crease{fill:none;stroke:#ff0080;stroke-opacity:0.36;stroke-dasharray:2 2.5;stroke-width:0.4px;}',
    '.notch{fill:none;stroke:#ff0080;stroke-opacity:0.9;stroke-width:0.65px;}',
    '</style></defs>',
    ...sealZones,
    ...foldLines,
    ...notchMarks,
    `<path class="cut" d="${cutPath}"/>`,
    '</svg>',
  ].join('');
}

function assembleUncompressedGlb(parts) {
  const chunks = [];
  const bufferViews = [];
  const accessors = [];
  const meshes = [];
  const nodes = [];
  let offset = 0;

  function appendBuffer(typedArray, target) {
    const raw = Buffer.from(typedArray.buffer, typedArray.byteOffset, typedArray.byteLength);
    const padLen = Math.ceil(raw.length / 4) * 4;
    const padded = padLen === raw.length ? raw : Buffer.concat([raw, Buffer.alloc(padLen - raw.length)]);
    const viewIndex = bufferViews.length;
    bufferViews.push({ buffer: 0, byteOffset: offset, byteLength: raw.length, ...(target ? { target } : {}) });
    chunks.push(padded);
    offset += padded.length;
    return viewIndex;
  }

  function boundsVec3(arr) {
    const min = [Infinity, Infinity, Infinity];
    const max = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < arr.length; i += 3) {
      for (let c = 0; c < 3; c++) {
        if (arr[i + c] < min[c]) min[c] = arr[i + c];
        if (arr[i + c] > max[c]) max[c] = arr[i + c];
      }
    }
    return { min, max };
  }

  // Authentic luminous satin silver aluminum foil laminate (PET/AL/PE — bright silver sheen, NOT chalky white or dark tin!)
  const materials = [
    {
      name: 'BoxPouchFoil',
      pbrMetallicRoughness: {
        baseColorFactor: [0.812, 0.835, 0.863, 1], // #cfd5dc clean satin aluminum silver foil
        metallicFactor: 0.60,
        roughnessFactor: 0.33,
      },
      extensions: {
        KHR_materials_clearcoat: {
          clearcoatFactor: 0.06,
          clearcoatRoughnessFactor: 0.34,
        },
      },
    },
  ];

  for (const part of parts) {
    const posView = appendBuffer(part.pos, 34962);
    const normView = appendBuffer(part.norm, 34962);
    const uvView = appendBuffer(part.uv, 34962);
    const idxView = appendBuffer(part.indices, 34963);
    const { min, max } = boundsVec3(part.pos);
    const posAcc = accessors.length;
    accessors.push({ bufferView: posView, componentType: 5126, count: part.pos.length / 3, type: 'VEC3', min, max });
    const normAcc = accessors.length;
    accessors.push({ bufferView: normView, componentType: 5126, count: part.norm.length / 3, type: 'VEC3' });
    const uvAcc = accessors.length;
    accessors.push({ bufferView: uvView, componentType: 5126, count: part.uv.length / 2, type: 'VEC2' });
    const idxAcc = accessors.length;
    accessors.push({ bufferView: idxView, componentType: 5125, count: part.indices.length, type: 'SCALAR' });
    const meshIdx = meshes.length;
    meshes.push({
      name: part.name,
      primitives: [{ attributes: { POSITION: posAcc, NORMAL: normAcc, TEXCOORD_0: uvAcc }, indices: idxAcc, material: 0 }],
    });
    nodes.push({ name: part.name, mesh: meshIdx });
  }

  return writeGlb(
    {
      asset: { version: '2.0', generator: 'LabelLab3D 8-Side Seal Foil Zip Pouch Importer v2' },
      extensionsUsed: ['KHR_materials_clearcoat'],
      scene: 0,
      scenes: [{ name: 'BoxPouchZip_250g_130x200x70mm', nodes: nodes.map((_, i) => i) }],
      nodes,
      meshes,
      materials,
      accessors,
      bufferViews,
      buffers: [{ byteLength: offset }],
    },
    Buffer.concat(chunks),
  );
}

async function main() {
  console.log('Generating photorealistic 8-Side Seal Aluminum Foil Zip Pouch v2 (Base 250g: 130x200x70mm)...');
  const yRows = buildAdaptiveYRows(BASE_SPEC);
  const slices = yRows.map((y) => evaluateSlice(y, BASE_SPEC));

  const frontBack = buildFrontBackMesh(BASE_SPEC, yRows, slices);
  const gussets = buildGussetsMesh(BASE_SPEC, yRows, slices);
  const finInner = buildFinInnerMesh(BASE_SPEC, yRows, slices);
  const bottom = buildBottomMesh(BASE_SPEC, slices[0]);
  const topCap = buildTopCapMesh(BASE_SPEC, slices[slices.length - 1]);
  const parts = [frontBack, gussets, finInner, bottom, topCap];

  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const part of parts) {
    for (let i = 0; i < part.pos.length; i += 3) {
      const x = part.pos[i], y = part.pos[i + 1], z = part.pos[i + 2];
      assert.ok(Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z), `Finite vertex in ${part.name}`);
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
      if (z < minZ) minZ = z;
      if (z > maxZ) maxZ = z;
    }
  }
  const spanX = (maxX - minX) * 1000;
  const spanY = (maxY - minY) * 1000;
  const spanZ = (maxZ - minZ) * 1000;
  console.log('Base 250g Foil v2 measured bounds (mm):', {
    widthX: Number(spanX.toFixed(2)),
    heightY: Number(spanY.toFixed(2)),
    depthZ_max: Number(spanZ.toFixed(2)),
    minY_mm: Number((minY * 1000).toFixed(4)),
    maxY_mm: Number((maxY * 1000).toFixed(4)),
  });
  assert.ok(Math.abs(minY * 1000) < 1e-3, 'Base stands flush on Y=0');
  assert.ok(Math.abs(spanY - BASE_SPEC.heightMm) < 0.05, 'Exact height match');
  assert.ok(Math.abs(spanX - BASE_SPEC.widthMm) < 0.15, 'Exact outer width match at base');
  assert.ok(spanZ <= BASE_SPEC.gussetMm + 1.5, `Slim non-bloated depth (${spanZ.toFixed(2)} mm <= ${BASE_SPEC.gussetMm + 1.5} mm)`);

  const triSummary = Object.fromEntries(parts.map((p) => [p.name, p.indices.length / 3]));
  const totalTris = parts.reduce((sum, p) => sum + p.indices.length / 3, 0);
  console.log('Part triangle counts:', { ...triSummary, total: totalTris });

  const uncompressed = assembleUncompressedGlb(parts);
  console.log(`Uncompressed GLB: ${(uncompressed.length / 1024).toFixed(1)} KB`);

  const packed = await compressDraco(uncompressed, {
    positionBits: 18,
    normalBits: 14,
    uvBits: 16,
    method: 'edgebreaker',
  });

  fs.mkdirSync(path.dirname(OUT_GLB), { recursive: true });
  fs.writeFileSync(OUT_GLB, packed.bytes);
  console.log(`Draco GLB written: ${OUT_GLB} (${(packed.bytes.length / 1024).toFixed(1)} KB, saved ${packed.compression.savedPercent}%)`);

  fs.mkdirSync(DIELINE_DIR, { recursive: true });
  const sizesManifest = {};
  for (const spec of BOX_POUCH_SPECS) {
    const m = computeDielineMetrics(spec);
    const guideSrc = `/assets/dielines/${spec.id}.svg`;
    const svgPath = path.join(ROOT, 'public', guideSrc);
    fs.writeFileSync(svgPath, buildBoxPouchDielineSvg(spec), 'utf8');

    const z = getVerticalZones(spec);
    let maxZPos = 0;
    let minZNeg = 0;
    for (let k = 0; k <= 60; k++) {
      const ySample = (z.H * k) / 60;
      const sl = evaluateSlice(ySample, spec);
      for (let j = -8; j <= 8; j++) {
        const xSample = (j / 8) * (spec.widthMm * 0.5);
        const [, , zFront] = evaluateFrontBackPoint(xSample, ySample, 1, spec, sl);
        const [, , zBack] = evaluateFrontBackPoint(xSample, ySample, -1, spec, sl);
        if (zFront > maxZPos) maxZPos = zFront;
        if (zBack < minZNeg) minZNeg = zBack;
      }
    }
    const maxDepthMm = Number((maxZPos - minZNeg).toFixed(1));

    sizesManifest[spec.id] = {
      weightGrams: spec.weightGrams,
      weightLabel: spec.weightLabel,
      volumeMl: spec.volumeMl,
      widthMm: spec.widthMm,
      heightMm: spec.heightMm,
      gussetMm: spec.gussetMm,
      maxDepthMm,
      sideSealMm: spec.sideSealMm,
      bottomSealMm: spec.bottomSealMm,
      topSealMm: spec.topSealMm,
      zipFromTopMm: spec.zipFromTopMm,
      notchFromTopMm: spec.notchFromTopMm,
      frameWidthMm: m.frameWidthMm,
      frameHeightMm: m.frameHeightMm,
      guideSrc,
      ...(spec.popular ? { popular: true } : {}),
    };
  }
  console.log(`Generated ${BOX_POUCH_SPECS.length} exact 1:1 mm Foil SVG dielines in ${DIELINE_DIR}`);

  const manifest = {
    id: 'box-pouch-zip',
    src: '/models/pouches/box-pouch-zip.glb',
    poster: '/models/pouches/box-pouch-zip-poster.webp',
    bytes: packed.bytes.length,
    sha256: hash(packed.bytes),
    baseSpec: {
      id: BASE_SPEC.id,
      weightGrams: BASE_SPEC.weightGrams,
      widthMm: BASE_SPEC.widthMm,
      heightMm: BASE_SPEC.heightMm,
      gussetMm: BASE_SPEC.gussetMm,
      sideSealMm: BASE_SPEC.sideSealMm,
      bottomSealMm: BASE_SPEC.bottomSealMm,
      topSealMm: BASE_SPEC.topSealMm,
      zipFromTopMm: BASE_SPEC.zipFromTopMm,
      notchFromTopMm: BASE_SPEC.notchFromTopMm,
    },
    materialSlots: {
      label: ['BoxPouchFoil'],
    },
    sizes: sizesManifest,
    compression: packed.compression,
  };
  fs.writeFileSync(OUT_MANIFEST, JSON.stringify(manifest, null, 2) + '\n', 'utf8');
  console.log(`Manifest written: ${OUT_MANIFEST}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
