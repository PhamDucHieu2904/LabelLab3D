const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

const loadSource = require('../lib/load-ts-source.cjs').createSourceLoader();
const root = path.resolve(__dirname, '../..');

const {
  domainForModelCategory,
  getStudioDomain,
} = loadSource(path.join(root, 'lib/domains/registry'));

const { LAB_MODELS } = loadSource(path.join(root, 'lib/labellab/catalog'));
const { getArtworkDieline } = loadSource(path.join(root, 'lib/labellab/artwork-transform'));
const { cupSleeveArtworkId, hasPaperCupSleeve } = loadSource(path.join(root, 'lib/labellab/paper-cups'));
const {
  buildCupsPouchesDielineDocument,
  canExportCupsPouchesDieline,
  exportCupsPouchesDielineDxf,
  exportCupsPouchesDielinePdf,
  exportCupsPouchesDielineSvg,
  getCupsPouchesDielineMeta,
} = loadSource(path.join(root, 'lib/labellab/cups-pouches-dieline'));

const RESERVE_MODEL_ID_RE = /^[A-Za-z0-9._-]{1,120}$/;

function assertValidVectorBundle(doc, contextLabel) {
  assert.ok(doc, `${contextLabel}: document built`);
  assert.ok(doc.widthMm > 10 && doc.heightMm > 10, `${contextLabel}: positive mm bounds`);
  assert.match(doc.meta.reserveModelId, RESERVE_MODEL_ID_RE, `${contextLabel}: reserveModelId passes coin API regex`);
  assert.ok(doc.meta.templateCode.length > 0, `${contextLabel}: templateCode populated`);

  // 1. SVG 1:1 mm verification
  const svg = exportCupsPouchesDielineSvg(doc);
  assert.ok(svg.startsWith('<?xml version="1.0" encoding="UTF-8"?>'), `${contextLabel}: SVG XML header`);
  assert.ok(svg.includes('<svg xmlns="http://www.w3.org/2000/svg"'), `${contextLabel}: SVG root`);
  assert.match(svg, /width="[0-9.]+mm" height="[0-9.]+mm"/, `${contextLabel}: physical mm SVG dimensions`);
  assert.ok(svg.includes('<g id="Cut"'), `${contextLabel}: SVG Cut layer`);
  assert.ok(svg.includes('<g id="Bleed"'), `${contextLabel}: SVG Bleed layer`);
  assert.ok(svg.includes('<g id="Labels"'), `${contextLabel}: SVG Labels layer`);
  assert.ok(svg.includes('<g id="Dimensions"'), `${contextLabel}: SVG Dimensions layer`);
  assert.ok(!svg.includes('NaN') && !svg.includes('Infinity'), `${contextLabel}: SVG has zero NaN/Infinity`);

  // 2. Vector PDF 1.4 1:1 mm verification
  const pdfBytes = exportCupsPouchesDielinePdf(doc);
  assert.ok(pdfBytes instanceof Uint8Array && pdfBytes.byteLength > 800, `${contextLabel}: non-empty PDF bytes`);
  const pdfText = Buffer.from(pdfBytes).toString('latin1');
  assert.ok(pdfText.startsWith('%PDF-1.4\n'), `${contextLabel}: PDF 1.4 header`);
  assert.ok(pdfText.includes('/MediaBox [0 0 '), `${contextLabel}: PDF MediaBox`);
  assert.ok(pdfText.includes('xref\n0 6\n'), `${contextLabel}: PDF xref table`);
  assert.ok(pdfText.endsWith('%%EOF\n'), `${contextLabel}: PDF EOF marker`);
  assert.ok(!pdfText.includes('NaN') && !pdfText.includes('Infinity'), `${contextLabel}: PDF has zero NaN/Infinity`);

  // Verify PDF MediaBox width/height in points >= blank mm * (72 / 25.4)
  const mediaMatch = pdfText.match(/\/MediaBox \[0 0 ([0-9.]+) ([0-9.]+)\]/);
  assert.ok(mediaMatch, `${contextLabel}: parseable PDF MediaBox`);
  const pageWpt = Number(mediaMatch[1]);
  const pageHpt = Number(mediaMatch[2]);
  const MM_TO_PT = 72 / 25.4;
  assert.ok(pageWpt > doc.widthMm * MM_TO_PT, `${contextLabel}: PDF width exceeds blank width`);
  assert.ok(pageHpt > doc.heightMm * MM_TO_PT, `${contextLabel}: PDF height exceeds blank height`);

  // 3. AutoCAD DXF R12 (mm) verification
  const dxf = exportCupsPouchesDielineDxf(doc);
  assert.ok(dxf.includes('$ACADVER\r\n1\r\nAC1009'), `${contextLabel}: DXF R12 version`);
  assert.ok(dxf.includes('$INSUNITS\r\n70\r\n4'), `${contextLabel}: DXF mm units ($INSUNITS=4)`);
  assert.ok(dxf.includes('LAYER\r\n2\r\nCUT'), `${contextLabel}: DXF CUT layer`);
  assert.ok(dxf.includes('LAYER\r\n2\r\nCREASE'), `${contextLabel}: DXF CREASE layer`);
  assert.ok(dxf.includes('LAYER\r\n2\r\nBLEED'), `${contextLabel}: DXF BLEED layer`);
  assert.ok(dxf.endsWith('EOF\r\n'), `${contextLabel}: DXF EOF`);
  assert.ok(!dxf.includes('NaN') && !dxf.includes('Infinity'), `${contextLabel}: DXF has zero NaN/Infinity`);

  return { svg, pdfText, dxf };
}

