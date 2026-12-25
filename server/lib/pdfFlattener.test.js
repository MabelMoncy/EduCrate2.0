import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { PDFArray, PDFDocument, PDFName, PDFString, StandardFonts, rgb } from 'pdf-lib';
import {
  flattenPdfBuffer,
  inspectExistingWatermark,
  WATERMARK_METADATA_MARKER,
} from './pdfFlattener.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const LOGO_PATH = path.resolve(__dirname, '../../client/public/logo-watermark.png');

async function createSampleTextPdf({ withWatermark = false } = {}) {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const page = doc.addPage([595, 842]);

  page.drawText('CS301 Operating Systems Module 1 Notes', {
    x: 50,
    y: 780,
    size: 16,
    font,
    color: rgb(0.1, 0.1, 0.1),
  });

  if (withWatermark) {
    page.drawText('www.educrate.live', {
      x: 240,
      y: 16,
      size: 10,
      font,
      color: rgb(0.32, 0.32, 0.38),
    });
    const linkAnnot = doc.context.register(
      doc.context.obj({
        Type: 'Annot',
        Subtype: 'Link',
        Rect: [230, 12, 360, 28],
        Border: [0, 0, 0],
        A: {
          Type: 'Action',
          S: 'URI',
          URI: PDFString.of('https://www.educrate.live'),
        },
      })
    );
    page.node.addAnnot(linkAnnot);
  }

  return Buffer.from(await doc.save());
}

test('inspectExistingWatermark distinguishes unwatermarked, watermarked, and already-flattened PDFs', async () => {
  const rawPdf = await createSampleTextPdf({ withWatermark: false });
  const rawInfo = await inspectExistingWatermark(rawPdf);
  assert.equal(rawInfo.isAlreadyFlattened, false);
  assert.equal(rawInfo.hasEduCrateWatermark, false);
  assert.equal(rawInfo.pageCount, 1);

  const legacyWatermarkedPdf = await createSampleTextPdf({ withWatermark: true });
  const legacyInfo = await inspectExistingWatermark(legacyWatermarkedPdf);
  assert.equal(legacyInfo.isAlreadyFlattened, false);
  assert.equal(legacyInfo.hasEduCrateWatermark, true);

  const logoBytes = fs.readFileSync(LOGO_PATH);
  const flattened = await flattenPdfBuffer(rawPdf, logoBytes, { drawWatermark: true });
  const flattenedInfo = await inspectExistingWatermark(flattened);
  assert.equal(flattenedInfo.isAlreadyFlattened, true);
  assert.equal(flattenedInfo.hasEduCrateWatermark, true);
});

test('flattenPdfBuffer produces a real rasterized PDF with clickable footer link and no editable text objects', async () => {
  const rawPdf = await createSampleTextPdf({ withWatermark: false });
  const logoBytes = fs.readFileSync(LOGO_PATH);

  const flattened = await flattenPdfBuffer(rawPdf, logoBytes, { drawWatermark: true });

  assert.equal(flattened.subarray(0, 5).toString('ascii'), '%PDF-');

  const loaded = await PDFDocument.load(flattened);
  assert.equal(loaded.getPageCount(), 1);
  assert.ok(loaded.getKeywords()?.includes(WATERMARK_METADATA_MARKER));

  const page = loaded.getPages()[0];
  const annots = page.node.lookup(PDFName.of('Annots'), PDFArray);
  assert.ok(annots && annots.size() >= 1, 'Flattened page should retain clickable URI annotation');

  // Verify selectable text stream was eliminated (rasterized image-only page)
  const pdfjsLib = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const doc = await pdfjsLib.getDocument({ data: new Uint8Array(flattened), disableFontFace: true }).promise;
  try {
    const p1 = await doc.getPage(1);
    const text = await p1.getTextContent();
    assert.equal(text.items.length, 0, 'Flattened page should contain zero editable text runs');
    p1.cleanup();
  } finally {
    await doc.destroy();
  }
});

