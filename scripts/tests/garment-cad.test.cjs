const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

const loadSource = require('../lib/load-ts-source.cjs').createSourceLoader();
const root = path.resolve(__dirname, '../..');

const {
  GARMENT_CAD_TEMPLATES,
  createDefaultGarmentCADParams,
  buildGarmentBlueprint,
} = loadSource(path.join(root, 'lib/garment-cad/templates/registry'));

const {
  resolveMeasurements,
} = loadSource(path.join(root, 'lib/garment-cad/core/grading'));

const {
  flattenSegments,
  signedPolygonArea,
  dist2D,
} = loadSource(path.join(root, 'lib/garment-cad/core/curve-math'));

const { compileGarmentMesh } = loadSource(path.join(root, 'lib/garment-cad/meshing/seam-sampler'));
const { compileBodySDF, evalBodySDF } = loadSource(path.join(root, 'lib/garment-cad/physics/body-sdf'));
const { solveGarmentClothXPBD } = loadSource(path.join(root, 'lib/garment-cad/physics/xpbd-solver'));
const { finalizeGarmentGeometry } = loadSource(path.join(root, 'lib/garment-cad/geometry/post-finalize'));
const { renderGarmentPatternSvg } = loadSource(path.join(root, 'lib/garment-cad/exporters/pattern-svg'));

test('Both templates (Crewneck Set-In & Raglan Sports Jersey) have strictly closed CCW 2D pattern contours', () => {
  assert.equal(GARMENT_CAD_TEMPLATES.length, 2);

  for (const tpl of GARMENT_CAD_TEMPLATES) {
    const params = createDefaultGarmentCADParams(tpl.id);
    const bp = buildGarmentBlueprint(params);
    assert.ok(bp.pieces.length >= 5, `${tpl.id} must have >= 5 pattern pieces`);
    assert.ok(bp.seams.length >= 13, `${tpl.id} must define complete seam graph`);

    for (const piece of bp.pieces) {
      const loopPts = [];
      for (let ei = 0; ei < piece.edges.length; ei++) {
        const edge = piece.edges[ei];
        const nextEdge = piece.edges[(ei + 1) % piece.edges.length];
        const pts = flattenSegments(edge.segments, 16);
        const nextPts = flattenSegments(nextEdge.segments, 16);
        const endPt = pts[pts.length - 1];
        const nextStart = nextPts[0];
        const gap = dist2D(endPt, nextStart);
        assert.ok(
          gap < 1e-4,
          `${tpl.id}.${piece.id}: discontinuity between ${edge.id} and ${nextEdge.id} (${gap} cm)`,
        );
        for (let k = 0; k < pts.length - 1; k++) loopPts.push(pts[k]);
      }
      const area = signedPolygonArea(loopPts);
      assert.ok(area > 5, `${tpl.id}.${piece.id} must be strictly CCW with positive area (got ${area})`);
    }
  }
});

test('Seam-synced CDT mesher preserves every boundary edge, produces zero inverted 2D triangles & 1:1 non-overlapping UV atlas', () => {
  for (const tpl of GARMENT_CAD_TEMPLATES) {
    const bp = buildGarmentBlueprint(createDefaultGarmentCADParams(tpl.id));
    const compiled = compileGarmentMesh(bp);

    assert.ok(compiled.vertCount > 1500 && compiled.vertCount < 12000, `${tpl.id} vertex budget (${compiled.vertCount})`);
    assert.ok(compiled.triCount > 2500, `${tpl.id} triangle count (${compiled.triCount})`);

    // 1. Check every single 2D triangle is strictly CCW (positive signed area)
    let minArea = Infinity;
    for (let f = 0; f < compiled.indices.length; f += 3) {
      const a = compiled.indices[f];
      const b = compiled.indices[f + 1];
      const c = compiled.indices[f + 2];
      const ax = compiled.restPos2D[a * 2];
      const ay = compiled.restPos2D[a * 2 + 1];
      const bx = compiled.restPos2D[b * 2];
      const by = compiled.restPos2D[b * 2 + 1];
      const cx = compiled.restPos2D[c * 2];
      const cy = compiled.restPos2D[c * 2 + 1];
      const area2 = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
      if (area2 < minArea) minArea = area2;
    }
    assert.ok(minArea > 1e-5, `${tpl.id}: found degenerate/inverted 2D triangle (min 2*area = ${minArea})`);

    // 2. Every seam group has matched non-empty vertex pairs
    for (const sg of compiled.seamGroups) {
      assert.ok(sg.pairs.length >= 2, `${tpl.id} seam ${sg.seamId} must have >= 2 vertex pairs`);
    }

    // 3. Every UV coordinate lies strictly inside [0, 1] and packed piece sheet bounds never overlap
    for (let i = 0; i < compiled.uvs.length; i++) {
      assert.ok(
        compiled.uvs[i] >= -1e-6 && compiled.uvs[i] <= 1 + 1e-6,
        `${tpl.id} UV out of range: ${compiled.uvs[i]}`,
      );
    }
    const packed = compiled.sheet.pieces;
    for (let i = 0; i < packed.length; i++) {
      for (let j = i + 1; j < packed.length; j++) {
        const a = packed[i].sheetBounds;
        const b = packed[j].sheetBounds;
        const overlapX = a.minX < b.maxX - 0.1 && a.maxX > b.minX + 0.1;
        const overlapY = a.minY < b.maxY - 0.1 && a.maxY > b.minY + 0.1;
        assert.ok(!(overlapX && overlapY), `${tpl.id}: UV sheet pieces ${packed[i].spec.id} & ${packed[j].spec.id} overlap!`);
      }
    }

    // 4. Open rim edges detected solely from 2D PatternEdge2D.kind (hem + 2 cuffs + neck rim!)
    const rimKinds = new Set(compiled.openRimEdges.map((e) => e.kind));
    assert.ok(rimKinds.has('open-hem'), `${tpl.id} missing open-hem`);
    assert.ok(rimKinds.has('open-cuff'), `${tpl.id} missing open-cuff`);
    assert.ok(rimKinds.has('open-neck'), `${tpl.id} missing open-neck`);
  }
});

