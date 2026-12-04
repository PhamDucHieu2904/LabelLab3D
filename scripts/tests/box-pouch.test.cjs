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

const boxPouches = loadSource(path.join(root, 'lib/labellab/box-pouches'));
const { morphBoxPouchScene } = loadSource(path.join(root, 'lib/labellab/box-pouch-morph'));
const { createMaterialOverrides } = loadSource(path.join(root, 'lib/labellab/material-overrides'));
const { getArtworkDieline } = loadSource(path.join(root, 'lib/labellab/artwork-transform'));
const { parsePreferences } = loadSource(path.join(root, 'lib/labellab/preferences'));
const { getBeverageFootprintMm } = loadSource(path.join(root, 'lib/packaging-cad/pack-layout'));
const { LAB_MODELS, LAB_MODEL_FAMILIES, getDefaultFamilyVariant, getModelMaterialDefaults, filterLabModelFamilies } = loadSource(
  path.join(root, 'lib/labellab/catalog'),
);

const SERIES = [
  {
    assetId: 'box-pouch-zip',
    familyId: 'pouch-box-zip',
    defaultModelId: 'pouch-box-zip-250g',
    materialName: 'BoxPouchFoil',
    expectedNodes: ['PouchFrontBack', 'PouchGussets', 'PouchFinInner', 'PouchBottom', 'PouchTopCap'],
    specs: boxPouches.BOX_POUCH_SIZES,
    defaultColor: '#cfd5dc',
    defaultMetalness: 0.60,
    defaultRoughness: 0.33,
    isFoilZip: true,
    wallThickMm: 0.20,
  },
  {
    assetId: 'coffee-bag-gusset',
    familyId: 'pouch-coffee-gusset',
    defaultModelId: 'pouch-coffee-gusset-250g',
    materialName: 'CoffeeBagSurface',
    expectedNodes: ['CoffeeBagFront', 'CoffeeBagBack', 'CoffeeBagLeftGusset', 'CoffeeBagRightGusset', 'CoffeeBagBottom'],
    specs: boxPouches.COFFEE_GUSSET_SIZES,
    defaultColor: '#f2f2f0',
    defaultMetalness: 0,
    defaultRoughness: 0.78,
    isFoilZip: false,
    wallThickMm: 0,
  },
];

for (const s of SERIES) {
  test(`${s.assetId}: Draco GLB is compact, verified by SHA-256, and decodes all 5 semantic parts cleanly`, async () => {
    const glbPath = path.join(root, `public/models/pouches/${s.assetId}.glb`);
    const manifest = JSON.parse(
      fs.readFileSync(path.join(root, `public/models/pouches/${s.assetId}.manifest.json`), 'utf8'),
    );
    assert.ok(fs.existsSync(glbPath), `${s.assetId}.glb must exist`);

    const bytes = fs.readFileSync(glbPath);
    assert.equal(bytes.length, manifest.bytes);
    assert.equal(hash(bytes), manifest.sha256);
    assert.ok(bytes.length <= 200_000, `${s.assetId}.glb (${bytes.length} B) should stay lightweight <= 200 KB`);

    const { document } = parseGlb(bytes);
    assert.ok(document.extensionsRequired.includes('KHR_draco_mesh_compression'));
    assert.deepEqual(document.materials.map((m) => m.name), [s.materialName]);
    assert.deepEqual(document.nodes.map((n) => n.name), s.expectedNodes);

    const decoded = await decodeDracoPrimitives(bytes);
    assert.equal(decoded.length, 5);
    assert.equal(
      decoded.reduce((sum, p) => sum + p.indices.length / 3, 0),
      manifest.compression.triangles,
    );
  });
}

