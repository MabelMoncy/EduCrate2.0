import { PDFDocument, PDFString, StandardFonts, rgb } from 'pdf-lib';

const BRAND_NAME = 'EduCrate';
const WEBSITE_TEXT = 'www.educrate.live';
const WEBSITE_URL = 'https://www.educrate.live';
export const WATERMARK_METADATA_MARKER = 'educrate-flattened-v1';
export const MAX_FLATTEN_PAGES = 100;

const CENTER_OPACITY = 0.15;
const FOOTER_OPACITY = 0.45;
const DEFAULT_MAX_OUTPUT_BYTES = 48 * 1024 * 1024; // Safety headroom under 50 MB B2 upload limit

let cachedLogoBytesPromise = null;
let pdfjsModulePromise = null;

async function getLogoBytes() {
  if (typeof fetch !== 'function') return null;
  if (!cachedLogoBytesPromise) {
    cachedLogoBytesPromise = fetch('/logo-watermark.png')
      .then((res) => {
        if (!res.ok) throw new Error(`Failed to fetch logo: ${res.status}`);
        return res.arrayBuffer();
      })
      .then((buf) => new Uint8Array(buf))
      .catch(() => {
        cachedLogoBytesPromise = null;
        return null;
      });
  }
  return cachedLogoBytesPromise;
}

async function getBrowserPdfJs() {
  if (!pdfjsModulePromise) {
    pdfjsModulePromise = (async () => {
      const pdfjsLib = await import('pdfjs-dist');
      if (!pdfjsLib.GlobalWorkerOptions.workerSrc) {
        const { default: workerUrl } = await import(
          'pdfjs-dist/build/pdf.worker.min.mjs?url'
        );
        pdfjsLib.GlobalWorkerOptions.workerSrc = workerUrl;
      }
      return pdfjsLib;
    })();
  }
  return pdfjsModulePromise;
}

/**
 * Selects target pixel resolution and JPEG quality based on total page count
 * to balance crisp legibility with Backblaze B2 storage & bandwidth efficiency.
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

/**
 * Computes a clamped render scale from PDF point dimensions to target pixel bounds.
 *
 * @param {number} pageWidth
 * @param {number} pageHeight
 * @param {number} maxLongEdge
 * @returns {number}
 */
export function computePageViewportScale(pageWidth, pageHeight, maxLongEdge) {
  const longEdge = Math.max(pageWidth, pageHeight) || 1;
  return Math.min(2.0, Math.max(0.4, maxLongEdge / longEdge));
}

/**
 * Detects whether a rendered page is effectively monochrome (e.g. scanned B&W
 * PYQs or printed notes) and normalizes pixels to clean grayscale in-place.
 * Removing phone-camera color noise cuts JPEG output size without hurting sharpness.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} width
 * @param {number} height
 * @returns {boolean} True if grayscale normalization was applied
 */
