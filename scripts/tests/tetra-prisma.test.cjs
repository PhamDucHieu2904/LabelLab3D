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
const { getBeverageFootprintMm } = loadSource(path.join(root, 'lib/packaging-cad/pack-layout'));
const { domainForModelCategory } = loadSource(path.join(root, 'lib/domains/registry'));

test('tetra-prisma-1000ml: Draco GLB is compact, verified by SHA-256, and decodes all 4 CAD parts cleanly', async () => {
  const glbPath = path.join(root, 'public/models/cartons/tetra-prisma-1000ml.glb');
  const manifest = JSON.parse(
    fs.readFileSync(path.join(root, 'public/models/cartons/tetra-prisma-1000ml.manifest.json'), 'utf8'),
  );
  assert.ok(fs.existsSync(glbPath));

  const bytes = fs.readFileSync(glbPath);
  assert.equal(bytes.length, manifest.bytes);
  assert.equal(hash(bytes), manifest.sha256);
  assert.ok(bytes.length <= 350_000, `tetra-prisma-1000ml.glb (${bytes.length} B) should stay lightweight <= 350 KB`);

  const { document } = parseGlb(bytes);
  assert.ok(document.extensionsRequired.includes('KHR_draco_mesh_compression'));
  assert.deepEqual(document.materials.map((m) => m.name), ['Carton', 'CartonCutEdge', 'PlasticCap']);
  assert.deepEqual(document.nodes.map((n) => n.name), [
    'CartonBody',
    'CartonTopFinAndEars',
    'CartonCutEdges',
    'HeliCap26Pro',
  ]);
  assert.equal(document.images?.length, 1, 'embedded paperboard micro-normal PNG is preserved');

  const decoded = await decodeDracoPrimitives(bytes);
  assert.equal(decoded.length, 4);
  assert.equal(
    decoded.reduce((sum, p) => sum + p.indices.length / 3, 0),
    manifest.compression.triangles,
  );
});

test('tetra-prisma-1000ml registers in catalog, overrides, 260x305mm dieline SVG, and packaging footprint', () => {
  const model = LAB_MODELS.find((m) => m.id === 'tetra-prisma-1000ml');
  const family = LAB_MODEL_FAMILIES.find((f) => f.id === 'tetra-prisma-1000ml');
  assert.ok(model && family);
  assert.equal(model.category, 'carton');
  assert.equal(model.asset.packaging, 'carton');
  assert.equal(model.asset.volumeMl, 1000);
  assert.equal(family.name, 'Tetra Prisma 1L');
  assert.equal(domainForModelCategory(model.category), 'cups-pouches');
  assert.deepEqual(filterLabModelFamilies('', 'carton').map((f) => f.id), ['tetra-prisma-1000ml']);
  assert.deepEqual(filterLabModelFamilies('tetra prisma').map((f) => f.id), ['tetra-prisma-1000ml']);

  const defaults = getModelMaterialDefaults('tetra-prisma-1000ml');
  const prefs = parsePreferences({ modelId: 'tetra-prisma-1000ml' });
  assert.equal(prefs.modelId, 'tetra-prisma-1000ml');
  assert.equal(prefs.bodyColor, '#fbfbfa');
  assert.equal(prefs.capColor, '#f7f8f8');
  assert.equal(prefs.capMetalness, 0);
  assert.equal(prefs.roughness, 0.42);
  assert.equal(defaults.bodyColor, '#fbfbfa');

  const tinted = parsePreferences({
    modelId: 'tetra-prisma-1000ml',
    bodyColor: '#15803d',
    capColor: '#0f172a',
    roughness: 0.25,
  });
  const ov = createMaterialOverrides(tinted, model, defaults);
  assert.equal(ov.label.color, '#15803d');
  assert.equal(ov.label.roughness, 0.25);
  assert.equal(ov.cap.color, '#0f172a');

  const dieline = getArtworkDieline('tetra-prisma-1000ml');
  assert.equal(dieline.width, 260);
  assert.equal(dieline.height, 305);
  assert.equal(dieline.unit, 'mm');
  assert.equal(dieline.guideSrc, '/assets/dielines/tetra-prisma-1000ml.svg');
  const svgFile = path.join(root, 'public', dieline.guideSrc);
  assert.ok(fs.existsSync(svgFile));
  const svg = fs.readFileSync(svgFile, 'utf8');
  assert.ok(svg.includes('viewBox="0 0 260 305"'));
  assert.ok(svg.includes('#ff0080'));

  const fp = getBeverageFootprintMm('tetra-prisma-1000ml', 1000);
  assert.equal(fp.diameterXMm, 79);
  assert.equal(fp.diameterZMm, 74.5);
  assert.equal(fp.heightMm, 241.6);
});
