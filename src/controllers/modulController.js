const fs = require('fs');
const path = require('path');
const { Op } = require('sequelize');
const { sequelize, Modul, Dosen, Challenge } = require('../models');
const { mapPgError } = require('../utils/pgErrorHelper');

const PG_INT_MAX = 2147483647;
const PROJECT_ROOT = path.resolve(__dirname, '../..');
const UPLOAD_DIR = path.resolve(PROJECT_ROOT, 'uploads');

const parsePositiveInt = (raw) => {
  const num = Number(raw);
  return Number.isInteger(num) && num > 0 && num <= PG_INT_MAX ? num : null;
};

const getDosenNidn = async (idAkunDosen) => {
  const dosen = await Dosen.findOne({
    where: { id_akun: idAkunDosen },
    attributes: ['nidn'],
  });
  return dosen?.nidn || null;
};

const buildModulDetailOptions = (extra = {}) => ({
  attributes: {
    include: [
      [
        sequelize.cast(
          sequelize.fn('COUNT', sequelize.col('daftarChallenge.id_challenge')),
          'INTEGER'
        ),
        'jumlah_challenge',
      ],
    ],
  },
  include: [
    {
      model: Dosen,
      as: 'dosen',
      attributes: ['nama_dosen'],
      required: true,
    },
    {
      model: Challenge,
      as: 'daftarChallenge',
      attributes: [],
      required: false,
    },
  ],
  group: ['Modul.id_modul', 'dosen.nidn'],
  subQuery: false,
  ...extra,
});

const formatModul = (modul) => {
  if (!modul) return null;
  return {
    id_modul: modul.id_modul,
    nidn: modul.nidn,
    nama_dosen: modul.dosen?.nama_dosen || null,
    judul_modul: modul.judul_modul,
    deskripsi: modul.deskripsi,
    nama_file: modul.nama_file,
    file_path: modul.file_path,
    jumlah_challenge: Number(modul.get('jumlah_challenge') || 0),
    created_at: modul.created_at,
    updated_at: modul.updated_at,
  };
};

const sanitizePdfDisplayName = (originalName) => {
  const base = path.basename(String(originalName || 'modul.pdf')).trim();
  const withoutExt = base.replace(/\.pdf$/i, '').trim() || 'modul';
  const truncatedBase = withoutExt.slice(0, 96).trim() || 'modul'; // total maks 100 char
  return `${truncatedBase}.pdf`;
};

const buildRelativeFilePath = (filename) => {
  // Selalu pakai slash '/' agar portabel antara Windows & Linux
  return path.posix.join('uploads', path.basename(filename));
};

const resolveSafeUploadPath = (relativePath) => {
  if (!relativePath || typeof relativePath !== 'string') return null;
  const normalized = path.resolve(PROJECT_ROOT, relativePath);
  if (!normalized.startsWith(UPLOAD_DIR + path.sep)) {
    return null;
  }
  return normalized;
};

const isValidPdfFile = (absPath) => {
  let fd;
  try {
    fd = fs.openSync(absPath, 'r');
    const buffer = Buffer.alloc(5);
    const bytesRead = fs.readSync(fd, buffer, 0, 5, 0);
    return bytesRead === 5 && buffer.toString('ascii') === '%PDF-';
  } catch {
    return false;
  } finally {
    if (fd !== undefined) fs.closeSync(fd);
  }
};

const safeUnlink = (absPath) => {
  if (!absPath) return;
  try {
    if (fs.existsSync(absPath)) {
      fs.unlinkSync(absPath);
    }
  } catch (err) {
    console.error('Gagal menghapus file fisik:', absPath, err.message);
  }
};

// GET /api/moduls?search=...&nidn=...
const getAllModuls = async (req, res) => {
  try {
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
    const nidn = typeof req.query.nidn === 'string' ? req.query.nidn.trim() : '';

    const where = {};

    if (nidn) {
      where.nidn = nidn;
    }

    if (search) {
      const pattern = `%${search}%`;
      where[Op.or] = [
        { judul_modul: { [Op.iLike]: pattern } },
        { deskripsi: { [Op.iLike]: pattern } },
        { nama_file: { [Op.iLike]: pattern } },
        { '$dosen.nama_dosen$': { [Op.iLike]: pattern } },
      ];
    }

    const moduls = await Modul.findAll(
      buildModulDetailOptions({
        where,
        order: [['id_modul', 'DESC']],
      })
    );

    return res.status(200).json({
      status: 'success',
      data: moduls.map(formatModul),
    });
  } catch (err) {
    console.error('getAllModuls error:', err);
    const mapped = mapPgError(err, 'Gagal memuat daftar modul.');
    return res.status(mapped.status).json({
      status: 'error',
      message: mapped.message,
    });
  }
};

