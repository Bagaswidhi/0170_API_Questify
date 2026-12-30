const express = require('express');
const router = express.Router();
const {
  getAllUsers,
  getUserById,
  createUser,
  updateUser,
  deleteUser,
  importUsersCsv,
} = require('../controllers/userController');
const { verifyToken, authorizeRoles } = require('../middlewares/authMiddleware');
const { uploadCsv } = require('../middlewares/uploadMiddleware');

// Semua rute di bawah ini wajib memiliki token JWT dengan peran ADMIN
router.use(verifyToken, authorizeRoles('ADMIN'));

router.get('/', getAllUsers);
router.post('/import-csv', uploadCsv, importUsersCsv);
router.get('/:id', getUserById);
router.post('/', createUser);
router.put('/:id', updateUser);
router.delete('/:id', deleteUser);

module.exports = router;