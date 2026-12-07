const express = require('express');
const router = express.Router();
const {
  getClassProgressAnalytics,
  getMyProgress,
} = require('../controllers/analyticsController');
const { verifyToken, authorizeRoles } = require('../middlewares/authMiddleware');

router.use(verifyToken);

// Analitik Kelas (Khusus Dosen - REQ-33)
router.get('/progress', authorizeRoles('DOSEN'), getClassProgressAnalytics);

// Riwayat Nilai Pribadi (Khusus Mahasiswa)
router.get('/my-progress', authorizeRoles('MAHASISWA'), getMyProgress);

module.exports = router;