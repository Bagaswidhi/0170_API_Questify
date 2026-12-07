const express = require('express');
const router = express.Router();
const {
  getAllModuls,
  getModulById,
  downloadModulPdf,
  createModul,
  updateModul,
  deleteModul,
} = require('../controllers/modulController');
const { verifyToken, authorizeRoles } = require('../middlewares/authMiddleware');
const { handlePdfUpload } = require('../middlewares/uploadMiddleware');

// Seluruh endpoint modul wajib terautentikasi
router.use(verifyToken);

// Akses Baca, Cari, dan Unduh (Dosen & Mahasiswa)
router.get('/', authorizeRoles('DOSEN', 'MAHASISWA'), getAllModuls);
router.get('/:id', authorizeRoles('DOSEN', 'MAHASISWA'), getModulById);
router.get('/:id/download', authorizeRoles('DOSEN', 'MAHASISWA'), downloadModulPdf);

// Akses Kelola CRUDS (Khusus Dosen)
router.post('/', authorizeRoles('DOSEN'), handlePdfUpload, createModul);
router.put('/:id', authorizeRoles('DOSEN'), handlePdfUpload, updateModul);
router.delete('/:id', authorizeRoles('DOSEN'), deleteModul);

module.exports = router;