test('both 8-Side Seal Zip Pouch and Side-Gusset Coffee Bag register 5 commercial capacities each in catalog, preferences, packer & 1:1 mm dielines', () => {
  assert.equal(boxPouches.BOX_POUCH_SIZES.length, 5);
  assert.equal(boxPouches.COFFEE_GUSSET_SIZES.length, 5);
  assert.equal(boxPouches.ALL_BOX_POUCH_SIZES.length, 10);

  assert.deepEqual(filterLabModelFamilies('', 'pouch').map((f) => f.id), [
    'pouch-stick-18g',
    'pouch-box-zip',
    'pouch-coffee-gusset',
  ]);
  assert.ok(filterLabModelFamilies('coffee').some((f) => f.id === 'pouch-coffee-gusset'));
  assert.equal(boxPouches.getBoxPouchSizesForModel('pouch-box-zip-500g')[0].id, 'pouch-box-zip-100g');
  assert.equal(boxPouches.getBoxPouchSizesForModel('pouch-coffee-gusset-500g')[0].id, 'pouch-coffee-gusset-100g');
  assert.equal(boxPouches.getBoxPouchSpec('pouch-box-kraft-250g'), undefined, 'Kraft 8-side pouch is cleanly removed');

  // Verify physical realism: sleek origami foil 250g stays strictly within base G (no fat belly bulge)
  const foil250 = boxPouches.getBoxPouchSpec('pouch-box-zip-250g');
  assert.ok(
    foil250.maxDepthMm <= foil250.gussetMm + 1.5,
    `Foil 250g max depth (${foil250.maxDepthMm} mm) must not bloat wider than base gusset ${foil250.gussetMm} mm`,
  );

  for (const s of SERIES) {
    const family = LAB_MODEL_FAMILIES.find((f) => f.id === s.familyId);
    assert.ok(family, `${s.familyId} family exists`);
    assert.equal(family.category, 'pouch');
    assert.equal(getDefaultFamilyVariant(family).modelId, s.defaultModelId);

    for (const spec of s.specs) {
      const model = LAB_MODELS.find((m) => m.id === spec.id);
      assert.ok(model, `catalog contains ${spec.id}`);
      assert.equal(model.category, 'pouch');
      assert.equal(model.asset.packaging, 'pouch');

      const defaults = getModelMaterialDefaults(spec.id);
      const prefs = parsePreferences({ modelId: spec.id });
      assert.equal(prefs.modelId, spec.id);
      assert.equal(prefs.bodyColor, s.defaultColor);
      assert.equal(prefs.metalness, s.defaultMetalness);
      assert.equal(prefs.roughness, s.defaultRoughness);
      assert.equal(defaults.bodyColor, s.defaultColor);
      assert.equal(defaults.metalness, s.defaultMetalness);
      assert.equal(defaults.roughness, s.defaultRoughness);

      const tinted = parsePreferences({ modelId: spec.id, bodyColor: '#2a2c30', metalness: 0.1, roughness: 0.72 });
      const ov = createMaterialOverrides(tinted, model, defaults);
      assert.equal(ov.label.color, '#2a2c30');
      assert.equal(ov.label.metalness, 0.1);
      assert.equal(ov.label.roughness, 0.72);

      const dieline = getArtworkDieline(spec.id);
      assert.equal(dieline.width, spec.frameWidthMm, `${spec.id} dieline width`);
      assert.equal(dieline.height, spec.frameHeightMm, `${spec.id} dieline height`);
      assert.equal(dieline.unit, 'mm');
      assert.equal(dieline.guideSrc, `/assets/dielines/${spec.id}.svg`);

      const svgFile = path.join(root, 'public', dieline.guideSrc);
      assert.ok(fs.existsSync(svgFile), `SVG exists: ${dieline.guideSrc}`);
      const svg = fs.readFileSync(svgFile, 'utf8');
      assert.ok(svg.includes(`viewBox="0 0 ${spec.frameWidthMm} ${spec.frameHeightMm}"`), `${spec.id} SVG viewBox`);
      assert.ok(svg.includes('#ff0080'), `${spec.id} SVG magenta stroke`);

      const fp = getBeverageFootprintMm(spec.id, spec.volumeMl);
      assert.equal(fp.diameterXMm, spec.widthMm);
      assert.equal(fp.diameterZMm, spec.maxDepthMm);
      assert.equal(fp.heightMm, spec.heightMm);
    }
  }
});

