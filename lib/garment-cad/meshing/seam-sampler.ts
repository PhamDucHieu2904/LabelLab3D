import type {
  GarmentBlueprint,
  PackedGarmentSheet,
  PackedPatternPiece,
  PatternEdge2D,
  PatternEdgeKind,
  PieceMaterialRole,
  Point2D,
} from '../core/types';
import { CM_TO_M } from '../core/types';
import {
  measureSegmentsLength,
  sampleSegmentsArcLength,
} from '../core/curve-math';
import { packGarmentSheet, pieceLocalToSheetUv } from '../core/uv-packer';
import { triangulatePieceCDT, triangulateRectangularStrip } from './cdt-mesher';

export interface CompiledPieceRange {
  readonly pieceIndex: number;
  readonly pieceId: string;
  readonly label: string;
  readonly labelVi: string;
  readonly role: PieceMaterialRole;
  readonly printable: boolean;
  readonly vertStart: number;
  readonly vertCount: number;
  readonly triStart: number;
  readonly triCount: number;
  readonly boundaryCount: number;
  readonly fabricLayer: 0 | 1;
  readonly stretchComplianceMultiplier: number;
}

export interface CompiledOpenRimEdge {
  readonly pieceIndex: number;
  readonly edgeId: string;
  readonly kind: PatternEdgeKind;
  readonly hemTurnUpCm: number;
  /** Global vertex indices of the CCW open boundary half-edge `(a -> b)` and interior opposite vertex `c`. */
  readonly a: number;
  readonly b: number;
  readonly c: number;
}

export interface CompiledSeamGroup {
  readonly seamId: string;
  readonly pieceAIndex: number;
  readonly pieceBIndex: number;
  readonly edgeAId: string;
  readonly edgeBId: string;
  readonly stitchStyle: 'overlock' | 'coverstitch' | 'flatlock' | 'rib-join';
  readonly strength: number;
  readonly seamEase: number;
  /** Ordered global vertex pairs `[globalA, globalB]` matched 1-to-1 along this seam! */
  readonly pairs: ReadonlyArray<readonly [number, number]>;
}

/**
 * Complete compiled mesh & topology ready for:
 *  1) Web Worker XPBD Cloth Simulation
 *  2) Universal Post-Solve Solidification & Auto-Finishing
 *  3) 2D Pattern & Mesh Diagnostic Visualization
 */
export interface CompiledGarmentMesh {
  readonly sheet: PackedGarmentSheet;
  readonly blueprint: GarmentBlueprint;
  readonly pieces: readonly CompiledPieceRange[];
  readonly vertCount: number;
  readonly triCount: number;
  /** Piece-local 2D rest coordinates `[x0, y0, ...]` in cm (exact rest lengths & warp/weft grain!). */
  readonly restPos2D: Float32Array;
  /** Exact 1:1 isometric UV coordinates on the packed marker sheet (`flipY = false`). */
  readonly uvs: Float32Array;
  /** Flat 2D marker sheet positions in 3D metres (standing upright in XY plane for `sewProgress = 0%`). */
  readonly flatSheetPos3D: Float32Array;
  /** Global triangle index buffer (strictly CCW outward winding!). */
  readonly indices: Uint32Array;
  /** Piece index (`0..pieces.length-1`) owning each global vertex. */
  readonly pieceOfVert: Uint16Array;
  /** Named seam groups with exact 1-to-1 global vertex pairs. */
  readonly seamGroups: readonly CompiledSeamGroup[];
  /** Flattened seam vertex pairs `[a0, b0, a1, b1, ...]` for zero-allocation solver inner loop. */
  readonly seamPairsFlat: Uint32Array;
  readonly seamStrengthFlat: Float32Array;
  /** True open garment edges (`open-hem`, `open-cuff`, `open-neck`, `open-raw`) directly from 2D pattern metadata. */
  readonly openRimEdges: readonly CompiledOpenRimEdge[];
  /** Per-piece edge vertex chains (global indices) for seam overlays & trim placement. */
  readonly edgeVertexMap: ReadonlyMap<string, readonly number[]>;
}

function edgeKey(pieceId: string, edgeId: string): string {
  return `${pieceId}::${edgeId}`;
}

