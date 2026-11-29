const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const ts = require('typescript');
const THREE = require('three');
const { hash, parseGlb } = require('../lib/bottle-compression.cjs');
const { decodeDracoPrimitives } = require('../lib/draco-bottle-compression.cjs');

const root = path.resolve(__dirname, '../..');
const modules = new Map();

function loadSource(filename) {
  const resolved = [filename, `${filename}.ts`, `${filename}.json`].find(
    (candidate) => fs.existsSync(candidate) && fs.statSync(candidate).isFile(),
  );
  if (!resolved) throw new Error(`Cannot resolve ${filename}`);
  if (resolved.endsWith('.json')) return require(resolved);
  if (modules.has(resolved)) return modules.get(resolved).exports;
  const loaded = new Module(resolved, module);
  loaded.filename = resolved;
  loaded.paths = module.paths;
  modules.set(resolved, loaded);
  const nativeRequire = loaded.require.bind(loaded);
  loaded.require = (request) => {
    if (request.startsWith('@/')) return loadSource(path.join(root, request.slice(2)));
    if (request.startsWith('.')) return loadSource(path.resolve(path.dirname(resolved), request));
    return nativeRequire(request);
  };
  loaded._compile(
    ts.transpileModule(fs.readFileSync(resolved, 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true },
    }).outputText,
    resolved,
  );
  return loaded.exports;
}

const paperCups = loadSource(path.join(root, 'lib/labellab/paper-cups'));
const { applyCupLidHoleSize, applyCupLidVisibility, applyCupSleeveVisibility, morphPaperCupScene } = loadSource(path.join(root, 'lib/labellab/paper-cup-morph'));
const { createMaterialOverrides } = loadSource(path.join(root, 'lib/labellab/material-overrides'));
const { getArtworkDieline } = loadSource(path.join(root, 'lib/labellab/artwork-transform'));
const { parsePreferences } = loadSource(path.join(root, 'lib/labellab/preferences'));
const { LAB_MODELS, LAB_MODEL_FAMILIES, getDefaultFamilyVariant, getModelMaterialDefaults, filterLabModelFamilies } = loadSource(
  path.join(root, 'lib/labellab/catalog'),
);

for (const [cupAssetId, expectedMaterials] of [
  ['paper-cup', ['CupLabel', 'CupBody', 'CupLid']],
  ['paper-cup-2', ['CupLabel', 'CupBody', 'CupLid', 'CupSleeve', 'CupSleeveEdge']],
]) {
  test(`${cupAssetId}: Draco GLB is compact, verified by SHA-256, doubleSided lid, and decodes all parts cleanly`, async () => {
    const glbPath = path.join(root, `public/models/cups/${cupAssetId}.glb`);
    const manifest = JSON.parse(fs.readFileSync(path.join(root, `public/models/cups/${cupAssetId}.manifest.json`), 'utf8'));
    assert.ok(fs.existsSync(glbPath), `${cupAssetId}.glb must exist`);

    const bytes = fs.readFileSync(glbPath);
    assert.equal(bytes.length, manifest.bytes);
    assert.equal(hash(bytes), manifest.sha256);
    assert.ok(bytes.length <= 200_000, `${cupAssetId}.glb (${bytes.length} B) should stay lightweight <= 200 KB`);

    const { document } = parseGlb(bytes);
    assert.ok(document.extensionsRequired.includes('KHR_draco_mesh_compression'));
    assert.deepEqual(document.materials.map((m) => m.name), expectedMaterials);
    assert.equal(document.materials.find((m) => m.name === 'CupLid').doubleSided, true, `${cupAssetId} lid closes underside views`);

    const decoded = await decodeDracoPrimitives(bytes);
    assert.equal(decoded.length, expectedMaterials.length);
    assert.equal(
      decoded.reduce((sum, p) => sum + p.indices.length / 3, 0),
      manifest.compression.triangles,
    );
  });
}

