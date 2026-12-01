const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const ts = require('typescript');

const ROOT = path.resolve(__dirname, '../..');

function createLoader(overrides = {}) {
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
      if (Object.prototype.hasOwnProperty.call(overrides, specifier)) return overrides[specifier];
      if (specifier.startsWith('@/')) return load(path.resolve(ROOT, specifier.slice(2)));
      if (specifier.startsWith('.')) return load(path.resolve(path.dirname(resolved), specifier));
      return require(specifier);
    };
    const out = ts.transpileModule(fs.readFileSync(resolved, 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true },
    }).outputText;
    loaded._compile(out, resolved);
    return loaded.exports;
  }
  return load;
}

function publicFilePath(urlPath) {
  const clean = String(urlPath).split('?')[0].replace(/^\/+/, '');
  return path.join(ROOT, 'public', clean);
}

test('HOME_FEATURED_MODELS exposes 8 multi-industry clickable cards with valid Studio links and clean WebP posters', () => {
  const load = createLoader();
  const featured = load(path.resolve(ROOT, 'lib/labellab/home-featured-models.ts'));
  const catalog = load(path.resolve(ROOT, 'lib/labellab/catalog.ts'));
  const registry = load(path.resolve(ROOT, 'lib/packaging-cad/templates/registry.ts'));

  const items = featured.HOME_FEATURED_MODELS;
  assert.equal(items.length, 8);

  const modelIds = new Set(catalog.LAB_MODELS.map((m) => m.id));
  const templateIds = new Set(registry.PACKAGING_TEMPLATES.map((tpl) => tpl.id));
  const seenIds = new Set();

  for (const item of items) {
    assert.ok(!seenIds.has(item.id), `Duplicate featured model id ${item.id}`);
    seenIds.add(item.id);
    assert.match(item.href, /^\/studio\?.+#workspace$/);
    if (item.modelId) {
      assert.ok(modelIds.has(item.modelId), `Missing featured catalog model ${item.modelId}`);
    }
    if (item.templateId) {
      assert.ok(templateIds.has(item.templateId), `Missing featured packaging template ${item.templateId}`);
    }
    assert.ok(item.poster, `Poster path missing for ${item.id}`);
    assert.ok(!item.poster.includes('?'), `Next.js <Image> local poster must not use query strings: ${item.poster}`);
    assert.ok(fs.existsSync(publicFilePath(item.poster)), `Missing featured poster on disk: ${item.poster}`);
  }
});
