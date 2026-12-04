const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const ts = require('typescript');

const ROOT = path.resolve(__dirname, '../..');

function createLoader() {
  const cache = new Map();
  function load(filename) {
    const resolved = [filename, `${filename}.ts`, `${filename}.json`].find(
      (candidate) => fs.existsSync(candidate) && fs.statSync(candidate).isFile(),
    );
    if (!resolved) throw new Error(`Cannot resolve ${filename}`);
    if (resolved.endsWith('.json')) return require(resolved);
    if (cache.has(resolved)) return cache.get(resolved).exports;
    const loaded = new Module(resolved, module);
    loaded.filename = resolved;
    loaded.paths = module.paths;
    cache.set(resolved, loaded);
    loaded.require = (specifier) => {
      if (specifier.startsWith('@/')) return load(path.resolve(ROOT, specifier.slice(2)));
      if (specifier.startsWith('.')) return load(path.resolve(path.dirname(resolved), specifier));
      return require(specifier);
    };
    const out = ts.transpileModule(fs.readFileSync(resolved, 'utf8'), {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2020,
        esModuleInterop: true,
      },
    }).outputText;
    loaded._compile(out, resolved);
    return loaded.exports;
  }
  return load;
}

const load = createLoader();
const {
  STUDIO_DOMAINS,
  getStudioDomain,
  loadSavedDomain,
  saveDomain,
} = load(path.join(ROOT, 'lib/domains/registry'));
const {
  STANDARD_SIZE_ORDER,
  GARMENT_FIT_PRESETS,
  resolveSizeAndFitMeasurements,
  detectMatchingSizeCode,
  sanitizeGarmentMeasurements,
} = load(path.join(ROOT, 'lib/apparel/grading'));
const {
  createDefaultGarmentParams,
  solveGarmentTemplate,
  APPAREL_TEMPLATES,
} = load(path.join(ROOT, 'lib/apparel/templates/registry'));
const {
  exportApparelPatternSvg,
  exportApparelPatternDxf,
  exportApparelPatternPdf,
} = load(path.join(ROOT, 'lib/apparel/exporters/pattern-dieline'));
const {
  createApparelMaterialSet,
} = load(path.join(ROOT, 'lib/apparel/materials/fabric-materials'));
const {
  buildParametricTShirtRig,
  GARMENT_FLOOR_HOVER_M,
} = load(path.join(ROOT, 'lib/apparel/geometry/tshirt-mesh-builder'));
const {
  evaluateTorsoWrinkle,
  evaluateSleeveWrinkle,
} = load(path.join(ROOT, 'lib/apparel/geometry/wrinkles'));
const {
  createApparelSubject,
} = load(path.join(ROOT, 'lib/apparel/adapter'));
const {
  loadApparelPreferences,
  saveApparelPreferences,
} = load(path.join(ROOT, 'lib/apparel/preferences'));
const {
  buildStudioAssetFromRawParts,
  buildStudioTShirtRig,
} = load(path.join(ROOT, 'lib/apparel/geometry/studio-garment-rig'));
const {
  resolveApparelThumbnailParams,
} = load(path.join(ROOT, 'lib/apparel/thumbnail-renderer'));
const {
  buildApparelPanelDielineSpec,
  buildSyncedStudioPattern,
  extractPanelUvGeometryFromMesh,
} = load(path.join(ROOT, 'lib/apparel/panel-dieline'));
const {
  TSHIRT_UV_ATLAS,
} = load(path.join(ROOT, 'lib/apparel/geometry/tshirt-mesh-builder'));
const {
  apparelZoneArtworkScope,
  apparelTemplateScopePrefix,
} = load(path.join(ROOT, 'lib/labellab/artwork-store'));
const { hash, parseGlb } = require('../lib/bottle-compression.cjs');
const { decodeDracoPrimitives } = require('../lib/draco-bottle-compression.cjs');

test('apparel domain is unfrozen in registry and persists cleanly', () => {
  const apparel = STUDIO_DOMAINS.find((d) => d.id === 'apparel');
  assert.ok(apparel);
  assert.equal(apparel.available, true);
  assert.equal(apparel.capabilities.parametricDimensions, true);
  assert.equal(apparel.capabilities.dielineVectorExport, true);
  assert.equal(apparel.capabilities.multiZoneArtwork, true);
  assert.equal(getStudioDomain('apparel').id, 'apparel');

  const store = new Map();
  const storage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
  assert.equal(saveDomain('apparel', storage), true);
  assert.equal(loadSavedDomain(storage), 'apparel');
});

test('standard size grading XS..3XL scales monotonically across Male & Female fits and clamps extreme custom inputs safely', () => {
  for (const gender of ['male', 'female']) {
    for (const fit of GARMENT_FIT_PRESETS) {
      let prevChest = 0;
      let prevLen = 0;
      for (const sz of STANDARD_SIZE_ORDER) {
        const m = resolveSizeAndFitMeasurements(sz, fit.id, gender);
        assert.ok(m.chestWidthCm > prevChest, `${gender} ${fit.id} ${sz} chest must grow monotonically`);
        assert.ok(m.bodyLengthCm > prevLen, `${gender} ${fit.id} ${sz} length must grow monotonically`);
        assert.equal(detectMatchingSizeCode(m, fit.id, gender), sz);
        prevChest = m.chestWidthCm;
        prevLen = m.bodyLengthCm;
      }
    }
  }

  const extreme = sanitizeGarmentMeasurements({
    chestWidthCm: 500,
    bodyLengthCm: -10,
    shoulderWidthCm: 5,
    sleeveLengthCm: 200,
    sleeveOpeningCm: 99,
    hemWidthCm: 1,
    neckWidthCm: 80,
    frontNeckDropCm: 90,
    backNeckDropCm: 50,
    collarRibWidthCm: 20,
    armholeDepthCm: 1,
  });
  assert.ok(extreme.shoulderWidthCm >= extreme.neckWidthCm + 10);
  assert.ok(extreme.frontNeckDropCm > extreme.backNeckDropCm);
  assert.ok(extreme.bodyLengthCm >= 46 && extreme.bodyLengthCm <= 94);
  assert.ok(extreme.chestWidthCm >= 34 && extreme.chestWidthCm <= 78);
});

test('crewneck T-shirt 2D pattern solver produces 5 exact pattern pieces with sleeve-cap armhole ease matching and valid 1:1 SVG/DXF/PDF exports', () => {
  assert.ok(APPAREL_TEMPLATES.length >= 1);
  for (const gender of ['male', 'female']) {
    for (const sz of ['XS', 'M', '2XL']) {
      for (const fit of ['regular', 'oversized', 'slim', 'boxy']) {
        const base = createDefaultGarmentParams('crewneck-tshirt');
        const params = {
          ...base,
          gender,
          sizeCode: sz,
          fitPreset: fit,
          ...resolveSizeAndFitMeasurements(sz, fit, gender),
        };
        const solved = solveGarmentTemplate(params);
        assert.equal(solved.pieces.length, 5, 'must contain Front, Back, Left Sleeve, Right Sleeve, Neck Rib');
        assert.equal(solved.printZones.length, 4, 'must define Front, Back, Left/Right Sleeve print zones');

        assert.ok(solved.metrics.armholeCircumferenceCm > 28);
        assert.ok(solved.metrics.sleeveCapArcCm >= solved.metrics.armholeCircumferenceCm * 0.98);
        assert.ok(solved.metrics.sleeveEasePct >= -1 && solved.metrics.sleeveEasePct <= 10);
        assert.ok(solved.metrics.neckRibCutLengthCm < solved.metrics.neckCircumferenceCm);
        assert.ok(solved.metrics.totalFabricAreaSqM > 0.5 && solved.metrics.totalFabricAreaSqM < 3.5);
        assert.ok(solved.metrics.estimatedWeightGrams > 90 && solved.metrics.estimatedWeightGrams < 900);

        for (const piece of solved.pieces) {
          assert.ok(piece.sewContour.length >= 4);
          assert.ok(piece.cutContour.length >= 4);
          assert.ok(piece.areaSqM > 0.01);
          for (const [x, y] of piece.cutContour) {
            assert.ok(Number.isFinite(x) && Number.isFinite(y));
          }
        }

        if (gender === 'male' && sz === 'M' && fit === 'regular') {
          const svg = exportApparelPatternSvg(solved, { locale: 'vi' });
          assert.ok(svg.includes('<svg') && svg.includes('data-zone-id="front"') && !svg.includes('NaN'));

          const dxf = exportApparelPatternDxf(solved);
          assert.ok(dxf.includes('$INSUNITS') && dxf.includes('CUT') && dxf.includes('SEW') && !dxf.includes('NaN'));

          const pdfBytes = exportApparelPatternPdf(solved);
          const pdfText = new TextDecoder().decode(pdfBytes);
          assert.ok(pdfText.startsWith('%PDF-1.4') && pdfText.includes('%%EOF') && !pdfText.includes('NaN'));
        }
      }
    }
  }
});

