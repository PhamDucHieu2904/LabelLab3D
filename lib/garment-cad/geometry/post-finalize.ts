import type { PieceMaterialRole } from '../core/types';
import { clamp, lerp } from '../core/curve-math';
import type { CompiledGarmentMesh } from '../meshing/seam-sampler';
import type { ClothSolveResult } from '../physics/xpbd-solver';

export interface RoleMeshBuffers {
  readonly role: PieceMaterialRole;
  readonly indices: Uint32Array;
}

export interface FinalizedGarmentBuffers {
  readonly vertCount: number;
  readonly positions: Float32Array;
  readonly normals: Float32Array;
  readonly uvs: Float32Array;
  /** Baked Fold/Crease Ambient Occlusion RGB vertex colors (white = ridge, shaded = crease/cavity). */
  readonly outerColors: Float32Array;
  /** Diagnostic distinct-per-piece pastel RGB colors (for CAD seam inspection mode). */
  readonly diagnosticColors: Float32Array;
  /** Harmonic [0..1] pin weights (0 at collar/upper shoulders -> 1 at open hems/cuffs) for GPU Wind shader. */
  readonly pinWeights: Float32Array;
  /** Outer triangle index buffers grouped cleanly by material role (`body`, `sleeve`, `collar-rib`, ...). */
  readonly outerRoleGroups: readonly RoleMeshBuffers[];
  /** Unified outer triangle indices across all roles (for wireframe / sew-up interpolation). */
  readonly allOuterIndices: Uint32Array;
  /** Solid inward-offset interior lining buffers (reversed winding, FrontSide), split by material role. */
  readonly innerPositions: Float32Array;
  readonly innerNormals: Float32Array;
  readonly innerColors: Float32Array;
  readonly innerIndices: Uint32Array;
  readonly innerRoleGroups: readonly RoleMeshBuffers[];
  /** Rounded 4-ring semicircular bevel lips along EVERY true open garment rim (`open-hem`, `open-cuff`, `open-neck`), split by role. */
  readonly rimPositions: Float32Array;
  readonly rimNormals: Float32Array;
  readonly rimUvs: Float32Array;
  readonly rimColors: Float32Array;
  readonly rimIndices: Uint32Array;
  readonly rimRoleGroups: readonly RoleMeshBuffers[];
  /** 3D LineSegments positions tracing every sewn seam edge (for CAD seam inspection). */
  readonly seamLinePositions: Float32Array;
  /** World bounding box `[minX, minY, minZ, maxX, maxY, maxZ]` in metres. */
  readonly bounds: readonly [number, number, number, number, number, number];
}

const DIAGNOSTIC_PALETTE: ReadonlyArray<readonly [number, number, number]> = [
  [0.36, 0.64, 0.96], // Front: sky blue
  [0.32, 0.78, 0.62], // Back: emerald mint
  [0.95, 0.58, 0.34], // Left Sleeve: warm coral
  [0.92, 0.76, 0.28], // Right Sleeve: golden amber
  [0.72, 0.52, 0.94], // Collar Rib: soft violet
  [0.92, 0.45, 0.68], // Extra piece: rose
];

