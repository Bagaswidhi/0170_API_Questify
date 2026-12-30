const path = require('path');
const multer = require('multer');

const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB (PDF)
const MAX_CSV_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB (CSV)

const storage = multer.memoryStorage();

const fileFilter = (req, file, cb) => {
  const ext = path.extname(file.originalname || '').toLowerCase();
  const mime = (file.mimetype || '').split(';')[0].trim().toLowerCase();
  const allowedMimes = ['application/pdf', 'application/octet-stream'];

  if (ext !== '.pdf' || !allowedMimes.includes(mime)) {
    const err = new Error('Hanya file PDF (.pdf) yang diperbolehkan.');
    err.status = 400;
    return cb(err, false);
  }

  return cb(null, true);
};

const csvFileFilter = (req, file, cb) => {
  const ext = path.extname(file.originalname || '').toLowerCase();
  const mime = (file.mimetype || '').split(';')[0].trim().toLowerCase();
  const allowedMimes = [
    'text/csv',
    'text/comma-separated-values',
    'application/csv',
    'application/vnd.ms-excel',
    'text/plain',
    'application/octet-stream',
  ];

  if (ext !== '.csv' || !allowedMimes.includes(mime)) {
    const err = new Error('Hanya file CSV (.csv) yang diperbolehkan.');
    err.status = 400;
    return cb(err, false);
  }

  return cb(null, true);
};

const multerUpload = multer({
  storage,
  fileFilter,
  limits: {
    fileSize: MAX_FILE_SIZE_BYTES,
  },
});

const multerUploadCsv = multer({
  storage,
  fileFilter: csvFileFilter,
  limits: {
    fileSize: MAX_CSV_SIZE_BYTES,
  },
});

const upload = (req, res, next) => {
  multerUpload.single('file')(req, res, (err) => {
    if (!err) return next();

    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return res.status(400).json({
          status: 'error',
          message: 'Ukuran file PDF maksimal 10 MB.',
        });
      }
      if (err.code === 'LIMIT_UNEXPECTED_FILE') {
        return res.status(400).json({
          status: 'error',
          message: 'Field upload tidak sesuai. Gunakan key "file" untuk mengunggah PDF.',
        });
      }
      return res.status(400).json({
        status: 'error',
        message: err.message || 'Terjadi kesalahan saat mengunggah file.',
      });
    }

    return res.status(err.status || 400).json({
      status: 'error',
      message: err.message || 'File yang diunggah tidak valid.',
    });
  });
};

const uploadCsv = (req, res, next) => {
  multerUploadCsv.single('file')(req, res, (err) => {
    if (!err) return next();

    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return res.status(400).json({
          status: 'error',
          message: 'Ukuran file CSV maksimal 5 MB.',
        });
      }
      if (err.code === 'LIMIT_UNEXPECTED_FILE') {
        return res.status(400).json({
          status: 'error',
          message: 'Field upload tidak sesuai. Gunakan key "file" untuk mengunggah CSV.',
        });
      }
      return res.status(400).json({
        status: 'error',
        message: err.message || 'Terjadi kesalahan saat mengunggah file CSV.',
      });
    }

    return res.status(err.status || 400).json({
      status: 'error',
      message: err.message || 'File CSV yang diunggah tidak valid.',
    });
  });
};

module.exports = { upload, uploadCsv };