test('Smooth mode has strictly zero wrinkle displacement while Wrinkled mode sculpts clear 3D cloth folds', () => {
  const baseCfg = {
    intensity: 0.85,
    drapeStyle: 'natural-worn',
    gender: 'male',
    fabricGsm: 200,
    looseness: 0.4,
    bodyHeightM: 0.71,
    chestHalfWidthM: 0.195,
    armpitYM: 0.48,
    shoulderTipYM: 0.67,
  };
  const smoothTorso = evaluateTorsoWrinkle(
    { x: 0.08, y: 0.25, z: 0.1, u: 0.4, v: 0.35, faceSign: 1, collarClearance: 1, armholeClearance: 0.8 },
    { ...baseCfg, mode: 'smooth' },
  );
  assert.equal(smoothTorso.displacementM, 0);
  assert.equal(smoothTorso.droopYM, 0);

  const smoothSleeve = evaluateSleeveWrinkle(
    { x: 0.28, y: 0.52, z: 0.03, t: 0.75, phi: 1.2, sideSign: 1 },
    { ...baseCfg, mode: 'smooth' },
  );
  assert.equal(smoothSleeve.displacementM, 0);
  assert.equal(smoothSleeve.droopYM, 0);

  const base = createDefaultGarmentParams('crewneck-tshirt');
  const smoothParams = { ...base, wrinkleMode: 'smooth', wrinkleIntensity: 0.85 };
  const wrinkledParams = { ...base, wrinkleMode: 'wrinkled', wrinkleIntensity: 0.85 };

  const mat = createApparelMaterialSet(smoothParams);
  const smoothRig = buildParametricTShirtRig(smoothParams, mat, { interactive: false });
  const wrinkledRig = buildParametricTShirtRig(wrinkledParams, mat, { interactive: false });

  assert.equal(smoothRig.zoneMeshes.size, 4);
  assert.equal(wrinkledRig.zoneMeshes.size, 4);
  assert.ok(smoothRig.allMeshes.length >= 12);

  const smoothFront = smoothRig.zoneMeshes.get('front').geometry.getAttribute('position');
  const wrinkledFront = wrinkledRig.zoneMeshes.get('front').geometry.getAttribute('position');
  assert.equal(smoothFront.count, wrinkledFront.count);

  let maxDeltaM = 0;
  for (let i = 0; i < smoothFront.count; i++) {
    const sx = smoothFront.getX(i);
    const sy = smoothFront.getY(i);
    const sz = smoothFront.getZ(i);
    const wx = wrinkledFront.getX(i);
    const wy = wrinkledFront.getY(i);
    const wz = wrinkledFront.getZ(i);
    assert.ok(Number.isFinite(sx) && Number.isFinite(sy) && Number.isFinite(sz));
    assert.ok(Number.isFinite(wx) && Number.isFinite(wy) && Number.isFinite(wz));
    const d = Math.hypot(wx - sx, wy - sy, wz - sz);
    if (d > maxDeltaM) maxDeltaM = d;
  }

  assert.ok(
    maxDeltaM > 0.008 && maxDeltaM < 0.045,
    `Expected strong visible sculptural wrinkle relief (8–45 mm), got ${(maxDeltaM * 1000).toFixed(2)} mm`,
  );

  // Verify XS -> 3XL Oversized scaling on 1 single parametric model
  const xsRig = buildParametricTShirtRig(
    { ...base, sizeCode: 'XS', ...resolveSizeAndFitMeasurements('XS', 'regular', 'male') },
    mat,
    { interactive: true },
  );
  const xxlRig = buildParametricTShirtRig(
    { ...base, sizeCode: '3XL', ...resolveSizeAndFitMeasurements('3XL', 'oversized', 'male') },
    mat,
    { interactive: true },
  );
  const sizeOf = (box) => ({
    x: box.max.x - box.min.x,
    y: box.max.y - box.min.y,
    z: box.max.z - box.min.z,
  });
  const xsSize = sizeOf(xsRig.bounds);
  const xxlSize = sizeOf(xxlRig.bounds);
  assert.ok(xxlSize.x > xsSize.x * 1.25, 'Oversized 3XL must be significantly wider in 3D than XS');
  assert.ok(xxlSize.y > xsSize.y * 1.18, 'Oversized 3XL must be significantly taller in 3D than XS');

  smoothRig.dispose();
  wrinkledRig.dispose();
  xsRig.dispose();
  xxlRig.dispose();
  mat.dispose();
});

test('Male vs Female 3D anatomy: Male chest hangs straight vertical (no female bust), while Female sculpts bust projection, gravity tenting, and tapered waist', () => {
  const base = createDefaultGarmentParams('crewneck-tshirt');
  const mat = createApparelMaterialSet(base);

  // Compare Male vs Female at identical flat measurements to isolate pure 3D anatomical form!
  const maleSameSpec = { ...base, gender: 'male', wrinkleMode: 'smooth' };
  const femaleSameSpec = { ...base, gender: 'female', wrinkleMode: 'smooth' };

  const maleRig = buildParametricTShirtRig(maleSameSpec, mat, { interactive: false });
  const femaleRig = buildParametricTShirtRig(femaleSameSpec, mat, { interactive: false });

  const sampleFrontMaxZAtHeightFrac = (rig, hFrac) => {
    const mesh = rig.zoneMeshes.get('front');
    const pos = mesh.geometry.getAttribute('position');
    const offsetZ = mesh.position.z;
    const offsetY = mesh.position.y;
    const minY = GARMENT_FLOOR_HOVER_M;
    const maxY = rig.bounds.max.y;
    const targetY = minY + (maxY - minY) * hFrac;
    let maxZ = -Infinity;
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i) + offsetY;
      if (Math.abs(y - targetY) <= 0.014) {
        const z = pos.getZ(i) + offsetZ;
        if (z > maxZ) maxZ = z;
      }
    }
    return maxZ;
  };

  const sampleWaistHalfX = (rig) => {
    const mesh = rig.zoneMeshes.get('front');
    const pos = mesh.geometry.getAttribute('position');
    const offsetX = mesh.position.x;
    const offsetY = mesh.position.y;
    const minY = GARMENT_FLOOR_HOVER_M;
    const maxY = rig.bounds.max.y;
    const waistY = minY + (maxY - minY) * 0.34;
    let maxAbsX = 0;
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i) + offsetY;
      if (Math.abs(y - waistY) <= 0.014) {
        maxAbsX = Math.max(maxAbsX, Math.abs(pos.getX(i) + offsetX));
      }
    }
    return maxAbsX;
  };

  // 1. Male front chest (h=0.65) vs lower abdomen/hem (h=0.12) hangs plumb straight vertically (within ~8 mm, zero bust tent!)
  const maleChestZ = sampleFrontMaxZAtHeightFrac(maleRig, 0.64);
  const maleLowerZ = sampleFrontMaxZAtHeightFrac(maleRig, 0.12);
  assert.ok(
    Math.abs(maleChestZ - maleLowerZ) < 0.009,
    `Male front profile must hang straight plumb vertical without bust tenting; chestZ=${maleChestZ.toFixed(4)}, lowerZ=${maleLowerZ.toFixed(4)}`,
  );

  // 2. Female projects significantly further forward at bust (h=0.61) and drapes softly down to front hem
  const femaleBustZ = sampleFrontMaxZAtHeightFrac(femaleRig, 0.61);
  const femaleHemZ = sampleFrontMaxZAtHeightFrac(femaleRig, 0.08);
  assert.ok(
    femaleBustZ > maleChestZ + 0.02,
    `Female bust must project clearly forward vs Male flat chest; femaleBustZ=${femaleBustZ.toFixed(4)}, maleChestZ=${maleChestZ.toFixed(4)}`,
  );
  assert.ok(
    femaleHemZ >= femaleBustZ - 0.008,
    `Female Regular cotton T-shirt should drape softly under gravity from bust; bustZ=${femaleBustZ.toFixed(4)}, hemZ=${femaleHemZ.toFixed(4)}`,
  );

  // 3. Female waist tapers clearly narrower than Male waist at the same chest spec
  const maleWaistX = sampleWaistHalfX(maleRig);
  const femaleWaistX = sampleWaistHalfX(femaleRig);
  assert.ok(
    femaleWaistX < maleWaistX - 0.008,
    `Female waist must taper narrower than Male; femaleWaistX=${femaleWaistX.toFixed(4)}, maleWaistX=${maleWaistX.toFixed(4)}`,
  );

  maleRig.dispose();
  femaleRig.dispose();
  mat.dispose();
});

test('ApparelSubjectController mounts pure procedural rig, updates params live, and persists preferences safely', () => {
  assert.ok(APPAREL_TEMPLATES.some((t) => t.id === 'studio-tshirt'), 'TEE-02 studio-tshirt must be registered');
  assert.ok(APPAREL_TEMPLATES.some((t) => t.id === 'crewneck-tshirt'), 'TEE-01 crewneck-tshirt must remain intact');

  const initial = createDefaultGarmentParams('studio-tshirt');
  const controller = createApparelSubject(initial, { zones: {} });
  assert.equal(controller.id, 'apparel:studio-tshirt');
  const b1 = controller.getBounds();
  assert.ok(!b1.isEmpty());

  const updated = controller.syncParams({
    ...initial,
    gender: 'male',
    wrinkleMode: 'smooth',
    chestWidthCm: 54,
    bodyLengthCm: 72,
  });
  assert.equal(updated.params.gender, 'male');
  assert.equal(updated.params.wrinkleMode, 'smooth');
  assert.equal(updated.params.chestWidthCm, 54);

  const store = new Map();
  const storage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
  assert.equal(saveApparelPreferences(updated.params, storage), true);
  const restored = loadApparelPreferences(storage);
  assert.equal(restored.templateId, 'studio-tshirt');
  assert.equal(restored.gender, 'male');
  assert.equal(restored.wrinkleMode, 'smooth');
  assert.equal(restored.chestWidthCm, 54);
  assert.equal(restored.bodyLengthCm, 72);

  controller.dispose();
});

