import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { PDFArray, PDFDocument, PDFName } from 'pdf-lib';
import {
  computePageViewportScale,
  getAdaptiveRenderProfile,
  MAX_FLATTEN_PAGES,
  normalizeGrayscaleIfMonochrome,
  watermarkPdfBytes,
  watermarkPdfFile,
  WATERMARK_METADATA_MARKER,
} from './pdfWatermark.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const LOGO_PATH = path.resolve(__dirname, '../../public/logo-watermark.png');

// Minimal 1x1 JPEG fixture encoded in memory via raw valid baseline JPEG bytes
const TINY_JPEG_BYTES = new Uint8Array([
  0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x01,
  0x00, 0x48, 0x00, 0x48, 0x00, 0x00, 0xff, 0xdb, 0x00, 0x43, 0x00, 0x03, 0x02, 0x02,
  0x02, 0x02, 0x02, 0x03, 0x02, 0x02, 0x02, 0x03, 0x03, 0x03, 0x03, 0x04, 0x06, 0x04,
  0x04, 0x04, 0x04, 0x04, 0x08, 0x06, 0x06, 0x05, 0x06, 0x09, 0x08, 0x0a, 0x0a, 0x09,
  0x08, 0x09, 0x09, 0x0a, 0x0c, 0x0f, 0x0c, 0x0a, 0x0b, 0x0e, 0x0b, 0x09, 0x09, 0x0d,
  0x11, 0x0d, 0x0e, 0x0f, 0x10, 0x10, 0x11, 0x10, 0x0a, 0x0c, 0x12, 0x13, 0x12, 0x10,
  0x13, 0x0f, 0x10, 0x10, 0x10, 0xff, 0xc0, 0x00, 0x0b, 0x08, 0x00, 0x01, 0x00, 0x01,
  0x01, 0x01, 0x11, 0x00, 0xff, 0xc4, 0x00, 0x14, 0x00, 0x01, 0x00, 0x00, 0x00, 0x00,
  0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x09, 0xff, 0xc4,
  0x00, 0x14, 0x10, 0x01, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
  0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0xff, 0xda, 0x00, 0x08, 0x01, 0x01, 0x00, 0x00,
  0x3f, 0x00, 0xd2, 0xcf, 0x20, 0xff, 0xd9,
]);

async function createSamplePdfBytes() {
  const doc = await PDFDocument.create();
  doc.addPage([595, 842]); // A4 portrait
  doc.addPage([842, 595]); // A4 landscape
  return doc.save();
}

function createMockCanvasProvider(drawLog = []) {
  return (width, height) => {
    const ctx = {
      fillStyle: '#000',
      font: '',
      textAlign: 'left',
      textBaseline: 'alphabetic',
      globalAlpha: 1,
      save() {},
      restore() {},
      fillRect() {},
      drawImage(...args) {
        drawLog.push({ type: 'image', args });
      },
      fillText(text, x, y) {
        drawLog.push({ type: 'text', text, x, y, fillStyle: this.fillStyle });
      },
    };
    return {
      width,
      height,
      getContext: () => ctx,
      toBlob(cb, mimeType, quality) {
        drawLog.push({ type: 'encode', mimeType, quality, width: this.width, height: this.height });
        cb(new Blob([TINY_JPEG_BYTES], { type: 'image/jpeg' }));
      },
    };
  };
}

function createMockPdfJsLib(pages = [{ width: 595, height: 842 }, { width: 842, height: 595 }]) {
  return {
    getDocument() {
      return {
        promise: Promise.resolve({
          numPages: pages.length,
          async getPage(num) {
            const dims = pages[num - 1];
            return {
              getViewport({ scale }) {
                return { width: dims.width * scale, height: dims.height * scale };
              },
              render() {
                return { promise: Promise.resolve() };
              },
              cleanup() {},
            };
          },
          async destroy() {},
        }),
      };
    },
  };
}

test('getAdaptiveRenderProfile scales resolution and quality down as page count increases', () => {
  const small = getAdaptiveRenderProfile(5);
  const medium = getAdaptiveRenderProfile(25);
  const large = getAdaptiveRenderProfile(60);
  const compact = getAdaptiveRenderProfile(60, { compact: true });

  assert.ok(small.maxLongEdge > medium.maxLongEdge);
  assert.ok(medium.maxLongEdge > large.maxLongEdge);
  assert.ok(large.maxLongEdge > compact.maxLongEdge);
  assert.ok(small.jpegQuality > medium.jpegQuality);
  assert.ok(medium.jpegQuality > large.jpegQuality);
  assert.ok(large.jpegQuality > compact.jpegQuality);
});

test('computePageViewportScale clamps extreme dimensions safely', () => {
  assert.equal(computePageViewportScale(3000, 4000, 1200), 0.4);
  assert.equal(computePageViewportScale(100, 100, 1500), 2.0);
});