for (const s of SERIES) {
  test(`${s.assetId}: morphBoxPouchScene preserves 250g identity and accurately reshapes geometry, normals & 1:1 mm UVs for all 5 sizes`, async () => {
    const bytes = fs.readFileSync(path.join(root, `public/models/pouches/${s.assetId}.glb`));
    const { document } = parseGlb(bytes);
    const decoded = await decodeDracoPrimitives(bytes);

    function buildSceneFromDecoded() {
      const group = new THREE.Group();
      for (const part of decoded) {
        const nodeName = document.nodes[part.mi].name;
        const matName = document.materials[document.meshes[part.mi].primitives[part.pi].material].name;
        const geom = new THREE.BufferGeometry();
        geom.setAttribute('position', new THREE.BufferAttribute(new Float32Array(part.attributes.POSITION), 3));
        geom.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(part.attributes.NORMAL), 3));
        geom.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(part.attributes.TEXCOORD_0), 2));
        geom.setIndex(new THREE.BufferAttribute(new Uint32Array(part.indices), 1));
        const mesh = new THREE.Mesh(geom, new THREE.MeshStandardMaterial({ name: matName }));
        mesh.name = nodeName;
        group.add(mesh);
      }
      return group;
    }

    // 1. Identity test at 250g
    {
      const origScene = buildSceneFromDecoded();
      const morphedScene = buildSceneFromDecoded();
      assert.equal(morphBoxPouchScene(morphedScene, s.defaultModelId), true);
      let maxErrMm = 0;
      for (const nodeName of s.expectedNodes) {
        const a = origScene.getObjectByName(nodeName).geometry.getAttribute('position');
        const b = morphedScene.getObjectByName(nodeName).geometry.getAttribute('position');
        assert.equal(a.count, b.count);
        for (let i = 0; i < a.count; i++) {
          const err = Math.hypot(
            (a.getX(i) - b.getX(i)) * 1000,
            (a.getY(i) - b.getY(i)) * 1000,
            (a.getZ(i) - b.getZ(i)) * 1000,
          );
          if (err > maxErrMm) maxErrMm = err;
        }
      }
      assert.ok(maxErrMm < 0.12, `${s.assetId} 250g identity morph max error < 0.12 mm, got ${maxErrMm.toFixed(4)} mm`);
    }

    // 2. All 5 sizes checks
    for (const spec of s.specs) {
      const scene = buildSceneFromDecoded();
      assert.equal(morphBoxPouchScene(scene, spec.id), true, `morphed ${spec.id}`);

      const box = new THREE.Box3().setFromObject(scene);
      const widthMm = (box.max.x - box.min.x) * 1000;
      const heightMm = (box.max.y - box.min.y) * 1000;
      const depthMm = (box.max.z - box.min.z) * 1000;

      assert.ok(Math.abs(box.min.y * 1000) < 0.02, `${spec.id} stands flush on Y=0 (got ${(box.min.y * 1000).toFixed(4)})`);
      assert.ok(Math.abs(widthMm - spec.widthMm) < 0.25, `${spec.id} width ${widthMm.toFixed(2)} != ${spec.widthMm}`);
      assert.ok(Math.abs(heightMm - spec.heightMm) < 0.08, `${spec.id} height ${heightMm.toFixed(2)} != ${spec.heightMm}`);
      assert.ok(Math.abs(depthMm - spec.maxDepthMm) < 0.8, `${spec.id} depth ${depthMm.toFixed(2)} != ${spec.maxDepthMm}`);

      if (s.isFoilZip) {
        const frontBack = scene.getObjectByName('PouchFrontBack');
        const fbPos = frontBack.geometry.getAttribute('position');
        const fbUv = frontBack.geometry.getAttribute('uv');
        const m = boxPouches.computeBoxPouchDielineMetrics(spec);
        const rightEdgeU = m.rightGussetX0 / m.frameWidthMm;
        let maxBaseZMm = 0;
        let minNotchRightXMm = Infinity;
        let maxHeaderRightXMm = 0;
        const yNotchTarget = spec.heightMm - spec.notchFromTopMm;
        for (let i = 0; i < fbPos.count; i++) {
          const xMm = fbPos.getX(i) * 1000;
          const yMm = fbPos.getY(i) * 1000;
          const zMm = fbPos.getZ(i) * 1000;
          const u = fbUv.getX(i);
          if (yMm < 0.05) {
            maxBaseZMm = Math.max(maxBaseZMm, Math.abs(zMm));
          }
          if (zMm > 0 && Math.abs(u - rightEdgeU) < 0.001) {
            if (Math.abs(yMm - yNotchTarget) < 0.25) {
              minNotchRightXMm = Math.min(minNotchRightXMm, xMm);
            }
            if (Math.abs(yMm - (yNotchTarget + 3.0)) < 1.2) {
              maxHeaderRightXMm = Math.max(maxHeaderRightXMm, xMm);
            }
          }
        }
        const baseDepthMm = maxBaseZMm * 2;
        assert.ok(
          Math.abs(baseDepthMm - (spec.gussetMm + s.wallThickMm * 2)) < 0.35,
          `${spec.id} flat base depth ${baseDepthMm.toFixed(2)} mm != ${spec.gussetMm + s.wallThickMm * 2} mm`,
        );

        const notchDepthMeasured = maxHeaderRightXMm - minNotchRightXMm;
        assert.ok(
          notchDepthMeasured > 2.2 && notchDepthMeasured < 3.1,
          `${spec.id} V-tear notch depth ${notchDepthMeasured.toFixed(2)} mm should stay ~2.45 mm`,
        );
      } else {
        // Verify sculpted side-gusset coffee bag bottom has authentic recessed folds & folded heat-seal fin relief
        const bottom = scene.getObjectByName('CoffeeBagBottom');
        const bPos = bottom.geometry.getAttribute('position');
        let bMinY = Infinity;
        let bMaxY = -Infinity;
        let finCenterMinY = Infinity;
        let cavityMaxY = -Infinity;
        for (let i = 0; i < bPos.count; i++) {
          const xMm = bPos.getX(i) * 1000;
          const yMm = bPos.getY(i) * 1000;
          const zMm = bPos.getZ(i) * 1000;
          if (yMm < bMinY) bMinY = yMm;
          if (yMm > bMaxY) bMaxY = yMm;
          if (Math.abs(xMm) < spec.widthMm * 0.25 && zMm < 0 && zMm > -spec.gussetMm * 0.1) {
            if (yMm < finCenterMinY) finCenterMinY = yMm;
          }
          if (Math.abs(xMm) < spec.widthMm * 0.3 && Math.abs(zMm) > spec.gussetMm * 0.16 && Math.abs(zMm) < spec.gussetMm * 0.34) {
            if (yMm > cavityMaxY) cavityMaxY = yMm;
          }
        }
        assert.ok(Math.abs(bMinY) < 0.02, `${spec.id} standing rim sits flush on Y=0 (got ${bMinY.toFixed(4)} mm)`);
        assert.ok(
          bMaxY - bMinY > 1.4,
          `${spec.id} bottom must have recessed 3D fold/seal relief > 1.4 mm (got ${(bMaxY - bMinY).toFixed(3)} mm)`,
        );
        assert.ok(
          finCenterMinY > 0.25 && finCenterMinY < cavityMaxY - 0.25,
          `${spec.id} folded center fin (${finCenterMinY.toFixed(2)} mm) should sit proud of recessed floor (${cavityMaxY.toFixed(2)} mm) yet above Y=0`,
        );
      }

      scene.traverse((obj) => {
        if (!(obj instanceof THREE.Mesh)) return;
        const uv = obj.geometry.getAttribute('uv');
        const norm = obj.geometry.getAttribute('normal');
        for (let i = 0; i < uv.count; i++) {
          const u = uv.getX(i);
          const v = uv.getY(i);
          assert.ok(u >= -1e-4 && u <= 1 + 1e-4, `${spec.id} ${obj.name} u=${u}`);
          assert.ok(v >= -1e-4 && v <= 1 + 1e-4, `${spec.id} ${obj.name} v=${v}`);
          const nl = Math.hypot(norm.getX(i), norm.getY(i), norm.getZ(i));
          assert.ok(Math.abs(nl - 1) < 1e-2, `${spec.id} ${obj.name} normal len ${nl}`);
        }
      });
    }
  });
}