/**
 * Compile any `GarmentBlueprint` into a seam-synchronized 2D triangulated mesh + 1:1 packed UV sheet.
 *
 * Key guarantees:
 *  1. Every pair of sewn edges `(edgeA, edgeB)` receives the EXACT same subdivision count `N`,
 *     regardless of ease differences (sleeve cap +3.5% ease or neck ribbing -16% negative ease!).
 *  2. Every triangle is strictly CCW in local 2D space -> outward normal in 3D!
 *  3. UV coordinates map 1:1 isometrically onto the packed marker sheet (zero distortion!).
 */
export function compileGarmentMesh(blueprint: GarmentBlueprint): CompiledGarmentMesh {
  const sheet = packGarmentSheet(blueprint);
  const spacingCm = blueprint.params.meshSpacingCm;

  // 1. Measure every named edge across all pieces
  const edgeSpecMap = new Map<string, { piece: PackedPatternPiece; edge: PatternEdge2D; lengthCm: number }>();
  for (const packed of sheet.pieces) {
    for (const edge of packed.spec.edges) {
      const lengthCm = measureSegmentsLength(edge.segments, 24);
      edgeSpecMap.set(edgeKey(packed.spec.id, edge.id), {
        piece: packed,
        edge,
        lengthCm,
      });
    }
  }

  // 2. Determine synchronized subdivision counts using Union-Find across all connected seam edges
  //    (handles chained seams automatically if an edge ever participates in multiple constraints!)
  const allKeys = Array.from(edgeSpecMap.keys());
  const parent = new Map<string, string>();
  for (const k of allKeys) parent.set(k, k);
  const find = (k: string): string => {
    let cur = k;
    while (parent.get(cur) !== cur) {
      cur = parent.get(cur)!;
    }
    let tmp = k;
    while (parent.get(tmp) !== cur) {
      const nxt = parent.get(tmp)!;
      parent.set(tmp, cur);
      tmp = nxt;
    }
    return cur;
  };
  const union = (a: string, b: string) => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent.set(ra, rb);
  };

  for (const seam of blueprint.seams) {
    const ka = edgeKey(seam.pieceA, seam.edgeA);
    const kb = edgeKey(seam.pieceB, seam.edgeB);
    if (edgeSpecMap.has(ka) && edgeSpecMap.has(kb)) {
      union(ka, kb);
    }
  }

  // For each equivalence class of sewn edges, pick subdivision count from max length & minSubdivisions
  const classSubdivs = new Map<string, number>();
  for (const k of allKeys) {
    const info = edgeSpecMap.get(k)!;
    const root = find(k);
    const desired = Math.max(
      info.edge.minSubdivisions ?? 2,
      Math.round(info.lengthCm / spacingCm),
    );
    classSubdivs.set(root, Math.max(classSubdivs.get(root) ?? 2, desired));
  }

  // For rectangular `strip` pieces (like neck ribbing), synchronize total top rim subdivisions
  // with total bottom seam subdivisions so the structured quad strip matches 1-to-1 vertically!
  const edgeSubdivs = new Map<string, number>();
  for (const k of allKeys) {
    edgeSubdivs.set(k, classSubdivs.get(find(k)) ?? 2);
  }
  for (const packed of sheet.pieces) {
    if (packed.spec.meshStrategy !== 'strip') continue;
    const bottomEdges = packed.spec.edges.filter((e) => e.id.startsWith('bottom_'));
    const topEdges = packed.spec.edges.filter((e) => e.id.startsWith('top_'));
    const sideEdges = packed.spec.edges.filter((e) => e.id.startsWith('end_'));
    const totalBottomCols = bottomEdges.reduce(
      (acc, e) => acc + (edgeSubdivs.get(edgeKey(packed.spec.id, e.id)) ?? 2),
      0,
    );
    if (topEdges.length === 1 && totalBottomCols >= 2) {
      edgeSubdivs.set(edgeKey(packed.spec.id, topEdges[0].id), totalBottomCols);
    }
    const rows = Math.max(1, packed.spec.stripRows ?? 2);
    for (const se of sideEdges) {
      edgeSubdivs.set(edgeKey(packed.spec.id, se.id), rows);
    }
  }

  // 3. Discretize & triangulate every piece in blueprint order
  const pieceRanges: CompiledPieceRange[] = [];
  const edgeVertexMap = new Map<string, readonly number[]>();
  const globalRest2D: number[] = [];
  const globalUvs: number[] = [];
  const globalFlat3D: number[] = [];
  const globalIndices: number[] = [];
  const globalPieceOfVert: number[] = [];
  const openRimEdges: CompiledOpenRimEdge[] = [];

  // Center the flat 2D sheet in 3D space (standing cleanly above studio floor, matching garment scale)
  const sheetCenterX = sheet.sheetWidthCm * 0.5;
  const sheetBaseY = blueprint.body.hemYCm;

  for (let pi = 0; pi < sheet.pieces.length; pi++) {
    const packed = sheet.pieces[pi];
    const spec = packed.spec;

    const boundaryPts: Point2D[] = [];
    const localEdgeVertIndices = new Map<string, number[]>();
    const boundaryEdgeMeta: Array<{
      edge: PatternEdge2D;
      localA: number;
      localB: number;
    }> = [];

    for (let ei = 0; ei < spec.edges.length; ei++) {
      const edge = spec.edges[ei];
      const k = edgeKey(spec.id, edge.id);
      const nSub = edgeSubdivs.get(k) ?? 2;
      const pts = sampleSegmentsArcLength(edge.segments, nSub, 28);
      const localIndices: number[] = [];

      const startBoundaryIdx = boundaryPts.length;
      for (let s = 0; s < nSub; s++) {
        const vIdx = startBoundaryIdx + s;
        boundaryPts.push(pts[s]);
        localIndices.push(vIdx);
      }
      // Last vertex of this edge is the first vertex of the next edge (wraps to 0 on final edge!)
      const nextStart = ei === spec.edges.length - 1 ? 0 : startBoundaryIdx + nSub;
      localIndices.push(nextStart);
      localEdgeVertIndices.set(edge.id, localIndices);

      for (let s = 0; s < nSub; s++) {
        boundaryEdgeMeta.push({
          edge,
          localA: localIndices[s],
          localB: localIndices[s + 1],
        });
      }
    }

    // Triangulate piece
    let mesh2D;
    if (spec.meshStrategy === 'strip') {
      const bottomEdges = spec.edges.filter((e) => e.id.startsWith('bottom_'));
      const bottomSegs = bottomEdges.reduce(
        (acc, e) => acc + (edgeSubdivs.get(edgeKey(spec.id, e.id)) ?? 2),
        0,
      );
      mesh2D = triangulateRectangularStrip(boundaryPts, bottomSegs + 1, spec.stripRows ?? 2);
    } else {
      mesh2D = triangulatePieceCDT(boundaryPts, spacingCm);
    }

    const vertStart = globalRest2D.length / 2;
    const triStart = globalIndices.length / 3;
    const vertCount = mesh2D.points.length;
    const triCount = mesh2D.triangles.length / 3;

    // Populate global vertex attributes
    for (let vi = 0; vi < vertCount; vi++) {
      const [lx, ly] = mesh2D.points[vi];
      globalRest2D.push(lx, ly);

      const [u, v] = pieceLocalToSheetUv(packed, sheet, lx, ly);
      globalUvs.push(u, v);

      const sx = lx + packed.sheetOffset[0];
      const sy = ly + packed.sheetOffset[1];
      // Stand flat pattern upright at Z = 0, centered horizontally around X = 0
      globalFlat3D.push(
        (sx - sheetCenterX) * CM_TO_M,
        (sy + sheetBaseY) * CM_TO_M,
        0,
      );
      globalPieceOfVert.push(pi);
    }

    // Build half-edge -> opposite interior vertex lookup for open rim bevel normals
    const halfEdgeOpposite = new Map<string, number>();
    for (let t = 0; t < triCount; t++) {
      const la = mesh2D.triangles[t * 3];
      const lb = mesh2D.triangles[t * 3 + 1];
      const lc = mesh2D.triangles[t * 3 + 2];
      const ga = vertStart + la;
      const gb = vertStart + lb;
      const gc = vertStart + lc;
      globalIndices.push(ga, gb, gc);
      halfEdgeOpposite.set(`${la}:${lb}`, gc);
      halfEdgeOpposite.set(`${lb}:${lc}`, ga);
      halfEdgeOpposite.set(`${lc}:${la}`, gb);
    }

    // Store global vertex chains per named edge
    for (const [edgeId, localChain] of localEdgeVertIndices) {
      edgeVertexMap.set(
        edgeKey(spec.id, edgeId),
        localChain.map((lv) => vertStart + lv),
      );
    }

    // Collect true open rim edges directly from `PatternEdge2D.kind`
    for (const meta of boundaryEdgeMeta) {
      if (meta.edge.kind === 'seam') continue;
      const opp =
        halfEdgeOpposite.get(`${meta.localA}:${meta.localB}`) ??
        halfEdgeOpposite.get(`${meta.localB}:${meta.localA}`) ??
        vertStart + meta.localA;
      openRimEdges.push({
        pieceIndex: pi,
        edgeId: meta.edge.id,
        kind: meta.edge.kind,
        hemTurnUpCm: meta.edge.hemTurnUpCm ?? 0,
        a: vertStart + meta.localA,
        b: vertStart + meta.localB,
        c: opp,
      });
    }

    pieceRanges.push({
      pieceIndex: pi,
      pieceId: spec.id,
      label: spec.label,
      labelVi: spec.labelVi,
      role: spec.role,
      printable: spec.printable,
      vertStart,
      vertCount,
      triStart,
      triCount,
      boundaryCount: mesh2D.boundaryCount,
      fabricLayer: spec.fabricLayer,
      stretchComplianceMultiplier: spec.stretchComplianceMultiplier ?? 1.0,
    });
  }

  // 4. Compile exact 1-to-1 seam vertex pairs across the entire Seam Graph
  const pieceIndexById = new Map<string, number>();
  for (const pr of pieceRanges) pieceIndexById.set(pr.pieceId, pr.pieceIndex);

  const seamGroups: CompiledSeamGroup[] = [];
  const flatPairList: number[] = [];
  const flatStrengthList: number[] = [];
  const seenPairKeys = new Set<string>();

  for (const seam of blueprint.seams) {
    const chainA = edgeVertexMap.get(edgeKey(seam.pieceA, seam.edgeA));
    const chainB = edgeVertexMap.get(edgeKey(seam.pieceB, seam.edgeB));
    if (!chainA || !chainB || chainA.length !== chainB.length) {
      throw new Error(
        `Seam "${seam.id}" vertex mismatch: ${seam.pieceA}.${seam.edgeA} (${chainA?.length ?? 0}) vs ${seam.pieceB}.${seam.edgeB} (${chainB?.length ?? 0})`,
      );
    }

    const n = chainA.length;
    const pairs: Array<readonly [number, number]> = [];
    const strength = seam.strength ?? 1.0;

    for (let i = 0; i < n; i++) {
      const va = chainA[i];
      const vb = seam.reversed ? chainB[n - 1 - i] : chainB[i];
      if (va === vb) continue;
      pairs.push([va, vb]);
      const pk = va < vb ? `${va}:${vb}` : `${vb}:${va}`;
      if (!seenPairKeys.has(pk)) {
        seenPairKeys.add(pk);
        flatPairList.push(va, vb);
        flatStrengthList.push(strength);
      }
    }

    seamGroups.push({
      seamId: seam.id,
      pieceAIndex: pieceIndexById.get(seam.pieceA) ?? 0,
      pieceBIndex: pieceIndexById.get(seam.pieceB) ?? 0,
      edgeAId: seam.edgeA,
      edgeBId: seam.edgeB,
      stitchStyle: seam.stitchStyle,
      strength,
      seamEase: seam.seamEase ?? 1.0,
      pairs,
    });
  }

  return {
    sheet,
    blueprint,
    pieces: pieceRanges,
    vertCount: globalRest2D.length / 2,
    triCount: globalIndices.length / 3,
    restPos2D: new Float32Array(globalRest2D),
    uvs: new Float32Array(globalUvs),
    flatSheetPos3D: new Float32Array(globalFlat3D),
    indices: new Uint32Array(globalIndices),
    pieceOfVert: new Uint16Array(globalPieceOfVert),
    seamGroups,
    seamPairsFlat: new Uint32Array(flatPairList),
    seamStrengthFlat: new Float32Array(flatStrengthList),
    openRimEdges,
    edgeVertexMap,
  };
}
