const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const THREE = require('three');
const loadSource = require('../lib/load-ts-source.cjs').createSourceLoader();
const { parseGlb } = require('../lib/bottle-compression.cjs');
const { decodeDracoPrimitives } = require('../lib/draco-bottle-compression.cjs');

const rootDir = path.resolve(__dirname, '../..');
const { LAB_MODELS } = loadSource(path.join(rootDir, 'lib/labellab/catalog.ts'));
const {
  supportsBottomPrint,
  supportsCapTopPrint,
  bottleBottomArtworkId,
  bottleCapTopArtworkId,
  ensureBottleSurfaceDecals,
  getSurfaceDecalSlot,
  CIRCLE_PRINT_GUIDE_SRC,
} = loadSource(path.join(rootDir, 'lib/viewer/surface-decals.ts'));
const { createAppearanceHandle } = loadSource(path.join(rootDir, 'lib/viewer/appearance.ts'));
const { measureProductBounds } = loadSource(path.join(rootDir, 'lib/viewer/framing.ts'));
const { getArtworkDieline } = loadSource(path.join(rootDir, 'lib/labellab/artwork-transform.ts'));
const { parseCustomProjectRecord } = loadSource(path.join(rootDir, 'lib/labellab/project-store.ts'));
const { collectPayloadAssetHashes } = loadSource(path.join(rootDir, 'lib/share/contracts.ts'));
const { DEFAULT_PREFERENCES, parsePreferences } = loadSource(path.join(rootDir, 'lib/labellab/preferences.ts'));

async function decodeGlbToGroup(fullPath) {
  const bytes = fs.readFileSync(fullPath);
  const { document: d, binary } = parseGlb(bytes);
  const { MeshoptDecoder } = await import('three/examples/jsm/libs/meshopt_decoder.module.js');
  await MeshoptDecoder.ready;
  const isDraco = (d.extensionsUsed || []).includes('KHR_draco_mesh_compression');
  const dracoMap = isDraco
    ? new Map((await decodeDracoPrimitives(bytes)).map((p) => [`${p.mi}:${p.pi}`, p]))
    : null;
  const bvCache = new Map();
  function getBv(i) {
    if (bvCache.has(i)) return bvCache.get(i);
    const bv = d.bufferViews[i];
    const ext = bv.extensions?.EXT_meshopt_compression;
    if (ext) {
      const src = new Uint8Array(binary.buffer, binary.byteOffset + (ext.byteOffset ?? 0), ext.byteLength);
      const dst = new Uint8Array(ext.count * ext.byteStride);
      MeshoptDecoder.decodeGltfBuffer(dst, ext.count, ext.byteStride, src, ext.mode, ext.filter);
      bvCache.set(i, dst);
      return dst;
    }
    const raw = new Uint8Array(binary.buffer, binary.byteOffset + (bv.byteOffset ?? 0), bv.byteLength);
    bvCache.set(i, raw);
    return raw;
  }
  const compSizes = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
  function readAcc(ai) {
    const acc = d.accessors[ai];
    const bv = d.bufferViews[acc.bufferView];
    const bytesView = getBv(acc.bufferView);
    const dv = new DataView(bytesView.buffer, bytesView.byteOffset, bytesView.byteLength);
    const comps = compSizes[acc.type];
    const ct = acc.componentType;
    const eb = ct === 5126 || ct === 5125 ? 4 : ct === 5123 || ct === 5122 ? 2 : 1;
    const stride = bv.byteStride ?? comps * eb;
    const base = acc.byteOffset ?? 0;
    const out =
      ct === 5125
        ? new Uint32Array(acc.count * comps)
        : ct === 5123
          ? new Uint16Array(acc.count * comps)
          : new Float32Array(acc.count * comps);
    for (let i = 0; i < acc.count; i += 1) {
      for (let c = 0; c < comps; c += 1) {
        const o = base + i * stride + c * eb;
        let v =
          ct === 5126
            ? dv.getFloat32(o, true)
            : ct === 5125
              ? dv.getUint32(o, true)
              : ct === 5123
                ? dv.getUint16(o, true)
                : ct === 5122
                  ? dv.getInt16(o, true)
                  : ct === 5121
                    ? dv.getUint8(o)
                    : dv.getInt8(o);
        if (acc.normalized) {
          v =
            ct === 5122
              ? Math.max(v / 32767, -1)
              : ct === 5123
                ? v / 65535
                : ct === 5120
                  ? Math.max(v / 127, -1)
                  : v / 255;
        }
        out[i * comps + c] = v;
      }
    }
    return out;
  }
  const root = new THREE.Group();
  function buildNode(idx) {
    const n = d.nodes[idx];
    let obj;
    if (n.mesh !== undefined) {
      const mDef = d.meshes[n.mesh];
      const g = new THREE.Group();
      for (let pi = 0; pi < mDef.primitives.length; pi += 1) {
        const p = mDef.primitives[pi];
        const geo = new THREE.BufferGeometry();
        if (dracoMap && dracoMap.has(`${n.mesh}:${pi}`)) {
          const dp = dracoMap.get(`${n.mesh}:${pi}`);
          geo.setAttribute('position', new THREE.BufferAttribute(dp.attributes.POSITION, 3));
          geo.setIndex(new THREE.BufferAttribute(dp.indices, 1));
        } else {
          geo.setAttribute('position', new THREE.BufferAttribute(readAcc(p.attributes.POSITION), 3));
          if (p.indices !== undefined) geo.setIndex(new THREE.BufferAttribute(readAcc(p.indices), 1));
        }
        geo.computeVertexNormals();
        const matName = d.materials?.[p.material]?.name || `mat_${p.material}`;
        const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ name: matName }));
        mesh.name = mDef.name || n.name || `m_${n.mesh}_${pi}`;
        g.add(mesh);
      }
      obj = mDef.primitives.length === 1 ? g.children[0] : g;
    } else {
      obj = new THREE.Group();
    }
    if (n.matrix) new THREE.Matrix4().fromArray(n.matrix).decompose(obj.position, obj.quaternion, obj.scale);
    else {
      if (n.translation) obj.position.fromArray(n.translation);
      if (n.rotation) obj.quaternion.fromArray(n.rotation);
      if (n.scale) obj.scale.fromArray(n.scale);
    }
    for (const c of n.children || []) obj.add(buildNode(c));
    return obj;
  }
  for (const ni of d.scenes[d.scene ?? 0].nodes) root.add(buildNode(ni));
  root.updateMatrixWorld(true);
  return root;
}