// GET /api/moduls/:id
const getModulById = async (req, res) => {
  const modulId = parsePositiveInt(req.params.id);
  if (!modulId) {
    return res.status(400).json({
      status: 'error',
      message: 'ID modul tidak valid.',
    });
  }

  try {
    const modul = await Modul.findByPk(modulId, buildModulDetailOptions());

    if (!modul) {
      return res.status(404).json({
        status: 'error',
        message: 'Modul tidak ditemukan.',
      });
    }

    return res.status(200).json({
      status: 'success',
      data: formatModul(modul),
    });
  } catch (err) {
    console.error('getModulById error:', err);
    const mapped = mapPgError(err, 'Gagal memuat detail modul.');
    return res.status(mapped.status).json({
      status: 'error',
      message: mapped.message,
    });
  }
};

// GET /api/moduls/:id/download
const downloadModul = async (req, res) => {
  const modulId = parsePositiveInt(req.params.id);
  if (!modulId) {
    return res.status(400).json({
      status: 'error',
      message: 'ID modul tidak valid.',
    });
  }

  try {
    const modul = await Modul.findByPk(modulId, {
      attributes: ['id_modul', 'nama_file', 'file_path'],
    });

    if (!modul) {
      return res.status(404).json({
        status: 'error',
        message: 'Modul tidak ditemukan.',
      });
    }

    const absPath = resolveSafeUploadPath(modul.file_path);

    if (!absPath || !fs.existsSync(absPath)) {
      return res.status(404).json({
        status: 'error',
        message: 'File PDF modul tidak ditemukan di server.',
      });
    }

    return res.download(absPath, modul.nama_file, (err) => {
      if (err && !res.headersSent) {
        console.error('downloadModul stream error:', err);
        return res.status(500).json({
          status: 'error',
          message: 'Gagal mengunduh file modul.',
        });
      }
    });
  } catch (err) {
    console.error('downloadModul error:', err);
    const mapped = mapPgError(err, 'Gagal mengunduh modul.');
    return res.status(mapped.status).json({
      status: 'error',
      message: mapped.message,
    });
  }
};

// POST /api/moduls (multipart/form-data)
const createModul = async (req, res) => {
  const uploadedFile = req.file;

  try {
    const body = req.body || {};
    const judulClean = typeof body.judul_modul === 'string' ? body.judul_modul.trim() : '';
    const deskripsiClean = typeof body.deskripsi === 'string' ? body.deskripsi.trim() : '';

    if (!judulClean || judulClean.length > 100) {
      safeUnlink(uploadedFile?.path);
      return res.status(400).json({
        status: 'error',
        message: 'Judul modul wajib diisi (maksimal 100 karakter).',
      });
    }

    if (!deskripsiClean) {
      safeUnlink(uploadedFile?.path);
      return res.status(400).json({
        status: 'error',
        message: 'Deskripsi modul wajib diisi.',
      });
    }

    if (!uploadedFile) {
      return res.status(400).json({
        status: 'error',
        message: 'File PDF modul wajib diunggah.',
      });
    }

    if (!isValidPdfFile(uploadedFile.path)) {
      safeUnlink(uploadedFile.path);
      return res.status(400).json({
        status: 'error',
        message: 'Isi file bukan dokumen PDF yang valid.',
      });
    }

    // Ambil NIDN terbaru dari tabel dosen (aman jika NIDN pernah diedit Admin)
    const dosenNidn = await getDosenNidn(req.user.id_akun);
    if (!dosenNidn) {
      safeUnlink(uploadedFile.path);
      return res.status(403).json({
        status: 'error',
        message: 'Data dosen pembuat modul tidak ditemukan.',
      });
    }

    const namaFileClean = sanitizePdfDisplayName(uploadedFile.originalname);
    const relativeFilePath = buildRelativeFilePath(uploadedFile.filename);

    const modulBaru = await Modul.create({
      nidn: dosenNidn,
      judul_modul: judulClean,
      deskripsi: deskripsiClean,
      nama_file: namaFileClean,
      file_path: relativeFilePath,
    });

    const createdModul = await Modul.findByPk(
      modulBaru.id_modul,
      buildModulDetailOptions()
    );

    return res.status(201).json({
      status: 'success',
      message: 'Modul berhasil ditambahkan.',
      data: formatModul(createdModul) || { id_modul: modulBaru.id_modul },
    });
  } catch (err) {
    safeUnlink(uploadedFile?.path);
    console.error('createModul error:', err);
    const mapped = mapPgError(err, 'Gagal menambahkan modul.');
    return res.status(mapped.status).json({
      status: 'error',
      message: mapped.message,
    });
  }
};

