const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const ts = require('typescript');
const THREE = require('three');

const root = path.resolve(__dirname, '../..');

function loadTsModule(relativePath, cache = new Map()) {
  const filename = path.resolve(root, relativePath);
  if (cache.has(filename)) return cache.get(filename).exports;
  const loaded = new Module(filename, module);
  loaded.filename = filename;
  loaded.paths = module.paths;
  cache.set(filename, loaded);
  const nativeRequire = loaded.require.bind(loaded);
  loaded.require = (specifier) => {
    if (specifier.startsWith('@/')) {
      const target = path.join(root, `${specifier.slice(2)}.ts`);
      return loadTsModule(path.relative(root, target), cache);
    }
    if (specifier.startsWith('.')) {
      const candidateTs = path.resolve(path.dirname(filename), `${specifier}.ts`);
      if (fs.existsSync(candidateTs)) {
        return loadTsModule(path.relative(root, candidateTs), cache);
      }
    }
    return nativeRequire(specifier);
  };
  const source = fs.readFileSync(filename, 'utf8');
  const compiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
    },
  }).outputText;
  loaded._compile(compiled, filename);
  return loaded.exports;
}

test('model-prefetch deduplicates concurrent downloads and returns detach-safe slices', async () => {
  const originalFetch = global.fetch;
  let fetchCalls = 0;
  global.fetch = async () => {
    fetchCalls += 1;
    await new Promise((r) => setTimeout(r, 15));
    const bytes = new Uint8Array([0x67, 0x6c, 0x54, 0x46, 1, 2, 3, 4]);
    return {
      ok: true,
      status: 200,
      arrayBuffer: async () => bytes.buffer,
    };
  };
  try {
    const prefetch = loadTsModule('lib/viewer/model-prefetch.ts');
    const [bufA, bufB] = await Promise.all([
      prefetch.fetchModelArrayBuffer('/models/cans/can-330.glb'),
      prefetch.fetchModelArrayBuffer('/models/cans/can-330.glb'),
    ]);
    assert.equal(fetchCalls, 1, 'concurrent requests for same GLB share one HTTP fetch');
    assert.equal(bufA.byteLength, 8);
    assert.equal(bufB.byteLength, 8);
    assert.equal(bufA !== bufB, true, 'each caller receives an independent ArrayBuffer slice');

    // Subsequent warm fetch hits RAM cache with 0 network calls.
    const bufC = await prefetch.fetchModelArrayBuffer('/models/cans/can-330.glb');
    assert.equal(fetchCalls, 1, 'warm fetch resolves from in-memory LRU cache');
    assert.equal(bufC.byteLength, 8);
    assert.equal(prefetch.getModelPrefetchDiagnostics().entries, 1);
  } finally {
    global.fetch = originalFetch;
  }
});

test('pooled-appearance park() keeps active default appearance warm while trimming inactive variants', async () => {
  const { createPooledAppearanceHandle } = loadTsModule('lib/viewer/pooled-appearance.ts');
  const group = new THREE.Group();
  const mesh = new THREE.Mesh(
    new THREE.CylinderGeometry(0.03, 0.03, 0.12, 16),
    new THREE.MeshPhysicalMaterial({ name: 'Label', color: '#ffffff' }),
  );
  mesh.name = 'Label';
  group.add(mesh);

  const asset = {
    id: 'test-can',
    name: 'Test Can',
    packaging: 'can',
    src: '/models/cans/can-330.glb',
    materialSlots: { label: ['Label'] },
  };

  const pool = createPooledAppearanceHandle(group, asset, { editable: true, capacity: 4 });
  await pool.apply(undefined);
  assert.equal(pool.has(undefined), true);

  pool.park();
  assert.equal(pool.has(undefined), true, 'park() preserves committed base appearance in GPU pool');
  pool.dispose();
  mesh.geometry.dispose();
});

test('measureProductBounds scalar register loop matches Three.js Box3 exactly on rotated/scaled hierarchies', () => {
  const { measureProductBounds } = loadTsModule('lib/viewer/framing.ts');
  const parent = new THREE.Group();
  parent.position.set(0.12, -0.05, 0.08);
  parent.rotation.set(0.25, -0.6, 0.15);
  parent.scale.set(1.2, 0.9, 1.05);

  const geo = new THREE.TorusKnotGeometry(0.04, 0.012, 96, 16);
  const child = new THREE.Mesh(geo, new THREE.MeshStandardMaterial());
  child.rotation.set(-0.4, 0.7, 0.3);
  parent.add(child);
  parent.updateMatrixWorld(true);

  const fastBounds = measureProductBounds(parent);
  const refBounds = new THREE.Box3().setFromObject(parent, true);

  assert.ok(fastBounds.min.distanceTo(refBounds.min) < 1e-6);
  assert.ok(fastBounds.max.distanceTo(refBounds.max) < 1e-6);
  geo.dispose();
});

test('packaging thumbnail-renderer exposes incremental and idle warmup helpers safely in SSR/Node', () => {
  const thumb = loadTsModule('lib/packaging-cad/thumbnail-renderer.ts');
  assert.deepEqual(thumb.getCachedPackagingThumbnails([]), {});
  const unsub = thumb.subscribePackagingTemplateThumbnails(() => {}, []);
  assert.equal(typeof unsub, 'function');
  unsub();
  const cancelWarm = thumb.warmPackagingTemplateThumbnailsIdle([]);
  assert.equal(typeof cancelWarm, 'function');
  cancelWarm();
});
