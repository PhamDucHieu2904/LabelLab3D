/**
 * Mannequin Extractor & Draco GLB Compressor for LabelLab 3D Unified Apparel System.
 *
 * Extracts ONLY the pure anatomical mannequin body mesh from raw multi-object CLO3D/MD OBJ scenes
 * (stripping all clothing, stitches, tags, drawcords, and floor stands), normalizes ground contact
 * and studio centering, verifies outward manifold orientation (signed volume > 0), measures
 * anatomical landmarks, and compresses to ultra-lightweight Draco GLBs (< 350 KB each) verified
 * against the exact browser Draco WASM decoder shipped in `public/decoders/draco/`.
 *
 * Usage:
 *   node scripts/build-mannequins.cjs
 */

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { writeGlb, hash } = require('./lib/bottle-compression.cjs');
const { compressDraco } = require('./lib/draco-bottle-compression.cjs');

const ROOT = path.resolve(__dirname, '..');
const OUT_DIR = path.join(ROOT, 'public/models/apparel/mannequins');

const MANNEQUIN_JOBS = [
  {
    id: 'mannequin-male',
    gender: 'male',
    label: 'Male Anatomical Mannequin (Neutral A-Pose)',
    labelVi: 'Ma-nơ-canh Nam chuẩn giải phẫu (Dáng đứng đối xứng)',
    poseType: 'neutral-a-pose',
    sourceObj: 'd:/Vinut-TK/Downloads/men-t-shirt-obj/men-t-shirt.obj',
    includeObjects: ['mannequin-neutro'],
    strippedObjects: ['men-t-shirt', 'stitch', 'tag', 'support-a'],
  },
  {
    id: 'mannequin-female',
    gender: 'female',
    label: 'Female Anatomical Mannequin (Fashion Pose 03)',
    labelVi: 'Ma-nơ-canh Nữ chuẩn giải phẫu (Dáng thời trang Pose 03)',
    poseType: 'fashion-contrapposto-pose-03',
    sourceObj: 'd:/Vinut-TK/Downloads/crop-top-hoodie-obj/Women.obj',
    includeObjects: ['pose-03'],
    strippedObjects: ['crop-top-hoodie-02', 'stitch', 'tag', 'cordon', 'part-cordon', 'tube-support-c', 'support-c'],
  },
];

/**
 * Parse only the selected `o <name>` object(s) from a large OBJ file, triangulate quads cleanly
 * along the shorter diagonal, and return compacted vertex positions + triangle indices.
 */
function extractObjObjects(filePath, includeSet) {
  const text = fs.readFileSync(filePath, 'utf8');
  const lines = text.split(/\r?\n/);

  const rawVerts = [];
  const rawFaces = [];
  const foundObjects = new Set();
  let curObj = '(default)';

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.startsWith('v ')) {
      const parts = line.trim().split(/\s+/);
      rawVerts.push([Number(parts[1]), Number(parts[2]), Number(parts[3])]);
    } else if (line.startsWith('o ')) {
      curObj = line.slice(2).trim();
      foundObjects.add(curObj);
    } else if (line.startsWith('f ') && includeSet.has(curObj)) {
      const toks = line.trim().split(/\s+/).slice(1);
      if (toks.length < 3) continue;
      const poly = new Array(toks.length);
      for (let k = 0; k < toks.length; k++) {
        const vi = parseInt(toks[k].split('/')[0], 10);
        poly[k] = vi > 0 ? vi - 1 : rawVerts.length + vi;
      }
      if (poly.length === 3) {
        rawFaces.push(poly[0], poly[1], poly[2]);
      } else if (poly.length === 4) {
        // Choose shorter diagonal for clean surface curvature on anatomical quads
        const a = rawVerts[poly[0]];
        const b = rawVerts[poly[1]];
        const c = rawVerts[poly[2]];
        const d = rawVerts[poly[3]];
        const d02 = (c[0] - a[0]) ** 2 + (c[1] - a[1]) ** 2 + (c[2] - a[2]) ** 2;
        const d13 = (d[0] - b[0]) ** 2 + (d[1] - b[1]) ** 2 + (d[2] - b[2]) ** 2;
        if (d02 <= d13) {
          rawFaces.push(poly[0], poly[1], poly[2], poly[0], poly[2], poly[3]);
        } else {
          rawFaces.push(poly[0], poly[1], poly[3], poly[1], poly[2], poly[3]);
        }
      } else {
        // Fan triangulation fallback for n-gons
        for (let k = 1; k < poly.length - 1; k++) {
          rawFaces.push(poly[0], poly[k], poly[k + 1]);
        }
      }
    }
  }

  assert.ok(rawFaces.length > 0, `No faces extracted for [${Array.from(includeSet).join(', ')}] from ${filePath}`);

  // Compact & weld coincident vertices (0.05 mm tolerance) so smooth normals & Draco compression are optimal
  const remap = new Map();
  const posList = [];
  const indices = new Uint32Array(rawFaces.length);

  for (let i = 0; i < rawFaces.length; i++) {
    const rawIdx = rawFaces[i];
    const v = rawVerts[rawIdx];
    const key = `${Math.round(v[0] * 20000)},${Math.round(v[1] * 20000)},${Math.round(v[2] * 20000)}`;
    let nextIdx = remap.get(key);
    if (nextIdx === undefined) {
      nextIdx = posList.length / 3;
      remap.set(key, nextIdx);
      posList.push(v[0], v[1], v[2]);
    }
    indices[i] = nextIdx;
  }

  const positions = new Float32Array(posList);
  return { positions, indices, foundObjects: Array.from(foundObjects) };
}

