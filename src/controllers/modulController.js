const fs = require('fs');
const path = require('path');
const pool = require('../config/db');

// Helper: Hapus file fisik di disk secara aman jika gagal validasi / update / delete
const deletePhysicalFile = async (relativePath) => {
  if (!relativePath) return;
  try {
    const fullPath = path.join(__dirname, '../../', relativePath);
    await fs.promises.unlink(fullPath);
  } catch (err) {
    if (err.code !== 'ENOENT') {
      console.error('Gagal menghapus file fisik:', err);
    }
  }
};

// Helper: Ambil id_dosen berdasarkan id_akun dari token JWT
const getDosenIdByAkun = async (id_akun) => {
  const res = await pool.query('SELECT id_dosen FROM dosen WHERE id_akun = $1', [id_akun]);
  return res.rows[0]?.id_dosen || null;
};

// GET /api/moduls?search=... (REQ-13 Read & REQ-14 Real-time Search)
const getAllModuls = async (req, res) => {
  try {
    const { search = '' } = req.query;
    const values = [];
    let whereClause = '';

    if (search.trim() !== '') {
      values.push(`%${search.trim()}%`);
      whereClause = 'WHERE m.judul_modul ILIKE $1 OR m.deskripsi ILIKE $1';
    }

    const query = `
      SELECT
        m.id_modul,
        m.id_dosen,
        d.nama_dosen,
        m.judul_modul,
        m.deskripsi,
        m.nama_file,
        m.file_path,
        m.ukuran_file,
        m.created_at,
        m.updated_at
      FROM modul m
      JOIN dosen d ON d.id_dosen = m.id_dosen
      ${whereClause}
      ORDER BY m.id_modul ASC
    `;

    const result = await pool.query(query, values);

    return res.status(200).json({
      status: 'success',
      total: result.rows.length,
      data: result.rows,
    });
  } catch (err) {
    console.error('getAllModuls error:', err);
    return res.status(500).json({
      status: 'error',
      message: 'Gagal mengambil daftar modul pembelajaran IBD.',
    });
  }
};

// GET /api/moduls/:id (Detail Modul)
const getModulById = async (req, res) => {
  try {
    const { id } = req.params;
    const query = `
      SELECT
        m.id_modul,
        m.id_dosen,
        d.nama_dosen,
        m.judul_modul,
        m.deskripsi,
        m.nama_file,
        m.file_path,
        m.ukuran_file,
        m.created_at,
        m.updated_at
      FROM modul m
      JOIN dosen d ON d.id_dosen = m.id_dosen
      WHERE m.id_modul = $1
    `;

    const result = await pool.query(query, [id]);
    if (result.rows.length === 0) {
      return res.status(404).json({
        status: 'error',
        message: 'Modul pembelajaran tidak ditemukan.',
      });
    }

    return res.status(200).json({
      status: 'success',
      data: result.rows[0],
    });
  } catch (err) {
    console.error('getModulById error:', err);
    return res.status(500).json({
      status: 'error',
      message: 'Gagal mengambil detail modul.',
    });
  }
};