test('Draco-compressed TEE-02 studio-tshirt.glb (<300 KB) decodes 6 clean stitch-free cloth panels, smooth Male chest curve, distortion-free UVs & 4 locked morph states', async () => {
  const glbPath = path.join(ROOT, 'public/models/apparel/studio-tshirt.glb');
  const manifestPath = path.join(ROOT, 'public/models/apparel/studio-tshirt.manifest.json');
  assert.ok(fs.existsSync(glbPath), 'studio-tshirt.glb must exist');
  assert.ok(fs.existsSync(manifestPath), 'studio-tshirt.manifest.json must exist');

  const glbBytes = fs.readFileSync(glbPath);
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));

  assert.equal(hash(glbBytes), manifest.sha256, 'GLB SHA-256 must match manifest');
  assert.ok(glbBytes.length < 300 * 1024, `Expected <300 KB Draco GLB, got ${(glbBytes.length / 1024).toFixed(1)} KB`);
  assert.ok(manifest.compressionPct > 99, `Expected >99% compression vs 26.9 MB FBX, got ${manifest.compressionPct}%`);

  const { document: gltfDoc } = parseGlb(glbBytes);
  const decoded = await decodeDracoPrimitives(glbBytes);
  assert.equal(decoded.length, 6, 'Expected 6 pure outer cloth panels (zero stitch mesh)');

  const rawParts = decoded.map((d) => {
    const node = gltfDoc.nodes.find((n) => n.mesh === d.mi);
    return {
      name: node.name,
      role: node.extras.role,
      zoneId: node.extras.zoneId,
      femaleWrinkled: d.attributes.POSITION,
      femaleSmooth: d.attributes._FEMALE_SMOOTH,
      maleSmooth: d.attributes._MALE_SMOOTH,
      maleWrinkled: d.attributes._MALE_WRINKLED,
      uvs: d.attributes.TEXCOORD_0,
      indices: d.indices,
    };
  });
  assert.equal(rawParts.some((p) => p.role === 'stitch'), false, 'TEE-02 must not contain stitch geometry');

  const asset = buildStudioAssetFromRawParts(rawParts);
  const baseParams = createDefaultGarmentParams('studio-tshirt');
  assert.equal(baseParams.gender, 'male', 'TEE-02 defaults to Male form');
  assert.equal(baseParams.baseColor.toLowerCase(), '#1d1e22', 'TEE-02 defaults to #1D1E22 color');
  assert.equal(baseParams.showStitching, false, 'TEE-02 defaults showStitching to false');
  const studioTpl = APPAREL_TEMPLATES.find((t) => t.id === 'studio-tshirt');
  const thumbParams = resolveApparelThumbnailParams(studioTpl);
  assert.equal(thumbParams.gender, 'male', 'TEE-02 thumbnail renders Male form');
  assert.equal(thumbParams.baseColor.toLowerCase(), '#1d1e22', 'TEE-02 thumbnail renders #1D1E22 color');
  const mat = createApparelMaterialSet(baseParams);
  const rig = buildStudioTShirtRig(asset, baseParams, mat);
  assert.equal(rig.zoneMeshes.size, 4);

  // 1. Verify Female Smooth vs Female Wrinkled produces strong authentic CLO3D wrinkle relief (>12 mm)
  const fMeasurements = resolveSizeAndFitMeasurements('M', 'regular', 'female');
  rig.applyParams({ ...baseParams, gender: 'female', wrinkleMode: 'smooth', ...fMeasurements });
  const frontPosAttr = rig.zoneMeshes.get('front').geometry.getAttribute('position');
  const fSmoothCopy = new Float32Array(frontPosAttr.array);

  rig.applyParams({ ...baseParams, gender: 'female', wrinkleMode: 'wrinkled', wrinkleIntensity: 0.85, ...fMeasurements });
  const fWrinkledCopy = new Float32Array(frontPosAttr.array);

  let maxWrinkleDelta = 0;
  for (let i = 0; i < fSmoothCopy.length; i += 3) {
    const d = Math.hypot(
      fWrinkledCopy[i] - fSmoothCopy[i],
      fWrinkledCopy[i + 1] - fSmoothCopy[i + 1],
      fWrinkledCopy[i + 2] - fSmoothCopy[i + 2],
    );
    if (d > maxWrinkleDelta) maxWrinkleDelta = d;
  }
  assert.ok(maxWrinkleDelta > 0.012, `Expected >12 mm true CLO3D fold delta, got ${(maxWrinkleDelta * 1000).toFixed(1)} mm`);

  // 2. Verify Male Smooth & Male Wrinkled have broader shoulders, straight plumb lower front,
  //    AND smooth C2 upper-chest curve (zero female breast bulge at h=0.74..0.79!)
  const fBounds = rig.getBounds();
  const mMeasurements = resolveSizeAndFitMeasurements('M', 'regular', 'male');
  rig.applyParams({ ...baseParams, gender: 'male', wrinkleMode: 'smooth', ...mMeasurements });
  const mBounds = rig.getBounds();

  assert.ok(
    mBounds.max.x - mBounds.min.x > fBounds.max.x - fBounds.min.x + 0.03,
    'Male M must have broader shoulder/sleeve span than Female M',
  );

  const frontPart = rawParts.find((p) => p.name === 'front');
  const sampleMaxZ = (arr, hTarget) => {
    let minY = Infinity;
    let maxY = -Infinity;
    for (let i = 0; i < arr.length; i += 3) {
      if (arr[i + 1] < minY) minY = arr[i + 1];
      if (arr[i + 1] > maxY) maxY = arr[i + 1];
    }
    const y0 = minY + hTarget * (maxY - minY);
    let maxZ = -Infinity;
    for (let i = 0; i < arr.length; i += 3) {
      if (Math.abs(arr[i + 1] - y0) < 0.014 && arr[i + 2] > maxZ) {
        maxZ = arr[i + 2];
      }
    }
    return maxZ;
  };

  for (const [label, arr] of [
    ['maleSmooth', frontPart.maleSmooth],
    ['maleWrinkled', frontPart.maleWrinkled],
  ]) {
    const zHem = sampleMaxZ(arr, 0.05);
    const zMid = sampleMaxZ(arr, 0.53);
    const zUpper74 = sampleMaxZ(arr, 0.74);
    const zUpper79 = sampleMaxZ(arr, 0.79);
    assert.ok(
      Math.abs(zMid - zHem) < 0.008,
      `${label}: lower front must hang straight vertical; hem=${zHem.toFixed(4)}, mid=${zMid.toFixed(4)}`,
    );
    assert.ok(
      zUpper74 < zMid - 0.006 && zUpper79 < zUpper74 - 0.004,
      `${label}: upper chest must curve smoothly back toward collar with zero female bust peak; mid=${zMid.toFixed(4)}, h74=${zUpper74.toFixed(4)}, h79=${zUpper79.toFixed(4)}`,
    );
  }

  // 3. Verify UV-preserving Floater Mean Value smoothing eliminated tangential UV sliding (>99.5% clean tris!)
  const uv = frontPart.uvs;
  const idx = frontPart.indices;
  const fsArr = frontPart.femaleSmooth;
  let badUvTris = 0;
  let maxAniso = 0;
  const triTotal = idx.length / 3;
  for (let f = 0; f < idx.length; f += 3) {
    const a = idx[f];
    const b = idx[f + 1];
    const c = idx[f + 2];
    const d1 = Math.hypot(fsArr[b * 3] - fsArr[a * 3], fsArr[b * 3 + 1] - fsArr[a * 3 + 1], fsArr[b * 3 + 2] - fsArr[a * 3 + 2]);
    const d2 = Math.hypot(fsArr[c * 3] - fsArr[a * 3], fsArr[c * 3 + 1] - fsArr[a * 3 + 1], fsArr[c * 3 + 2] - fsArr[a * 3 + 2]);
    const d3 = Math.hypot(fsArr[c * 3] - fsArr[b * 3], fsArr[c * 3 + 1] - fsArr[b * 3 + 1], fsArr[c * 3 + 2] - fsArr[b * 3 + 2]);
    const u1 = Math.hypot(uv[b * 2] - uv[a * 2], uv[b * 2 + 1] - uv[a * 2 + 1]);
    const u2 = Math.hypot(uv[c * 2] - uv[a * 2], uv[c * 2 + 1] - uv[a * 2 + 1]);
    const u3 = Math.hypot(uv[c * 2] - uv[b * 2], uv[c * 2 + 1] - uv[b * 2 + 1]);
    if (u1 < 1e-6 || u2 < 1e-6 || u3 < 1e-6) continue;
    const r1 = d1 / u1;
    const r2 = d2 / u2;
    const r3 = d3 / u3;
    const aniso = Math.max(r1, r2, r3) / Math.max(1e-8, Math.min(r1, r2, r3));
    if (aniso > maxAniso) maxAniso = aniso;
    if (aniso > 2.5) badUvTris++;
  }
  assert.ok(
    badUvTris < triTotal * 0.005 && maxAniso < 5.0,
    `Expected >99.5% distortion-free UVs on front femaleSmooth (maxAniso<5), got ${badUvTris}/${triTotal} bad tris, maxAniso=${maxAniso.toFixed(2)}`,
  );

  // 4. Verify solid cloth wall thickness & 4-ring rounded bevel rims exist on ALL 6 cloth panels (no paper-thin edges!)
  const rimMeshes = rig.root.children.filter((obj) => obj.name.endsWith('-rim'));
  assert.equal(rimMeshes.length, 6, 'All 6 cloth panels must have solid rounded bevel rim meshes');
  const collarOuter = rig.root.getObjectByName('studio-front-collar');
  const collarInner = rig.root.getObjectByName('studio-front-collar-interior');
  assert.ok(collarOuter && collarInner);
  const coPos = collarOuter.geometry.getAttribute('position');
  const ciPos = collarInner.geometry.getAttribute('position');
  let maxCollarWallM = 0;
  for (let i = 0; i < coPos.count; i++) {
    const t = Math.hypot(
      coPos.getX(i) - ciPos.getX(i),
      coPos.getY(i) - ciPos.getY(i),
      coPos.getZ(i) - ciPos.getZ(i),
    );
    if (t > maxCollarWallM) maxCollarWallM = t;
  }
  assert.ok(
    maxCollarWallM >= 0.0034 && maxCollarWallM <= 0.0055,
    `Expected plush 3.4–5.5 mm ribbed collar wall thickness, got ${(maxCollarWallM * 1000).toFixed(2)} mm`,
  );

  // 4B. Verify 100% unbroken 360° closed collar & hem rim loops (ZERO missing notches at shoulders or side seams!)
  //     AND watertight 0.000 mm collar-to-bodice contact (outer & inner) across ALL 4 states!
  const countLoopNotches = (roleFilter) => {
    const deg = new Map();
    for (const part of asset.parts.filter((p) => p.role === roleFilter)) {
      const m = rig.root.getObjectByName(`studio-${part.name}`);
      const pos = m.geometry.getAttribute('position');
      const key = (vi) =>
        `${Math.round(pos.getX(vi) * 2000)},${Math.round(pos.getY(vi) * 2000)},${Math.round(pos.getZ(vi) * 2000)}`;
      for (const e of part.openRimEdges) {
        const ka = key(e.a);
        const kb = key(e.b);
        deg.set(ka, (deg.get(ka) ?? 0) + 1);
        deg.set(kb, (deg.get(kb) ?? 0) + 1);
      }
    }
    return [...deg.values()].filter((d) => d !== 2).length;
  };
  assert.equal(countLoopNotches('collar'), 0, 'Collar 360° rounded rim loop must have 0 missing shoulder notches');
  assert.equal(countLoopNotches('bodice'), 0, 'Bottom hem 360° rounded rim loop must have 0 missing side-seam notches');
  assert.ok(asset.collarSeamBindings.length >= 90, 'All collar-to-bodice bottom seam vertices must be bound');

  for (const gender of ['female', 'male']) {
    for (const wrinkleMode of ['smooth', 'wrinkled']) {
      rig.applyParams({ ...baseParams, gender, wrinkleMode });
      let maxOuterGap = 0;
      let maxInnerGap = 0;
      for (const b of asset.collarSeamBindings) {
        const co = rig.root.getObjectByName(`studio-${asset.parts[b.colPartIdx].name}`).geometry.getAttribute('position');
        const bo = rig.root.getObjectByName(`studio-${asset.parts[b.bodPartIdx].name}`).geometry.getAttribute('position');
        const ci = rig.root.getObjectByName(`studio-${asset.parts[b.colPartIdx].name}-interior`).geometry.getAttribute('position');
        const bi = rig.root.getObjectByName(`studio-${asset.parts[b.bodPartIdx].name}-interior`).geometry.getAttribute('position');
        const dO = Math.hypot(
          co.getX(b.colVertIdx) - (bo.getX(b.bodA) + (bo.getX(b.bodB) - bo.getX(b.bodA)) * b.t),
          co.getY(b.colVertIdx) - (bo.getY(b.bodA) + (bo.getY(b.bodB) - bo.getY(b.bodA)) * b.t),
          co.getZ(b.colVertIdx) - (bo.getZ(b.bodA) + (bo.getZ(b.bodB) - bo.getZ(b.bodA)) * b.t),
        );
        const dI = Math.hypot(
          ci.getX(b.colVertIdx) - (bi.getX(b.bodA) + (bi.getX(b.bodB) - bi.getX(b.bodA)) * b.t),
          ci.getY(b.colVertIdx) - (bi.getY(b.bodA) + (bi.getY(b.bodB) - bi.getY(b.bodA)) * b.t),
          ci.getZ(b.colVertIdx) - (bi.getZ(b.bodA) + (bi.getZ(b.bodB) - bi.getZ(b.bodA)) * b.t),
        );
        if (dO > maxOuterGap) maxOuterGap = dO;
        if (dI > maxInnerGap) maxInnerGap = dI;
      }
      assert.ok(
        maxOuterGap < 0.00005 && maxInnerGap < 0.00005,
        `${gender}/${wrinkleMode}: collar-bodice seam must be watertight (<0.05 mm), got outer=${(maxOuterGap * 1000).toFixed(4)} mm, inner=${(maxInnerGap * 1000).toFixed(4)} mm`,
      );
    }
  }

  // 4C. Verify 360° radial collar rib UVs (seamless across shoulders, perpendicular outward from neck center!)
  //     AND ZERO flipped/inverted triangles across all 6 panels in femaleWrinkled, femaleSmooth & maleWrinkled!
  const fcPart = rawParts.find((p) => p.name === 'front-collar');
  const bcPart = rawParts.find((p) => p.name === 'back-collar');
  let fcUMin = Infinity, fcUMax = -Infinity, bcUMin = Infinity, bcUMax = -Infinity;
  for (let i = 0; i < fcPart.uvs.length; i += 2) {
    fcUMin = Math.min(fcUMin, fcPart.uvs[i]);
    fcUMax = Math.max(fcUMax, fcPart.uvs[i]);
  }
  for (let i = 0; i < bcPart.uvs.length; i += 2) {
    bcUMin = Math.min(bcUMin, bcPart.uvs[i]);
    bcUMax = Math.max(bcUMax, bcPart.uvs[i]);
  }
  const combinedUSpan = fcUMax - bcUMin;
  assert.ok(
    Math.abs(combinedUSpan - 0.75) < 0.03 && Math.abs(fcUMin - bcUMax) < 0.02,
    `Expected seamless 360° radial collar UV span ~0.75 (9 exact rib tiles), got front=${fcUMin.toFixed(3)}..${fcUMax.toFixed(3)}, back=${bcUMin.toFixed(3)}..${bcUMax.toFixed(3)}`,
  );

  for (const stKey of ['femaleWrinkled', 'femaleSmooth', 'maleSmooth', 'maleWrinkled']) {
    let totalFlips = 0;
    for (const p of rawParts) {
      const pos = p[stKey];
      const idx = p.indices;
      const norms = new Float32Array(pos.length);
      for (let f = 0; f < idx.length; f += 3) {
        const a = idx[f] * 3, b = idx[f + 1] * 3, c = idx[f + 2] * 3;
        const abx = pos[b] - pos[a], aby = pos[b + 1] - pos[a + 1], abz = pos[b + 2] - pos[a + 2];
        const acx = pos[c] - pos[a], acy = pos[c + 1] - pos[a + 1], acz = pos[c + 2] - pos[a + 2];
        const nx = aby * acz - abz * acy, ny = abz * acx - abx * acz, nz = abx * acy - aby * acx;
        norms[a] += nx; norms[a + 1] += ny; norms[a + 2] += nz;
        norms[b] += nx; norms[b + 1] += ny; norms[b + 2] += nz;
        norms[c] += nx; norms[c + 1] += ny; norms[c + 2] += nz;
      }
      for (let f = 0; f < idx.length; f += 3) {
        const a = idx[f] * 3, b = idx[f + 1] * 3, c = idx[f + 2] * 3;
        const abx = pos[b] - pos[a], aby = pos[b + 1] - pos[a + 1], abz = pos[b + 2] - pos[a + 2];
        const acx = pos[c] - pos[a], acy = pos[c + 1] - pos[a + 1], acz = pos[c + 2] - pos[a + 2];
        const nx = aby * acz - abz * acy, ny = abz * acx - abx * acz, nz = abx * acy - aby * acx;
        const fl = Math.hypot(nx, ny, nz);
        const vnx = norms[a] + norms[b] + norms[c], vny = norms[a + 1] + norms[b + 1] + norms[c + 1], vnz = norms[a + 2] + norms[b + 2] + norms[c + 2];
        const vl = Math.hypot(vnx, vny, vnz) || 1;
        if (fl > 1e-10 && (nx * vnx + ny * vny + nz * vnz) / (fl * vl) < 0) totalFlips++;
      }
    }
    assert.equal(totalFlips, 0, `Expected 0 flipped triangles across all 6 panels in ${stKey}, got ${totalFlips}`);
  }

  // 5. Verify woven neck label conforms flush (<1.2 mm) to live `studio-back-interior` across all 4 states (NEVER floating!)
  const labelMesh = rig.root.getObjectByName('studio-neck-label');
  const backInnerMesh = rig.root.getObjectByName('studio-back-interior');
  assert.ok(labelMesh && backInnerMesh);
  for (const gender of ['female', 'male']) {
    for (const wrinkleMode of ['smooth', 'wrinkled']) {
      rig.applyParams({ ...baseParams, gender, wrinkleMode, showNeckLabel: true });
      const lPos = labelMesh.geometry.getAttribute('position');
      const bPos = backInnerMesh.geometry.getAttribute('position');
      const bIdx = backInnerMesh.geometry.getIndex();
      let maxLabelGapM = 0;
      for (let i = 0; i < lPos.count; i++) {
        const lx = lPos.getX(i);
        const ly = lPos.getY(i);
        const lz = lPos.getZ(i);
        // Find exact 2D (x, y) interpolated back-inner Z at (lx, ly)
        let refZ = null;
        for (let f = 0; f < bIdx.count; f += 3) {
          const ia = bIdx.getX(f);
          const ib = bIdx.getX(f + 1);
          const ic = bIdx.getX(f + 2);
          const ax = bPos.getX(ia);
          const ay = bPos.getY(ia);
          const bx = bPos.getX(ib);
          const by = bPos.getY(ib);
          const cx = bPos.getX(ic);
          const cy = bPos.getY(ic);
          const det = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy);
          if (Math.abs(det) < 1e-10) continue;
          const u = ((by - cy) * (lx - cx) + (cx - bx) * (ly - cy)) / det;
          const v = ((cy - ay) * (lx - cx) + (ax - cx) * (ly - cy)) / det;
          const ww = 1 - u - v;
          if (u >= -0.02 && v >= -0.02 && ww >= -0.02) {
            refZ = bPos.getZ(ia) * u + bPos.getZ(ib) * v + bPos.getZ(ic) * ww;
            break;
          }
        }
        if (refZ !== null) {
          const gap = Math.abs(lz - refZ);
          if (gap > maxLabelGapM) maxLabelGapM = gap;
        }
      }
      assert.ok(
        maxLabelGapM > 0.0002 && maxLabelGapM < 0.0014,
        `${gender}/${wrinkleMode}: neck label must sit flush (0.2–1.4 mm) against inner back cloth, got ${(maxLabelGapM * 1000).toFixed(2)} mm`,
      );
    }
  }

  // 6. Verify all 5 anatomical rigging sliders on TEE-02 across BOTH male and female:
  //    (a) bodyLengthCm: stretches ONLY lower torso below armpits (0 mm upper-yoke/collar/sleeve distortion!)
  //    (b) sleeveLengthCm: strictly ONE-WAY outward-downward telescoping (ZERO shoulder horns, 0 mm armpit shift!)
  //    (c) armholeDepthCm: visibly drops/raises underarm pit while keeping shoulder top fixed
  //    (d) frontNeckDropCm: scoops front neckline & collar together (watertight <0.05 mm seam!)
  //    (e) collarRibWidthCm: cleanly scales rib collar band height around locked bodice seam (<0.05 mm gap!)
  const lsIdx = asset.parts.findIndex((p) => p.name === 'left-sleeve');
  const measureRig = (params) => {
    rig.applyParams(params);
    const getMesh = (n) => rig.root.getObjectByName(`studio-${n}`);
    const getYRange = (n) => {
      const m = getMesh(n);
      const p = m.geometry.getAttribute('position');
      const dy = m.position.y;
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), y = p.getY(i) + dy;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
      return { minX, maxX, minY, maxY };
    };
    const frontR = getYRange('front');
    const lsR = getYRange('left-sleeve');
    const bcR = getYRange('back-collar');

    let armpitY = Infinity, shoulderCapY = -Infinity, maxArmholeGap = 0;
    for (const grp of asset.seamTwinGroups) {
      const hasLS = grp.members.some((m) => m.partIdx === lsIdx);
      const hasBod = grp.members.some((m) => asset.parts[m.partIdx].role === 'bodice');
      if (!hasLS || !hasBod) continue;
      const m0 = grp.members[0];
      const o0 = getMesh(asset.parts[m0.partIdx].name);
      const p0 = o0.geometry.getAttribute('position');
      const y0 = p0.getY(m0.vertIdx) + o0.position.y;
      if (y0 < armpitY) armpitY = y0;
      if (y0 > shoulderCapY) shoulderCapY = y0;
      for (let k = 1; k < grp.members.length; k++) {
        const mk = grp.members[k];
        const pk = getMesh(asset.parts[mk.partIdx].name).geometry.getAttribute('position');
        const d = Math.hypot(
          p0.getX(m0.vertIdx) - pk.getX(mk.vertIdx),
          p0.getY(m0.vertIdx) - pk.getY(mk.vertIdx),
          p0.getZ(m0.vertIdx) - pk.getZ(mk.vertIdx),
        );
        if (d > maxArmholeGap) maxArmholeGap = d;
      }
    }

    const fcMesh = getMesh('front-collar');
    const fcPos = fcMesh.geometry.getAttribute('position');
    const fcDy = fcMesh.position.y;
    let fcMinY = Infinity, fcMaxY = -Infinity;
    for (let i = 0; i < fcPos.count; i++) {
      if (Math.abs(fcPos.getX(i)) < 0.015) {
        const y = fcPos.getY(i) + fcDy;
        if (y < fcMinY) fcMinY = y;
        if (y > fcMaxY) fcMaxY = y;
      }
    }

    let maxCollarGap = 0;
    for (const b of asset.collarSeamBindings) {
      const co = getMesh(asset.parts[b.colPartIdx].name).geometry.getAttribute('position');
      const bo = getMesh(asset.parts[b.bodPartIdx].name).geometry.getAttribute('position');
      const d = Math.hypot(
        co.getX(b.colVertIdx) - (bo.getX(b.bodA) + (bo.getX(b.bodB) - bo.getX(b.bodA)) * b.t),
        co.getY(b.colVertIdx) - (bo.getY(b.bodA) + (bo.getY(b.bodB) - bo.getY(b.bodA)) * b.t),
        co.getZ(b.colVertIdx) - (bo.getZ(b.bodA) + (bo.getZ(b.bodB) - bo.getZ(b.bodA)) * b.t),
      );
      if (d > maxCollarGap) maxCollarGap = d;
    }

    return {
      totH: bcR.maxY - frontR.minY,
      upperYokeH: bcR.maxY - armpitY,
      armholeDepth: shoulderCapY - armpitY,
      lsMaxX: lsR.maxX,
      lsMinY: lsR.minY,
      sleeveCapRelTop: lsR.maxY - bcR.maxY,
      frontNeckDrop: bcR.maxY - fcMaxY,
      collarBandH: fcMaxY - fcMinY,
      maxCollarGap,
      maxArmholeGap,
    };
  };

  for (const gender of ['male', 'female']) {
    const gRef = resolveSizeAndFitMeasurements('M', 'regular', gender);
    const gBase = { ...baseParams, gender, wrinkleMode: 'smooth', ...gRef };
    const m0 = measureRig(gBase);

    // (a) bodyLengthCm: only lower torso below armpits scales; upper yoke & collar stay locked (<1 mm)
    const mLong = measureRig({ ...gBase, bodyLengthCm: gRef.bodyLengthCm + 12 });
    const mShort = measureRig({ ...gBase, bodyLengthCm: gRef.bodyLengthCm - 10 });
    assert.ok(
      mLong.totH - m0.totH > 0.11 && m0.totH - mShort.totH > 0.09,
      `${gender}: bodyLengthCm must change total height accurately`,
    );
    assert.ok(
      Math.abs(mLong.upperYokeH - m0.upperYokeH) < 0.001 &&
        Math.abs(mShort.upperYokeH - m0.upperYokeH) < 0.001 &&
        Math.abs(mLong.collarBandH - m0.collarBandH) < 0.001,
      `${gender}: bodyLengthCm must NOT distort upper yoke/collar (<1 mm drift), got +${((mLong.upperYokeH - m0.upperYokeH) * 1000).toFixed(2)} mm`,
    );

    // (b) sleeveLengthCm: strictly ONE-WAY outward-downward telescoping -> ZERO shoulder horns!
    const mSlLong = measureRig({ ...gBase, sleeveLengthCm: gRef.sleeveLengthCm + 12 });
    const mSlShort = measureRig({ ...gBase, sleeveLengthCm: gRef.sleeveLengthCm - 7 });
    assert.ok(
      mSlLong.lsMaxX > m0.lsMaxX + 0.065 && mSlLong.lsMinY < m0.lsMinY - 0.085,
      `${gender}: sleeveLengthCm +12 must extend cuff outward-downward`,
    );
    assert.ok(
      mSlShort.lsMaxX < m0.lsMaxX - 0.05 && mSlShort.lsMinY > m0.lsMinY + 0.05,
      `${gender}: sleeveLengthCm -7 must retract cuff cleanly`,
    );
    assert.ok(
      Math.abs(mSlLong.sleeveCapRelTop - m0.sleeveCapRelTop) < 0.001 &&
        Math.abs(mSlShort.sleeveCapRelTop - m0.sleeveCapRelTop) < 0.001 &&
        Math.abs(mSlLong.upperYokeH - m0.upperYokeH) < 0.001 &&
        mSlLong.maxArmholeGap < 0.00005,
      `${gender}: sleeveLengthCm must produce ZERO shoulder horns & 0 mm armpit shift`,
    );

    // (c) armholeDepthCm: drops/raises underarm pit while keeping shoulder cap fixed
    const mArmDeep = measureRig({ ...gBase, armholeDepthCm: gRef.armholeDepthCm + 4 });
    const mArmHigh = measureRig({ ...gBase, armholeDepthCm: gRef.armholeDepthCm - 3 });
    assert.ok(
      mArmDeep.armholeDepth - m0.armholeDepth > 0.035 &&
        m0.armholeDepth - mArmHigh.armholeDepth > 0.025 &&
        Math.abs(mArmDeep.sleeveCapRelTop - m0.sleeveCapRelTop) < 0.001 &&
        mArmDeep.maxArmholeGap < 0.00005,
      `${gender}: armholeDepthCm must change underarm depth cleanly while locking shoulder top`,
    );

    // (d) frontNeckDropCm: scoops front neckline & collar together with watertight seam
    const mNeckDeep = measureRig({ ...gBase, frontNeckDropCm: gRef.frontNeckDropCm + 4 });
    const mNeckHigh = measureRig({ ...gBase, frontNeckDropCm: gRef.frontNeckDropCm - 2 });
    assert.ok(
      mNeckDeep.frontNeckDrop - m0.frontNeckDrop > 0.035 &&
        m0.frontNeckDrop - mNeckHigh.frontNeckDrop > 0.015 &&
        Math.abs(mNeckDeep.collarBandH - m0.collarBandH) < 0.002 &&
        mNeckDeep.maxCollarGap < 0.00005,
      `${gender}: frontNeckDropCm must scoop front collar cleanly with 0 mm bodice seam gap`,
    );

    // (e) collarRibWidthCm: cleanly scales collar band height with watertight bodice seam
    const mRibThin = measureRig({ ...gBase, collarRibWidthCm: 1.2 });
    const mRibThick = measureRig({ ...gBase, collarRibWidthCm: 3.6 });
    assert.ok(
      mRibThin.collarBandH < m0.collarBandH - 0.006 &&
        mRibThick.collarBandH > m0.collarBandH + 0.009 &&
        mRibThick.collarBandH / mRibThin.collarBandH > 2.0 &&
        mRibThin.maxCollarGap < 0.00005 &&
        mRibThick.maxCollarGap < 0.00005,
      `${gender}: collarRibWidthCm must scale rib height >2x cleanly (got ${(mRibThin.collarBandH * 100).toFixed(2)}..${(mRibThick.collarBandH * 100).toFixed(2)} cm)`,
    );
  }

  rig.dispose();
  mat.dispose();
});

