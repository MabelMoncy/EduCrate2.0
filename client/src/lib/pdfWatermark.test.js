import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { PDFArray, PDFDocument, PDFName } from 'pdf-lib';
import { watermarkPdfBytes, watermarkPdfFile } from './pdfWatermark.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const LOGO_PATH = path.resolve(__dirname, '../../public/logo.png');

async function createSamplePdfBytes() {
  const doc = await PDFDocument.create();
  doc.addPage([595, 842]); // A4 portrait
  doc.addPage([842, 595]); // A4 landscape
  return doc.save();
}

test('watermarkPdfBytes adds logo, brand, and clickable www.educrate.live footer to every page', async () => {
  const sampleBytes = await createSamplePdfBytes();
  const logoBytes = fs.readFileSync(LOGO_PATH);

  const watermarkedBytes = await watermarkPdfBytes(sampleBytes, logoBytes);

  assert.equal(
    new TextDecoder('ascii').decode(watermarkedBytes.slice(0, 5)),
    '%PDF-',
    'Output should be a valid PDF',
  );
  assert.ok(watermarkedBytes.byteLength > sampleBytes.byteLength);

  const loaded = await PDFDocument.load(watermarkedBytes);
  const pages = loaded.getPages();
  assert.equal(pages.length, 2);

  for (const page of pages) {
    const annots = page.node.lookup(PDFName.of('Annots'), PDFArray);
    assert.ok(annots && annots.size() >= 1, 'Each page should have a link annotation');
  }
});

test('watermarkPdfBytes falls back cleanly when logoBytes is null', async () => {
  const sampleBytes = await createSamplePdfBytes();
  const watermarkedBytes = await watermarkPdfBytes(sampleBytes, null);

  const loaded = await PDFDocument.load(watermarkedBytes);
  assert.equal(loaded.getPageCount(), 2);
});

test('watermarkPdfFile returns a File with preserved name and PDF type', async () => {
  const sampleBytes = await createSamplePdfBytes();
  const inputFile = new File([sampleBytes], 'lecture-notes.pdf', { type: 'application/pdf' });

  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => ({
    ok: true,
    arrayBuffer: async () => fs.readFileSync(LOGO_PATH).buffer,
  });

  try {
    const result = await watermarkPdfFile(inputFile);
    assert.equal(result.name, 'lecture-notes.pdf');
    assert.equal(result.type, 'application/pdf');
    assert.ok(result.size > sampleBytes.byteLength);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
