const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const THREE = require('three');

const load = require('../lib/load-ts-source.cjs').createSourceLoader();
const { parseGlb } = require('../lib/bottle-compression.cjs');
const { decodeDracoPrimitives } = require('../lib/draco-bottle-compression.cjs');

const rootDir = path.resolve(__dirname, '../..');
const { prepareCanLidGeometry, isCanLidMaterial, CAN_LID_MATERIAL_NAME } = load(
  path.join(rootDir, 'lib/viewer/can-lid-geometry'),
);
const { createAppearanceHandle } = load(path.join(rootDir, 'lib/viewer/appearance'));
const { ensureBottleSurfaceDecals, supportsBottomPrint, supportsCapTopPrint } = load(
  path.join(rootDir, 'lib/viewer/surface-decals'),
);
const { LAB_MODELS, getModelMaterialDefaults } = load(path.join(rootDir, 'lib/labellab/catalog'));
const { createMaterialOverrides } = load(path.join(rootDir, 'lib/labellab/material-overrides'));
const { DEFAULT_PREFERENCES, parsePreferences, MATERIAL_PREFERENCE_KEYS } = load(
  path.join(rootDir, 'lib/labellab/preferences'),
);
const {
  CIJ_DOT_GLYPHS_5X7,
  BOTTOM_DATE_INK_SWATCHES,
  normalizeBottomDateLines,
  formatQuickDatePreset,
  computeBottomDateLayout,
} = load(path.join(rootDir, 'lib/labellab/bottom-date-canvas'));

