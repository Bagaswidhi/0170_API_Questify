const express = require('express');
const router = express.Router();
const {
  getAllChallenges,
  getChallengeById,
  createChallenge,
  updateChallenge,
  deleteChallenge,
  submitChallenge,
  importChallengeCsv,
} = require('../controllers/challengeController');
const { verifyToken, authorizeRoles } = require('../middlewares/authMiddleware');
const { uploadCsv } = require('../middlewares/uploadMiddleware');

router.use(verifyToken);

// Baca & Cari (Dosen & Mahasiswa)
router.get('/', authorizeRoles('DOSEN', 'MAHASISWA'), getAllChallenges);
router.get('/:id', authorizeRoles('DOSEN', 'MAHASISWA'), getChallengeById);

// Kelola CRUDS (Khusus Dosen - REQ-28)
router.post('/import-csv', authorizeRoles('DOSEN'), uploadCsv, importChallengeCsv);
router.post('/', authorizeRoles('DOSEN'), createChallenge);
router.put('/:id', authorizeRoles('DOSEN'), updateChallenge);
router.delete('/:id', authorizeRoles('DOSEN'), deleteChallenge);

// Kerjakan & Kirim Jawaban (Khusus Mahasiswa - REQ-26 & REQ-27)
router.post('/:id/submit', authorizeRoles('MAHASISWA'), submitChallenge);

module.exports = router;