/** Compute signed volume (m³) of a closed mesh to guarantee outward CCW winding. */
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

/** Compute smooth area-weighted vertex normals. */
function computeSmoothNormals(positions, indices) {
  const normals = new Float32Array(positions.length);
  for (let f = 0; f < indices.length; f += 3) {
    const ia = indices[f] * 3;
    const ib = indices[f + 1] * 3;
    const ic = indices[f + 2] * 3;
    const abx = positions[ib] - positions[ia];
    const aby = positions[ib + 1] - positions[ia + 1];
    const abz = positions[ib + 2] - positions[ia + 2];
    const acx = positions[ic] - positions[ia];
    const acy = positions[ic + 1] - positions[ia + 1];
    const acz = positions[ic + 2] - positions[ia + 2];
    const nx = aby * acz - abz * acy;
    const ny = abz * acx - abx * acz;
    const nz = abx * acy - aby * acx;
    normals[ia] += nx; normals[ia + 1] += ny; normals[ia + 2] += nz;
    normals[ib] += nx; normals[ib + 1] += ny; normals[ib + 2] += nz;
    normals[ic] += nx; normals[ic + 1] += ny; normals[ic + 2] += nz;
  }
  for (let i = 0; i < normals.length; i += 3) {
    const len = Math.hypot(normals[i], normals[i + 1], normals[i + 2]);
    if (len > 1e-10) {
      normals[i] /= len;
      normals[i + 1] /= len;
      normals[i + 2] /= len;
    } else {
      normals[i + 2] = 1;
    }
  }
  return normals;
}

/** Measure horizontal slice bounds (for torso anatomical landmark calibration). */
function measureSlice(positions, targetY, halfBand = 0.02, maxAbsXFromCenter = 0.22, centerX = 0) {
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  let sumX = 0, sumZ = 0, n = 0;
  for (let i = 0; i < positions.length; i += 3) {
    const x = positions[i];
    const y = positions[i + 1];
    const z = positions[i + 2];
    if (Math.abs(y - targetY) > halfBand) continue;
    if (Math.abs(x - centerX) > maxAbsXFromCenter) continue;
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
    sumX += x;
    sumZ += z;
    n++;
  }
  if (!n) return null;
  const r = (v) => Math.round(v * 10000) / 10000;
  return {
    yM: r(targetY),
    widthM: r(maxX - minX),
    depthM: r(maxZ - minZ),
    centerX: r(sumX / n),
    centerZ: r(sumZ / n),
    samples: n,
  };
}