test('cups-pouches, packaging, and apparel advertise dielineVectorExport while beverage remains false', () => {
  assert.equal(getStudioDomain('cups-pouches').capabilities.dielineVectorExport, true);
  assert.equal(getStudioDomain('packaging').capabilities.dielineVectorExport, true);
  assert.equal(getStudioDomain('apparel').capabilities.dielineVectorExport, true);
  assert.equal(getStudioDomain('beverage').capabilities.dielineVectorExport, false);
});

test('every Cups & Pouches model (and Paper Cup 2 sleeve) exports exact 1:1 mm SVG, PDF, and DXF matching UV artwork frame', () => {
  const cupsPouchesModels = LAB_MODELS.filter((m) => domainForModelCategory(m.category) === 'cups-pouches');
  assert.equal(cupsPouchesModels.length, 34, 'expected 20 paper cups + 1 stick pack + 10 pouches + 3 Tetra Prisma cartons');

  let totalExported = 0;

  for (const model of cupsPouchesModels) {
    assert.equal(canExportCupsPouchesDieline(model.id), true, `${model.id} must support dieline export`);

    const doc = buildCupsPouchesDielineDocument(model.id, 'label');
    const artworkDieline = getArtworkDieline(model.id);
    assert.ok(doc, `${model.id} label document built`);
    assert.equal(doc.widthMm, artworkDieline.width, `${model.id} width matches ARTWORK_DIELINES`);
    assert.equal(doc.heightMm, artworkDieline.height, `${model.id} height matches ARTWORK_DIELINES`);

    const { svg, dxf } = assertValidVectorBundle(doc, model.id);
    totalExported++;

    if (model.category === 'cup') {
      assert.ok(doc.cutConicalFan && doc.bleedConicalFan, `${model.id} uses conical fan geometry`);
      assert.ok(svg.includes('<g id="ArtworkFrame"'), `${model.id} includes UV ArtworkFrame guide`);
      assert.ok(dxf.includes('\r\nARC\r\n'), `${model.id} emits true circular DXF ARC entities`);
    }

    if (model.id.startsWith('pouch-box-zip-')) {
      assert.equal(doc.cutPolylines.length, 4, `${model.id} emits 4 V tear notches`);
      assert.equal(doc.zipRects.length, 2, `${model.id} emits front & back zipper guides`);
      assert.ok(svg.includes('<g id="Crease"'), `${model.id} has fold lines`);
    }

    if (model.id.startsWith('pouch-coffee-gusset-')) {
      assert.equal(doc.guideCircles.length, 1, `${model.id} includes degassing valve circle`);
      assert.ok(dxf.includes('\r\nCIRCLE\r\n'), `${model.id} emits DXF CIRCLE for degassing valve`);
    }

    if (model.category === 'carton') {
      assert.ok(doc.guideCircles.length >= 1, `${model.id} includes cap hole circle`);
      assert.ok(dxf.includes('\r\nCIRCLE\r\n'), `${model.id} emits DXF CIRCLE for cap`);
      assert.ok(doc.creaseSegments.length >= 30, `${model.id} emits full octagonal keyline creases`);
    }

    if (hasPaperCupSleeve(model.id)) {
      const sleeveDoc = buildCupsPouchesDielineDocument(model.id, 'sleeve');
      const sleeveArtwork = getArtworkDieline(cupSleeveArtworkId(model.id));
      assert.ok(sleeveDoc, `${model.id} sleeve document built`);
      assert.equal(sleeveDoc.meta.part, 'sleeve');
      assert.equal(sleeveDoc.meta.reserveModelId, `${model.id}-sleeve`);
      assert.equal(sleeveDoc.widthMm, sleeveArtwork.width, `${model.id} sleeve width matches ARTWORK_DIELINES`);
      assert.equal(sleeveDoc.heightMm, sleeveArtwork.height, `${model.id} sleeve height matches ARTWORK_DIELINES`);
      const sleeveOut = assertValidVectorBundle(sleeveDoc, `${model.id}:sleeve`);
      assert.ok(sleeveOut.dxf.includes('\r\nARC\r\n'), `${model.id} sleeve emits true DXF ARC entities`);
      totalExported++;
    }
  }

  assert.equal(totalExported, 44, 'all 34 primary models + 10 Paper Cup 2 sleeves verified');
});

test('non Cups & Pouches models safely return null/false from cups-pouches dieline exporter', () => {
  for (const id of ['can-mango', 'basil-strawberry', 'pet-350-juice', 'pp-500', 'unknown-model']) {
    assert.equal(canExportCupsPouchesDieline(id), false, `${id} should not resolve in cups-pouches exporter`);
    assert.equal(getCupsPouchesDielineMeta(id), null);
    assert.equal(buildCupsPouchesDielineDocument(id), null);
  }
});