test('surface print eligibility matches user rules across the entire catalog', () => {
  const cans = LAB_MODELS.filter((m) => m.category === 'can');
  const bottles = LAB_MODELS.filter((m) => ['glass', 'pet', 'pp'].includes(m.category));
  const cups = LAB_MODELS.filter((m) => m.category === 'cup');
  const pouches = LAB_MODELS.filter((m) => m.category === 'pouch');

  assert.equal(cans.length, 6);
  assert.equal(bottles.length, 27);
  assert.ok(cups.length >= 20);
  assert.ok(pouches.length >= 1);

  for (const m of cans) {
    assert.equal(supportsBottomPrint(m.asset), true, `${m.id} must support bottom date print`);
    assert.equal(supportsCapTopPrint(m.asset), false, `${m.id} pull-tab can must NOT support cap top print`);
  }
  for (const m of bottles) {
    assert.equal(supportsBottomPrint(m.asset), true, `${m.id} must support bottom date print`);
    assert.equal(supportsCapTopPrint(m.asset), true, `${m.id} capped bottle must support cap top print`);
  }
  for (const m of [...cups, ...pouches]) {
    assert.equal(supportsBottomPrint(m.asset), false, `${m.id} must NOT support bottom date print`);
    assert.equal(supportsCapTopPrint(m.asset), false, `${m.id} must NOT support cap top print`);
  }
});

