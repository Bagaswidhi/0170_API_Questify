const multer = require('multer');
const path = require('path');
const fs = require('fs');

const uploadDir = path.join(__dirname, '../../uploads/modul');
fs.mkdirSync(uploadDir, { recursive: true });

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, uploadDir);
  },
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const baseName = path
      .basename(file.originalname, ext)
      .replace(/[^a-zA-Z0-9_-]/g, '_')
      .substring(0, 80);
    cb(null, `${Date.now()}-${baseName}${ext}`);
  },
});

const fileFilter = (req, file, cb) => {
  const isPdfMime = file.mimetype === 'application/pdf';
  const isPdfExt = path.extname(file.originalname).toLowerCase() === '.pdf';

  if (isPdfMime && isPdfExt) {
    cb(null, true);
  } else {
    cb(new Error('INVALID_FILE_TYPE'), false);
  }
};

const upload = multer({
  storage,
  fileFilter,
  limits: {
    fileSize: 10 * 1024 * 1024, // Maksimal 10 MB (10.485.760 byte)
  },
});

// Wrapper untuk menangani error Multer secara terstruktur (HTTP 400)
const handlePdfUpload = (req, res, next) => {
  upload.single('file_modul')(req, res, (err) => {
    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return res.status(400).json({
          status: 'error',
          message: 'Ukuran berkas PDF melebihi batas maksimal 10 MB.',
        });
      }
      return res.status(400).json({
        status: 'error',
        message: `Gagal mengunggah berkas: ${err.message}`,
      });
    }
    if (err) {
      if (err.message === 'INVALID_FILE_TYPE') {
        return res.status(400).json({
          status: 'error',
          message: 'Format berkas tidak valid. Hanya dokumen PDF (.pdf) yang diperbolehkan.',
        });
      }
      return res.status(500).json({
        status: 'error',
        message: 'Terjadi kesalahan saat memproses unggahan berkas.',
      });
    }
    next();
  });
};

module.exports = { handlePdfUpload };