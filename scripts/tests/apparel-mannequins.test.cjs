const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { parseGlb, hash } = require('../lib/bottle-compression.cjs');
const { decodeDracoPrimitives } = require('../lib/draco-bottle-compression.cjs');

const ROOT = path.resolve(__dirname, '../..');
const MANNEQUIN_DIR = path.join(ROOT, 'public/models/apparel/mannequins');

function computeSignedVolume(positions, indices) {
  let vol6 = 0;
  for (let f = 0; f < indices.length; f += 3) {
    const a = indices[f] * 3;
    const b = indices[f + 1] * 3;
    const c = indices[f + 2] * 3;
    const ax = positions[a], ay = positions[a + 1], az = positions[a + 2];
    const bx = positions[b], by = positions[b + 1], bz = positions[b + 2];
    const cx = positions[c], cy = positions[c + 1], cz = positions[c + 2];
    vol6 += ax * (by * cz - bz * cy) + ay * (bz * cx - bx * cz) + az * (bx * cy - by * cx);
  }
  return vol6 / 6;
}

test('Male & Female anatomical mannequins are stripped of clothing, Draco-compressed (<120 KB), SHA-verified, grounded, and outward-manifold', async () => {
  const expected = [
    { id: 'mannequin-male', gender: 'male', minTris: 25000, minHeight: 1.75, maxHeight: 2.0, symmetric: true },
    { id: 'mannequin-female', gender: 'female', minTris: 30000, minHeight: 1.65, maxHeight: 1.95, symmetric: false },
  ];

  for (const spec of expected) {
    const glbPath = path.join(MANNEQUIN_DIR, `${spec.id}.glb`);
    const manifestPath = path.join(MANNEQUIN_DIR, `${spec.id}.manifest.json`);
    assert.ok(fs.existsSync(glbPath), `Missing ${glbPath}`);
    assert.ok(fs.existsSync(manifestPath), `Missing ${manifestPath}`);

    const bytes = fs.readFileSync(glbPath);
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));

    // 1. Compact web download budget (< 120 KB!) & SHA-256 integrity
    assert.ok(bytes.length < 120 * 1024, `${spec.id} exceeded 120 KB (${bytes.length} bytes)`);
    assert.equal(hash(bytes), manifest.sha256, `${spec.id} SHA-256 mismatch`);
    assert.equal(manifest.gender, spec.gender);
    assert.equal(manifest.isSymmetric, spec.symmetric);

    // 2. Strictly 1 single pure body node/mesh — zero clothing, stitch, tag, or stand meshes!
    const { document } = parseGlb(bytes);
    assert.equal(document.nodes.length, 1, `${spec.id} must contain strictly 1 mannequin node`);
    assert.equal(document.meshes.length, 1, `${spec.id} must contain strictly 1 mannequin mesh`);
    assert.equal(document.nodes[0].name, spec.id);
    assert.ok(document.extensionsRequired.includes('KHR_draco_mesh_compression'));

    // 3. Decode with the exact browser Draco WASM decoder shipped in public/decoders/draco/
    const decoded = await decodeDracoPrimitives(bytes);
    assert.equal(decoded.length, 1);
    const { indices, attributes } = decoded[0];
    assert.ok(attributes.POSITION && attributes.NORMAL, `${spec.id} must have POSITION and NORMAL`);
    assert.ok(indices.length / 3 >= spec.minTris, `${spec.id} triangle count too low`);

    // 4. Verify grounded feet (minY ≈ 0), plausible human stature height, and positive outward signed volume!
    const pos = attributes.POSITION;
    let minY = Infinity, maxY = -Infinity;
    for (let i = 1; i < pos.length; i += 3) {
      if (pos[i] < minY) minY = pos[i];
      if (pos[i] > maxY) maxY = pos[i];
    }
    assert.ok(Math.abs(minY) < 0.002, `${spec.id} feet not grounded at y=0 (minY=${minY})`);
    assert.ok(maxY >= spec.minHeight && maxY <= spec.maxHeight, `${spec.id} stature out of range (${maxY} m)`);

    const vol = computeSignedVolume(pos, indices);
    assert.ok(vol > 0.03 && vol < 0.15, `${spec.id} signed volume implausible or inverted (${vol} m³)`);
  }
});