test('normalizeGrayscaleIfMonochrome normalizes near-grayscale pixels and preserves color pages', () => {
  const monoPixels = new Uint8ClampedArray([
    100, 102, 99, 255,
    250, 248, 252, 255,
  ]);
  let putCalled = false;
  const monoCtx = {
    getImageData: () => ({ data: monoPixels }),
    putImageData: () => {
      putCalled = true;
    },
  };
  assert.equal(normalizeGrayscaleIfMonochrome(monoCtx, 2, 1), true);
  assert.equal(putCalled, true);
  assert.equal(monoPixels[0], monoPixels[1]);
  assert.equal(monoPixels[1], monoPixels[2]);

  const colorPixels = new Uint8ClampedArray([
    240, 20, 20, 255,
    20, 220, 40, 255,
  ]);
  let colorPutCalled = false;
  const colorCtx = {
    getImageData: () => ({ data: colorPixels }),
    putImageData: () => {
      colorPutCalled = true;
    },
  };
  assert.equal(normalizeGrayscaleIfMonochrome(colorCtx, 2, 1), false);
  assert.equal(colorPutCalled, false);
});

test('watermarkPdfBytes flattens pages with logo, brand, footer, and clickable link annotations', async () => {
  const sampleBytes = await createSamplePdfBytes();
  const logoBytes = fs.readFileSync(LOGO_PATH);
  const drawLog = [];

  const watermarkedBytes = await watermarkPdfBytes(sampleBytes, logoBytes, {
    pdfjsLib: createMockPdfJsLib(),
    createCanvas: createMockCanvasProvider(drawLog),
    decodeLogo: async () => ({ width: 200, height: 200 }),
  });

  assert.equal(
    new TextDecoder('ascii').decode(watermarkedBytes.slice(0, 5)),
    '%PDF-',
    'Output should be a valid PDF',
  );

  const loaded = await PDFDocument.load(watermarkedBytes);
  const pages = loaded.getPages();
  assert.equal(pages.length, 2);
  assert.ok(loaded.getKeywords()?.includes(WATERMARK_METADATA_MARKER));

  for (const page of pages) {
    const annots = page.node.lookup(PDFName.of('Annots'), PDFArray);
    assert.ok(annots && annots.size() >= 1, 'Each page should have a link annotation');
  }

  const drawnTexts = drawLog.filter((entry) => entry.type === 'text').map((entry) => entry.text);
  assert.ok(drawnTexts.includes('EduCrate'));
  assert.ok(drawnTexts.includes('www.educrate.live'));
  assert.equal(drawLog.filter((entry) => entry.type === 'image').length, 2);
});

test('watermarkPdfBytes falls back cleanly when logoBytes is null and retries compactly when exceeding maxOutputBytes', async () => {
  const sampleBytes = await createSamplePdfBytes();
  const drawLog = [];

  const watermarkedBytes = await watermarkPdfBytes(sampleBytes, null, {
    pdfjsLib: createMockPdfJsLib(),
    createCanvas: createMockCanvasProvider(drawLog),
    decodeLogo: async () => null,
    maxOutputBytes: 100, // Force compact fallback pass
  });

  const loaded = await PDFDocument.load(watermarkedBytes);
  assert.equal(loaded.getPageCount(), 2);
  const encodes = drawLog.filter((entry) => entry.type === 'encode');
  assert.equal(encodes.length, 4, 'Should perform initial 2-page pass plus 2-page compact retry');
  assert.equal(encodes[2].quality, 0.58);
});

test('watermarkPdfBytes skips flattening and falls back to vector watermark when exceeding maxFlattenPages', async () => {
  const sampleBytes = await createSamplePdfBytes();
  const logoBytes = fs.readFileSync(LOGO_PATH);
  const drawLog = [];

  assert.equal(MAX_FLATTEN_PAGES, 100);

  const resultBytes = await watermarkPdfBytes(sampleBytes, logoBytes, {
    pdfjsLib: createMockPdfJsLib(),
    createCanvas: createMockCanvasProvider(drawLog),
    decodeLogo: async () => ({ width: 200, height: 200 }),
    maxFlattenPages: 1,
  });

  const loaded = await PDFDocument.load(resultBytes);
  assert.equal(loaded.getPageCount(), 2);
  assert.ok(!loaded.getKeywords()?.includes(WATERMARK_METADATA_MARKER));
  assert.equal(drawLog.length, 0, 'Should not rasterize pages when page count exceeds maxFlattenPages');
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
    const result = await watermarkPdfFile(inputFile, {
      pdfjsLib: createMockPdfJsLib(),
      createCanvas: createMockCanvasProvider(),
      decodeLogo: async () => ({ width: 200, height: 200 }),
    });
    assert.equal(result.name, 'lecture-notes.pdf');
    assert.equal(result.type, 'application/pdf');
    assert.ok(result.size > 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