test('both paper cup styles register 10 sizes each in catalog, preferences, and matching conical fan SVG dielines', () => {
  assert.equal(paperCups.PAPER_CUP_SIZES.length, 10);
  assert.equal(paperCups.PAPER_CUP_2_SIZES.length, 10);
  assert.equal(paperCups.ALL_PAPER_CUP_SIZES.length, 20);

  const cup1Family = LAB_MODEL_FAMILIES.find((f) => f.id === 'paper-cup');
  const cup2Family = LAB_MODEL_FAMILIES.find((f) => f.id === 'paper-cup-2');
  assert.ok(cup1Family && cup2Family, 'both paper cup families exist');
  assert.equal(cup1Family.category, 'cup');
  assert.equal(cup2Family.category, 'cup');
  assert.equal(getDefaultFamilyVariant(cup1Family).modelId, 'cup-paper-12oz');
  assert.equal(getDefaultFamilyVariant(cup2Family).modelId, 'cup-paper-2-12oz');
  assert.deepEqual(filterLabModelFamilies('', 'cup').map((f) => f.id), ['paper-cup', 'paper-cup-2']);
  assert.deepEqual(filterLabModelFamilies('16 oz').map((f) => f.id), ['paper-cup', 'paper-cup-2']);
  assert.equal(paperCups.getPaperCupSizesForModel('cup-paper-8oz')[0].id, 'cup-paper-4oz');
  assert.equal(paperCups.getPaperCupSizesForModel('cup-paper-2-8oz')[0].id, 'cup-paper-2-4oz');

  for (const spec of paperCups.ALL_PAPER_CUP_SIZES) {
    assert.ok(LAB_MODELS.some((m) => m.id === spec.id), `catalog contains ${spec.id}`);
    const prefs = parsePreferences({ modelId: spec.id });
    assert.equal(prefs.modelId, spec.id, `preferences accepts ${spec.id}`);
    assert.equal(prefs.capColor, '#232528');
    assert.equal(prefs.bodyColor, '#f7f5f0');
    assert.equal(prefs.cupLidHoleSize, 1);

    const dieline = getArtworkDieline(spec.id);
    assert.equal(dieline.width, spec.frameWidthMm, `${spec.id} dieline width matches manifest`);
    assert.equal(dieline.height, spec.frameHeightMm, `${spec.id} dieline height matches manifest`);
    assert.equal(dieline.unit, 'mm');
    assert.equal(dieline.guideSrc, `/assets/dielines/${spec.id}.svg`);

    const svgFile = path.join(root, 'public', dieline.guideSrc);
    assert.ok(fs.existsSync(svgFile), `SVG exists: ${dieline.guideSrc}`);
    const svg = fs.readFileSync(svgFile, 'utf8');
    assert.ok(svg.includes(`viewBox="0 0 ${spec.frameWidthMm} ${spec.frameHeightMm}"`), `${spec.id} SVG viewBox`);
    assert.ok(svg.includes('#ff0080'), `${spec.id} SVG uses magenta guide stroke`);

    if (spec.sleeve) {
      const sleeveKey = paperCups.cupSleeveArtworkId(spec.id);
      const sleeveDieline = getArtworkDieline(sleeveKey);
      assert.equal(sleeveDieline.width, spec.sleeve.frameWidthMm, `${sleeveKey} width matches manifest`);
      assert.equal(sleeveDieline.height, spec.sleeve.frameHeightMm, `${sleeveKey} height matches manifest`);
      assert.equal(sleeveDieline.unit, 'mm');
      assert.equal(sleeveDieline.guideSrc, `/assets/dielines/${spec.id}-sleeve.svg`);
      const sleeveSvgFile = path.join(root, 'public', sleeveDieline.guideSrc);
      assert.ok(fs.existsSync(sleeveSvgFile), `Sleeve SVG exists: ${sleeveDieline.guideSrc}`);
      const sleeveSvg = fs.readFileSync(sleeveSvgFile, 'utf8');
      assert.ok(sleeveSvg.includes(`viewBox="0 0 ${spec.sleeve.frameWidthMm} ${spec.sleeve.frameHeightMm}"`), `${sleeveKey} SVG viewBox`);
      assert.ok(sleeveSvg.includes('#ff0080'), `${sleeveKey} SVG magenta stroke`);
    }
  }
});