test('Full-panel garment dieline extractor produces exact 1:1 mesh UV contours, bleed framing, and adaptive dark/light SVG guides for Front, Back, Left & Right Sleeves', async () => {
  const glbBytes = fs.readFileSync(path.join(ROOT, 'public/models/apparel/studio-tshirt.glb'));
  const { document: gltfDoc } = parseGlb(glbBytes);
  const decoded = await decodeDracoPrimitives(glbBytes);
  const rawParts = decoded.map((d) => {
    const node = gltfDoc.nodes.find((n) => n.mesh === d.mi);
    return {
      name: node.name,
      role: node.extras.role,
      zoneId: node.extras.zoneId,
      femaleWrinkled: d.attributes.POSITION,
      femaleSmooth: d.attributes._FEMALE_SMOOTH,
      maleSmooth: d.attributes._MALE_SMOOTH,
      maleWrinkled: d.attributes._MALE_WRINKLED,
      uvs: d.attributes.TEXCOORD_0,
      indices: d.indices,
    };
  });

  const asset = buildStudioAssetFromRawParts(rawParts);
  const params = createDefaultGarmentParams('studio-tshirt');
  const mat = createApparelMaterialSet(params);
  const rig = buildStudioTShirtRig(asset, params, mat);

  const zones = ['front', 'back', 'left-sleeve', 'right-sleeve'];
  const specs = {};

  for (const zoneId of zones) {
    const mesh = rig.zoneMeshes.get(zoneId);
    assert.ok(mesh, `studio-tshirt must expose ${zoneId} mesh`);
    const extracted = extractPanelUvGeometryFromMesh(mesh, zoneId, params);
    assert.ok(extracted.uvContour.length >= 16, `${zoneId} must trace exact curved UV contour`);
    assert.ok(extracted.widthCm > 30 && extracted.widthCm < 80, `${zoneId} widthCm=${extracted.widthCm}`);
    assert.ok(extracted.heightCm > 12 && extracted.heightCm < 95, `${zoneId} heightCm=${extracted.heightCm}`);

    const darkSpec = buildApparelPanelDielineSpec({
      zoneId,
      params: { ...params, baseColor: '#1d1e22' },
      extracted,
      locale: 'vi',
    });
    const lightSpec = buildApparelPanelDielineSpec({
      zoneId,
      params: { ...params, baseColor: '#f4f4f2' },
      extracted,
      locale: 'en',
    });

    for (const sp of [darkSpec, lightSpec]) {
      assert.ok(sp.frameWidthMm > sp.innerWidthCm * 10, `${zoneId} frame must include bleed padding`);
      assert.ok(sp.frameHeightMm > sp.innerHeightCm * 10, `${zoneId} frame height must include bleed padding`);
      assert.ok(sp.padFracX > 0.02 && sp.padFracX < 0.25);
      assert.ok(sp.padFracY > 0.02 && sp.padFracY < 0.25);
      assert.ok(sp.guideSvg.includes('<svg') && !sp.guideSvg.includes('NaN'));
      assert.ok(sp.guideSrc.startsWith('data:image/svg+xml;charset=utf-8,'));
      // Verify exact 1:1 inverse bleed registration math used by artwork-composer.ts
      const padU = sp.padFracX / (1 - 2 * sp.padFracX);
      const ax = 100;
      const aw = 900;
      const dx = ax - padU * aw;
      const dw = aw * (1 + 2 * padU);
      assert.ok(Math.abs(dx + sp.padFracX * dw - ax) < 1e-6, 'left inner UV edge must register exactly at ax');
      assert.ok(Math.abs(dx + (1 - sp.padFracX) * dw - (ax + aw)) < 1e-6, 'right inner UV edge must register exactly at ax + aw');
    }

    assert.ok(darkSpec.guideSvg.includes('#60a5fa') && darkSpec.guideSvg.includes('#4ade80'));
    assert.ok(lightSpec.guideSvg.includes('#1e3a8a') && lightSpec.guideSvg.includes('#16a34a'));
    specs[zoneId] = extracted;
  }

  // Front neckline must drop noticeably deeper than Back neckline in UV space!
  const centerTopV = (contour) => {
    let bestV = 1;
    for (let i = 0; i < contour.length; i++) {
      const a = contour[i];
      const b = contour[(i + 1) % contour.length];
      if ((a[0] <= 0.5 && b[0] >= 0.5) || (b[0] <= 0.5 && a[0] >= 0.5)) {
        const span = b[0] - a[0];
        const t = Math.abs(span) > 1e-8 ? (0.5 - a[0]) / span : 0;
        const v = a[1] + (b[1] - a[1]) * t;
        if (v < 0.5 && v < bestV) bestV = v;
      }
    }
    return bestV;
  };
  assert.ok(
    centerTopV(specs.front.uvContour) > centerTopV(specs.back.uvContour) + 0.02,
    `Front panel dieline neckline must dip deeper than back neckline (front=${centerTopV(specs.front.uvContour).toFixed(4)}, back=${centerTopV(specs.back.uvContour).toFixed(4)})`,
  );

  // Verify independent IndexedDB scopes per garment template & panel
  assert.equal(apparelTemplateScopePrefix('studio-tshirt'), 'apparel:studio-tshirt:');
  assert.equal(apparelZoneArtworkScope('studio-tshirt', 'front'), 'apparel:studio-tshirt:front');
  assert.equal(apparelZoneArtworkScope('studio-tshirt', 'left-sleeve'), 'apparel:studio-tshirt:left-sleeve');

  // Verify ApparelSubjectController exposes live getPanelDieline() cleanly on TEE-01 procedural rig too
  const controller = createApparelSubject(createDefaultGarmentParams('crewneck-tshirt'), { zones: {} });
  for (const zoneId of zones) {
    const dl = controller.getPanelDieline(zoneId, { locale: 'vi' });
    assert.ok(dl.frameWidthMm > 100 && dl.frameHeightMm > 100 && !dl.guideSvg.includes('NaN'));
  }
  controller.dispose();

  rig.dispose();
  mat.dispose();
});

