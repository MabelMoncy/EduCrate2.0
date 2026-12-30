import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { PDFArray, PDFDict, PDFDocument, PDFName, PDFString, StandardFonts } from 'pdf-lib';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const STANDARD_FONTS_URL = `${pathToFileURL(
  path.resolve(__dirname, '../node_modules/pdfjs-dist/standard_fonts')
).href}/`;

const BRAND_NAME = 'EduCrate';
const WEBSITE_TEXT = 'www.educrate.live';
const WEBSITE_URL = 'https://www.educrate.live';
export const WATERMARK_METADATA_MARKER = 'educrate-flattened-v1';
export const MAX_FLATTEN_PAGES = 100;

const CENTER_OPACITY = 0.15;
const FOOTER_OPACITY = 0.45;
const DEFAULT_MAX_OUTPUT_BYTES = 48 * 1024 * 1024;

let pdfjsPromise = null;

async function getNodePdfJs() {
  if (!pdfjsPromise) {
    pdfjsPromise = (async () => {
      await import('pdfjs-dist/legacy/build/pdf.worker.mjs');
      return import('pdfjs-dist/legacy/build/pdf.mjs');
    })();
  }
  return pdfjsPromise;
}

/**
 * Adaptive resolution & JPEG quality profile matching client-side flattening.
 *
 * @param {number} pageCount
 * @param {{ compact?: boolean }} [options]
 * @returns {{ maxLongEdge: number, jpegQuality: number }}
 */
export function getAdaptiveRenderProfile(pageCount, { compact = false } = {}) {
  if (compact) {
    return { maxLongEdge: 1020, jpegQuality: 0.58 };
  }
  if (pageCount <= 15) {
    return { maxLongEdge: 1520, jpegQuality: 0.74 };
  }
  if (pageCount <= 40) {
    return { maxLongEdge: 1360, jpegQuality: 0.70 };
  }
  return { maxLongEdge: 1180, jpegQuality: 0.65 };
}

export function computePageViewportScale(pageWidth, pageHeight, maxLongEdge) {
  const longEdge = Math.max(pageWidth, pageHeight) || 1;
  return Math.min(2.0, Math.max(0.4, maxLongEdge / longEdge));
}

function normalizeGrayscaleIfMonochrome(ctx, width, height) {
  const imageData = ctx.getImageData(0, 0, width, height);
  const data = imageData.data;
  const totalPixels = width * height;
  if (totalPixels === 0) return false;

  const sampleStride = Math.max(1, Math.floor(totalPixels / 8000));
  let sampled = 0;
  let colored = 0;

  for (let p = 0; p < totalPixels; p += sampleStride) {
    const idx = p * 4;
    const r = data[idx];
    const g = data[idx + 1];
    const b = data[idx + 2];
    sampled += 1;
    if (Math.abs(r - g) > 14 || Math.abs(g - b) > 14 || Math.abs(r - b) > 14) {
      colored += 1;
      if (colored / sampled > 0.015 && sampled > 200) {
        return false;
      }
    }
  }

  if (sampled > 0 && colored / sampled > 0.015) {
    return false;
  }

  for (let i = 0; i < data.length; i += 4) {
    const luma = (77 * data[i] + 150 * data[i + 1] + 29 * data[i + 2]) >> 8;
    data[i] = luma;
    data[i + 1] = luma;
    data[i + 2] = luma;
  }
  ctx.putImageData(imageData, 0, 0);
  return true;
}

function drawWatermarkOnCanvas(
  ctx,
  canvasWidth,
  canvasHeight,
  { pdfWidth, pdfHeight, scale, logoImage = null, drawCenter = true, drawFooter = true }
) {
  const minPdfDim = Math.min(pdfWidth, pdfHeight);

  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';

  if (drawCenter) {
    const brandFontSize = Math.max(18, Math.min(42, minPdfDim * 0.062)) * scale;
    ctx.font = `700 ${brandFontSize}px Helvetica, Arial, sans-serif`;
    ctx.fillStyle = `rgba(66, 51, 112, ${CENTER_OPACITY})`;

    if (logoImage && logoImage.width > 0 && logoImage.height > 0) {
      const targetLogoWidth = Math.max(44, Math.min(110, minPdfDim * 0.16)) * scale;
      const logoScale = targetLogoWidth / logoImage.width;
      const logoWidth = targetLogoWidth;
      const logoHeight = logoImage.height * logoScale;
      const gap = Math.max(6 * scale, brandFontSize * 0.28);
      const totalBlockHeight = logoHeight + gap + brandFontSize;
      const blockTopY = (canvasHeight - totalBlockHeight) / 2;

      const prevAlpha = ctx.globalAlpha;
      ctx.globalAlpha = CENTER_OPACITY;
      ctx.drawImage(
        logoImage,
        (canvasWidth - logoWidth) / 2,
        blockTopY,
        logoWidth,
        logoHeight
      );
      ctx.globalAlpha = prevAlpha;

      ctx.fillText(BRAND_NAME, canvasWidth / 2, blockTopY + logoHeight + gap + brandFontSize * 0.85);
    } else {
      ctx.fillText(BRAND_NAME, canvasWidth / 2, canvasHeight / 2 + brandFontSize * 0.35);
    }
  }

  if (drawFooter) {
    const footerFontSize = Math.max(8, Math.min(10.5, minPdfDim * 0.017)) * scale;
    const footerBottomOffset = Math.max(10, Math.min(18, pdfHeight * 0.022)) * scale;
    ctx.font = `400 ${footerFontSize}px Helvetica, Arial, sans-serif`;
    ctx.fillStyle = `rgba(82, 82, 97, ${FOOTER_OPACITY})`;
    ctx.fillText(WEBSITE_TEXT, canvasWidth / 2, canvasHeight - footerBottomOffset);
  }

  ctx.restore();
}