for (const [cupAssetId, specs] of [
  ['paper-cup', paperCups.PAPER_CUP_SIZES],
  ['paper-cup-2', paperCups.PAPER_CUP_2_SIZES],
]) {
  test(`${cupAssetId}: morphPaperCupScene reshapes geometry and conical fan UVs accurately for all 10 sizes`, async () => {
    const bytes = fs.readFileSync(path.join(root, `public/models/cups/${cupAssetId}.glb`));
    const { document } = parseGlb(bytes);
    const decoded = await decodeDracoPrimitives(bytes);

    function buildSceneFromDecoded() {
      const group = new THREE.Group();
      for (const part of decoded) {
        const matName = document.materials[document.meshes[part.mi].primitives[part.pi].material].name;
        const geom = new THREE.BufferGeometry();
        geom.setAttribute('position', new THREE.BufferAttribute(new Float32Array(part.attributes.POSITION), 3));
        geom.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(part.attributes.NORMAL), 3));
        geom.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(part.attributes.TEXCOORD_0), 2));
        geom.setIndex(new THREE.BufferAttribute(new Uint32Array(part.indices), 1));
        const mesh = new THREE.Mesh(geom, new THREE.MeshStandardMaterial({ name: matName }));
        mesh.name = matName;
        group.add(mesh);
      }
      return group;
    }

    for (const spec of specs) {
      const scene = buildSceneFromDecoded();
      assert.equal(morphPaperCupScene(scene, spec.id), true, `morphed ${spec.id}`);
      const labelMesh = scene.getObjectByName('CupLabel');
      const lidMesh = scene.getObjectByName('CupLid');
      const labelBox = new THREE.Box3().setFromObject(labelMesh);
      const lidBox = new THREE.Box3().setFromObject(lidMesh);
      const m = paperCups.computePaperCupLabelMetrics(spec);

      const labelSpanMm = (labelBox.max.y - labelBox.min.y) * 1000;
      assert.ok(Math.abs(labelSpanMm - m.hLabel) < 0.5, `${spec.id} label height ${labelSpanMm} vs ${m.hLabel}`);
      const labelMaxDiaMm = (labelBox.max.x - labelBox.min.x) * 1000;
      assert.ok(
        Math.abs(labelMaxDiaMm - m.rLabelTop * 2) < 0.5,
        `${spec.id} label top dia ${labelMaxDiaMm} vs ${m.rLabelTop * 2}`,
      );

      const lidDiaMm = (lidBox.max.x - lidBox.min.x) * 1000;
      assert.ok(lidDiaMm > spec.topDiameterMm, `${spec.id} lid (${lidDiaMm}mm) wraps rim (${spec.topDiameterMm}mm)`);
      assert.ok(lidBox.max.y * 1000 > spec.heightMm + 6, `${spec.id} lid sits on top of cup rim`);

      const uvAttr = labelMesh.geometry.getAttribute('uv');
      let uMin = Infinity, uMax = -Infinity, vMin = Infinity, vMax = -Infinity;
      for (let i = 0; i < uvAttr.count; i++) {
        const u = uvAttr.getX(i), v = uvAttr.getY(i);
        if (u < uMin) uMin = u;
        if (u > uMax) uMax = u;
        if (v < vMin) vMin = v;
        if (v > vMax) vMax = v;
      }
      assert.ok(uMin >= -0.005 && uMax <= 1.005 && uMax - uMin > 0.98, `${spec.id} UV U range [${uMin}, ${uMax}]`);
      assert.ok(vMin >= -0.005 && vMax <= 1.005 && vMax - vMin > 0.98, `${spec.id} UV V range [${vMin}, ${vMax}]`);

      if (spec.sleeve) {
        const sleeveMesh = scene.getObjectByName('CupSleeve');
        const sleeveEdgeMesh = scene.getObjectByName('CupSleeveEdge');
        assert.ok(sleeveMesh && sleeveEdgeMesh, `${spec.id} has CupSleeve + CupSleeveEdge`);
        const sm = paperCups.computePaperCupSleeveMetrics(spec);
        const sleeveBox = new THREE.Box3().setFromObject(sleeveMesh);
        const sleeveSpanMm = (sleeveBox.max.y - sleeveBox.min.y) * 1000;
        assert.ok(Math.abs(sleeveSpanMm - sm.hPrint) < 0.5, `${spec.id} sleeve height ${sleeveSpanMm} vs ${sm.hPrint}`);
        const sleeveTopDiaMm = (sleeveBox.max.x - sleeveBox.min.x) * 1000;
        assert.ok(Math.abs(sleeveTopDiaMm - sm.rPrintTop * 2) < 0.5, `${spec.id} sleeve dia ${sleeveTopDiaMm} vs ${sm.rPrintTop * 2}`);

        const sUv = sleeveMesh.geometry.getAttribute('uv');
        let suMin = Infinity, suMax = -Infinity, svMin = Infinity, svMax = -Infinity;
        for (let i = 0; i < sUv.count; i++) {
          const u = sUv.getX(i), v = sUv.getY(i);
          if (u < suMin) suMin = u; if (u > suMax) suMax = u;
          if (v < svMin) svMin = v; if (v > svMax) svMax = v;
        }
        assert.ok(suMin >= -0.005 && suMax <= 1.005 && suMax - suMin > 0.98, `${spec.id} sleeve UV U range`);
        assert.ok(svMin >= -0.005 && svMax <= 1.005 && svMax - svMin > 0.98, `${spec.id} sleeve UV V range`);

        assert.equal(applyCupSleeveVisibility(scene, false), true);
        assert.equal(sleeveMesh.visible, false);
        assert.equal(sleeveEdgeMesh.visible, false);
        assert.equal(applyCupSleeveVisibility(scene, true), true);
        assert.equal(sleeveMesh.visible, true);
        assert.equal(sleeveEdgeMesh.visible, true);

        const model = LAB_MODELS.find((item) => item.id === spec.id);
        const defaults = getModelMaterialDefaults(spec.id);
        const customPrefs = parsePreferences({ modelId: spec.id, sleeveVisible: false, sleeveColor: '#1e4d3b', sleeveRoughness: 0.65 });
        const ov = createMaterialOverrides(customPrefs, model, defaults);
        assert.equal(ov.sleeve.visible, false);
        assert.equal(ov.sleeve.color, '#1e4d3b');
        assert.equal(ov.sleeveEdge.color, '#1e4d3b');
        assert.equal(ov.sleeve.roughness, 0.65);
      }
    }
  });
}

