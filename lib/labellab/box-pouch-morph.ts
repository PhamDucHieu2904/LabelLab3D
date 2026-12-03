import * as THREE from 'three';
import {
  computeBoxPouchDielineMetrics,
  getBoxPouchBaseSpec,
  getBoxPouchSpec,
  type BoxPouchBaseSpec,
  type BoxPouchSizeSpec,
} from './box-pouches';

// Shared foil 8-side seal constants (bit-for-bit identical to scripts/import-box-pouch.cjs)
const FOIL_THICK_MM = 0.20;
const TOP_HALF_GAP_MM = 0.18;
const ZIP_HALF_BAND_MM = 3.5;
const NOTCH_HALF_H_MM = 1.30;
const NOTCH_DEPTH_MM = 2.45;
const TOP_CORNER_RADIUS_MM = 1.5;
const BOTTOM_RECESS_MM = 2.2;
const BOTTOM_RIM_THICK_MM = 0.42;
const FIN_BEVEL_OUT_MM = 0.04;

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / Math.max(1e-8, edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

interface VerticalZones {
  H: number;
  sb: number;
  st: number;
  yTopSealBot: number;
  yNotch: number;
  yNotchBot: number;
  yNotchTop: number;
  yZipCenter: number;
  yZipTop: number;
  yShoulderTop: number;
  yBodySpan: number;
  yTriApex: number;
}

function getVerticalZones(spec: BoxPouchBaseSpec): VerticalZones {
  const H = spec.heightMm;
  const sb = spec.bottomSealMm;
  const st = spec.topSealMm;
  const yTopSealBot = H - st;
  const yNotch = H - spec.notchFromTopMm;
  const yZipCenter = H - spec.zipFromTopMm;
  const yZipTop = yZipCenter + ZIP_HALF_BAND_MM;
  const yShoulderTop = yZipCenter - ZIP_HALF_BAND_MM;
  const yBodySpan = yShoulderTop - sb;
  const yTriApex = sb + 0.34 * spec.gussetMm;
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

function softTrapezoidTaper(v: number, vKnee = 0.44, kneeR = 0.14): number {
  const raw = (x: number) => Math.hypot(x - vKnee, kneeR) + (x - vKnee);
  const r0 = raw(0);
  const r1 = raw(1);
  return clamp((raw(v) - r0) / Math.max(1e-6, r1 - r0), 0, 1);
}

interface SliceProfile {
  yMm: number;
  z: VerticalZones;
  halfW: number;
  halfG: number;
  halfWInner: number;
  sv: number;
  vBody: number;
  bellyEnv: number;
  bellyAmp: number;
  zWall: number;
  xInner: number;
  xFinTip: number;
  notchCut: number;
  openRatio: number;
  zFinTipInner: number;
  zipRelief: number;
  topSealMask: number;
  topJawStep: number;
  botSealMask: number;
  botJawStep: number;
  gussetTuck: number;
  zipGatherEnv: number;
  lowerCreaseEnv: number;
  headerWaveEnv: number;
}

function evaluateSlice(yMm: number, spec: BoxPouchBaseSpec): SliceProfile {
  const z = getVerticalZones(spec);
  const W = spec.widthMm;
  const G = spec.gussetMm;
  const sv = spec.sideSealMm;
  const halfW = W * 0.5;
  const halfG = G * 0.5;
  const halfWInner = halfW - sv;

  const vBody = clamp((yMm - z.sb) / Math.max(1, z.yBodySpan), 0, 1);

  let zWall: number;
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

  const bellyEnv =
    vBody <= 0 || vBody >= 1
      ? 0
      : Math.pow(Math.sin(Math.PI * Math.pow(vBody, 0.95)), 1.45);
  const bellyAmp = clamp(0.022 * G, 1.1, 2.0) * bellyEnv;

  const topTaperX = clamp(0.0105 * W, 1.0, 1.65) * smoothstep(0.32, 1.0, vBody);
  const xInner = halfWInner - 0.32 * footStep - topTaperX;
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

  const openRatio = clamp((zWall - TOP_HALF_GAP_MM) / Math.max(1, halfG - TOP_HALF_GAP_MM), 0, 1);
  const finFlareMask = smoothstep(0, z.sb + 6, yMm) * smoothstep(0.05, 0.35, openRatio);
  const zFinTipInner = zWall * (1 - 0.024 * finFlareMask);

  const dZip = yMm - z.yZipCenter;
  const zipCenterBead = 0.46 * Math.exp(-Math.pow(dZip / 0.98, 2));
  const zipUpperShoulder = 0.22 * Math.exp(-Math.pow((dZip - 1.90) / 0.72, 2));
  const zipLowerShoulder = 0.22 * Math.exp(-Math.pow((dZip + 1.90) / 0.72, 2));
  const zipPinchGroove =
    -0.16 * Math.exp(-Math.pow((dZip - 3.35) / 0.62, 2)) -
    0.24 * Math.exp(-Math.pow((dZip + 3.55) / 0.72, 2));
  const zipRelief = zipCenterBead + zipUpperShoulder + zipLowerShoulder + zipPinchGroove;

  const topSealMask =
    smoothstep(z.yTopSealBot - 0.4, z.yTopSealBot + 0.5, yMm) *
    (1 - smoothstep(z.H - 0.8, z.H - 0.2, yMm));
  const topJawStep = Math.exp(-Math.pow((yMm - z.yTopSealBot) / 0.48, 2));
  const botSealMask =
    smoothstep(0.3, 1.0, yMm) * (1 - smoothstep(z.sb - 0.5, z.sb + 0.4, yMm));
  const botJawStep = Math.exp(-Math.pow((yMm - z.sb) / 0.52, 2));

  const zRatio = clamp(zWall / Math.max(1, halfG), 0, 1);
  const rawDeficit = Math.max(0, 1 - zRatio * zRatio);
  const baseOpenEase = smoothstep(z.sb, z.sb + 26, yMm);
  const gussetTuck = Math.min(
    halfG * 0.91,
    halfG * 0.91 * Math.pow(rawDeficit, 0.85) * baseOpenEase,
  );

  const zipGatherEnv =
    smoothstep(0.79, 0.925, vBody) * (1 - smoothstep(0.968, 1.0, vBody));
  const lowerCreaseEnv =
    smoothstep(0.015, 0.08, vBody) * (1 - smoothstep(0.24, 0.42, vBody));
  const headerWaveEnv =
    smoothstep(z.yZipTop - 0.8, z.yZipTop + 3.0, yMm) * (1 - smoothstep(z.H - 1.5, z.H, yMm));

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

function evaluateFrontBackPoint(
  xFlatMm: number,
  yMm: number,
  zSign: 1 | -1,
  spec: BoxPouchBaseSpec,
  slice = evaluateSlice(yMm, spec),
): [number, number, number] {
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

  let xMm: number;
  let zMag: number;
  let sharedHeaderWave = 0;

  if (absFlat <= halfWInner) {
    const xNorm = xFlatMm / Math.max(1e-4, halfWInner);
    const absNorm = Math.abs(xNorm);
    xMm = xNorm * xInner;

    const acrossArch = Math.pow(Math.max(0, 1 - xNorm * xNorm), 0.56);
    const verticalSealEnv = smoothstep(z.sb * 0.4, z.sb + 3.0, yMm) * smoothstep(0.05, 0.35, openRatio);
    const sideSealStep = 0.20 * (1 - smoothstep(0.92, 0.996, absNorm)) * verticalSealEnv;
    const sideWeldCrease =
      -0.14 *
      Math.exp(-Math.pow((0.982 - absNorm) / 0.014, 2)) *
      smoothstep(0, 0.008, 1 - absNorm) *
      verticalSealEnv;

    zMag = zWall + FOIL_THICK_MM + bellyAmp * acrossArch + sideSealStep + sideWeldCrease;

    const zipMaskX = 1 - smoothstep(0.88, 0.995, absNorm);
    zMag += zipRelief * zipMaskX;

    const jawFadeX = 1 - smoothstep(0.96, 1.0, absNorm);
    zMag -= (0.14 * topJawStep + 0.16 * botJawStep) * jawFadeX;

    if (topSealMask > 1e-4 || botSealMask > 1e-4) {
      const crimpFadeX = 1 - smoothstep(0.96, 1.0, absNorm);
      const hRib = Math.sin(yMm * 3.0);
      const vRib = Math.sin(xMm * 2.6);
      const foilCrimp = 0.032 * (0.65 * hRib + 0.35 * hRib * vRib);
      zMag += (topSealMask + 0.85 * botSealMask) * crimpFadeX * foilCrimp;
    }

    const faceInterior = smoothstep(0.03, 0.20, 1 - absNorm);
    const foldScale = clamp(spec.gussetMm / 70, 0.78, 1.24);
    const sideSeed = zSign > 0 ? 1 : -1;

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

    const bodyMask = smoothstep(0.05, 0.16, vBody) * (1 - smoothstep(0.92, 0.995, vBody));
    if (bodyMask > 1e-4) {
      const p1 = clamp((vBody - 0.22) / 0.70, 0, 1);
      const xPath1 = sideSeed * (0.18 + 0.76 * Math.pow(p1, 0.84));
      const d1 = (xNorm - xPath1) * sideSeed;
      const m1 = smoothstep(0.20, 0.38, vBody) * (1 - smoothstep(0.84, 0.97, vBody));
      const diag1 =
        m1 *
        (-0.98 * Math.exp(-Math.pow(d1 / 0.17, 2)) +
          0.76 * Math.exp(-Math.pow((d1 - 0.195) / 0.16, 2)));

      const p2 = clamp((vBody - 0.40) / 0.46, 0, 1);
      const xPath2 = -sideSeed * (0.34 + 0.60 * Math.pow(p2, 0.90));
      const d2 = (xNorm - xPath2) * -sideSeed;
      const m2 = smoothstep(0.36, 0.52, vBody) * (1 - smoothstep(0.76, 0.92, vBody));
      const diag2 =
        m2 *
        (-0.66 * Math.exp(-Math.pow(d2 / 0.17, 2)) +
          0.48 * Math.exp(-Math.pow((d2 - 0.19) / 0.16, 2)));

      const softDrift =
        0.14 * Math.sin(xNorm * 3.2 + vBody * 4.5 + sideSeed * 0.9) +
        0.08 * Math.cos(xNorm * 5.2 - vBody * 3.2 - sideSeed * 0.5);

      zMag += bodyMask * faceInterior * foldScale * (diag1 + diag2 + softDrift);
    }

    if (lowerCreaseEnv > 1e-4) {
      const dv = vBody - (0.25 - 0.036 * xNorm * sideSeed);
      const fillBuckle =
        (0.26 * Math.exp(-Math.pow(dv / 0.105, 2)) -
          0.18 * Math.exp(-Math.pow((dv + 0.11) / 0.10, 2))) *
        Math.exp(-Math.pow(xNorm / 0.85, 2));

      const cornerZone = smoothstep(0.48, 0.74, absNorm) * (1 - smoothstep(0.10, 0.20, vBody));
      const diagL = xNorm + 0.82 - 1.35 * vBody;
      const diagR = xNorm - 0.82 + 1.35 * vBody;
      const pullL = 0.20 * Math.exp(-Math.pow(diagL / 0.115, 2));
      const pullR = 0.20 * Math.exp(-Math.pow(diagR / 0.115, 2));

      zMag += lowerCreaseEnv * faceInterior * foldScale * (fillBuckle + cornerZone * (pullL + pullR));
    }

    if (headerWaveEnv > 1e-4) {
      const hdrFadeX = 1 - smoothstep(0.84, 0.995, absNorm);
      sharedHeaderWave = headerWaveEnv * hdrFadeX * 0.07 * Math.sin(xNorm * 1.45 * Math.PI + 0.55);
    }

    if (yMm > z.yShoulderTop && yMm < z.yTopSealBot + 2) {
      const xGussetEnd = xInner - slice.halfG;
      if (xGussetEnd > 4) {
        const headerTuckStep = 0.06 * smoothstep(xGussetEnd - 2.2, xGussetEnd + 1.4, Math.abs(xMm));
        zMag += headerTuckStep * smoothstep(z.yShoulderTop, z.yZipTop, yMm);
      }
    }
  } else {
    const f = clamp((absFlat - halfWInner) / Math.max(1e-4, sv), 0, 1);
    xMm = xDir * (xInner + f * (xFinTip - xInner));
    const zBase = zWall + (zFinTipInner - zWall) * f;
    const finCrimpEnv = smoothstep(0.10, 0.24, f) * (1 - smoothstep(0.84, 0.96, f));
    const finGroove = 0.032 * Math.sin(yMm * 3.0) * finCrimpEnv;
    zMag = zBase + FOIL_THICK_MM + finGroove;
  }

  return [xMm, yMm, zSign * zMag + sharedHeaderWave];
}

function evaluateGussetPoint(
  s: number,
  yMm: number,
  xSign: 1 | -1,
  spec: BoxPouchBaseSpec,
  slice = evaluateSlice(yMm, spec),
): [number, number, number] {
  const { xInner, zWall, gussetTuck, botSealMask, vBody, z } = slice;
  const absS = Math.abs(s);

  const rCrease = 0.024;
  const vFold = (Math.hypot(absS, rCrease) - rCrease) / (Math.hypot(1, rCrease) - rCrease);
  const xVFold = xInner - gussetTuck * (1 - vFold);
  const zMm = s * zWall;

  const lowerFlatMask =
    smoothstep(z.yTriApex - 4, z.yTriApex + 10, yMm) * (1 - smoothstep(0.42, 0.62, vBody));
  const lowerCenterCrease = -0.28 * lowerFlatMask * Math.exp(-Math.pow(absS / 0.038, 2));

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

  const wingInterior =
    Math.sin(Math.PI * absS) * smoothstep(0.06, 0.22, vBody) * (1 - smoothstep(0.88, 0.99, vBody));
  const softFoilWave =
    wingInterior *
    (0.22 * Math.sin(vBody * 6.0 + s * 2.8 + (xSign > 0 ? 0.6 : 2.2)) +
      0.12 * Math.cos(vBody * 9.8 - s * 4.2));

  const sideBotCrimp =
    botSealMask * (1 - smoothstep(0.92, 1.0, absS)) * 0.030 * Math.sin(yMm * 3.0);

  const xMag = xVFold + lowerCenterCrease + triDiagCrease + softFoilWave + sideBotCrimp;

  const cornerBlend = smoothstep(0.96, 1.0, absS);
  const xFinal = xMag * (1 - cornerBlend) + xInner * cornerBlend;

  return [xSign * xFinal, yMm, zMm];
}

function evaluateBottomFloorPoint(
  xNorm: number,
  zNorm: number,
  spec: BoxPouchBaseSpec,
): [number, number, number] {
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

function mapPiecewiseRange(
  val: number,
  src0: number,
  src1: number,
  dst0: number,
  dst1: number,
): number {
  const span = Math.max(1e-6, src1 - src0);
  const t = clamp((val - src0) / span, 0, 1);
  return dst0 + t * (dst1 - dst0);
}

function mapVerticalY(y0: number, z0: VerticalZones, zT: VerticalZones): number {
  if (y0 <= z0.sb) return mapPiecewiseRange(y0, 0, z0.sb, 0, zT.sb);
  if (y0 <= z0.yShoulderTop) return mapPiecewiseRange(y0, z0.sb, z0.yShoulderTop, zT.sb, zT.yShoulderTop);
  if (y0 <= z0.yZipTop) return mapPiecewiseRange(y0, z0.yShoulderTop, z0.yZipTop, zT.yShoulderTop, zT.yZipTop);
  if (y0 <= z0.yNotchBot) return mapPiecewiseRange(y0, z0.yZipTop, z0.yNotchBot, zT.yZipTop, zT.yNotchBot);
  if (y0 <= z0.yNotchTop) return mapPiecewiseRange(y0, z0.yNotchBot, z0.yNotchTop, zT.yNotchBot, zT.yNotchTop);
  if (y0 <= z0.yTopSealBot) return mapPiecewiseRange(y0, z0.yNotchTop, z0.yTopSealBot, zT.yNotchTop, zT.yTopSealBot);
  const srcCorner = z0.H - TOP_CORNER_RADIUS_MM;
  const dstCorner = zT.H - TOP_CORNER_RADIUS_MM;
  if (y0 <= srcCorner) return mapPiecewiseRange(y0, z0.yTopSealBot, srcCorner, zT.yTopSealBot, dstCorner);
  return mapPiecewiseRange(y0, srcCorner, z0.H, dstCorner, zT.H);
}

function mapHorizontalXFlat(xFlat0: number, base: BoxPouchBaseSpec, target: BoxPouchBaseSpec): number {
  const halfW0 = base.widthMm * 0.5;
  const halfIn0 = halfW0 - base.sideSealMm;
  const halfWT = target.widthMm * 0.5;
  const halfInT = halfWT - target.sideSealMm;
  if (xFlat0 <= -halfIn0) return mapPiecewiseRange(xFlat0, -halfW0, -halfIn0, -halfWT, -halfInT);
  if (xFlat0 >= halfIn0) return mapPiecewiseRange(xFlat0, halfIn0, halfW0, halfInT, halfWT);
  return (xFlat0 / Math.max(1e-4, halfIn0)) * halfInT;
}

/**
 * Morphs the 5-panel Catmull-Clark Side-Gusset Coffee Bag (`coffee-bag-gusset.glb`)
 * from base 250g (90x250x60 mm) to any of the 5 commercial roaster sizes (100g..1kg):
 * - Preserves exact outer W x H x G bounds & flush Y=0 base
 * - Keeps top heat-seal fin height & thickness realistic (never stretched or squashed!)
 * - Transforms pre-welded smooth vertex normals analytically (zero seam across 4 corners!)
 * - Remaps all 5 semantic panels to exact 1:1 mm dieline UV coordinates.
 */
function morphCoffeeBagGussetScene(
  root: THREE.Object3D,
  base: BoxPouchBaseSpec,
  target: BoxPouchSizeSpec,
): boolean {
  const m0 = computeBoxPouchDielineMetrics(base);
  const mT = computeBoxPouchDielineMetrics(target);

  const W0 = base.widthMm;
  const H0 = base.heightMm;
  const G0 = base.gussetMm;
  const st0 = base.topSealMm;
  const sh0 = base.shoulderHeightMm ?? 30;
  const yTopSealBot0 = H0 - st0;
  const yShoulderStart0 = yTopSealBot0 - sh0;

  const WT = target.widthMm;
  const HT = target.heightMm;
  const GT = target.gussetMm;
  const stT = target.topSealMm;
  const shT = target.shoulderHeightMm ?? 30;
  const yTopSealBotT = HT - stT;
  const yShoulderStartT = yTopSealBotT - shT;

  const scaleX = WT / Math.max(1e-4, W0);
  const scaleZBody = GT / Math.max(1e-4, G0);
  const scaleYBody = yShoulderStartT / Math.max(1e-4, yShoulderStart0);
  const scaleYShoulder = shT / Math.max(1e-4, sh0);
  const scaleYTopSeal = stT / Math.max(1e-4, st0);

  let morphedAny = false;

  root.traverse((node) => {
    if (!(node instanceof THREE.Mesh) || !node.geometry) return;
    const partName = (node.name || '').trim();
    if (
      partName !== 'CoffeeBagFront' &&
      partName !== 'CoffeeBagBack' &&
      partName !== 'CoffeeBagLeftGusset' &&
      partName !== 'CoffeeBagRightGusset' &&
      partName !== 'CoffeeBagBottom'
    ) {
      return;
    }

    const geom = node.geometry;
    const posAttr = geom.getAttribute('position');
    const normAttr = geom.getAttribute('normal');
    const uvAttr = geom.getAttribute('uv');
    if (!posAttr || !uvAttr) return;

    for (let i = 0; i < posAttr.count; i++) {
      const x0 = posAttr.getX(i) * 1000;
      const y0 = posAttr.getY(i) * 1000;
      const z0 = posAttr.getZ(i) * 1000;

      // 1. Piecewise Y mapping (keeps top heat seal & shoulder natural across 100g..1kg)
      let yT: number;
      let sy: number;
      if (y0 <= yShoulderStart0) {
        yT = y0 * scaleYBody;
        sy = scaleYBody;
      } else if (y0 <= yTopSealBot0) {
        yT = yShoulderStartT + (y0 - yShoulderStart0) * scaleYShoulder;
        sy = scaleYShoulder;
      } else {
        yT = yTopSealBotT + (y0 - yTopSealBot0) * scaleYTopSeal;
        sy = scaleYTopSeal;
      }

      // 2. Smooth Z scaling (preserves crisp ~2.5 mm fused top fin thickness across all sizes)
      const topFinBlend = smoothstep(yTopSealBot0 - 3.0, yTopSealBot0 + 4.0, y0);
      const sz = scaleZBody * (1 - topFinBlend) + 1.0 * topFinBlend;

      posAttr.setXYZ(i, (x0 * scaleX) / 1000, yT / 1000, (z0 * sz) / 1000);

      // 3. Analytical inverse-transpose normal transform (preserves welded seamless corner normals!)
      if (normAttr) {
        const nx = normAttr.getX(i) / scaleX;
        const ny = normAttr.getY(i) / sy;
        const nz = normAttr.getZ(i) / sz;
        const len = Math.hypot(nx, ny, nz) || 1;
        normAttr.setXYZ(i, nx / len, ny / len, nz / len);
      }

      // 4. Exact 1:1 mm 5-panel UV remapping
      const xMm0 = uvAttr.getX(i) * m0.frameWidthMm;
      const yMm0 = uvAttr.getY(i) * m0.frameHeightMm;
      let xMmT: number;
      let yMmT: number;

      if (partName === 'CoffeeBagLeftGusset') {
        const uNorm = clamp((xMm0 - m0.leftGussetX0) / Math.max(1e-4, G0), 0, 1);
        const vNorm = clamp((yMm0 - st0) / Math.max(1e-4, H0 - st0), 0, 1);
        xMmT = mT.leftGussetX0 + uNorm * GT;
        yMmT = stT + vNorm * (HT - stT);
      } else if (partName === 'CoffeeBagFront') {
        const uNorm = clamp((xMm0 - m0.frontX0) / Math.max(1e-4, W0), 0, 1);
        const vNorm = clamp(yMm0 / Math.max(1e-4, H0), 0, 1);
        xMmT = mT.frontX0 + uNorm * WT;
        yMmT = vNorm * HT;
      } else if (partName === 'CoffeeBagRightGusset') {
        const uNorm = clamp((xMm0 - m0.rightGussetX0) / Math.max(1e-4, G0), 0, 1);
        const vNorm = clamp((yMm0 - st0) / Math.max(1e-4, H0 - st0), 0, 1);
        xMmT = mT.rightGussetX0 + uNorm * GT;
        yMmT = stT + vNorm * (HT - stT);
      } else if (partName === 'CoffeeBagBack') {
        const uNorm = clamp((xMm0 - m0.backX0) / Math.max(1e-4, W0), 0, 1);
        const vNorm = clamp(yMm0 / Math.max(1e-4, H0), 0, 1);
        xMmT = mT.backX0 + uNorm * WT;
        yMmT = vNorm * HT;
      } else {
        const uNorm = clamp((xMm0 - m0.frontX0) / Math.max(1e-4, W0), 0, 1);
        const vNorm = clamp((yMm0 - m0.bottomY0) / Math.max(1e-4, G0), 0, 1);
        xMmT = mT.frontX0 + uNorm * WT;
        yMmT = mT.bottomY0 + vNorm * GT;
      }

      uvAttr.setXY(i, xMmT / mT.frameWidthMm, yMmT / mT.frameHeightMm);
    }

    posAttr.needsUpdate = true;
    if (normAttr) normAttr.needsUpdate = true;
    uvAttr.needsUpdate = true;
    geom.computeBoundingBox();
    geom.computeBoundingSphere();
    morphedAny = true;
  });

  return morphedAny;
}

/**
 * Deterministically morphs a freshly parsed base `box-pouch-zip.glb` (8-side seal foil pouch)
 * or `coffee-bag-gusset.glb` (side-gusset specialty coffee bag) to any of its 5 commercial
 * capacities (100 g, 250 g, 340 g, 500 g, 1 kg) with exact W × H × G dimensions & 1:1 mm UVs.
 */
export function morphBoxPouchScene(
  root: THREE.Object3D,
  modelIdOrSpec: string | BoxPouchSizeSpec,
): boolean {
  const target =
    typeof modelIdOrSpec === 'string' ? getBoxPouchSpec(modelIdOrSpec) : modelIdOrSpec;
  if (!target) return false;

  const base = getBoxPouchBaseSpec(target.style);
  if (target.style === 'coffee-gusset') {
    return morphCoffeeBagGussetScene(root, base, target);
  }

  const m0 = computeBoxPouchDielineMetrics(base);
  const mT = computeBoxPouchDielineMetrics(target);
  const z0 = getVerticalZones(base);
  const zT = getVerticalZones(target);

  const halfW0 = base.widthMm * 0.5;
  const halfWT = target.widthMm * 0.5;
  const halfG0 = base.gussetMm * 0.5;
  const halfGT = target.gussetMm * 0.5;
  const halfWInner0 = halfW0 - base.sideSealMm;
  const halfWInnerT = halfWT - target.sideSealMm;
  const halfWFloor0 = halfWInner0 - BOTTOM_RIM_THICK_MM;
  const halfGFloor0 = halfG0 - BOTTOM_RIM_THICK_MM;
  const halfWFloorT = halfWInnerT - BOTTOM_RIM_THICK_MM;
  const halfGFloorT = halfGT - BOTTOM_RIM_THICK_MM;
  const halfGOuterT = halfGT + FOIL_THICK_MM;

  const botSlice0 = evaluateSlice(0, base);
  const botSliceT = evaluateSlice(0, target);
  const topSliceT = evaluateSlice(target.heightMm, target);

  let morphedAny = false;

  root.traverse((node) => {
    if (!(node instanceof THREE.Mesh) || !node.geometry) return;
    const partName = (node.name || '').trim();
    const geom = node.geometry;
    const posAttr = geom.getAttribute('position');
    const uvAttr = geom.getAttribute('uv');
    if (!posAttr || !uvAttr) return;

    if (partName === 'PouchFrontBack') {
      const sliceCache = new Map<number, SliceProfile>();
      const getSliceT = (yT: number) => {
        const key = Math.round(yT * 200);
        let s = sliceCache.get(key);
        if (!s) {
          s = evaluateSlice(yT, target);
          sliceCache.set(key, s);
        }
        return s;
      };

      for (let i = 0; i < posAttr.count; i++) {
        const y0 = posAttr.getY(i) * 1000;
        const u0Mm = uvAttr.getX(i) * m0.frameWidthMm;
        const isFront = u0Mm < m0.rightGussetX0 + 1;
        const zSign: 1 | -1 = isFront ? 1 : -1;
        const uLocal0 = isFront ? u0Mm - m0.frontX0 : u0Mm - m0.backX0;
        const xFlat0 = isFront ? uLocal0 - halfW0 : -(uLocal0 - halfW0);

        const yT = mapVerticalY(y0, z0, zT);
        const xFlatT = mapHorizontalXFlat(xFlat0, base, target);
        const [xT, yOut, zTmm] = evaluateFrontBackPoint(xFlatT, yT, zSign, target, getSliceT(yT));

        posAttr.setXYZ(i, xT / 1000, yOut / 1000, zTmm / 1000);
        const uLocalT = (isFront ? xFlatT : -xFlatT) + halfWT;
        const uT = ((isFront ? mT.frontX0 : mT.backX0) + uLocalT) / mT.frameWidthMm;
        const vT = (target.heightMm - yOut) / mT.frameHeightMm;
        uvAttr.setXY(i, uT, vT);
      }

      posAttr.needsUpdate = true;
      uvAttr.needsUpdate = true;
      geom.computeVertexNormals();
      geom.computeBoundingBox();
      geom.computeBoundingSphere();
      morphedAny = true;
      return;
    }

    if (partName === 'PouchGussets') {
      const sliceCache = new Map<number, SliceProfile>();
      const getSliceT = (yT: number) => {
        const key = Math.round(yT * 200);
        let s = sliceCache.get(key);
        if (!s) {
          s = evaluateSlice(yT, target);
          sliceCache.set(key, s);
        }
        return s;
      };

      for (let i = 0; i < posAttr.count; i++) {
        const x0 = posAttr.getX(i) * 1000;
        const y0 = posAttr.getY(i) * 1000;
        const u0Mm = uvAttr.getX(i) * m0.frameWidthMm;
        const xSign: 1 | -1 = x0 < 0 ? -1 : 1;
        const uLocal0 = xSign < 0 ? u0Mm - m0.leftGussetX0 : u0Mm - m0.rightGussetX0;
        const frac0 = clamp(uLocal0 / Math.max(1e-4, base.gussetMm), 0, 1);
        const s = xSign < 0 ? frac0 * 2 - 1 : 1 - frac0 * 2;

        const yT = mapVerticalY(y0, z0, zT);
        const [xT, yOut, zTmm] = evaluateGussetPoint(s, yT, xSign, target, getSliceT(yT));

        posAttr.setXYZ(i, xT / 1000, yOut / 1000, zTmm / 1000);
        const uLocalT = ((xSign < 0 ? s : -s) + 1) * 0.5 * target.gussetMm;
        const uT = ((xSign < 0 ? mT.leftGussetX0 : mT.rightGussetX0) + uLocalT) / mT.frameWidthMm;
        const vT = (target.heightMm - yOut) / mT.frameHeightMm;
        uvAttr.setXY(i, uT, vT);
      }

      posAttr.needsUpdate = true;
      uvAttr.needsUpdate = true;
      geom.computeVertexNormals();
      geom.computeBoundingBox();
      geom.computeBoundingSphere();
      morphedAny = true;
      return;
    }

    if (partName === 'PouchFinInner') {
      for (let i = 0; i < posAttr.count; i++) {
        const x0 = posAttr.getX(i) * 1000;
        const y0 = posAttr.getY(i) * 1000;
        const z0Mm = posAttr.getZ(i) * 1000;
        const xSign: 1 | -1 = x0 < 0 ? -1 : 1;
        const zSign: 1 | -1 = z0Mm < 0 ? -1 : 1;
        const absX0 = Math.abs(x0);
        const absZ0 = Math.abs(z0Mm);

        const slice0 = evaluateSlice(y0, base);
        const tip0 = evaluateFrontBackPoint(xSign * halfW0, y0, zSign, base, slice0);
        const xTip0 = Math.abs(tip0[0]);
        const zTipOuter0 = Math.abs(tip0[2]);
        const zTipInner0 = slice0.zFinTipInner;

        const yT = mapVerticalY(y0, z0, zT);
        const sliceT = evaluateSlice(yT, target);
        const tipT = evaluateFrontBackPoint(xSign * halfWT, yT, zSign, target, sliceT);
        const xTipT = Math.abs(tipT[0]);
        const zTipOuterT = Math.abs(tipT[2]);
        const zTipInnerT = sliceT.zFinTipInner;

        let xAbsT: number;
        let zAbsT: number;
        let fEdge: number;

        if (absX0 > xTip0 + 0.015) {
          xAbsT = xTipT + FIN_BEVEL_OUT_MM;
          zAbsT = (zTipOuterT + zTipInnerT) * 0.5;
          fEdge = 1.0;
        } else if (absX0 > xTip0 - 0.03 && absZ0 > (zTipOuter0 + zTipInner0) * 0.5) {
          xAbsT = xTipT;
          zAbsT = zTipOuterT;
          fEdge = 1.0;
        } else {
          const t = clamp((xTip0 - absX0) / Math.max(0.1, xTip0 - slice0.xInner), 0, 1);
          fEdge = 1 - t;
          xAbsT = xTipT + (sliceT.xInner - xTipT) * t;
          zAbsT = zTipInnerT + (sliceT.zWall - zTipInnerT) * t;
        }

        posAttr.setXYZ(i, (xSign * xAbsT) / 1000, yT / 1000, (zSign * zAbsT) / 1000);

        let uvGussetEdgeMm: number;
        let uvDir: 1 | -1;
        if (xSign < 0 && zSign > 0) {
          uvGussetEdgeMm = mT.leftGussetX0 + target.gussetMm;
          uvDir = -1;
        } else if (xSign > 0 && zSign > 0) {
          uvGussetEdgeMm = mT.rightGussetX0;
          uvDir = 1;
        } else if (xSign > 0 && zSign < 0) {
          uvGussetEdgeMm = mT.rightGussetX0 + target.gussetMm;
          uvDir = -1;
        } else {
          uvGussetEdgeMm = mT.leftGussetX0;
          uvDir = 1;
        }
        const uEdgeMm = clamp(
          uvGussetEdgeMm + uvDir * (1 - fEdge) * Math.min(target.sideSealMm, target.gussetMm * 0.12),
          0.001,
          mT.frameWidthMm - 0.001,
        );
        const vT = (target.heightMm - yT) / mT.frameHeightMm;
        uvAttr.setXY(i, uEdgeMm / mT.frameWidthMm, vT);
      }

      posAttr.needsUpdate = true;
      uvAttr.needsUpdate = true;
      geom.computeVertexNormals();
      geom.computeBoundingBox();
      geom.computeBoundingSphere();
      morphedAny = true;
      return;
    }

    if (partName === 'PouchBottom') {
      const vBotCap = target.heightMm / mT.frameHeightMm;
      for (let i = 0; i < posAttr.count; i++) {
        const x0 = posAttr.getX(i) * 1000;
        const y0 = posAttr.getY(i) * 1000;
        const z0Mm = posAttr.getZ(i) * 1000;
        const absX0 = Math.abs(x0);
        const absZ0 = Math.abs(z0Mm);

        if (absX0 > botSlice0.xInner + 0.05) {
          const xSign: 1 | -1 = x0 < 0 ? -1 : 1;
          const zSign: 1 | -1 = z0Mm < 0 ? -1 : 1;
          const isOuterX = absX0 > (botSlice0.xInner + botSlice0.xFinTip) * 0.5;
          const isOuterZ = absZ0 > botSlice0.zWall + FOIL_THICK_MM * 0.5;
          const xT = xSign * (isOuterX ? botSliceT.xFinTip : botSliceT.xInner);
          const zTmm = zSign * (isOuterZ ? botSliceT.zWall + FOIL_THICK_MM : botSliceT.zWall);
          posAttr.setXYZ(i, xT / 1000, 0, zTmm / 1000);
          let uMm: number;
          if (xSign < 0 && zSign > 0) uMm = mT.frontX0 + target.sideSealMm * 0.5;
          else if (xSign > 0 && zSign > 0) uMm = mT.frontX0 + target.widthMm - target.sideSealMm * 0.5;
          else if (xSign > 0 && zSign < 0) uMm = mT.backX0 + target.sideSealMm * 0.5;
          else uMm = mT.backX0 + target.widthMm - target.sideSealMm * 0.5;
          uvAttr.setXY(i, uMm / mT.frameWidthMm, vBotCap);
          continue;
        }

        if (y0 >= 0.05) {
          const xNorm = clamp(x0 / Math.max(1e-4, halfWFloor0), -1, 1);
          const zNorm = clamp(z0Mm / Math.max(1e-4, halfGFloor0), -1, 1);
          const [xT, yT, zTmm] = evaluateBottomFloorPoint(xNorm, zNorm, target);
          posAttr.setXYZ(i, xT / 1000, yT / 1000, zTmm / 1000);
          const xFrac = (xNorm + 1) * 0.5;
          const zFrac = (1 - zNorm) * 0.5;
          const uT =
            (mT.frontX0 + target.sideSealMm + xFrac * (target.widthMm - 2 * target.sideSealMm)) /
            mT.frameWidthMm;
          const vT = (mT.bottomY0 + zFrac * target.gussetMm) / mT.frameHeightMm;
          uvAttr.setXY(i, uT, vT);
          continue;
        }

        if (absX0 <= halfWFloor0 + 0.05 && absZ0 <= halfGFloor0 + 0.05) {
          const xNorm = clamp(x0 / Math.max(1e-4, halfWFloor0), -1, 1);
          const zNorm = clamp(z0Mm / Math.max(1e-4, halfGFloor0), -1, 1);
          posAttr.setXYZ(i, (xNorm * halfWFloorT) / 1000, 0, (zNorm * halfGFloorT) / 1000);
          const xFrac = (xNorm + 1) * 0.5;
          const zFrac = (1 - zNorm) * 0.5;
          const uT =
            (mT.frontX0 + target.sideSealMm + xFrac * (target.widthMm - 2 * target.sideSealMm)) /
            mT.frameWidthMm;
          const vT = (mT.bottomY0 + zFrac * target.gussetMm) / mT.frameHeightMm;
          uvAttr.setXY(i, uT, vT);
          continue;
        }

        if (absZ0 > halfG0 + 0.05) {
          const xNorm = clamp(x0 / Math.max(1e-4, halfWInner0), -1, 1);
          const zSign: 1 | -1 = z0Mm < 0 ? -1 : 1;
          posAttr.setXYZ(i, (xNorm * halfWInnerT) / 1000, 0, (zSign * halfGOuterT) / 1000);
          const xFrac = (xNorm + 1) * 0.5;
          const uT =
            (mT.frontX0 + target.sideSealMm + xFrac * (target.widthMm - 2 * target.sideSealMm)) /
            mT.frameWidthMm;
          const vT = (mT.bottomY0 + (zSign > 0 ? 0 : target.gussetMm)) / mT.frameHeightMm;
          uvAttr.setXY(i, uT, vT);
        } else {
          const xSign: 1 | -1 = x0 < 0 ? -1 : 1;
          const zNorm = clamp(z0Mm / Math.max(1e-4, halfG0), -1, 1);
          posAttr.setXYZ(i, (xSign * halfWInnerT) / 1000, 0, (zNorm * halfGT) / 1000);
          const zFrac = (1 - zNorm) * 0.5;
          const uT =
            (mT.frontX0 + (xSign < 0 ? target.sideSealMm : target.widthMm - target.sideSealMm)) /
            mT.frameWidthMm;
          const vT = (mT.bottomY0 + zFrac * target.gussetMm) / mT.frameHeightMm;
          uvAttr.setXY(i, uT, vT);
        }
      }

      posAttr.needsUpdate = true;
      uvAttr.needsUpdate = true;
      geom.computeVertexNormals();
      geom.computeBoundingBox();
      geom.computeBoundingSphere();
      morphedAny = true;
      return;
    }

    if (partName === 'PouchTopCap') {
      for (let i = 0; i < posAttr.count; i++) {
        const zSign: 1 | -1 = posAttr.getZ(i) < 0 ? -1 : 1;
        const uLocal0 = uvAttr.getX(i) * m0.frameWidthMm - m0.frontX0;
        const xFlat0 = uLocal0 - halfW0;
        const xFlatT = mapHorizontalXFlat(xFlat0, base, target);
        const [xT, yT, zTmm] = evaluateFrontBackPoint(
          xFlatT,
          target.heightMm,
          zSign,
          target,
          topSliceT,
        );
        posAttr.setXYZ(i, xT / 1000, yT / 1000, zTmm / 1000);
        const uT = (mT.frontX0 + (xFlatT + halfWT)) / mT.frameWidthMm;
        uvAttr.setXY(i, uT, 0);
      }

      posAttr.needsUpdate = true;
      uvAttr.needsUpdate = true;
      geom.computeVertexNormals();
      geom.computeBoundingBox();
      geom.computeBoundingSphere();
      morphedAny = true;
    }
  });

  return morphedAny;
}
