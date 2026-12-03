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

test('HOME_FEATURED_MODELS exposes 4 multi-industry clickable cards with valid Studio links and clean WebP posters', () => {
  const load = createLoader();
  const featured = load(path.resolve(ROOT, 'lib/labellab/home-featured-models.ts'));
  const catalog = load(path.resolve(ROOT, 'lib/labellab/catalog.ts'));
  const registry = load(path.resolve(ROOT, 'lib/packaging-cad/templates/registry.ts'));

  const items = featured.HOME_FEATURED_MODELS;
  assert.equal(items.length, 4);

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

test('HYPERDES_PROMO_SLIDES exposes 3 bilingual HyperDes tool banners with valid URLs, full logo, and WebP assets', () => {
  const load = createLoader();
  const promos = load(path.resolve(ROOT, 'lib/labellab/hyperdes-promos.ts'));
  const slides = promos.HYPERDES_PROMO_SLIDES;

  assert.equal(slides.length, 3);
  assert.ok(promos.HYPERDES_FULL_LOGO.endsWith('hyperdes-logo.svg'));
  assert.ok(fs.existsSync(publicFilePath(promos.HYPERDES_FULL_LOGO)), 'Missing full HyperDes logo SVG on disk');

  const expectedPaths = [
    ['/tools/ai-image-upscaler/', '/en/tools/ai-image-upscaler/'],
    ['/tools/barcode-generator/', '/en/tools/barcode-generator/'],
    ['/prompts/', '/en/prompts/'],
  ];

  slides.forEach((slide, index) => {
    const [viPath, enPath] = expectedPaths[index];
    assert.equal(slide.hrefVi, `https://hyperdes.com${viPath}`);
    assert.equal(slide.hrefEn, `https://hyperdes.com${enPath}`);
    assert.equal(slide.secondaryCtaVi, 'Tất cả công cụ');
    assert.equal(slide.secondaryCtaEn, 'All Tools');
    assert.equal(slide.secondaryHrefVi, 'https://hyperdes.com/tools/');
    assert.equal(slide.secondaryHrefEn, 'https://hyperdes.com/en/tools/');
    assert.ok(slide.banner.endsWith('.webp'), `Banner must be WebP: ${slide.banner}`);
    assert.ok(fs.existsSync(publicFilePath(slide.banner)), `Missing HyperDes banner file on disk: ${slide.banner}`);
  });
});

test('HyperDesPromoCard CSS overrides globals.css .home-card > * cascade regardless of production stylesheet order', () => {
  const tsx = fs.readFileSync(path.resolve(ROOT, 'components/labellab/HyperDesPromoCard.tsx'), 'utf8');
  const css = fs.readFileSync(path.resolve(ROOT, 'components/labellab/HyperDesPromoCard.module.css'), 'utf8');

  assert.doesNotMatch(tsx, /\bhome-promo-card\b/, 'Legacy .home-promo-card class overrides background/color in prod CSS');
  assert.match(css, /\.card\.card\s*\{/, '.card must beat .home-card specificity (0,2,0 > 0,1,0)');
  assert.match(css, /\.card\s*>\s*\.mediaStage\s*\{/, '.mediaStage must beat .home-card > * specificity so banners keep height');
  assert.match(css, /\.card\s*>\s*\.scrim\s*\{/, '.scrim must beat .home-card > * specificity');
  assert.match(css, /\.card\s*>\s*\.content\s*\{/, '.content must beat .home-card > * specificity');
  assert.match(css, /\.card\s*>\s*\.controls\s*\{/, '.controls must beat .home-card > * specificity');
});
