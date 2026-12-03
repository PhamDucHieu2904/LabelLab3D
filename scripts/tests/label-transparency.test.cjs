const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const THREE = require('three');
const loadSource = require('../lib/load-ts-source.cjs').createSourceLoader();

const rootDir = path.resolve(__dirname, '../..');
const { LAB_MODELS } = loadSource(path.join(rootDir, 'lib/labellab/catalog.ts'));
const {
  FILM_LABEL_ALPHA_TEST,
  supportsTransparentFilmLabel,
  configureTransparentFilmLabelMaterial,
} = loadSource(path.join(rootDir, 'lib/viewer/label-transparency.ts'));
const { createAppearanceHandle } = loadSource(path.join(rootDir, 'lib/viewer/appearance.ts'));

test('only 290 mL and 485 mL glass bottles (plus cups/cartons/pouches) use opaque paper labels', () => {
  const paperBottleIds = new Set([
    'basil-strawberry',
    'glass-290-chia',
    'glass-290-milk',
    'glass-290-pullcap-basil',
    'glass-290-pullcap-chia',
    'glass-290-pullcap-milk',
    'glass-485-milk',
  ]);

  for (const model of LAB_MODELS) {
    const supports = supportsTransparentFilmLabel(model.asset);
    if (model.category === 'cup' || model.category === 'pouch' || model.category === 'carton') {
      assert.equal(supports, false, `${model.id} (${model.category}) should keep opaque label background`);
    } else if (paperBottleIds.has(model.id)) {
      assert.equal(supports, false, `${model.id} is a paper-label bottle and must stay opaque`);
    } else {
      assert.equal(supports, true, `${model.id} (${model.category}) should support transparent film labels`);
    }
  }
});

test('configureTransparentFilmLabelMaterial configures alpha cutout only for film labels with artwork', () => {
  const canAsset = LAB_MODELS.find((m) => m.id === 'can-320').asset;
  const petAsset = LAB_MODELS.find((m) => m.id === 'pet-350-juice').asset;
  const glass300Asset = LAB_MODELS.find((m) => m.id === 'glass-300-milk').asset;
  const glass290Asset = LAB_MODELS.find((m) => m.id === 'glass-290-milk').asset;
  const glass485Asset = LAB_MODELS.find((m) => m.id === 'glass-485-milk').asset;

  // Blank can label stays opaque.
  const blankCanMat = new THREE.MeshPhysicalMaterial({ transparent: false, depthWrite: true });
  assert.equal(configureTransparentFilmLabelMaterial(blankCanMat, canAsset, { hasCustomMap: false }), false);
  assert.equal(blankCanMat.transparent, false);
  assert.equal(blankCanMat.alphaTest, 0);

  // Printed can film label enables alpha blending + cutout with depthWrite=false over metallic body.
  const printedCanMat = new THREE.MeshPhysicalMaterial({ transparent: false, depthWrite: true });
  assert.equal(configureTransparentFilmLabelMaterial(printedCanMat, canAsset, { hasCustomMap: true }), true);
  assert.equal(printedCanMat.transparent, true);
  assert.equal(printedCanMat.alphaTest, FILM_LABEL_ALPHA_TEST);
  assert.equal(printedCanMat.depthWrite, false);
  assert.equal(printedCanMat.side, THREE.FrontSide);
  assert.equal(printedCanMat.polygonOffset, true);

  // Printed PET and 300 mL glass film labels enable alpha cutout while retaining depthWrite=true.
  for (const asset of [petAsset, glass300Asset]) {
    const mat = new THREE.MeshStandardMaterial({ transparent: false, depthWrite: true });
    assert.equal(configureTransparentFilmLabelMaterial(mat, asset, { hasCustomMap: true }), true);
    assert.equal(mat.transparent, true);
    assert.equal(mat.alphaTest, FILM_LABEL_ALPHA_TEST);
    assert.equal(mat.depthWrite, true);
  }

  // Printed 290 mL and 485 mL paper labels stay opaque.
  for (const asset of [glass290Asset, glass485Asset]) {
    const mat = new THREE.MeshStandardMaterial({ transparent: false, depthWrite: true });
    assert.equal(configureTransparentFilmLabelMaterial(mat, asset, { hasCustomMap: true }), false);
    assert.equal(mat.transparent, false);
    assert.equal(mat.alphaTest, 0);
  }
});

test('createAppearanceHandle enables transparent film rendering on can-320 when artwork is applied and restores opaque blank when cleared', async () => {
  const canModel = LAB_MODELS.find((m) => m.id === 'can-320');
  const root = new THREE.Group();
  const bodyMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(0.029, 0.029, 0.145, 16),
    new THREE.MeshPhysicalMaterial({ name: 'aluminum-body', metalness: 1, roughness: 0.22 }),
  );
  bodyMesh.name = 'body';
  const labelMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(0.0291, 0.0291, 0.12, 16),
    new THREE.MeshPhysicalMaterial({ name: 'printed-label', metalness: 0.18, roughness: 0.28 }),
  );
  labelMesh.name = 'label';
  root.add(bodyMesh, labelMesh);

  const originalLoadAsync = THREE.TextureLoader.prototype.loadAsync;
  THREE.TextureLoader.prototype.loadAsync = async function () {
    return new THREE.DataTexture(new Uint8Array([255, 255, 255, 0]), 1, 1);
  };
  const handle = createAppearanceHandle(root, canModel.asset, { editable: true });
  try {
    // Blank state: label stays opaque.
    await handle.apply(canModel.appearance);
    assert.equal(labelMesh.material.transparent, false);
    assert.equal(labelMesh.material.alphaTest, 0);
    assert.equal(labelMesh.renderOrder, 0);

    // Artwork applied: label enables alpha transparency over metallic aluminum-body.
    await handle.apply({
      ...canModel.appearance,
      slots: {
        ...canModel.appearance.slots,
        label: {
          ...canModel.appearance.slots.label,
          baseColorMap: '/mock/rebel-transparent.png',
        },
      },
    });
    assert.equal(labelMesh.material.transparent, true);
    assert.equal(labelMesh.material.alphaTest, FILM_LABEL_ALPHA_TEST);
    assert.equal(labelMesh.material.depthWrite, false);
    assert.equal(labelMesh.renderOrder, 30);

    // Clearing artwork restores opaque blank wrap.
    await handle.apply(canModel.appearance);
    assert.equal(labelMesh.material.transparent, false);
    assert.equal(labelMesh.material.alphaTest, 0);
    assert.equal(labelMesh.renderOrder, 0);
  } finally {
    THREE.TextureLoader.prototype.loadAsync = originalLoadAsync;
    handle.dispose();
    bodyMesh.geometry.dispose();
    bodyMesh.material.dispose();
    labelMesh.geometry.dispose();
    labelMesh.material.dispose();
  }
});