export function normalizeGrayscaleIfMonochrome(ctx, width, height) {
  if (!ctx || typeof ctx.getImageData !== 'function' || typeof ctx.putImageData !== 'function') {
    return false;
  }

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

/**
 * Draws the EduCrate center watermark and footer directly onto the page canvas
 * so they are permanently fused into the rasterized page pixels.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} canvasWidth
 * @param {number} canvasHeight
 * @param {{
 *   pdfWidth: number,
 *   pdfHeight: number,
 *   scale: number,
 *   logoImage?: CanvasImageSource | null,
 *   drawCenter?: boolean,
 *   drawFooter?: boolean,
 * }} options
 */
export function drawWatermarkOnCanvas(
  ctx,
  canvasWidth,
  canvasHeight,
  {
    pdfWidth,
    pdfHeight,
    scale,
    logoImage = null,
    drawCenter = true,
    drawFooter = true,
  }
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

async function decodeLogoInBrowser(logoBytes) {
  if (!logoBytes || logoBytes.byteLength === 0) return null;
  const blob = new Blob([logoBytes], { type: 'image/png' });

  if (typeof createImageBitmap === 'function') {
    try {
      return await createImageBitmap(blob);
    } catch {
      // Fall back to HTMLImageElement below
    }
  }

  if (typeof Image !== 'undefined' && typeof URL !== 'undefined') {
    const objectUrl = URL.createObjectURL(blob);
    try {
      return await new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = () => reject(new Error('Failed to decode logo image'));
        img.src = objectUrl;
      });
    } catch {
      return null;
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  }

  return null;
}

async function canvasToJpegBytes(canvas, quality) {
  if (typeof canvas.toBlob === 'function') {
    return new Promise((resolve, reject) => {
      canvas.toBlob(
        (blob) => {
          if (!blob) {
            reject(new Error('Failed to encode PDF page image'));
            return;
          }
          blob.arrayBuffer().then((buf) => resolve(new Uint8Array(buf)), reject);
        },
        'image/jpeg',
        quality
      );
    });
  }

  if (typeof canvas.toBuffer === 'function') {
    const buf = canvas.toBuffer('image/jpeg', Math.round(quality * 100));
    return new Uint8Array(buf);
  }

  throw new Error('Canvas JPEG export is not supported in this environment');
}

async function watermarkVectorPdfBytes(sourceBytes, logoBytes = null) {
  const pdfDoc = await PDFDocument.load(sourceBytes, { ignoreEncryption: true });
  const pages = pdfDoc.getPages();
  if (pages.length === 0) {
    return pdfDoc.save();
  }

  const boldFont = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const regularFont = await pdfDoc.embedFont(StandardFonts.Helvetica);

  let logoImage = null;
  if (logoBytes && logoBytes.byteLength > 0) {
    try {
      logoImage = await pdfDoc.embedPng(logoBytes);
    } catch {
      logoImage = null;
    }
  }

  const brandColor = rgb(0.26, 0.2, 0.44);
  const footerColor = rgb(0.32, 0.32, 0.38);

  for (const page of pages) {
    const { width, height } = page.getSize();
    const minDim = Math.min(width, height);
    const brandFontSize = Math.max(18, Math.min(42, minDim * 0.062));
    const brandWidth = boldFont.widthOfTextAtSize(BRAND_NAME, brandFontSize);

    if (logoImage) {
      const targetLogoWidth = Math.max(44, Math.min(110, minDim * 0.16));
      const scale = targetLogoWidth / logoImage.width;
      const logoDims = logoImage.scale(scale);
      const gap = Math.max(6, brandFontSize * 0.28);
      const totalBlockHeight = logoDims.height + gap + brandFontSize;
      const blockBottomY = (height - totalBlockHeight) / 2;

      page.drawImage(logoImage, {
        x: (width - logoDims.width) / 2,
        y: blockBottomY + brandFontSize + gap,
        width: logoDims.width,
        height: logoDims.height,
        opacity: CENTER_OPACITY,
      });

      page.drawText(BRAND_NAME, {
        x: (width - brandWidth) / 2,
        y: blockBottomY,
        size: brandFontSize,
        font: boldFont,
        color: brandColor,
        opacity: CENTER_OPACITY,
      });
    } else {
      page.drawText(BRAND_NAME, {
        x: (width - brandWidth) / 2,
        y: (height - brandFontSize) / 2,
        size: brandFontSize,
        font: boldFont,
        color: brandColor,
        opacity: CENTER_OPACITY,
      });
    }

    const footerFontSize = Math.max(8, Math.min(10.5, minDim * 0.017));
    const footerWidth = regularFont.widthOfTextAtSize(WEBSITE_TEXT, footerFontSize);
    const footerX = (width - footerWidth) / 2;
    const footerY = Math.max(10, Math.min(18, height * 0.022));

    page.drawText(WEBSITE_TEXT, {
      x: footerX,
      y: footerY,
      size: footerFontSize,
      font: regularFont,
      color: footerColor,
      opacity: FOOTER_OPACITY,
    });

    attachFooterUriAnnotation(pdfDoc, page, regularFont, width, height);
  }

  return pdfDoc.save();
}

async function renderFlattenedPdfPass({
  sourceBytes,
  logoBytes,
  logoImage,
  pdfjsLib,
  createCanvas,
  compact,
  drawCenter,
  drawFooter,
  maxFlattenPages,
}) {
  // Always clone buffer because pdfjs-dist detaches ArrayBuffers transferred to its worker
  const loadingTask = pdfjsLib.getDocument({
    data: new Uint8Array(sourceBytes),
    useSystemFonts: true,
    isEvalSupported: false,
  });

  let srcPdf;
  try {
    srcPdf = await loadingTask.promise;
  } catch (err) {
    if (err?.name === 'PasswordException') {
      throw new Error('Encrypted or password-protected PDFs cannot be uploaded.');
    }
    throw err;
  }

  try {
    const numPages = srcPdf.numPages;

    if (numPages > maxFlattenPages) {
      return watermarkVectorPdfBytes(sourceBytes, logoBytes);
    }

    const outDoc = await PDFDocument.create();
    outDoc.setKeywords([WATERMARK_METADATA_MARKER]);

    if (numPages === 0) {
      return outDoc.save();
    }

    const regularFont = await outDoc.embedFont(StandardFonts.Helvetica);
    const { maxLongEdge, jpegQuality } = getAdaptiveRenderProfile(numPages, { compact });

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

        drawWatermarkOnCanvas(ctx, canvasWidth, canvasHeight, {
          pdfWidth,
          pdfHeight,
          scale: renderScale,
          logoImage,
          drawCenter,
          drawFooter,
        });

        const jpegBytes = await canvasToJpegBytes(reusableCanvas, jpegQuality);
        const jpgImage = await outDoc.embedJpg(jpegBytes);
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

    if (reusableCanvas) {
      reusableCanvas.width = 0;
      reusableCanvas.height = 0;
    }

    return outDoc.save();
  } finally {
    if (srcPdf && typeof srcPdf.destroy === 'function') {
      await srcPdf.destroy();
    }
  }
}

/**
 * Renders every page of a PDF onto a raster canvas, permanently bakes in the
 * centered EduCrate logo + brand watermark and www.educrate.live footer,
 * optimizes size via adaptive DPI/JPEG compression + monochrome detection,
 * and re-assembles a non-editable PDF with clickable footer links.
 *
 * @param {ArrayBuffer|Uint8Array} pdfBytes
 * @param {ArrayBuffer|Uint8Array|null} [logoBytes]
 * @param {object} [options] - Optional dependency overrides (used in tests/server)
 * @returns {Promise<Uint8Array>}
 */
export async function watermarkPdfBytes(pdfBytes, logoBytes = null, options = {}) {
  const sourceBytes =
    pdfBytes instanceof Uint8Array ? pdfBytes : new Uint8Array(pdfBytes);

  const pdfjsLib = options.pdfjsLib || (await getBrowserPdfJs());
  const createCanvas =
    options.createCanvas ||
    ((width, height) => {
      if (typeof document === 'undefined') {
        throw new Error('Canvas rendering requires a browser DOM or custom createCanvas provider');
      }
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      return canvas;
    });

  let logoImage = null;
  let shouldCloseBitmap = false;
  if (options.decodeLogo) {
    logoImage = await options.decodeLogo(logoBytes);
  } else if (logoBytes && logoBytes.byteLength > 0) {
    logoImage = await decodeLogoInBrowser(logoBytes);
    shouldCloseBitmap = Boolean(logoImage && typeof logoImage.close === 'function');
  }

  const drawCenter = options.drawCenter ?? true;
  const drawFooter = options.drawFooter ?? true;
  const maxOutputBytes = options.maxOutputBytes ?? DEFAULT_MAX_OUTPUT_BYTES;
  const maxFlattenPages = options.maxFlattenPages ?? MAX_FLATTEN_PAGES;

  try {
    let resultBytes = await renderFlattenedPdfPass({
      sourceBytes,
      logoBytes,
      logoImage,
      pdfjsLib,
      createCanvas,
      compact: false,
      drawCenter,
      drawFooter,
      maxFlattenPages,
    });

    if (resultBytes.byteLength > maxOutputBytes) {
      const compactBytes = await renderFlattenedPdfPass({
        sourceBytes,
        logoBytes,
        logoImage,
        pdfjsLib,
        createCanvas,
        compact: true,
        drawCenter,
        drawFooter,
        maxFlattenPages,
      });
      if (compactBytes.byteLength < resultBytes.byteLength) {
        resultBytes = compactBytes;
      }
    }

    return resultBytes;
  } finally {
    if (shouldCloseBitmap) {
      logoImage.close();
    }
  }
}

/**
 * Applies the flattened EduCrate watermark to a browser PDF File object and
 * returns a new File with the same name and MIME type.
 *
 * @param {File} file
 * @param {object} [options]
 * @returns {Promise<File>}
 */
export async function watermarkPdfFile(file, options = {}) {
  if (!file) {
    throw new Error('No PDF file provided for watermarking');
  }

  const [pdfBuffer, logoBytes] = await Promise.all([
    file.arrayBuffer(),
    getLogoBytes(),
  ]);

  const watermarkedBytes = await watermarkPdfBytes(pdfBuffer, logoBytes, options);
  return new File([watermarkedBytes], file.name, {
    type: 'application/pdf',
    lastModified: file.lastModified || Date.now(),
  });
}