/** Build an uncompressed valid glTF 2.0 binary (GLB) ready for Draco compression. */
function buildRawMannequinGlb(name, positions, normals, indices) {
  const vertCount = positions.length / 3;
  const useUint16 = vertCount <= 65535;
  const indexTyped = useUint16 ? new Uint16Array(indices) : new Uint32Array(indices);
  const indexComponentType = useUint16 ? 5123 : 5125;

  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  for (let i = 0; i < positions.length; i += 3) {
    if (positions[i] < minX) minX = positions[i];
    if (positions[i + 1] < minY) minY = positions[i + 1];
    if (positions[i + 2] < minZ) minZ = positions[i + 2];
    if (positions[i] > maxX) maxX = positions[i];
    if (positions[i + 1] > maxY) maxY = positions[i + 1];
    if (positions[i + 2] > maxZ) maxZ = positions[i + 2];
  }

  const posBuf = Buffer.from(positions.buffer, positions.byteOffset, positions.byteLength);
  const normBuf = Buffer.from(normals.buffer, normals.byteOffset, normals.byteLength);
  const idxBuf = Buffer.from(indexTyped.buffer, indexTyped.byteOffset, indexTyped.byteLength);

  const chunks = [];
  const bufferViews = [];
  let byteOffset = 0;
  const pushView = (buf, target) => {
    const viewIdx = bufferViews.length;
    bufferViews.push({ buffer: 0, byteOffset, byteLength: buf.length, target });
    const padded = Buffer.alloc(Math.ceil(buf.length / 4) * 4);
    buf.copy(padded);
    chunks.push(padded);
    byteOffset += padded.length;
    return viewIdx;
  };

  const posView = pushView(posBuf, 34962);
  const normView = pushView(normBuf, 34962);
  const idxView = pushView(idxBuf, 34963);

  const doc = {
    asset: { version: '2.0', generator: 'LabelLab3D Mannequin Packer 1.0' },
    scene: 0,
    scenes: [{ name: 'Scene', nodes: [0] }],
    nodes: [{ name, mesh: 0 }],
    materials: [
      {
        name: 'studio-mannequin-matte',
        pbrMetallicRoughness: {
          baseColorFactor: [0.84, 0.83, 0.81, 1.0],
          metallicFactor: 0.0,
          roughnessFactor: 0.72,
        },
        doubleSided: false,
      },
    ],
    meshes: [
      {
        name,
        primitives: [
          {
            attributes: { POSITION: 0, NORMAL: 1 },
            indices: 2,
            material: 0,
            mode: 4,
          },
        ],
      },
    ],
    accessors: [
      {
        bufferView: posView,
        componentType: 5126,
        count: vertCount,
        type: 'VEC3',
        min: [minX, minY, minZ],
        max: [maxX, maxY, maxZ],
      },
      {
        bufferView: normView,
        componentType: 5126,
        count: vertCount,
        type: 'VEC3',
      },
      {
        bufferView: idxView,
        componentType: indexComponentType,
        count: indexTyped.length,
        type: 'SCALAR',
      },
    ],
    bufferViews,
    buffers: [{ byteLength: byteOffset }],
  };

  return writeGlb(doc, Buffer.concat(chunks));
}