test('TEE-02 sleeve cuffs eliminate inward raw-edge curl, weld underarm seam watertightly, and mount 2-ply folded interior hem flaps with coverstitch', async () => {
  const glbBytes = fs.readFileSync(path.join(ROOT, 'public/models/apparel/studio-tshirt.glb'));
  const { document: gltfDoc } = parseGlb(glbBytes);
  const decoded = await decodeDracoPrimitives(glbBytes);
  const rawParts = decoded.map((d) => {
    const node = gltfDoc.nodes.find((n) => n.mesh === d.mi);
    return {
      name: node.name,
      role: node.extras.role,
      zoneId: node.extras.zoneId,
      femaleWrinkled: d.attributes.POSITION,
      femaleSmooth: d.attributes._FEMALE_SMOOTH,
      maleSmooth: d.attributes._MALE_SMOOTH,
      maleWrinkled: d.attributes._MALE_WRINKLED,
      uvs: d.attributes.TEXCOORD_0,
      indices: d.indices,
    };
  });

  const asset = buildStudioAssetFromRawParts(rawParts);
  const baseParams = createDefaultGarmentParams('studio-tshirt');
  const mat = createApparelMaterialSet(baseParams);
  assert.ok(mat.hemInterior && mat.hemInterior.normalMap && mat.hemInterior.map, 'hemInterior PBR coverstitch material must be configured');

  const rig = buildStudioTShirtRig(asset, baseParams, mat);

  const configs = [
    ['male-smooth', { gender: 'male', wrinkleMode: 'smooth', ...resolveSizeAndFitMeasurements('M', 'regular', 'male') }],
    ['male-wrinkled', { gender: 'male', wrinkleMode: 'wrinkled', wrinkleIntensity: 0.85, ...resolveSizeAndFitMeasurements('M', 'regular', 'male') }],
    ['female-smooth', { gender: 'female', wrinkleMode: 'smooth', ...resolveSizeAndFitMeasurements('M', 'regular', 'female') }],
    ['female-wrinkled', { gender: 'female', wrinkleMode: 'wrinkled', wrinkleIntensity: 0.85, ...resolveSizeAndFitMeasurements('M', 'regular', 'female') }],
    ['male-long-wide-sleeve', { gender: 'male', wrinkleMode: 'wrinkled', ...resolveSizeAndFitMeasurements('M', 'regular', 'male'), sleeveLengthCm: 31, sleeveOpeningCm: 24 }],
    ['female-short-slim-sleeve', { gender: 'female', wrinkleMode: 'smooth', ...resolveSizeAndFitMeasurements('M', 'regular', 'female'), sleeveLengthCm: 15, sleeveOpeningCm: 15 }],
  ];

  for (const [label, patch] of configs) {
    rig.applyParams({ ...baseParams, ...patch });

    for (const part of asset.parts) {
      if (part.role !== 'left-sleeve' && part.role !== 'right-sleeve') continue;
      assert.ok(part.sleeveSelfTwinPairs && part.sleeveSelfTwinPairs.length >= 25, `${part.name} must pair underarm inseam vertices`);
      assert.ok(part.sleeveHemFlap, `${part.name} must build folded interior hem flap topology`);

      const outer = rig.root.getObjectByName(`studio-${part.name}`);
      const rim = rig.root.getObjectByName(`studio-${part.name}-rim`);
      const flap = rig.root.getObjectByName(`studio-${part.name}-hem-flap`);
      assert.ok(outer && rim && flap, `${part.name} must mount outer, rim, and hem-flap meshes`);

      const oPos = outer.geometry.getAttribute('position').array;
      const oNorm = outer.geometry.getAttribute('normal').array;
      const rPos = rim.geometry.getAttribute('position').array;
      const fPos = flap.geometry.getAttribute('position').array;
      const fNorm = flap.geometry.getAttribute('normal').array;

      // 1. Watertight underarm seam welding (0.000 mm position gap & identical welded normals down to cuff corner)
      let maxUnderarmGap = 0;
      let maxNormMismatch = 0;
      for (const [a, b] of part.sleeveSelfTwinPairs) {
        const d = Math.hypot(
          oPos[a * 3] - oPos[b * 3],
          oPos[a * 3 + 1] - oPos[b * 3 + 1],
          oPos[a * 3 + 2] - oPos[b * 3 + 2],
        );
        if (d > maxUnderarmGap) maxUnderarmGap = d;
        const nd =
          oNorm[a * 3] * oNorm[b * 3] +
          oNorm[a * 3 + 1] * oNorm[b * 3 + 1] +
          oNorm[a * 3 + 2] * oNorm[b * 3 + 2];
        if (1 - nd > maxNormMismatch) maxNormMismatch = 1 - nd;
      }
      assert.ok(
        maxUnderarmGap < 0.00005 && maxNormMismatch < 1e-4,
        `${label} ${part.name}: underarm seam must weld watertightly (gap=${(maxUnderarmGap * 1000).toFixed(4)} mm, normDiff=${maxNormMismatch.toFixed(6)})`,
      );

      // 2. Folded cuff must NOT hook/curl inward on outer-top silhouette (`|x|` at cuff rim >= `|x|` just above hem)
      let maxAbsXAbove = 0;
      let maxAbsXCuff = 0;
      for (let i = 0; i < part.vertCount; i++) {
        const t = part.sleeveAlongT[i];
        const ax = Math.abs(oPos[i * 3]);
        if (t >= 0.85 && t <= 0.93 && ax > maxAbsXAbove) maxAbsXAbove = ax;
        if (t >= 0.985 && ax > maxAbsXCuff) maxAbsXCuff = ax;
      }
      assert.ok(
        maxAbsXCuff >= maxAbsXAbove - 0.001,
        `${label} ${part.name}: outer cuff must hang straight without inward curl (above=${(maxAbsXAbove * 100).toFixed(2)} cm, cuff=${(maxAbsXCuff * 100).toFixed(2)} cm)`,
      );

      // 3. Folded interior hem flap invariants: 100% inward normals, 0.000 mm seam weld, 0.000 mm rim join, zero outer poke-through
      const { rows, cols, triA, triB, triC, wA, wB, wC } = part.sleeveHemFlap;
      let maxColSeamGap = 0;
      let maxOuterPoke = -Infinity;
      let maxNormDot = -Infinity;
      for (let r = 0; r < rows; r++) {
        const i0 = r * cols * 3;
        const iL = (r * cols + (cols - 1)) * 3;
        const colGap = Math.hypot(
          fPos[i0] - fPos[iL],
          fPos[i0 + 1] - fPos[iL + 1],
          fPos[i0 + 2] - fPos[iL + 2],
        );
        if (colGap > maxColSeamGap) maxColSeamGap = colGap;

        for (let c = 0; c < cols; c++) {
          const idx = r * cols + c;
          const ia = triA[idx] * 3;
          const ib = triB[idx] * 3;
          const ic = triC[idx] * 3;
          const sx = oPos[ia] * wA[idx] + oPos[ib] * wB[idx] + oPos[ic] * wC[idx];
          const sy = oPos[ia + 1] * wA[idx] + oPos[ib + 1] * wB[idx] + oPos[ic + 1] * wC[idx];
          const sz = oPos[ia + 2] * wA[idx] + oPos[ib + 2] * wB[idx] + oPos[ic + 2] * wC[idx];
          let onx = oNorm[ia] * wA[idx] + oNorm[ib] * wB[idx] + oNorm[ic] * wC[idx];
          let ony = oNorm[ia + 1] * wA[idx] + oNorm[ib + 1] * wB[idx] + oNorm[ic + 1] * wC[idx];
          let onz = oNorm[ia + 2] * wA[idx] + oNorm[ib + 2] * wB[idx] + oNorm[ic + 2] * wC[idx];
          const onl = Math.hypot(onx, ony, onz) || 1;
          onx /= onl;
          ony /= onl;
          onz /= onl;

          const o3 = idx * 3;
          assert.ok(Number.isFinite(fPos[o3]) && Number.isFinite(fPos[o3 + 1]) && Number.isFinite(fPos[o3 + 2]));
          const dot = fNorm[o3] * onx + fNorm[o3 + 1] * ony + fNorm[o3 + 2] * onz;
          if (dot > maxNormDot) maxNormDot = dot;
          const signedOut = (fPos[o3] - sx) * onx + (fPos[o3 + 1] - sy) * ony + (fPos[o3 + 2] - sz) * onz;
          if (signedOut > maxOuterPoke) maxOuterPoke = signedOut;
        }
      }
      assert.ok(maxColSeamGap < 0.00005, `${label} ${part.name}: flap 360° seam gap must be 0 mm, got ${(maxColSeamGap * 1000).toFixed(4)} mm`);
      assert.ok(maxNormDot < -0.35, `${label} ${part.name}: all hem flap normals must point strictly inward (maxDot=${maxNormDot.toFixed(3)})`);
      assert.ok(maxOuterPoke < -0.0003, `${label} ${part.name}: hem flap must stay strictly inside outer cloth (maxPoke=${(maxOuterPoke * 1000).toFixed(3)} mm)`);

      // Verify Rim Ring 3 bridges watertightly onto HemFlap Ring 0
      let maxRimFlapGap = 0;
      const edgeCount = part.openRimEdges.length;
      for (let e = 0; e < edgeCount; e++) {
        for (const off of [6, 7]) {
          const ri = (e * 8 + off) * 3;
          const rx = rPos[ri];
          const ry = rPos[ri + 1];
          const rz = rPos[ri + 2];
          let best = Infinity;
          for (let c = 0; c < cols; c++) {
            const d = Math.hypot(rx - fPos[c * 3], ry - fPos[c * 3 + 1], rz - fPos[c * 3 + 2]);
            if (d < best) best = d;
          }
          if (best > maxRimFlapGap) maxRimFlapGap = best;
        }
      }
      assert.ok(maxRimFlapGap < 0.00005, `${label} ${part.name}: rim Ring 3 must weld watertightly onto hem flap Ring 0 (gap=${(maxRimFlapGap * 1000).toFixed(4)} mm)`);
    }
  }

  rig.dispose();
  mat.dispose();
});