test('applyCupLidHoleSize scales the sip hole cleanly on both classic and ergo lids without moving the outer lid rim', async () => {
  const configs = [
    {
      assetId: 'paper-cup',
      cupIds: ['cup-paper-4oz', 'cup-paper-12oz', 'cup-paper-22oz'],
      boreFilter: (y, maxY, ux, uz) => y > maxY - 0.00022 && y < maxY - 0.00001 && Math.abs(ux) < 7.70 && uz > 34.3 && uz < 39.7,
    },
    {
      assetId: 'paper-cup-2',
      cupIds: ['cup-paper-2-4oz', 'cup-paper-2-12oz', 'cup-paper-2-22oz'],
      boreFilter: (y, maxY, ux, uz) => y > maxY - 0.0012 && y < maxY - 0.00005 && Math.abs(ux) < 6.32 && uz > 32.45 && uz < 37.85,
    },
  ];

  for (const cfg of configs) {
    const bytes = fs.readFileSync(path.join(root, `public/models/cups/${cfg.assetId}.glb`));
    const { document } = parseGlb(bytes);
    const decoded = await decodeDracoPrimitives(bytes);
    const lidPart = decoded.find((p) => document.materials[document.meshes[p.mi].primitives[p.pi].material].name === 'CupLid');

    const makeLidScene = (cupId) => {
      const group = new THREE.Group();
      const geom = new THREE.BufferGeometry();
      geom.setAttribute('position', new THREE.BufferAttribute(new Float32Array(lidPart.attributes.POSITION), 3));
      geom.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(lidPart.attributes.NORMAL), 3));
      geom.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(lidPart.attributes.TEXCOORD_0), 2));
      geom.setIndex(new THREE.BufferAttribute(new Uint32Array(lidPart.indices), 1));
      const mesh = new THREE.Mesh(geom, new THREE.MeshStandardMaterial({ name: 'CupLid' }));
      mesh.name = 'CupLid';
      group.add(mesh);
      morphPaperCupScene(group, cupId);
      return { group, mesh };
    };

    for (const cupId of cfg.cupIds) {
      const spec = paperCups.getPaperCupSpec(cupId);
      const sXZ = spec.topDiameterMm / 90;
      const { group, mesh } = makeLidScene(cupId);
      const pos = mesh.geometry.getAttribute('position');
      const orig = new Float32Array(pos.array);

      const maxY = Math.max(...Array.from({ length: pos.count }, (_, i) => pos.getY(i)));
      const boreIndices = [];
      const outerSkirtIndices = [];
      for (let i = 0; i < pos.count; i++) {
        const y = pos.getY(i);
        const ux = (pos.getX(i) * 1000) / sXZ;
        const uz = (pos.getZ(i) * 1000) / sXZ;
        if (cfg.boreFilter(y, maxY, ux, uz)) boreIndices.push(i);
        if (y < maxY - 0.005) outerSkirtIndices.push(i);
      }
      assert.ok(boreIndices.length > 20, `${cupId} found sip-hole bore vertices (${boreIndices.length})`);
      const spanX = () => {
        let lo = Infinity, hi = -Infinity;
        for (const i of boreIndices) {
          const x = pos.getX(i);
          if (x < lo) lo = x;
          if (x > hi) hi = x;
        }
        return hi - lo;
      };
      const baseSpan = spanX();

      assert.equal(applyCupLidHoleSize(group, 0.4), true);
      const smallSpan = spanX();
      assert.ok(Math.abs(smallSpan / baseSpan - 0.4) < 0.05, `${cupId} shrunk span ratio ${smallSpan / baseSpan}`);

      assert.equal(applyCupLidHoleSize(group, 1.35), true);
      const wideSpan = spanX();
      assert.ok(Math.abs(wideSpan / baseSpan - 1.35) < 0.05, `${cupId} widened span ratio ${wideSpan / baseSpan}`);

      for (const i of outerSkirtIndices) {
        assert.equal(pos.getX(i), orig[i * 3]);
        assert.equal(pos.getY(i), orig[i * 3 + 1]);
        assert.equal(pos.getZ(i), orig[i * 3 + 2]);
      }

      assert.equal(applyCupLidHoleSize(group, 1.0), true);
      for (let i = 0; i < orig.length; i++) assert.equal(pos.array[i], orig[i]);
    }
  }

  assert.equal(parsePreferences({ modelId: 'cup-paper-2-12oz', cupLidHoleSize: 0.65 }).cupLidHoleSize, 0.65);
  assert.equal(parsePreferences({ modelId: 'cup-paper-2-12oz', cupLidHoleSize: 99 }).cupLidHoleSize, 1.4);
  assert.equal(parsePreferences({ modelId: 'cup-paper-2-12oz', cupLidHoleSize: 0.01 }).cupLidHoleSize, 0.15);
});