/** Compute smooth area-weighted vertex normals for a triangle soup. */
export function computeVertexNormals(
  positions: Float32Array,
  indices: Uint32Array,
): Float32Array {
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
    normals[ia] += nx;
    normals[ia + 1] += ny;
    normals[ia + 2] += nz;
    normals[ib] += nx;
    normals[ib + 1] += ny;
    normals[ib + 2] += nz;
    normals[ic] += nx;
    normals[ic + 1] += ny;
    normals[ic + 2] += nz;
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

/**
 * Universal Template-Agnostic Post-Solve Finalizer:
 * Turns ANY solved single-sheet 3D cloth mesh into a studio-grade solid garment with:
 *  1) Watertight seam-welded normals (preserving subtle 14% tactile seam definition)
 *  2) Baked discrete-curvature Fold/Crease Ambient Occlusion
 *  3) Harmonic pin weights (ready for 0% CPU GPU Wind/Waves shader)
 *  4) Solid inward-offset interior cotton lining scaled to physical fabric GSM thickness
 *  5) Rounded 4-ring bevel lips along EVERY declared open rim (`open-hem`, `open-cuff`, `open-neck`)
 *  6) 3D seam overlay segments
 */
export function finalizeGarmentGeometry(
  compiled: CompiledGarmentMesh,
  solved: ClothSolveResult,
): FinalizedGarmentBuffers {
  const { vertCount, indices, uvs, pieceOfVert, pieces, openRimEdges, blueprint } = compiled;
  const positions = new Float32Array(solved.settledPositions);
  const seamClusters = solved.seamClusters;

  // 1. Compute smooth vertex normals & weld across all seam clusters (86% blend keeps subtle seam ridge!)
  const normals = computeVertexNormals(positions, indices);
  for (let ci = 0; ci < seamClusters.length; ci++) {
    const members = seamClusters[ci].members;
    let ax = 0;
    let ay = 0;
    let az = 0;
    for (let k = 0; k < members.length; k++) {
      const m3 = members[k] * 3;
      ax += normals[m3];
      ay += normals[m3 + 1];
      az += normals[m3 + 2];
    }
    const len = Math.hypot(ax, ay, az);
    if (len < 1e-7) continue;
    ax /= len;
    ay /= len;
    az /= len;
    for (let k = 0; k < members.length; k++) {
      const m3 = members[k] * 3;
      const nx = lerp(normals[m3], ax, 0.86);
      const ny = lerp(normals[m3 + 1], ay, 0.86);
      const nz = lerp(normals[m3 + 2], az, 0.86);
      const nl = Math.max(1e-7, Math.hypot(nx, ny, nz));
      normals[m3] = nx / nl;
      normals[m3 + 1] = ny / nl;
      normals[m3 + 2] = nz / nl;
    }
  }

  // Build vertex adjacency once for Fold AO & Harmonic Pin Weights
  const adjSets: Array<Set<number>> = Array.from({ length: vertCount }, () => new Set<number>());
  for (let f = 0; f < indices.length; f += 3) {
    const a = indices[f];
    const b = indices[f + 1];
    const c = indices[f + 2];
    adjSets[a].add(b);
    adjSets[a].add(c);
    adjSets[b].add(a);
    adjSets[b].add(c);
    adjSets[c].add(a);
    adjSets[c].add(b);
  }
  const adj = adjSets.map((s) => Array.from(s));

  // Mark seam vertices for subtle seam-line micro-AO (makes Raglan & armhole seams read crisply!)
  const isSeamVert = new Uint8Array(vertCount);
  for (let ci = 0; ci < seamClusters.length; ci++) {
    const m = seamClusters[ci].members;
    for (let k = 0; k < m.length; k++) isSeamVert[m[k]] = 1;
  }

  // 2. Discrete-curvature Fold & Cavity Ambient Occlusion + Diagnostic Piece Colors
  const outerColors = new Float32Array(vertCount * 3);
  const diagnosticColors = new Float32Array(vertCount * 3);
  let minX = Infinity;
  let minY = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let maxZ = -Infinity;

  for (let i = 0; i < vertCount; i++) {
    const i3 = i * 3;
    const px = positions[i3];
    const py = positions[i3 + 1];
    const pz = positions[i3 + 2];
    if (px < minX) minX = px;
    if (py < minY) minY = py;
    if (pz < minZ) minZ = pz;
    if (px > maxX) maxX = px;
    if (py > maxY) maxY = py;
    if (pz > maxZ) maxZ = pz;

    const nbrs = adj[i];
    let valleyAO = 1.0;
    if (nbrs.length > 0) {
      let sx = 0;
      let sy = 0;
      let sz = 0;
      for (let k = 0; k < nbrs.length; k++) {
        const n3 = nbrs[k] * 3;
        sx += positions[n3];
        sy += positions[n3 + 1];
        sz += positions[n3 + 2];
      }
      const inv = 1 / nbrs.length;
      const lapX = sx * inv - px;
      const lapY = sy * inv - py;
      const lapZ = sz * inv - pz;
      // Positive dot(laplacian, outwardNormal) => concave valley/crease!
      const concavity = lapX * normals[i3] + lapY * normals[i3 + 1] + lapZ * normals[i3 + 2];
      valleyAO = clamp(1.0 - Math.max(0, concavity) * 26.0, 0.84, 1.0);
    }

    // Subtle underarm & seam shadow accent
    const seamDip = isSeamVert[i] ? 0.965 : 1.0;
    const shade = clamp(valleyAO * seamDip, 0.8, 1.0);
    outerColors[i3] = shade;
    outerColors[i3 + 1] = shade;
    outerColors[i3 + 2] = shade;

    const pIdx = pieceOfVert[i];
    const pal = DIAGNOSTIC_PALETTE[pIdx % DIAGNOSTIC_PALETTE.length];
    diagnosticColors[i3] = pal[0] * shade;
    diagnosticColors[i3 + 1] = pal[1] * shade;
    diagnosticColors[i3 + 2] = pal[2] * shade;
  }

  // 3. Harmonic Pin Weights (0 on collar / upper shoulder seams -> 1 on open hems/cuffs)
  const pinWeights = new Float32Array(vertCount).fill(0.5);
  const fixedPin = new Uint8Array(vertCount);
  const yPinTop = lerp(minY, maxY, 0.84);
  for (let i = 0; i < vertCount; i++) {
    const role = pieces[pieceOfVert[i]].role;
    if (role === 'collar-rib' || positions[i * 3 + 1] >= yPinTop) {
      pinWeights[i] = 0;
      fixedPin[i] = 1;
    }
  }
  for (let e = 0; e < openRimEdges.length; e++) {
    const re = openRimEdges[e];
    if (re.kind === 'open-hem' || re.kind === 'open-cuff') {
      pinWeights[re.a] = 1;
      pinWeights[re.b] = 1;
      fixedPin[re.a] = 1;
      fixedPin[re.b] = 1;
    }
  }
  for (let pass = 0; pass < 36; pass++) {
    for (let i = 0; i < vertCount; i++) {
      if (fixedPin[i]) continue;
      const nbrs = adj[i];
      if (!nbrs.length) continue;
      let sum = 0;
      for (let k = 0; k < nbrs.length; k++) sum += pinWeights[nbrs[k]];
      pinWeights[i] = sum / nbrs.length;
    }
    for (let ci = 0; ci < seamClusters.length; ci++) {
      const m = seamClusters[ci].members;
      let s = 0;
      let anyFixed = false;
      for (let k = 0; k < m.length; k++) {
        s += pinWeights[m[k]];
        if (fixedPin[m[k]]) anyFixed = true;
      }
      if (!anyFixed) {
        const avg = s / m.length;
        for (let k = 0; k < m.length; k++) pinWeights[m[k]] = avg;
      }
    }
  }

  // 4. Group outer triangles cleanly by material role
  const roleBuckets = new Map<PieceMaterialRole, number[]>();
  for (let pi = 0; pi < pieces.length; pi++) {
    const pr = pieces[pi];
    let list = roleBuckets.get(pr.role);
    if (!list) {
      list = [];
      roleBuckets.set(pr.role, list);
    }
    const startIdx = pr.triStart * 3;
    const endIdx = startIdx + pr.triCount * 3;
    for (let k = startIdx; k < endIdx; k++) {
      list.push(indices[k]);
    }
  }
  const outerRoleGroups: RoleMeshBuffers[] = [];
  for (const [role, idxList] of roleBuckets) {
    outerRoleGroups.push({ role, indices: new Uint32Array(idxList) });
  }

  // 5. Solid inward-offset interior lining shell (thickness scaled directly from physical GSM!)
  const baseThickM = clamp(blueprint.fabric.thicknessMm * 0.00115 * (blueprint.params.fabricGsm / Math.max(120, blueprint.fabric.gsm)), 0.001, 0.0024);
  const vertThickM = new Float32Array(vertCount);
  const innerPositions = new Float32Array(vertCount * 3);
  const innerNormals = new Float32Array(vertCount * 3);
  const innerColors = new Float32Array(vertCount * 3);

  for (let i = 0; i < vertCount; i++) {
    const role = pieces[pieceOfVert[i]].role;
    // Collar ribbing is folded 2-ply knit -> noticeably thicker and plumper than single-ply body!
    const tM = role === 'collar-rib' ? Math.max(0.0028, baseThickM * 2.15) : baseThickM;
    vertThickM[i] = tM;
    const i3 = i * 3;
    const nx = normals[i3];
    const ny = normals[i3 + 1];
    const nz = normals[i3 + 2];
    innerPositions[i3] = positions[i3] - nx * tM;
    innerPositions[i3 + 1] = positions[i3 + 1] - ny * tM;
    innerPositions[i3 + 2] = positions[i3 + 2] - nz * tM;
    innerNormals[i3] = -nx;
    innerNormals[i3 + 1] = -ny;
    innerNormals[i3 + 2] = -nz;

    // Gentle interior ambient depth gradient (darker deep inside torso, brighter near open neck/hem!)
    const yNorm = clamp((positions[i3 + 1] - minY) / Math.max(0.1, maxY - minY), 0, 1);
    const cavityDark = role === 'collar-rib' ? 0.9 : lerp(0.84, 0.76, Math.sin(yNorm * Math.PI));
    const shade = outerColors[i3] * cavityDark;
    innerColors[i3] = shade;
    innerColors[i3 + 1] = shade;
    innerColors[i3 + 2] = shade;
  }

  // Keep interior seam clusters welded watertight too
  for (let ci = 0; ci < seamClusters.length; ci++) {
    const m = seamClusters[ci].members;
    let mx = 0;
    let my = 0;
    let mz = 0;
    for (let k = 0; k < m.length; k++) {
      const idx = m[k] * 3;
      mx += innerPositions[idx];
      my += innerPositions[idx + 1];
      mz += innerPositions[idx + 2];
    }
    const inv = 1 / m.length;
    mx *= inv;
    my *= inv;
    mz *= inv;
    for (let k = 0; k < m.length; k++) {
      const idx = m[k] * 3;
      innerPositions[idx] = mx;
      innerPositions[idx + 1] = my;
      innerPositions[idx + 2] = mz;
    }
  }

  const innerIndices = new Uint32Array(indices.length);
  for (let f = 0; f < indices.length; f += 3) {
    innerIndices[f] = indices[f];
    innerIndices[f + 1] = indices[f + 2];
    innerIndices[f + 2] = indices[f + 1];
  }

  // Group interior triangles cleanly by material role so navy collar & blue sleeves have matching dark interiors!
  const innerRoleGroups: RoleMeshBuffers[] = outerRoleGroups.map((og) => {
    const rev = new Uint32Array(og.indices.length);
    for (let f = 0; f < og.indices.length; f += 3) {
      rev[f] = og.indices[f];
      rev[f + 1] = og.indices[f + 2];
      rev[f + 2] = og.indices[f + 1];
    }
    return { role: og.role, indices: rev };
  });

  // 6. Rounded 4-ring semicircular bevel lips along EVERY true open rim edge (`open-hem`, `open-cuff`, `open-neck`)
  const rimCount = openRimEdges.length;
  const rimPositions = new Float32Array(rimCount * 8 * 3);
  const rimNormals = new Float32Array(rimCount * 8 * 3);
  const rimUvs = new Float32Array(rimCount * 8 * 2);
  const rimColors = new Float32Array(rimCount * 8 * 3);
  const rimIndices = new Uint32Array(rimCount * 18);
  const ringShades = [1.0, 0.985, 0.94, 0.87];
  const ringAngles = [0, Math.PI / 3, (2 * Math.PI) / 3, Math.PI];

  for (let e = 0; e < rimCount; e++) {
    const edge = openRimEdges[e];
    const a = edge.a;
    const b = edge.b;
    const c = edge.c;
    const a3 = a * 3;
    const b3 = b * 3;
    const c3 = c * 3;

    // Outward tangent in plane of cloth pointing past the open rim (perpendicular to edge a->b, away from interior c)
    const ex = positions[b3] - positions[a3];
    const ey = positions[b3 + 1] - positions[a3 + 1];
    const ez = positions[b3 + 2] - positions[a3 + 2];
    const avgNx = (normals[a3] + normals[b3]) * 0.5;
    const avgNy = (normals[a3 + 1] + normals[b3 + 1]) * 0.5;
    const avgNz = (normals[a3 + 2] + normals[b3 + 2]) * 0.5;

    // Cross edge x normal gives vector perpendicular to edge lying on cloth surface
    let ox = ey * avgNz - ez * avgNy;
    let oy = ez * avgNx - ex * avgNz;
    let oz = ex * avgNy - ey * avgNx;
    // Flip if pointing toward interior vertex `c` instead of outward off the cloth edge!
    const toCx = positions[c3] - (positions[a3] + positions[b3]) * 0.5;
    const toCy = positions[c3 + 1] - (positions[a3 + 1] + positions[b3 + 1]) * 0.5;
    const toCz = positions[c3 + 2] - (positions[a3 + 2] + positions[b3 + 2]) * 0.5;
    if (ox * toCx + oy * toCy + oz * toCz > 0) {
      ox = -ox;
      oy = -oy;
      oz = -oz;
    }
    const oLen = Math.hypot(ox, oy, oz) || 1;
    ox /= oLen;
    oy /= oLen;
    oz /= oLen;

    const vBase = e * 8;
    const ua = uvs[a * 2];
    const va = uvs[a * 2 + 1];
    const ub = uvs[b * 2];
    const vb = uvs[b * 2 + 1];

    const halfThickA = vertThickM[a] * 0.5;
    const halfThickB = vertThickM[b] * 0.5;
    const midAx = (positions[a3] + innerPositions[a3]) * 0.5;
    const midAy = (positions[a3 + 1] + innerPositions[a3 + 1]) * 0.5;
    const midAz = (positions[a3 + 2] + innerPositions[a3 + 2]) * 0.5;
    const midBx = (positions[b3] + innerPositions[b3]) * 0.5;
    const midBy = (positions[b3 + 1] + innerPositions[b3 + 1]) * 0.5;
    const midBz = (positions[b3 + 2] + innerPositions[b3 + 2]) * 0.5;

    for (let s = 0; s < 4; s++) {
      const ang = ringAngles[s];
      const ca = Math.cos(ang); // +1 at outer, 0 at apex, -1 at inner
      const sa = Math.sin(ang); // 0 at outer/inner, +1 at rounded apex
      const iA = vBase + s * 2;
      const iB = iA + 1;

      // Point A on ring s
      rimPositions[iA * 3] = midAx + (normals[a3] * ca + ox * sa) * halfThickA;
      rimPositions[iA * 3 + 1] = midAy + (normals[a3 + 1] * ca + oy * sa) * halfThickA;
      rimPositions[iA * 3 + 2] = midAz + (normals[a3 + 2] * ca + oz * sa) * halfThickA;
      // Point B on ring s
      rimPositions[iB * 3] = midBx + (normals[b3] * ca + ox * sa) * halfThickB;
      rimPositions[iB * 3 + 1] = midBy + (normals[b3 + 1] * ca + oy * sa) * halfThickB;
      rimPositions[iB * 3 + 2] = midBz + (normals[b3 + 2] * ca + oz * sa) * halfThickB;

      // Smooth semicircular outward normals
      const nAx = normals[a3] * ca + ox * sa;
      const nAy = normals[a3 + 1] * ca + oy * sa;
      const nAz = normals[a3 + 2] * ca + oz * sa;
      const nAL = Math.hypot(nAx, nAy, nAz) || 1;
      rimNormals[iA * 3] = nAx / nAL;
      rimNormals[iA * 3 + 1] = nAy / nAL;
      rimNormals[iA * 3 + 2] = nAz / nAL;

      const nBx = normals[b3] * ca + ox * sa;
      const nBy = normals[b3 + 1] * ca + oy * sa;
      const nBz = normals[b3 + 2] * ca + oz * sa;
      const nBL = Math.hypot(nBx, nBy, nBz) || 1;
      rimNormals[iB * 3] = nBx / nBL;
      rimNormals[iB * 3 + 1] = nBy / nBL;
      rimNormals[iB * 3 + 2] = nBz / nBL;

      rimUvs[iA * 2] = ua;
      rimUvs[iA * 2 + 1] = va;
      rimUvs[iB * 2] = ub;
      rimUvs[iB * 2 + 1] = vb;

      const shA = ringShades[s] * outerColors[a3];
      const shB = ringShades[s] * outerColors[b3];
      rimColors[iA * 3] = shA;
      rimColors[iA * 3 + 1] = shA;
      rimColors[iA * 3 + 2] = shA;
      rimColors[iB * 3] = shB;
      rimColors[iB * 3 + 1] = shB;
      rimColors[iB * 3 + 2] = shB;
    }

    // Winding: outer edge `(a -> b)` has interior on left -> bevel faces outward along `o`
    const iBase = e * 18;
    for (let s = 0; s < 3; s++) {
      const a0 = vBase + s * 2;
      const b0 = a0 + 1;
      const a1 = vBase + (s + 1) * 2;
      const b1 = a1 + 1;
      rimIndices[iBase + s * 6] = a0;
      rimIndices[iBase + s * 6 + 1] = a1;
      rimIndices[iBase + s * 6 + 2] = b1;
      rimIndices[iBase + s * 6 + 3] = a0;
      rimIndices[iBase + s * 6 + 4] = b1;
      rimIndices[iBase + s * 6 + 5] = b0;
    }
  }

  // Group open rim bevel indices by piece role so collar rims use collarRib & cuffs use sleeve material!
  const rimRoleBuckets = new Map<PieceMaterialRole, number[]>();
  for (let e = 0; e < rimCount; e++) {
    const role = pieces[openRimEdges[e].pieceIndex].role;
    let bucket = rimRoleBuckets.get(role);
    if (!bucket) {
      bucket = [];
      rimRoleBuckets.set(role, bucket);
    }
    const iBase = e * 18;
    for (let k = 0; k < 18; k++) {
      bucket.push(rimIndices[iBase + k]);
    }
  }
  const rimRoleGroups: RoleMeshBuffers[] = [];
  for (const [role, list] of rimRoleBuckets) {
    rimRoleGroups.push({ role, indices: new Uint32Array(list) });
  }

  // 7. 3D Seam Line Segments (for CAD seam verification overlay)
  const seamSegCoords: number[] = [];
  for (const sg of compiled.seamGroups) {
    const pairs = sg.pairs;
    for (let k = 0; k < pairs.length - 1; k++) {
      const v0 = pairs[k][0];
      const v1 = pairs[k + 1][0];
      const o = 0.0012; // tiny outward lift so line never Z-fights fabric
      seamSegCoords.push(
        positions[v0 * 3] + normals[v0 * 3] * o,
        positions[v0 * 3 + 1] + normals[v0 * 3 + 1] * o,
        positions[v0 * 3 + 2] + normals[v0 * 3 + 2] * o,
        positions[v1 * 3] + normals[v1 * 3] * o,
        positions[v1 * 3 + 1] + normals[v1 * 3 + 1] * o,
        positions[v1 * 3 + 2] + normals[v1 * 3 + 2] * o,
      );
    }
  }

  return {
    vertCount,
    positions,
    normals,
    uvs: new Float32Array(uvs),
    outerColors,
    diagnosticColors,
    pinWeights,
    outerRoleGroups,
    allOuterIndices: new Uint32Array(indices),
    innerPositions,
    innerNormals,
    innerColors,
    innerIndices,
    innerRoleGroups,
    rimPositions,
    rimNormals,
    rimUvs,
    rimColors,
    rimIndices,
    rimRoleGroups,
    seamLinePositions: new Float32Array(seamSegCoords),
    bounds: [minX, minY, minZ, maxX, maxY, maxZ],
  };
}