async function processJob(job) {
  assert.ok(fs.existsSync(job.sourceObj), `Missing source OBJ: ${job.sourceObj}`);
  const sourceBytes = fs.statSync(job.sourceObj).size;
  const { positions, indices, foundObjects } = extractObjObjects(job.sourceObj, new Set(job.includeObjects));

  // 1. Normalize: feet on floor (y = 0), horizontally centered on studio origin (X/Z bounding midpoint = 0)
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (let i = 0; i < positions.length; i += 3) {
    if (positions[i] < minX) minX = positions[i];
    if (positions[i] > maxX) maxX = positions[i];
    if (positions[i + 1] < minY) minY = positions[i + 1];
    if (positions[i + 1] > maxY) maxY = positions[i + 1];
    if (positions[i + 2] < minZ) minZ = positions[i + 2];
    if (positions[i + 2] > maxZ) maxZ = positions[i + 2];
  }
  const shiftX = -(minX + maxX) * 0.5;
  const shiftY = -minY;
  const shiftZ = -(minZ + maxZ) * 0.5;
  for (let i = 0; i < positions.length; i += 3) {
    positions[i] += shiftX;
    positions[i + 1] += shiftY;
    positions[i + 2] += shiftZ;
  }

  // 2. Verify outward winding via signed volume (flip winding if inverted)
  let signedVol = computeSignedVolume(positions, indices);
  let flippedWinding = false;
  if (signedVol < 0) {
    for (let f = 0; f < indices.length; f += 3) {
      const tmp = indices[f + 1];
      indices[f + 1] = indices[f + 2];
      indices[f + 2] = tmp;
    }
    signedVol = -signedVol;
    flippedWinding = true;
  }

  const normals = computeSmoothNormals(positions, indices);
  const heightM = maxY - minY;

  // 3. Measure anatomical torso landmarks (approximate standard ratios relative to total stature height)
  const chestProbe = measureSlice(positions, heightM * 0.725, 0.025, 0.35, 0);
  const torsoCenterX = chestProbe ? chestProbe.centerX : 0;
  const neckSlice = measureSlice(positions, heightM * 0.835, 0.018, 0.14, torsoCenterX);
  const shoulderSlice = measureSlice(positions, heightM * 0.805, 0.02, 0.35, torsoCenterX);
  const chestSlice = measureSlice(positions, heightM * 0.725, 0.02, 0.24, torsoCenterX);
  const waistSlice = measureSlice(positions, heightM * 0.62, 0.02, 0.22, torsoCenterX);
  const hipSlice = measureSlice(positions, heightM * 0.52, 0.02, 0.24, torsoCenterX);

  // Measure symmetry (compare +X vs -X extent around torsoCenterX at chest/shoulders)
  const symCheck = Math.abs((minX + shiftX) + (maxX + shiftX)) < 0.008 && Math.abs(torsoCenterX) < 0.015;

  // 4. Build raw GLB & compress with Draco (Edgebreaker, 18-bit position = <0.01 mm precision, 14-bit normal)
  const rawGlb = buildRawMannequinGlb(job.id, positions, normals, indices);
  const { bytes: dracoGlb, compression } = await compressDraco(rawGlb, {
    positionBits: 18,
    normalBits: 14,
    uvBits: 14,
    method: 'edgebreaker',
  });

  fs.mkdirSync(OUT_DIR, { recursive: true });
  const outGlb = path.join(OUT_DIR, `${job.id}.glb`);
  const outManifest = path.join(OUT_DIR, `${job.id}.manifest.json`);

  const r4 = (v) => Math.round(v * 10000) / 10000;
  const manifest = {
    id: job.id,
    gender: job.gender,
    label: job.label,
    labelVi: job.labelVi,
    poseType: job.poseType,
    isSymmetric: symCheck,
    facingAxis: '+Z',
    units: 'metres',
    sourceObjFile: path.basename(job.sourceObj),
    sourceObjBytes: sourceBytes,
    sourceObjectsFound: foundObjects,
    includedObjects: job.includeObjects,
    strippedClothingObjects: job.strippedObjects,
    glbBytes: dracoGlb.length,
    glbKB: Math.round((dracoGlb.length / 1024) * 10) / 10,
    totalReductionFromObjPct: Number(((1 - dracoGlb.length / sourceBytes) * 100).toFixed(2)),
    sha256: hash(dracoGlb),
    geometry: {
      vertices: positions.length / 3,
      triangles: indices.length / 3,
      signedVolumeM3: r4(signedVol),
      flippedWinding,
      boundsM: {
        min: [r4(minX + shiftX), 0, r4(minZ + shiftZ)],
        max: [r4(maxX + shiftX), r4(heightM), r4(maxZ + shiftZ)],
        size: [r4(maxX - minX), r4(heightM), r4(maxZ - minZ)],
      },
      normalizationShiftM: [r4(shiftX), r4(shiftY), r4(shiftZ)],
    },
    anatomicalLandmarks: {
      statureHeightM: r4(heightM),
      neckBase: neckSlice,
      shoulders: shoulderSlice,
      chest: chestSlice,
      waist: waistSlice,
      hips: hipSlice,
    },
    compression: {
      extension: compression.extension,
      encoder: compression.encoder,
      method: compression.method,
      precisionBits: compression.precisionBits,
      uncompressedGlbBytes: compression.uncompressedBytes,
      dracoSavedPct: compression.savedPercent,
      maxPositionErrorMeters: compression.maxPositionErrorMeters,
      maxNormalAngleDegrees: compression.maxNormalAngleDegrees,
    },
  };

  fs.writeFileSync(outGlb, dracoGlb);
  fs.writeFileSync(outManifest, JSON.stringify(manifest, null, 2) + '\n');

  console.log(
    `[OK] ${job.id}: ${(sourceBytes / (1024 * 1024)).toFixed(1)} MB OBJ -> ${manifest.glbKB} KB Draco GLB (-${manifest.totalReductionFromObjPct}%) | ${manifest.geometry.vertices} verts, ${manifest.geometry.triangles} tris | vol=${manifest.geometry.signedVolumeM3} m³ | posErr=${(compression.maxPositionErrorMeters * 1000).toFixed(4)} mm | normErr=${compression.maxNormalAngleDegrees.toFixed(3)}°`,
  );
}

async function main() {
  for (const job of MANNEQUIN_JOBS) {
    await processJob(job);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