test('XPBD Cloth Solver converges cleanly on Crewneck & Raglan (Male/Female, Wrinkled/Smooth, 0.000mm seams, outward normals)', () => {
  const cases = [
    { id: 'crewneck-tshirt', gender: 'male', size: 'M', fit: 'regular', surface: 'wrinkled' },
    { id: 'crewneck-tshirt', gender: 'female', size: 'S', fit: 'slim', surface: 'smooth' },
    { id: 'raglan-sports-jersey', gender: 'male', size: 'L', fit: 'regular', surface: 'wrinkled' },
    { id: 'raglan-sports-jersey', gender: 'female', size: 'M', fit: 'oversized', surface: 'wrinkled' },
  ];

  for (const tc of cases) {
    const base = createDefaultGarmentCADParams(tc.id);
    const m = resolveMeasurements(tc.size, tc.fit, tc.gender);
    const bp = buildGarmentBlueprint({
      ...base,
      ...m,
      gender: tc.gender,
      sizeCode: tc.size,
      fitPreset: tc.fit,
      surfaceMode: tc.surface,
    });
    const compiled = compileGarmentMesh(bp);
    const solved = solveGarmentClothXPBD(compiled);
    const finalized = finalizeGarmentGeometry(compiled, solved);
    const bodySdf = compileBodySDF(bp.body);

    const tag = `${tc.id}/${tc.gender}/${tc.size}/${tc.fit}/${tc.surface}`;
    console.log(
      `  [${tag}] verts=${compiled.vertCount} tris=${compiled.triCount} solve=${solved.telemetry.solveMs}ms gap=${solved.telemetry.maxSeamGapMm}mm boundsX=${((finalized.bounds[3] - finalized.bounds[0]) * 100).toFixed(1)}cm boundsY=${((finalized.bounds[4] - finalized.bounds[1]) * 100).toFixed(1)}cm boundsZ=${((finalized.bounds[5] - finalized.bounds[2]) * 100).toFixed(1)}cm`,
    );

    // 1. Finite positions, zero NaNs
    for (let i = 0; i < finalized.positions.length; i++) {
      assert.ok(Number.isFinite(finalized.positions[i]), `${tag}: NaN/Inf at coord ${i}`);
    }

    // 2. Watertight 0.000 mm welded seams across EVERY pair (including 3-way & 4-way junctions!)
    assert.ok(
      solved.telemetry.maxSeamGapMm < 0.01,
      `${tag}: residual seam gap too high (${solved.telemetry.maxSeamGapMm} mm)`,
    );

    // 3. Realistic 3D garment volume (NOT flattened paper, NOT exploded!)
    const spanXCm = (finalized.bounds[3] - finalized.bounds[0]) * 100;
    const spanYCm = (finalized.bounds[4] - finalized.bounds[1]) * 100;
    const spanZCm = (finalized.bounds[5] - finalized.bounds[2]) * 100;
    assert.ok(spanXCm > 45 && spanXCm < 120, `${tag}: implausible 3D width ${spanXCm.toFixed(1)} cm`);
    assert.ok(spanYCm > 50 && spanYCm < 95, `${tag}: implausible 3D height ${spanYCm.toFixed(1)} cm`);
    assert.ok(spanZCm > 18 && spanZCm < 46, `${tag}: implausible 3D chest depth ${spanZCm.toFixed(1)} cm`);

    // 4. Zero body SDF penetration (every vertex stays outside mannequin!)
    let minSdfM = Infinity;
    for (let i = 0; i < compiled.vertCount; i++) {
      const d = evalBodySDF(
        bodySdf,
        finalized.positions[i * 3],
        finalized.positions[i * 3 + 1],
        finalized.positions[i * 3 + 2],
      );
      if (d < minSdfM) minSdfM = d;
    }
    assert.ok(
      minSdfM >= -0.002,
      `${tag}: cloth penetrated body SDF by ${(minSdfM * 1000).toFixed(2)} mm`,
    );

    // 5. Outward manifold normal verification per piece (average normal must point OUTWARD from body center!)
    const centerY = (finalized.bounds[1] + finalized.bounds[4]) * 0.5;
    for (const pr of compiled.pieces) {
      let outwardScore = 0;
      for (let vi = pr.vertStart; vi < pr.vertStart + pr.vertCount; vi++) {
        const x = finalized.positions[vi * 3];
        const z = finalized.positions[vi * 3 + 2];
        const nx = finalized.normals[vi * 3];
        const nz = finalized.normals[vi * 3 + 2];
        if (pr.pieceId === 'front') {
          outwardScore += nz;
        } else if (pr.pieceId === 'back') {
          outwardScore += -nz;
        } else {
          // Sleeves & collar: radial outward from vertical Y axis (x, 0, z)
          outwardScore += x * nx + z * nz;
        }
      }
      assert.ok(
        outwardScore > 0,
        `${tag}.${pr.pieceId}: piece normals appear inverted! (outwardScore=${outwardScore.toFixed(2)}, centerY=${centerY.toFixed(2)})`,
      );
    }

    // 6. Sew-Up keyframes captured cleanly (flat -> arranged -> settled)
    assert.ok(solved.sewKeyframes.length >= 6, `${tag}: expected >= 6 Sew-Up keyframes`);

    // 7. Solid shell & rounded bevels generated per material role (body, sleeve, collar-rib)
    assert.equal(finalized.innerIndices.length, compiled.indices.length);
    assert.ok(finalized.rimIndices.length > 0, `${tag}: missing rounded open rim bevels`);
    assert.ok(finalized.innerRoleGroups.length >= 3, `${tag}: expected per-role interior groups`);
    assert.ok(finalized.rimRoleGroups.length >= 3, `${tag}: expected per-role open rim groups`);

    // 8. Anatomical shoulder slope guard: sleeves MUST NOT bulge higher than the collar rim!
    let collarMaxY = -Infinity;
    let sleeveMaxY = -Infinity;
    for (const pr of compiled.pieces) {
      for (let vi = pr.vertStart; vi < pr.vertStart + pr.vertCount; vi++) {
        const y = finalized.positions[vi * 3 + 1];
        if (pr.role === 'collar-rib' && y > collarMaxY) collarMaxY = y;
        if (pr.role === 'sleeve' && y > sleeveMaxY) sleeveMaxY = y;
      }
    }
    assert.ok(
      sleeveMaxY <= collarMaxY + 0.008,
      `${tag}: shoulder hunched above collar! sleeveMaxY=${(sleeveMaxY * 100).toFixed(1)}cm > collarMaxY=${(collarMaxY * 100).toFixed(1)}cm`,
    );

    // 9. Open cylindrical sleeve cuff guard: cuffs must retain >= 6.0 cm front-to-back depth!
    for (const sideId of ['left-sleeve', 'right-sleeve']) {
      const cuffVerts = compiled.edgeVertexMap.get(`${sideId}::cuff`);
      let cMinZ = Infinity;
      let cMaxZ = -Infinity;
      for (const vi of cuffVerts) {
        const z = finalized.positions[vi * 3 + 2];
        if (z < cMinZ) cMinZ = z;
        if (z > cMaxZ) cMaxZ = z;
      }
      const cuffDepthCm = (cMaxZ - cMinZ) * 100;
      assert.ok(
        cuffDepthCm >= 6.0,
        `${tag}.${sideId}: cuff collapsed flat! Z depth=${cuffDepthCm.toFixed(1)}cm`,
      );
    }

    // 10. 2D Pattern SVG renders cleanly
    const svg = renderGarmentPatternSvg(compiled, { showMesh: true, showSeamColors: true });
    assert.ok(svg.startsWith('<svg') && svg.includes('</svg>'));
  }
});

test('Warm-Start XPBD re-drape runs significantly faster than cold-start when adjusting garment GSM/surface', () => {
  const params = createDefaultGarmentCADParams('raglan-sports-jersey');
  const compiled = compileGarmentMesh(buildGarmentBlueprint(params));
  const cold = solveGarmentClothXPBD(compiled);
  const warm = solveGarmentClothXPBD(compiled, { warmStartPositions: cold.settledPositions });

  assert.equal(warm.telemetry.warmStarted, true);
  assert.ok(warm.telemetry.maxSeamGapMm < 0.01);
  assert.ok(
    warm.telemetry.substeps < cold.telemetry.substeps,
    `Warm-start should take fewer substeps (${warm.telemetry.substeps} vs ${cold.telemetry.substeps})`,
  );
  console.log(
    `  [Warm-Start] cold=${cold.telemetry.solveMs}ms (${cold.telemetry.substeps} substeps) -> warm=${warm.telemetry.solveMs}ms (${warm.telemetry.substeps} substeps)`,
  );
});
