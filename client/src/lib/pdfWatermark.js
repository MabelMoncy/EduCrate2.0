import { PDFDocument, PDFString, StandardFonts, rgb } from 'pdf-lib';

const BRAND_NAME = 'EduCrate';
const WEBSITE_TEXT = 'www.educrate.live';
const WEBSITE_URL = 'https://www.educrate.live';
const CENTER_OPACITY = 0.15;
const FOOTER_OPACITY = 0.45;

let cachedLogoBytesPromise = null;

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

/**
 * Adds a centered low-opacity EduCrate logo + name watermark and a subtle
 * www.educrate.live footer (with clickable URI link) to every page of a PDF.
 *
 * @param {ArrayBuffer|Uint8Array} pdfBytes
 * @param {ArrayBuffer|Uint8Array|null} [logoBytes]
 * @returns {Promise<Uint8Array>}
 */
export async function watermarkPdfBytes(pdfBytes, logoBytes = null) {
  const pdfDoc = await PDFDocument.load(pdfBytes, { ignoreEncryption: true });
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

    // 1. Centered Logo + "EduCrate" (~15% opacity)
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

    // 2. Subtle www.educrate.live footer on every page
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

    // Attach clickable URI annotation over the footer text
    const linkAnnot = pdfDoc.context.register(
      pdfDoc.context.obj({
        Type: 'Annot',
        Subtype: 'Link',
        Rect: [
          footerX - 4,
          footerY - 3,
          footerX + footerWidth + 4,
          footerY + footerFontSize + 3,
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

  return pdfDoc.save();
}

/**
 * Applies the EduCrate watermark to a browser PDF File object and returns
 * a new File with the same name and MIME type.
 *
 * @param {File} file
 * @returns {Promise<File>}
 */
export async function watermarkPdfFile(file) {
  if (!file) {
    throw new Error('No PDF file provided for watermarking');
  }

  const [pdfBuffer, logoBytes] = await Promise.all([
    file.arrayBuffer(),
    getLogoBytes(),
  ]);

  const watermarkedBytes = await watermarkPdfBytes(pdfBuffer, logoBytes);
  return new File([watermarkedBytes], file.name, {
    type: 'application/pdf',
    lastModified: file.lastModified || Date.now(),
  });
}