async function loadCanSceneFromGlb(glbRelPath) {
  const bytes = fs.readFileSync(path.join(rootDir, 'public', glbRelPath.replace(/^\//, '')));
  const { document } = parseGlb(bytes);
  const decoded = await decodeDracoPrimitives(bytes);
  const scene = new THREE.Group();
  const meshes = {};

  for (const part of decoded) {
    const prim = document.meshes[part.mi].primitives[part.pi];
    const matName = document.materials[prim.material]?.name ?? `mat-${prim.material}`;
    const geometry = new THREE.BufferGeometry();
    for (const [attrName, values] of Object.entries(part.attributes)) {
      const itemSize = attrName === 'TEXCOORD_0' ? 2 : 3;
      const threeName = attrName === 'TEXCOORD_0' ? 'uv' : attrName.toLowerCase();
      geometry.setAttribute(threeName, new THREE.BufferAttribute(values, itemSize));
    }
    geometry.setIndex(new THREE.BufferAttribute(part.indices, 1));
    const material = new THREE.MeshStandardMaterial({ color: '#c0c0c0', metalness: 1, roughness: 0.22 });
    material.name = matName;
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = document.meshes[part.mi].name || matName;
    scene.add(mesh);
    meshes[matName] = mesh;
  }

  return { scene, meshes };
}

test('all 6 real aluminum can GLBs cleanly split top lid from body without losing triangles or breaking bottom decals', async () => {
  const canModels = LAB_MODELS.filter((m) => m.category === 'can');
  assert.equal(canModels.length, 6, 'expected 6 aluminum can models');

  for (const model of canModels) {
    const srcPath = model.asset.src.split('?')[0];
    const { scene, meshes } = await loadCanSceneFromGlb(srcPath);
    const bodyMesh = meshes['aluminum-body'];
    const tabMesh = meshes['aluminum-tab'];
    assert.ok(bodyMesh && tabMesh, `${model.id} has aluminum-body and aluminum-tab`);

    const sourceTriCount = bodyMesh.geometry.index.count / 3;
    const sourcePos = bodyMesh.geometry.getAttribute('position');
    const sourceBox = new THREE.Box3().setFromObject(scene);

    const prep = prepareCanLidGeometry(scene, model.asset);
    assert.equal(prep.prepared, true, `${model.id} prepared lid group`);
    assert.ok(prep.lidTriangles >= 7500, `${model.id} lid triangles (${prep.lidTriangles})`);
    assert.ok(prep.bodyTriangles >= 4000, `${model.id} body triangles (${prep.bodyTriangles})`);
    assert.equal(prep.lidTriangles + prep.bodyTriangles, sourceTriCount, `${model.id} preserves every triangle`);
    assert.equal(bodyMesh.geometry.getAttribute('position'), sourcePos, `${model.id} reuses position attribute`);
    assert.equal(bodyMesh.material.length, 2);
    assert.equal(bodyMesh.material[0].name, 'aluminum-body');
    assert.equal(bodyMesh.material[1].name, CAN_LID_MATERIAL_NAME);
    assert.equal(isCanLidMaterial(model.asset, bodyMesh.material[1]), true);
    assert.equal(isCanLidMaterial(model.asset, bodyMesh.material[0]), false);

    // Repeat call is idempotent
    const second = prepareCanLidGeometry(scene, model.asset);
    assert.equal(second.prepared, false);
    assert.equal(second.lidTriangles, prep.lidTriangles);
    assert.equal(second.bodyTriangles, prep.bodyTriangles);

    // Bounding box is bit-identical after split
    const afterBox = new THREE.Box3().setFromObject(scene);
    assert.ok(afterBox.min.distanceTo(sourceBox.min) < 1e-6);
    assert.ok(afterBox.max.distanceTo(sourceBox.max) < 1e-6);

    // Bottom decal still drapes conformally and capTop is NOT created on cans
    assert.equal(supportsBottomPrint(model.asset), true);
    assert.equal(supportsCapTopPrint(model.asset), false);
    const decals = ensureBottleSurfaceDecals(scene, model.asset);
    assert.equal(decals.length, 1, `${model.id} builds bottom decal only`);
    assert.equal(decals[0].slot, 'bottom');
    assert.ok(decals[0].hitRatio >= 0.9, `${model.id} bottom hitRatio ${decals[0].hitRatio}`);

    // Independent live material overrides for lid (cap), pull tab (tab), and outer body (body)
    const handle = createAppearanceHandle(scene, model.asset, { editable: true });
    await handle.apply(model.appearance);
    handle.setLiveOverrides({
      cap: { color: '#18181b', metalness: 0.4, roughness: 0.65 },
      tab: { color: '#eab308', metalness: 0.95, roughness: 0.18 },
      body: { color: '#dc2626', metalness: 0.85, roughness: 0.32 },
    });

    assert.equal(bodyMesh.material[0].color.getHexString(), 'dc2626', `${model.id} body color isolated`);
    assert.equal(bodyMesh.material[0].metalness, 0.85);
    assert.equal(bodyMesh.material[0].roughness, 0.32);

    assert.equal(bodyMesh.material[1].color.getHexString(), '18181b', `${model.id} lid color isolated`);
    assert.equal(bodyMesh.material[1].metalness, 0.4);
    assert.equal(bodyMesh.material[1].roughness, 0.65);

    assert.equal(tabMesh.material.color.getHexString(), 'eab308', `${model.id} pull-tab color isolated`);
    assert.equal(tabMesh.material.metalness, 0.95);
    assert.equal(tabMesh.material.roughness, 0.18);

    handle.dispose();
    scene.traverse((n) => {
      if (n instanceof THREE.Mesh) {
        n.geometry.dispose();
        (Array.isArray(n.material) ? n.material : [n.material]).forEach((m) => m.dispose());
      }
    });
  }
});

test('createMaterialOverrides emits separate cap (lid) and tab (pull-tab) edits for all cans', () => {
  const canModels = LAB_MODELS.filter((m) => m.category === 'can');
  for (const model of canModels) {
    const defaults = getModelMaterialDefaults(model.id);
    const settings = {
      ...DEFAULT_PREFERENCES,
      ...defaults,
      modelId: model.id,
      capColor: '#111827',
      capMetalness: 0.5,
      capRoughness: 0.6,
      tabColor: '#f59e0b',
      tabMetalness: 0.9,
      tabRoughness: 0.15,
    };
    const overrides = createMaterialOverrides(settings, model, defaults);
    assert.deepEqual(overrides.cap, { color: '#111827', metalness: 0.5, roughness: 0.6 });
    assert.deepEqual(overrides.tab, { color: '#f59e0b', metalness: 0.9, roughness: 0.15 });
    assert.ok(overrides.bottom, `${model.id} retains bottom override`);
    assert.equal(overrides.capTop, undefined, `${model.id} does not emit capTop override`);
  }
});

test('industrial CIJ dot-matrix date glyph table, presets, and circular safe-zone layout are well-formed', () => {
  const requiredChars = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ:/. -_,+*#()!?&%=';
  for (const ch of requiredChars) {
    const rows = CIJ_DOT_GLYPHS_5X7[ch];
    assert.ok(rows, `missing 5x7 CIJ glyph for "${ch}"`);
    assert.equal(rows.length, 7, `glyph "${ch}" has 7 rows`);
    for (const row of rows) {
      assert.equal(row.length, 5, `glyph "${ch}" row has 5 columns`);
      assert.match(row, /^[#.]{5}$/);
    }
  }
  assert.ok(BOTTOM_DATE_INK_SWATCHES.length >= 5);

  const sampleDate = new Date(2026, 11, 3, 14, 25); // 03/12/2026 14:25
  assert.equal(formatQuickDatePreset('vn', sampleDate), 'NSX 03/12/26\nHSD 03/12/27\nLOT VN01 14:25');
  assert.equal(formatQuickDatePreset('intl', sampleDate), 'MFG 03.12.26\nEXP 03.12.27\nL01A 14:25');
  assert.equal(formatQuickDatePreset('compact', sampleDate), 'EXP 03/12/2027\nLOT 2612A');

  assert.deepEqual(
    normalizeBottomDateLines('\r\n  \nNSX 03/12/26\r\nHSD 03/12/27\nLINE3\nLINE4\nLINE5'),
    ['NSX 03/12/26', 'HSD 03/12/27'],
  );

  // Verify layout stays inside circular safe zone for short & dense multi-line codes
  for (const text of ['EXP 2027', 'NSX 03/12/26\nHSD 03/12/27\nLOT VN01 14:25', 'A'.repeat(28)]) {
    const lines = normalizeBottomDateLines(text);
    const metrics = computeBottomDateLayout(lines, 1024, 1);
    assert.ok(metrics.unitPx > 0);
    const halfDiag = Math.hypot(metrics.blockWidthPx * 0.5, metrics.blockHeightPx * 0.5);
    assert.ok(
      halfDiag <= metrics.safeRadiusPx * 1.05,
      `layout diagonal ${halfDiag.toFixed(1)} fits safe circle ${metrics.safeRadiusPx.toFixed(1)}`,
    );
  }
});

test('tab and bottom date preferences round-trip cleanly and reject invalid input', () => {
  for (const key of [
    'tabColor',
    'tabMetalness',
    'tabRoughness',
    'bottomPrintMode',
    'bottomDateText',
    'bottomDateFont',
    'bottomDateColor',
    'bottomDateScale',
    'bottomDateRotation',
  ]) {
    assert.ok(MATERIAL_PREFERENCE_KEYS.includes(key), `${key} included in per-model material snapshot`);
  }

  const parsed = parsePreferences({
    modelId: 'can-mango',
    tabColor: '#EAB308',
    tabMetalness: 0.75,
    tabRoughness: 0.45,
    bottomPrintMode: 'date',
    bottomDateText: 'NSX 03/12/26\r\nHSD 03/12/27\nLOT 01\nEXTRA\nIGNORED',
    bottomDateFont: 'dot-bold',
    bottomDateColor: '#172554',
    bottomDateScale: 1.25,
    bottomDateRotation: 90,
  });

  assert.equal(parsed.tabColor, '#EAB308');
  assert.equal(parsed.tabMetalness, 0.75);
  assert.equal(parsed.tabRoughness, 0.45);
  assert.equal(parsed.bottomPrintMode, 'date');
  assert.equal(parsed.bottomDateText, 'NSX 03/12/26\nHSD 03/12/27\nLOT 01\nEXTRA');
  assert.equal(parsed.bottomDateFont, 'dot-bold');
  assert.equal(parsed.bottomDateColor, '#172554');
  assert.equal(parsed.bottomDateScale, 1.25);
  assert.equal(parsed.bottomDateRotation, 90);

  // Hostile/invalid inputs safely fall back
  const sanitized = parsePreferences({
    tabColor: 'javascript:alert(1)',
    tabMetalness: 9,
    tabRoughness: -4,
    bottomPrintMode: 'sql',
    bottomDateText: 12345,
    bottomDateFont: 'comic-sans',
    bottomDateColor: 'red',
    bottomDateScale: 99,
    bottomDateRotation: -20,
  });
  assert.equal(sanitized.tabColor, DEFAULT_PREFERENCES.tabColor);
  assert.equal(sanitized.tabMetalness, 1);
  assert.equal(sanitized.tabRoughness, 0);
  assert.equal(sanitized.bottomPrintMode, 'date');
  assert.equal(sanitized.bottomDateText, '');
  assert.equal(sanitized.bottomDateFont, 'dot-matrix');
  assert.equal(sanitized.bottomDateColor, DEFAULT_PREFERENCES.bottomDateColor);
  assert.equal(sanitized.bottomDateScale, 1.5);
  assert.equal(sanitized.bottomDateRotation, 0);
});