// PUT /api/moduls/:id (multipart/form-data atau JSON jika tanpa ganti file)
const updateModul = async (req, res) => {
  const uploadedFile = req.file;
  const modulId = parsePositiveInt(req.params.id);

  if (!modulId) {
    safeUnlink(uploadedFile?.path);
    return res.status(400).json({
      status: 'error',
      message: 'ID modul tidak valid.',
    });
  }

  try {
    const existing = await Modul.findByPk(modulId, {
      attributes: ['id_modul', 'nidn', 'file_path'],
    });

    if (!existing) {
      safeUnlink(uploadedFile?.path);
      return res.status(404).json({
        status: 'error',
        message: 'Modul tidak ditemukan.',
      });
    }

    if (req.user.role === 'DOSEN') {
      const dosenNidn = await getDosenNidn(req.user.id_akun);
      if (!dosenNidn || dosenNidn !== existing.nidn) {
        safeUnlink(uploadedFile?.path);
        return res.status(403).json({
          status: 'error',
          message: 'Anda hanya dapat mengubah modul milik Anda sendiri.',
        });
      }
    }

    const body = req.body || {};
    const updatePayload = {};

    if (body.judul_modul !== undefined && body.judul_modul !== null) {
      if (typeof body.judul_modul !== 'string' || body.judul_modul.trim() === '') {
        safeUnlink(uploadedFile?.path);
        return res.status(400).json({
          status: 'error',
          message: 'Judul modul tidak boleh kosong.',
        });
      }
      const trimmed = body.judul_modul.trim();
      if (trimmed.length > 100) {
        safeUnlink(uploadedFile?.path);
        return res.status(400).json({
          status: 'error',
          message: 'Judul modul maksimal 100 karakter.',
        });
      }
      updatePayload.judul_modul = trimmed;
    }

    if (body.deskripsi !== undefined && body.deskripsi !== null) {
      if (typeof body.deskripsi !== 'string' || body.deskripsi.trim() === '') {
        safeUnlink(uploadedFile?.path);
        return res.status(400).json({
          status: 'error',
          message: 'Deskripsi modul tidak boleh kosong.',
        });
      }
      updatePayload.deskripsi = body.deskripsi.trim();
    }

    let relativeFilePathBaru = null;
    if (uploadedFile) {
      if (!isValidPdfFile(uploadedFile.path)) {
        safeUnlink(uploadedFile.path);
        return res.status(400).json({
          status: 'error',
          message: 'Isi file bukan dokumen PDF yang valid.',
        });
      }
      updatePayload.nama_file = sanitizePdfDisplayName(uploadedFile.originalname);
      relativeFilePathBaru = buildRelativeFilePath(uploadedFile.filename);
      updatePayload.file_path = relativeFilePathBaru;
    }

    const oldFilePath = existing.file_path;

    if (Object.keys(updatePayload).length > 0) {
      await Modul.update(updatePayload, {
        where: { id_modul: modulId },
      });
    }

    // Hapus file fisik lama hanya setelah update database sukses
    if (relativeFilePathBaru && relativeFilePathBaru !== oldFilePath) {
      safeUnlink(resolveSafeUploadPath(oldFilePath));
    }

    const updatedModul = await Modul.findByPk(modulId, buildModulDetailOptions());

    return res.status(200).json({
      status: 'success',
      message: 'Modul berhasil diperbarui.',
      data: formatModul(updatedModul),
    });
  } catch (err) {
    safeUnlink(uploadedFile?.path);
    console.error('updateModul error:', err);
    const mapped = mapPgError(err, 'Gagal memperbarui modul.');
    return res.status(mapped.status).json({
      status: 'error',
      message: mapped.message,
    });
  }
};

// DELETE /api/moduls/:id
const deleteModul = async (req, res) => {
  const modulId = parsePositiveInt(req.params.id);
  if (!modulId) {
    return res.status(400).json({
      status: 'error',
      message: 'ID modul tidak valid.',
    });
  }

  try {
    const existing = await Modul.findByPk(modulId, {
      attributes: ['id_modul', 'nidn', 'file_path'],
    });

    if (!existing) {
      return res.status(404).json({
        status: 'error',
        message: 'Modul tidak ditemukan.',
      });
    }

    if (req.user.role === 'DOSEN') {
      const dosenNidn = await getDosenNidn(req.user.id_akun);
      if (!dosenNidn || dosenNidn !== existing.nidn) {
        return res.status(403).json({
          status: 'error',
          message: 'Anda hanya dapat menghapus modul milik Anda sendiri.',
        });
      }
    }

    const deletedCount = await Modul.destroy({
      where: { id_modul: modulId },
    });

    if (deletedCount === 0) {
      return res.status(404).json({
        status: 'error',
        message: `Modul dengan ID ${modulId} tidak ditemukan.`,
      });
    }

    safeUnlink(resolveSafeUploadPath(existing.file_path));

    return res.status(200).json({
      status: 'success',
      message: 'Modul berhasil dihapus.',
    });
  } catch (err) {
    console.error('deleteModul error:', err);
    const mapped = mapPgError(err, 'Gagal menghapus modul.');
    return res.status(mapped.status).json({
      status: 'error',
      message: mapped.message,
    });
  }
};

module.exports = {
  getAllModuls,
  getModulById,
  downloadModul,
  createModul,
  updateModul,
  deleteModul,
};