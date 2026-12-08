import multer from 'multer';

// Use memory storage — the file buffer is passed directly to the storage service.
// No temporary files are written to disk.
const storage = multer.memoryStorage();

const fileFilter = (req, file, cb) => {
  if (file.mimetype === 'application/pdf') {
    cb(null, true);
  } else {
    cb(new Error('Only PDF files are allowed!'), false);
  }
};

const isVercel = process.env.VERCEL === '1' || Boolean(process.env.VERCEL_ENV);
// Vercel serverless functions enforce a 4.5 MB hard request payload limit
export const MAX_UPLOAD_MB = isVercel ? 4 : 10;
export const MAX_UPLOAD_BYTES = isVercel ? 4 * 1024 * 1024 : 10 * 1024 * 1024;

const upload = multer({
  storage,
  limits: {
    fileSize: MAX_UPLOAD_BYTES,
  },
  fileFilter,
});

export default upload;

// PDF magic bytes: %PDF-  (hex: 25 50 44 46 2D)
const PDF_MAGIC = Buffer.from([0x25, 0x50, 0x44, 0x46, 0x2D]);

/**
 * Validates that a file buffer starts with the PDF magic bytes (%PDF-).
 * This prevents MIME type spoofing — a non-PDF file sent with
 * Content-Type: application/pdf will still be rejected.
 *
 * @param {Buffer} buffer - The file buffer from multer memoryStorage
 * @returns {boolean} true if the buffer starts with %PDF-, false otherwise
 */
export const validatePdfMagicBytes = (buffer) => {
  if (!buffer || buffer.length < 5) return false;
  return buffer.slice(0, 5).equals(PDF_MAGIC);
};