test('applyCupLidVisibility toggles CupLid and expands/restores rolled paper rim on both cup styles', async () => {
  for (const [cupAssetId, cupIds] of [
    ['paper-cup', ['cup-paper-4oz', 'cup-paper-12oz', 'cup-paper-22oz']],
    ['paper-cup-2', ['cup-paper-2-4oz', 'cup-paper-2-12oz', 'cup-paper-2-22oz']],
  ]) {
    const bytes = fs.readFileSync(path.join(root, `public/models/cups/${cupAssetId}.glb`));
    const { document } = parseGlb(bytes);
    const decoded = await decodeDracoPrimitives(bytes);

    for (const cupId of cupIds) {
      const spec = paperCups.getPaperCupSpec(cupId);
      const group = new THREE.Group();
      let lidMesh = null;
      let bodyMesh = null;
      for (const p of decoded) {
        const matName = document.materials[document.meshes[p.mi].primitives[p.pi].material].name;
        const geom = new THREE.BufferGeometry();
        geom.setAttribute('position', new THREE.BufferAttribute(new Float32Array(p.attributes.POSITION), 3));
        geom.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(p.attributes.NORMAL), 3));
        geom.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(p.attributes.TEXCOORD_0), 2));
        geom.setIndex(new THREE.BufferAttribute(new Uint32Array(p.indices), 1));
        const mesh = new THREE.Mesh(geom, new THREE.MeshStandardMaterial({ name: matName }));
        mesh.name = matName;
        group.add(mesh);
        if (matName === 'CupLid') lidMesh = mesh;
        if (matName === 'CupBody') bodyMesh = mesh;
      }

      morphPaperCupScene(group, cupId);
      const bodyPos = bodyMesh.geometry.getAttribute('position');
      const tuckedSnapshot = new Float32Array(bodyPos.array);

      const maxRimRadiusMm = () => {
        let maxR = 0;
        for (let i = 0; i < bodyPos.count; i++) {
          if (bodyPos.getY(i) * 1000 >= spec.heightMm - 4) {
            const r = Math.hypot(bodyPos.getX(i), bodyPos.getZ(i)) * 1000;
            if (r > maxR) maxR = r;
          }
        }
        return maxR;
      };

      assert.equal(lidMesh.visible, true);
      const tuckedR = maxRimRadiusMm();

      assert.equal(applyCupLidVisibility(group, false), true);
      assert.equal(lidMesh.visible, false);
      const openR = maxRimRadiusMm();
      assert.ok(openR > tuckedR + 0.6, `${cupId} open rim (${openR.toFixed(2)}mm) expands beyond tucked rim (${tuckedR.toFixed(2)}mm)`);

      assert.equal(applyCupLidVisibility(group, true), true);
      assert.equal(lidMesh.visible, true);
      for (let i = 0; i < tuckedSnapshot.length; i++) {
        assert.equal(bodyPos.array[i], tuckedSnapshot[i], `${cupId} restores exact tucked rim`);
      }

      const model = LAB_MODELS.find((m) => m.id === cupId);
      const defaults = getModelMaterialDefaults(cupId);
      const hiddenPrefs = parsePreferences({ modelId: cupId, cupLidVisible: false });
      assert.equal(hiddenPrefs.cupLidVisible, false);
      assert.equal(createMaterialOverrides(hiddenPrefs, model, defaults).cap.visible, false);
      const shownPrefs = parsePreferences({ modelId: cupId });
      assert.equal(shownPrefs.cupLidVisible, true);
      assert.equal(createMaterialOverrides(shownPrefs, model, defaults).cap.visible, true);
    }
  }
});