function attachFooterUriAnnotation(outDoc, page, regularFont, pdfWidth, pdfHeight) {
  const minPdfDim = Math.min(pdfWidth, pdfHeight);
  const footerFontSize = Math.max(8, Math.min(10.5, minPdfDim * 0.017));
  const footerWidth = regularFont.widthOfTextAtSize(WEBSITE_TEXT, footerFontSize);
  const footerX = (pdfWidth - footerWidth) / 2;
  const footerY = Math.max(10, Math.min(18, pdfHeight * 0.022));

  const linkAnnot = outDoc.context.register(
    outDoc.context.obj({
      Type: 'Annot',
      Subtype: 'Link',
      Rect: [
        footerX - 10,
        footerY - 4,
        footerX + footerWidth + 10,
        footerY + footerFontSize + 4,
      ],
      Border: [0, 0, 0],
      A: {
        Type: 'Action',
        S: 'URI',
        URI: PDFString.of(WEBSITE_URL),
      },
    })
  );
  page.node.addAnnot(linkAnnot);
}

/**
 * Inspects an existing PDF buffer to detect whether it already carries
 * EduCrate's watermark and/or has already been flattened by this pipeline.
 *
 * @param {Buffer|Uint8Array} pdfBytes
 * @returns {Promise<{ isAlreadyFlattened: boolean, hasEduCrateWatermark: boolean, pageCount: number }>}
 */
export async function inspectExistingWatermark(pdfBytes) {
  const srcDoc = await PDFDocument.load(pdfBytes, { ignoreEncryption: true });
  const keywords = srcDoc.getKeywords() || '';
  const isAlreadyFlattened = keywords.includes(WATERMARK_METADATA_MARKER);

  let hasEduCrateLink = false;
  const pages = srcDoc.getPages();
  for (const page of pages) {
    const annots = page.node.lookupMaybe(PDFName.of('Annots'), PDFArray);
    if (!annots) continue;

    for (let i = 0; i < annots.size(); i += 1) {
      const annotDict = annots.lookupMaybe(i, PDFDict);
      if (!annotDict) continue;
      const action = annotDict.lookupMaybe(PDFName.of('A'), PDFDict);
      if (!action) continue;
      const uriObj = action.lookup(PDFName.of('URI'));
      const uriStr = uriObj?.decodeText ? uriObj.decodeText() : uriObj?.asString?.() || '';
      if (uriStr.toLowerCase().includes('educrate.live')) {
        hasEduCrateLink = true;
        break;
      }
    }
    if (hasEduCrateLink) break;
  }

  let hasEduCrateText = false;
  if (!hasEduCrateLink && pages.length > 0) {
    try {
      const pdfjsLib = await getNodePdfJs();
      const loadingTask = pdfjsLib.getDocument({
        data: new Uint8Array(pdfBytes),
        useSystemFonts: true,
        disableFontFace: true,
        isEvalSupported: false,
        standardFontDataUrl: STANDARD_FONTS_URL,
      });
      const pdfDoc = await loadingTask.promise;
      try {
        const firstPage = await pdfDoc.getPage(1);
        const textContent = await firstPage.getTextContent();
        const combined = textContent.items.map((item) => item.str || '').join(' ').toLowerCase();
        hasEduCrateText = combined.includes(WEBSITE_TEXT);
        if (typeof firstPage.cleanup === 'function') firstPage.cleanup();
      } finally {
        await pdfDoc.destroy();
      }
    } catch {
      hasEduCrateText = false;
    }
  }

  return {
    isAlreadyFlattened,
    hasEduCrateWatermark: isAlreadyFlattened || hasEduCrateLink || hasEduCrateText,
    pageCount: pages.length,
  };
}