// GET /api/moduls/:id/download (REQ-18 Unduh Byte Stream PDF ke Local File Storage)
const downloadModulPdf = async (req, res) => {
  try {
    const { id } = req.params;
    const result = await pool.query(
      'SELECT id_modul, nama_file, file_path, ukuran_file FROM modul WHERE id_modul = $1',
      [id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({
        status: 'error',
        message: 'Modul pembelajaran tidak ditemukan.',
      });
    }

    const modul = result.rows[0];
    const absolutePath = path.join(__dirname, '../../', modul.file_path);

    if (!fs.existsSync(absolutePath)) {
      return res.status(404).json({
        status: 'error',
        message: 'Berkas fisik PDF modul tidak ditemukan di peladen.',
      });
    }

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Length', modul.ukuran_file);
    return res.download(absolutePath, modul.nama_file);
  } catch (err) {
    console.error('downloadModulPdf error:', err);
    return res.status(500).json({
      status: 'error',
      message: 'Gagal mengunduh berkas modul PDF.',
    });
  }
};

// POST /api/moduls (REQ-15 Create Modul oleh Dosen)
const createModul = async (req, res) => {
  const uploadedRelativePath = req.file ? `uploads/modul/${req.file.filename}` : null;

  try {
    const { judul_modul, deskripsi } = req.body;

    if (!req.file) {
      return res.status(400).json({
        status: 'error',
        message: 'Berkas dokumen modul (.pdf) wajib diunggah.',
      });
    }

    if (!judul_modul || judul_modul.trim().length < 5 || judul_modul.trim().length > 150) {
      await deletePhysicalFile(uploadedRelativePath);
      return res.status(400).json({
        status: 'error',
        message: 'Judul modul wajib diisi (5 hingga 150 karakter).',
      });
    }

    if (!deskripsi || deskripsi.trim().length < 10 || deskripsi.trim().length > 2000) {
      await deletePhysicalFile(uploadedRelativePath);
      return res.status(400).json({
        status: 'error',
        message: 'Deskripsi modul wajib diisi (10 hingga 2.000 karakter).',
      });
    }

    const dosenId = await getDosenIdByAkun(req.user.id_akun);
    if (!dosenId) {
      await deletePhysicalFile(uploadedRelativePath);
      return res.status(403).json({
        status: 'error',
        message: 'Profil dosen pengunggah tidak valid.',
      });
    }

    const insertQuery = `
      INSERT INTO modul (id_dosen, judul_modul, deskripsi, nama_file, file_path, ukuran_file)
      VALUES ($1, $2, $3, $4, $5, $6)
      RETURNING *
    `;

    const result = await pool.query(insertQuery, [
      dosenId,
      judul_modul.trim(),
      deskripsi.trim(),
      req.file.originalname,
      uploadedRelativePath,
      req.file.size,
    ]);

    return res.status(201).json({
      status: 'success',
      message: 'Modul pembelajaran IBD berhasil diunggah.',
      data: result.rows[0],
    });
  } catch (err) {
    await deletePhysicalFile(uploadedRelativePath);
    console.error('createModul error:', err);
    return res.status(500).json({
      status: 'error',
      message: 'Gagal menyimpan modul pembelajaran.',
    });
  }
};

// PUT /api/moduls/:id (REQ-16 Update Modul oleh Dosen Pemilik)
const updateModul = async (req, res) => {
  const newUploadedPath = req.file ? `uploads/modul/${req.file.filename}` : null;

  try {
    const { id } = req.params;
    const { judul_modul, deskripsi } = req.body;

    const existingRes = await pool.query('SELECT * FROM modul WHERE id_modul = $1', [id]);
    if (existingRes.rows.length === 0) {
      await deletePhysicalFile(newUploadedPath);
      return res.status(404).json({
        status: 'error',
        message: 'Modul pembelajaran tidak ditemukan.',
      });
    }

    const existingModul = existingRes.rows[0];
    const dosenId = await getDosenIdByAkun(req.user.id_akun);

    if (existingModul.id_dosen !== dosenId) {
      await deletePhysicalFile(newUploadedPath);
      return res.status(403).json({
        status: 'error',
        message: 'Anda hanya dapat mengubah modul yang Anda unggah sendiri.',
      });
    }

    const updatedJudul = judul_modul !== undefined ? judul_modul.trim() : existingModul.judul_modul;
    const updatedDeskripsi = deskripsi !== undefined ? deskripsi.trim() : existingModul.deskripsi;

    if (updatedJudul.length < 5 || updatedJudul.length > 150) {
      await deletePhysicalFile(newUploadedPath);
      return res.status(400).json({
        status: 'error',
        message: 'Judul modul harus terdiri atas 5 hingga 150 karakter.',
      });
    }

    if (updatedDeskripsi.length < 10 || updatedDeskripsi.length > 2000) {
      await deletePhysicalFile(newUploadedPath);
      return res.status(400).json({
        status: 'error',
        message: 'Deskripsi modul harus terdiri atas 10 hingga 2.000 karakter.',
      });
    }

    const updatedNamaFile = req.file ? req.file.originalname : existingModul.nama_file;
    const updatedFilePath = req.file ? newUploadedPath : existingModul.file_path;
    const updatedUkuranFile = req.file ? req.file.size : existingModul.ukuran_file;

    const updateQuery = `
      UPDATE modul
      SET judul_modul = $1, deskripsi = $2, nama_file = $3, file_path = $4, ukuran_file = $5
      WHERE id_modul = $6
      RETURNING *
    `;

    const result = await pool.query(updateQuery, [
      updatedJudul,
      updatedDeskripsi,
      updatedNamaFile,
      updatedFilePath,
      updatedUkuranFile,
      id,
    ]);

    // Jika file PDF diganti baru, hapus file lama dari server
    if (req.file && existingModul.file_path !== newUploadedPath) {
      await deletePhysicalFile(existingModul.file_path);
    }

    return res.status(200).json({
      status: 'success',
      message: 'Modul pembelajaran IBD berhasil diperbarui.',
      data: result.rows[0],
    });
  } catch (err) {
    await deletePhysicalFile(newUploadedPath);
    console.error('updateModul error:', err);
    return res.status(500).json({
      status: 'error',
      message: 'Gagal memperbarui modul pembelajaran.',
    });
  }
};

// DELETE /api/moduls/:id (REQ-17 Delete Modul oleh Dosen Pemilik)
const deleteModul = async (req, res) => {
  try {
    const { id } = req.params;

    const existingRes = await pool.query('SELECT * FROM modul WHERE id_modul = $1', [id]);
    if (existingRes.rows.length === 0) {
      return res.status(404).json({
        status: 'error',
        message: 'Modul pembelajaran tidak ditemukan.',
      });
    }

    const existingModul = existingRes.rows[0];
    const dosenId = await getDosenIdByAkun(req.user.id_akun);

    if (existingModul.id_dosen !== dosenId) {
      return res.status(403).json({
        status: 'error',
        message: 'Anda hanya dapat menghapus modul yang Anda unggah sendiri.',
      });
    }

    await pool.query('DELETE FROM modul WHERE id_modul = $1', [id]);
    await deletePhysicalFile(existingModul.file_path);

    return res.status(200).json({
      status: 'success',
      message: 'Modul pembelajaran berhasil dihapus.',
    });
  } catch (err) {
    console.error('deleteModul error:', err);
    return res.status(500).json({
      status: 'error',
      message: 'Gagal menghapus modul pembelajaran.',
    });
  }
};

module.exports = {
  getAllModuls,
  getModulById,
  downloadModulPdf,
  createModul,
  updateModul,
  deleteModul,
};