test('TEE-02 live isometric UVs eliminate portrait squashing and unify ArtworkEditor panel dieline 1:1 with exported SVG/PDF/DXF patterns', async () => {
  const glbBytes = fs.readFileSync(path.join(ROOT, 'public/models/apparel/studio-tshirt.glb'));
  const { document: gltfDoc } = parseGlb(glbBytes);
  const decoded = await decodeDracoPrimitives(glbBytes);
  const rawParts = decoded.map((d) => {
    const node = gltfDoc.nodes.find((n) => n.mesh === d.mi);
    return {
      name: node.name,
      role: node.extras.role,
      zoneId: node.extras.zoneId,
      femaleWrinkled: d.attributes.POSITION,
      femaleSmooth: d.attributes._FEMALE_SMOOTH,
      maleSmooth: d.attributes._MALE_SMOOTH,
      maleWrinkled: d.attributes._MALE_WRINKLED,
      uvs: d.attributes.TEXCOORD_0,
      indices: d.indices,
    };
  });

  const asset = buildStudioAssetFromRawParts(rawParts);
  const baseParams = createDefaultGarmentParams('studio-tshirt');
  const mat = createApparelMaterialSet(baseParams);
  const rig = buildStudioTShirtRig(asset, baseParams, mat);

  // 1. Male M Regular: front contour must be straight-sided Men's tee (chest >= hem, NOT Female A-line!),
  //    wrinkle-invariant across Smooth/Wrinkled, and preserve true 1:1 aspect ratio on mid/lower front!
  const maleM = { ...baseParams, gender: 'male', wrinkleMode: 'wrinkled', ...resolveSizeAndFitMeasurements('M', 'regular', 'male') };
  rig.applyParams(maleM);
  const frontMesh = rig.zoneMeshes.get('front');
  const maleWrinkledEx = extractPanelUvGeometryFromMesh(frontMesh, 'front', maleM);

  const spanAtV = (contour, targetV) => {
    const xs = [];
    for (let i = 0; i < contour.length; i++) {
      const a = contour[i];
      const b = contour[(i + 1) % contour.length];
      if ((a[1] <= targetV && b[1] > targetV) || (b[1] <= targetV && a[1] > targetV)) {
        const t = (targetV - a[1]) / (b[1] - a[1]);
        xs.push(a[0] + (b[0] - a[0]) * t);
      }
    }
    xs.sort((u, v) => u - v);
    return xs.length >= 2 ? xs[xs.length - 1] - xs[0] : 0;
  };

  const maleChestFrac = spanAtV(maleWrinkledEx.uvContour, 0.45);
  const maleHemFrac = spanAtV(maleWrinkledEx.uvContour, 0.96);
  assert.ok(
    maleChestFrac >= maleHemFrac - 0.01,
    `Male M front dieline must be straight-sided Men's silhouette (chestFrac=${maleChestFrac.toFixed(3)}, hemFrac=${maleHemFrac.toFixed(3)})`,
  );

  // Verify wrinkle-invariance (Smooth vs Wrinkled keeps exact same physical panel dimensions)
  rig.applyParams({ ...maleM, wrinkleMode: 'smooth' });
  const maleSmoothEx = extractPanelUvGeometryFromMesh(frontMesh, 'front', { ...maleM, wrinkleMode: 'smooth' });
  assert.equal(maleSmoothEx.widthCm, maleWrinkledEx.widthCm, 'Isometric widthCm must be invariant to wrinkle mode');
  assert.equal(maleSmoothEx.heightCm, maleWrinkledEx.heightCm, 'Isometric heightCm must be invariant to wrinkle mode');

  // Verify 10cm x 10cm square in ArtworkEditor projects onto 3D Male front without squashing (ratio 0.92..1.08)
  rig.applyParams(maleM);
  const pos = frontMesh.geometry.getAttribute('position').array;
  const uv = frontMesh.geometry.getAttribute('uv').array;
  const atlas = TSHIRT_UV_ATLAS.front;
  const uSpan = atlas.uMax - atlas.uMin;
  const vSpan = atlas.vMax - atlas.vMin;
  const sample3d = (unT, vnT) => {
    let bestD = Infinity;
    let bestI = 0;
    for (let i = 0; i < pos.length / 3; i++) {
      const d = Math.hypot((uv[i * 2] - atlas.uMin) / uSpan - unT, (uv[i * 2 + 1] - atlas.vMin) / vSpan - vnT);
      if (d < bestD) { bestD = d; bestI = i; }
    }
    return [pos[bestI * 3] * 100, pos[bestI * 3 + 1] * 100, pos[bestI * 3 + 2] * 100];
  };
  const du10 = 10 / maleWrinkledEx.widthCm;
  const dv10 = 10 / maleWrinkledEx.heightCm;
  for (const vc of [0.45, 0.65, 0.82]) {
    const pL = sample3d(0.5 - du10 * 0.5, vc);
    const pR = sample3d(0.5 + du10 * 0.5, vc);
    const pT = sample3d(0.5, vc - dv10 * 0.5);
    const pB = sample3d(0.5, vc + dv10 * 0.5);
    const ratio = Math.abs(pR[0] - pL[0]) / Math.max(0.1, Math.abs(pB[1] - pT[1]));
    assert.ok(
      ratio >= 0.91 && ratio <= 1.09,
      `Male M front @ v=${vc}: 10x10cm square must preserve 1:1 proportions (got ratio=${ratio.toFixed(3)})`,
    );
  }

  // 2. Verify 1:1 parity between ArtworkEditor panel dieline AND synced 2D pattern / exported SVG / PDF / DXF!
  const extractedMap = new Map();
  for (const z of ['front', 'back', 'left-sleeve', 'right-sleeve']) {
    extractedMap.set(z, extractPanelUvGeometryFromMesh(rig.zoneMeshes.get(z), z, maleM));
  }
  const baseSolved = solveGarmentTemplate(maleM);
  const synced = buildSyncedStudioPattern(baseSolved, extractedMap);
  assert.equal(synced.pieces.length, 5, 'Synced studio pattern must contain all 5 CAD pieces');

  const panelSpec = buildApparelPanelDielineSpec({
    zoneId: 'front',
    params: maleM,
    extracted: extractedMap.get('front'),
    locale: 'vi',
  });
  const frontPiece = synced.pieces.find((p) => p.id === 'front-bodice');
  assert.ok(frontPiece);
  let fMinX = Infinity, fMaxX = -Infinity, fMinY = Infinity, fMaxY = -Infinity;
  for (const [x, y] of frontPiece.sewContour) {
    if (x < fMinX) fMinX = x;
    if (x > fMaxX) fMaxX = x;
    if (y < fMinY) fMinY = y;
    if (y > fMaxY) fMaxY = y;
  }
  // Exact 1:1 match between ArtworkEditor inner panel dimensions and synced PDF/SVG sew contour!
  assert.ok(
    Math.abs((fMaxY - fMinY) - panelSpec.innerHeightCm) < 0.25,
    `Synced front sew height (${(fMaxY - fMinY).toFixed(2)} cm) must match ArtworkEditor dieline (${panelSpec.innerHeightCm} cm)`,
  );
  assert.ok(
    Math.abs((fMaxX - fMinX) - panelSpec.innerWidthCm) < 0.25,
    `Synced front sew width (${(fMaxX - fMinX).toFixed(2)} cm) must match ArtworkEditor dieline (${panelSpec.innerWidthCm} cm)`,
  );

  const svg = exportApparelPatternSvg(synced, { includePrintZones: false, locale: 'vi' });
  const dxf = exportApparelPatternDxf(synced);
  const pdf = exportApparelPatternPdf(synced);
  assert.ok(svg.includes('<svg') && !svg.includes('NaN') && !svg.includes('Vùng in'));
  assert.ok(dxf.includes('ENTITIES') && dxf.includes('LINE') && dxf.includes('EOF') && !dxf.includes('NaN'));
  const pdfText = Buffer.from(pdf).toString('latin1');
  assert.ok(pdfText.startsWith('%PDF-1.4') && !pdfText.includes('NaN') && !pdfText.includes(' re S'));

  // 3. Female M must dynamically switch silhouette (wider hip hem than chest) vs Male M!
  const femaleM = { ...baseParams, gender: 'female', ...resolveSizeAndFitMeasurements('M', 'regular', 'female') };
  rig.applyParams(femaleM);
  const femaleEx = extractPanelUvGeometryFromMesh(frontMesh, 'front', femaleM);
  assert.ok(
    femaleEx.widthCm > maleWrinkledEx.widthCm + 3.0,
    `Female M live isometric hem width (${femaleEx.widthCm} cm) must reflect female silhouette vs Male M (${maleWrinkledEx.widthCm} cm)`,
  );

  rig.dispose();
  mat.dispose();
});