async function renderPass({
  pdfBytes,
  logoImage,
  compact,
  drawWatermark,
}) {
  const pdfjsLib = await getNodePdfJs();
  const loadingTask = pdfjsLib.getDocument({
    data: new Uint8Array(pdfBytes),
    useSystemFonts: true,
    disableFontFace: true,
    isEvalSupported: false,
    standardFontDataUrl: STANDARD_FONTS_URL,
  });

  const srcPdf = await loadingTask.promise;
  try {
    const numPages = srcPdf.numPages;
    const outDoc = await PDFDocument.create();
    outDoc.setKeywords([WATERMARK_METADATA_MARKER]);

    if (numPages === 0) {
      return Buffer.from(await outDoc.save());
    }

    const regularFont = await outDoc.embedFont(StandardFonts.Helvetica);
    const { maxLongEdge, jpegQuality } = getAdaptiveRenderProfile(numPages, { compact });
    const jpegQualityInt = Math.round(jpegQuality * 100);

    let reusableCanvas = null;

    for (let pageNumber = 1; pageNumber <= numPages; pageNumber += 1) {
      const page = await srcPdf.getPage(pageNumber);
      try {
        const unscaledViewport = page.getViewport({ scale: 1.0 });
        const pdfWidth = unscaledViewport.width;
        const pdfHeight = unscaledViewport.height;
        const renderScale = computePageViewportScale(pdfWidth, pdfHeight, maxLongEdge);
        const viewport = page.getViewport({ scale: renderScale });

        const canvasWidth = Math.max(1, Math.round(viewport.width));
        const canvasHeight = Math.max(1, Math.round(viewport.height));

        if (!reusableCanvas) {
          reusableCanvas = createCanvas(canvasWidth, canvasHeight);
        } else {
          reusableCanvas.width = canvasWidth;
          reusableCanvas.height = canvasHeight;
        }

        const ctx = reusableCanvas.getContext('2d', { alpha: false });
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvasWidth, canvasHeight);

        await page.render({
          canvasContext: ctx,
          viewport,
        }).promise;

        normalizeGrayscaleIfMonochrome(ctx, canvasWidth, canvasHeight);

        if (drawWatermark) {
          drawWatermarkOnCanvas(ctx, canvasWidth, canvasHeight, {
            pdfWidth,
            pdfHeight,
            scale: renderScale,
            logoImage,
            drawCenter: true,
            drawFooter: true,
          });
        }

        const jpegBuffer = reusableCanvas.toBuffer('image/jpeg', jpegQualityInt);
        const jpgImage = await outDoc.embedJpg(jpegBuffer);
        const outPage = outDoc.addPage([pdfWidth, pdfHeight]);

        outPage.drawImage(jpgImage, {
          x: 0,
          y: 0,
          width: pdfWidth,
          height: pdfHeight,
        });

        attachFooterUriAnnotation(outDoc, outPage, regularFont, pdfWidth, pdfHeight);
      } finally {
        if (typeof page.cleanup === 'function') {
          page.cleanup();
        }
      }
    }

    return Buffer.from(await outDoc.save());
  } finally {
    await srcPdf.destroy();
  }
}

/**
 * Flattens a PDF buffer into compressed raster pages with permanently baked
 * EduCrate branding and clickable footer link annotations.
 *
 * @param {Buffer|Uint8Array} pdfBytes
 * @param {Buffer|Uint8Array|null} [logoBytes]
 * @param {{ drawWatermark?: boolean, maxOutputBytes?: number }} [options]
 * @returns {Promise<Buffer>}
 */
export async function flattenPdfBuffer(pdfBytes, logoBytes = null, options = {}) {
  const drawWatermark = options.drawWatermark ?? true;
  const maxOutputBytes = options.maxOutputBytes ?? DEFAULT_MAX_OUTPUT_BYTES;

  let logoImage = null;
  if (drawWatermark && logoBytes && logoBytes.byteLength > 0) {
    try {
      logoImage = await loadImage(Buffer.from(logoBytes));
    } catch {
      logoImage = null;
    }
  }

  let output = await renderPass({
    pdfBytes,
    logoImage,
    compact: false,
    drawWatermark,
  });

  if (output.byteLength > maxOutputBytes) {
    const compactOutput = await renderPass({
      pdfBytes,
      logoImage,
      compact: true,
      drawWatermark,
    });
    if (compactOutput.byteLength < output.byteLength) {
      output = compactOutput;
    }
  }

  return output;
}

