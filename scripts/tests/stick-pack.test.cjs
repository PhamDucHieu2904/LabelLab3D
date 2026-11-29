const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const ts = require('typescript');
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

const { LAB_MODELS, LAB_MODEL_FAMILIES, getModelMaterialDefaults, filterLabModelFamilies } = loadSource(
  path.join(root, 'lib/labellab/catalog'),
);
const { parsePreferences } = loadSource(path.join(root, 'lib/labellab/preferences'));
const { createMaterialOverrides } = loadSource(path.join(root, 'lib/labellab/material-overrides'));
const { getArtworkDieline } = loadSource(path.join(root, 'lib/labellab/artwork-transform'));

test('stick-pack-18g: Draco GLB is compact, verified by SHA-256, and decodes StickBody + StickBackFin cleanly', async () => {
  const glbPath = path.join(root, 'public/models/pouches/stick-pack-18g.glb');
  const manifest = JSON.parse(fs.readFileSync(path.join(root, 'public/models/pouches/stick-pack-18g.manifest.json'), 'utf8'));
  assert.ok(fs.existsSync(glbPath));

  const bytes = fs.readFileSync(glbPath);
  assert.equal(bytes.length, manifest.bytes);
  assert.equal(hash(bytes), manifest.sha256);
  assert.ok(bytes.length <= 200_000, `stick-pack-18g.glb (${bytes.length} B) should stay lightweight <= 200 KB`);

  const { document } = parseGlb(bytes);
  assert.ok(document.extensionsRequired.includes('KHR_draco_mesh_compression'));
  assert.deepEqual(document.materials.map((m) => m.name), ['StickPackFoil']);
  assert.deepEqual(document.nodes.map((n) => n.name), ['StickBody', 'StickBackFin']);

  const decoded = await decodeDracoPrimitives(bytes);
  assert.equal(decoded.length, 2);
  assert.equal(
    decoded.reduce((sum, p) => sum + p.indices.length / 3, 0),
    manifest.compression.triangles,
  );
});

test('pouch-stick-18g registers in catalog, preferences, overrides, and 70x154mm flat dieline SVG', () => {
  const model = LAB_MODELS.find((m) => m.id === 'pouch-stick-18g');
  const family = LAB_MODEL_FAMILIES.find((f) => f.id === 'pouch-stick-18g');
  assert.ok(model && family);
  assert.equal(model.category, 'pouch');
  assert.equal(model.asset.packaging, 'pouch');
  assert.equal(family.name, 'Stick pack 1');
  assert.deepEqual(filterLabModelFamilies('', 'pouch').map((f) => f.id), ['pouch-stick-18g']);
  assert.deepEqual(filterLabModelFamilies('stick').map((f) => f.id), ['pouch-stick-18g']);

  const defaults = getModelMaterialDefaults('pouch-stick-18g');
  const prefs = parsePreferences({ modelId: 'pouch-stick-18g' });
  assert.equal(prefs.modelId, 'pouch-stick-18g');
  assert.equal(prefs.bodyColor, '#f6f5f2');
  assert.equal(prefs.roughness, 0.26);
  assert.equal(prefs.metalness, 0.08);
  assert.equal(defaults.bodyColor, '#f6f5f2');

  const tinted = parsePreferences({ modelId: 'pouch-stick-18g', bodyColor: '#1a1a1a', metalness: 0.35 });
  const ov = createMaterialOverrides(tinted, model, defaults);
  assert.equal(ov.label.color, '#1a1a1a');
  assert.equal(ov.label.metalness, 0.35);

  const dieline = getArtworkDieline('pouch-stick-18g');
  assert.equal(dieline.width, 70);
  assert.equal(dieline.height, 154);
  assert.equal(dieline.unit, 'mm');
  assert.equal(dieline.guideSrc, '/assets/dielines/pouch-stick-18g.svg');
  const svgFile = path.join(root, 'public', dieline.guideSrc);
  assert.ok(fs.existsSync(svgFile));
  const svg = fs.readFileSync(svgFile, 'utf8');
  assert.ok(svg.includes('viewBox="0 0 70 154"'));
  assert.ok(svg.includes('#ff0080'));
});