test('circular dielines and SVG alignment guide resolve cleanly for bottom and cap-top slots', () => {
  const guideFile = path.join(rootDir, 'public', CIRCLE_PRINT_GUIDE_SRC.replace(/^\//, ''));
  assert.equal(fs.existsSync(guideFile), true, 'circle-print-guide.svg must exist in public/assets/dielines');

  for (const m of LAB_MODELS.filter((x) => ['can', 'glass', 'pet', 'pp'].includes(x.category))) {
    const botDieline = getArtworkDieline(bottleBottomArtworkId(m.id));
    assert.equal(botDieline.unit, 'mm');
    assert.equal(botDieline.width, botDieline.height);
    assert.ok(botDieline.width >= 35 && botDieline.width <= 80, `${m.id} bottom dieline ${botDieline.width}mm`);
    assert.equal(botDieline.guideSrc, CIRCLE_PRINT_GUIDE_SRC);

    if (supportsCapTopPrint(m.asset)) {
      const capDieline = getArtworkDieline(bottleCapTopArtworkId(m.id));
      assert.equal(capDieline.unit, 'mm');
      assert.equal(capDieline.width, capDieline.height);
      assert.ok(capDieline.width >= 20 && capDieline.width <= 50, `${m.id} cap top dieline ${capDieline.width}mm`);
      assert.equal(capDieline.guideSrc, CIRCLE_PRINT_GUIDE_SRC);
    }
  }
});

test('conformal bottom & cap-top decals drape cleanly on representative real GLBs without altering product bounds', async () => {
  // Covers concave aluminum can, glass wide-cap, glass pull-cap, petaloid PET, square PET, and recessed-rim PP
  const sampleIds = [
    'can-320',
    'can-mango',
    'glass-280-latte',
    'glass-290-pullcap-basil',
    'pet-330-energy',
    'pet-1000-short-juice',
    'pp-500',
  ];

  for (const id of sampleIds) {
    const model = LAB_MODELS.find((m) => m.id === id);
    assert.ok(model, `missing model ${id}`);
    const root = await decodeGlbToGroup(
      path.join(rootDir, 'public', model.asset.src.split('?')[0].replace(/^\//, '')),
    );
    const boundsBefore = measureProductBounds(root);
    const rootChildrenBefore = root.children.length;

    const stats = ensureBottleSurfaceDecals(root, model.asset);
    // Idempotency: second call creates nothing new
    assert.equal(ensureBottleSurfaceDecals(root, model.asset).length, 0, `${id} decal generation must be idempotent`);
    assert.equal(root.children.length, rootChildrenBefore, `${id} root.children must remain unchanged`);

    const boundsAfter = measureProductBounds(root);
    assert.ok(boundsBefore.min.distanceTo(boundsAfter.min) < 1e-6, `${id} bounds min must stay unchanged`);
    assert.ok(boundsBefore.max.distanceTo(boundsAfter.max) < 1e-6, `${id} bounds max must stay unchanged`);

    const botStat = stats.find((s) => s.slot === 'bottom');
    assert.ok(botStat, `${id} must generate bottom decal`);
    assert.ok(botStat.hitRatio >= 0.99, `${id} bottom hitRatio ${botStat.hitRatio}`);
    assert.ok(botStat.radiusMetres >= 0.015, `${id} bottom radius ${botStat.radiusMetres}`);
    if (model.category === 'can') {
      assert.ok(botStat.verticalSpanMetres >= 0.0025, `${id} bottom decal must conform to concave can dome`);
    }

    const capStat = stats.find((s) => s.slot === 'capTop');
    if (supportsCapTopPrint(model.asset)) {
      assert.ok(capStat, `${id} must generate capTop decal`);
      assert.ok(capStat.hitRatio >= 0.99, `${id} capTop hitRatio ${capStat.hitRatio}`);
      assert.ok(capStat.radiusMetres >= 0.008, `${id} capTop radius ${capStat.radiusMetres}`);
    } else {
      assert.equal(capStat, undefined, `${id} must not generate capTop decal`);
    }

    // Verify finite positions, outward normals, valid UVs, and default-hidden state
    let foundBottom = null;
    let foundCapTop = null;
    root.traverse((node) => {
      const slot = getSurfaceDecalSlot(node);
      if (slot === 'bottom') foundBottom = node;
      if (slot === 'capTop') foundCapTop = node;
    });
    assert.ok(foundBottom);
    assert.equal(foundBottom.material.visible, false, 'empty bottom decal must start hidden');
    assert.equal(foundBottom.renderOrder, 32);

    const checkGeo = (mesh, expectSignY) => {
      const pos = mesh.geometry.getAttribute('position');
      const norm = mesh.geometry.getAttribute('normal');
      const uv = mesh.geometry.getAttribute('uv');
      assert.ok(pos.count > 100);
      let worldNySum = 0;
      const n = new THREE.Vector3();
      const normalMat = new THREE.Matrix3().getNormalMatrix(mesh.matrixWorld);
      for (let i = 0; i < pos.count; i += 1) {
        assert.ok(Number.isFinite(pos.getX(i)) && Number.isFinite(pos.getY(i)) && Number.isFinite(pos.getZ(i)));
        assert.ok(uv.getX(i) >= -1e-5 && uv.getX(i) <= 1 + 1e-5);
        assert.ok(uv.getY(i) >= -1e-5 && uv.getY(i) <= 1 + 1e-5);
        n.fromBufferAttribute(norm, i).applyMatrix3(normalMat).normalize();
        worldNySum += n.y;
      }
      const avgNy = worldNySum / pos.count;
      if (expectSignY > 0) assert.ok(avgNy > 0.7, `${id} capTop normal avgNy=${avgNy}`);
      else assert.ok(avgNy < -0.7, `${id} bottom normal avgNy=${avgNy}`);
    };

    checkGeo(foundBottom, -1);
    if (foundCapTop) {
      assert.equal(foundCapTop.material.visible, false, 'empty capTop decal must start hidden');
      assert.equal(foundCapTop.renderOrder, 32);
      checkGeo(foundCapTop, 1);
    }
  }
});

test('appearance handle keeps empty surface decals invisible and applies live roughness/metalness', async () => {
  const root = new THREE.Group();
  const bodyGeo = new THREE.CylinderGeometry(0.03, 0.03, 0.14, 32);
  const bodyMat = new THREE.MeshStandardMaterial({ name: 'aluminum-body' });
  const bodyMesh = new THREE.Mesh(bodyGeo, bodyMat);
  bodyMesh.name = 'body';
  root.add(bodyMesh);
  const asset = {
    id: 'can-fixture',
    packaging: 'can',
    materialSlots: { body: ['aluminum-body'] },
  };
  const handle = createAppearanceHandle(root, asset, { editable: true });
  await handle.apply({});
  let bottomMesh = null;
  root.traverse((n) => {
    if (getSurfaceDecalSlot(n) === 'bottom') bottomMesh = n;
  });
  assert.ok(bottomMesh);
  assert.equal(bottomMesh.material.visible, false);
  handle.setLiveOverrides({ bottom: { roughness: 0.75, metalness: 0.2 } });
  assert.equal(bottomMesh.material.roughness, 0.75);
  assert.equal(bottomMesh.material.metalness, 0.2);
  assert.equal(bottomMesh.material.visible, false, 'live finish overrides must not unhide unmapped decal');
  handle.dispose();
  bodyGeo.dispose();
  bodyMat.dispose();
});

test('preferences, project-store, and share contracts round-trip capTop & bottom artwork cleanly', () => {
  const parsedPrefs = parsePreferences({
    ...DEFAULT_PREFERENCES,
    capTopRoughness: 0.15,
    capTopMetalness: 0.9,
    bottomRoughness: 0.65,
    bottomMetalness: 0.1,
  });
  assert.equal(parsedPrefs.capTopRoughness, 0.15);
  assert.equal(parsedPrefs.capTopMetalness, 0.9);
  assert.equal(parsedPrefs.bottomRoughness, 0.65);
  assert.equal(parsedPrefs.bottomMetalness, 0.1);

  const blobA = new Blob(['png-a'], { type: 'image/png' });
  const blobB = new Blob(['png-b'], { type: 'image/png' });
  const parsedProject = parseCustomProjectRecord({
    id: 'proj-1',
    name: 'Test Bottle',
    kind: 'beverage',
    settings: parsedPrefs,
    capTopArtworkId: 'art-cap',
    capTopArtworkBlob: blobA,
    bottomArtworkId: 'art-bot',
    bottomArtworkBlob: blobB,
  });
  assert.ok(parsedProject);
  assert.equal(parsedProject.capTopArtworkId, 'art-cap');
  assert.equal(parsedProject.capTopArtworkBlob, blobA);
  assert.equal(parsedProject.bottomArtworkId, 'art-bot');
  assert.equal(parsedProject.bottomArtworkBlob, blobB);

  const hLabel = 'a'.repeat(64);
  const hCapTop = 'b'.repeat(64);
  const hBottom = 'c'.repeat(64);
  const hPackCap = 'd'.repeat(64);
  const hPackBot = 'e'.repeat(64);
  const collected = collectPayloadAssetHashes([
    {
      payload: {
        kind: 'beverage',
        settings: DEFAULT_PREFERENCES,
        labelHash: hLabel,
        capTopHash: hCapTop,
        bottomHash: hBottom,
      },
    },
    {
      payload: {
        kind: 'packaging',
        settings: DEFAULT_PREFERENCES,
        packagingParams: {},
        packedBottle: {
          modelId: 'basil-strawberry',
          capTopHash: hPackCap,
          bottomHash: hPackBot,
        },
      },
    },
  ]);
  assert.deepEqual(collected.sort(), [hLabel, hCapTop, hBottom, hPackCap, hPackBot]);
});
