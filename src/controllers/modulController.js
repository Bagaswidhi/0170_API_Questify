const crypto = require('crypto');
const path = require('path');
const { Op } = require('sequelize');
const { sequelize, Modul, Dosen, Challenge } = require('../models');
const { getSupabaseClient, MODUL_BUCKET } = require('../config/supabase');
const { mapPgError } = require('../utils/pgErrorHelper');

const PG_INT_MAX = 2147483647;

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

const buildStoragePath = () => {
  const uniqueSuffix = `${Date.now()}-${crypto.randomUUID().slice(0, 8)}`;
  return `modul-${uniqueSuffix}.pdf`;
};

const isSafeStoragePath = (filePath) => {
  if (!filePath || typeof filePath !== 'string') return false;
  if (filePath.startsWith('/') || filePath.includes('\\') || filePath.includes('..')) {
    return false;
  }
  return true;
};

const isValidPdfBuffer = (buffer) => {
  if (!Buffer.isBuffer(buffer) || buffer.length < 5) return false;
  return buffer.subarray(0, 5).toString('ascii') === '%PDF-';
};

const buildContentDisposition = (namaFile) => {
  const cleanName = String(namaFile || 'modul.pdf').replace(/[\r\n"]/g, '_');
  const safeAscii = cleanName.replace(/[^\x20-\x7E]/g, '_');
  const encodedUtf8 = encodeURIComponent(cleanName);
  return `attachment; filename="${safeAscii}"; filename*=UTF-8''${encodedUtf8}`;
};

const uploadPdfToStorage = async (storagePath, buffer) => {
  const supabase = getSupabaseClient();
  const { error } = await supabase.storage
    .from(MODUL_BUCKET)
    .upload(storagePath, buffer, {
      contentType: 'application/pdf',
      upsert: false,
    });

  if (error) {
    console.error('Supabase upload error:', error);
    const err = new Error('Gagal mengunggah file PDF ke penyimpanan server.');
    err.statusCode = 502;
    throw err;
  }
};

const removeStorageFile = async (storagePath) => {
  if (!isSafeStoragePath(storagePath)) return;
  try {
    const supabase = getSupabaseClient();
    const { error } = await supabase.storage
      .from(MODUL_BUCKET)
      .remove([storagePath]);
    if (error) {
      console.error('Gagal menghapus file di Supabase Storage:', storagePath, error.message);
    }
  } catch (err) {
    console.error('Exception saat menghapus file di Supabase Storage:', storagePath, err.message);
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

    if (!isSafeStoragePath(modul.file_path)) {
      return res.status(404).json({
        status: 'error',
        message: 'File PDF modul tidak ditemukan di server.',
      });
    }

    const supabase = getSupabaseClient();
    const { data, error } = await supabase.storage
      .from(MODUL_BUCKET)
      .download(modul.file_path);

    if (error || !data) {
      console.error('Supabase download error:', error);
      const errMsg = String(error?.message || '').toLowerCase();
      const isNotFound =
        error?.status === 404 ||
        String(error?.statusCode) === '404' ||
        errMsg.includes('not found');

      return res.status(isNotFound ? 404 : 502).json({
        status: 'error',
        message: isNotFound
          ? 'File PDF modul tidak ditemukan di server.'
          : 'Gagal mengunduh file modul.',
      });
    }

    const fileBuffer = Buffer.from(await data.arrayBuffer());
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', buildContentDisposition(modul.nama_file));
    res.setHeader('Content-Length', fileBuffer.length);
    return res.status(200).send(fileBuffer);
  } catch (err) {
    if (err.statusCode) {
      return res.status(err.statusCode).json({
        status: 'error',
        message: err.message,
      });
    }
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
  let uploadedStoragePath = null;

  try {
    const body = req.body || {};
    const judulClean = typeof body.judul_modul === 'string' ? body.judul_modul.trim() : '';
    const deskripsiClean = typeof body.deskripsi === 'string' ? body.deskripsi.trim() : '';

    if (!judulClean || judulClean.length > 100) {
      return res.status(400).json({
        status: 'error',
        message: 'Judul modul wajib diisi (maksimal 100 karakter).',
      });
    }

    if (!deskripsiClean) {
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

    if (!isValidPdfBuffer(uploadedFile.buffer)) {
      return res.status(400).json({
        status: 'error',
        message: 'Isi file bukan dokumen PDF yang valid.',
      });
    }

    const dosenNidn = await getDosenNidn(req.user.id_akun);
    if (!dosenNidn) {
      return res.status(403).json({
        status: 'error',
        message: 'Data dosen pembuat modul tidak ditemukan.',
      });
    }

    const namaFileClean = sanitizePdfDisplayName(uploadedFile.originalname);
    const storagePath = buildStoragePath();

    await uploadPdfToStorage(storagePath, uploadedFile.buffer);
    uploadedStoragePath = storagePath;

    const modulBaru = await Modul.create({
      nidn: dosenNidn,
      judul_modul: judulClean,
      deskripsi: deskripsiClean,
      nama_file: namaFileClean,
      file_path: storagePath,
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
    if (uploadedStoragePath) {
      await removeStorageFile(uploadedStoragePath);
    }
    if (err.statusCode) {
      return res.status(err.statusCode).json({
        status: 'error',
        message: err.message,
      });
    }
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
  let uploadedStoragePath = null;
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
          message: 'Anda hanya dapat mengubah modul milik Anda sendiri.',
        });
      }
    }

    const body = req.body || {};
    const updatePayload = {};

    if (body.judul_modul !== undefined && body.judul_modul !== null) {
      if (typeof body.judul_modul !== 'string' || body.judul_modul.trim() === '') {
        return res.status(400).json({
          status: 'error',
          message: 'Judul modul tidak boleh kosong.',
        });
      }
      const trimmed = body.judul_modul.trim();
      if (trimmed.length > 100) {
        return res.status(400).json({
          status: 'error',
          message: 'Judul modul maksimal 100 karakter.',
        });
      }
      updatePayload.judul_modul = trimmed;
    }

    if (body.deskripsi !== undefined && body.deskripsi !== null) {
      if (typeof body.deskripsi !== 'string' || body.deskripsi.trim() === '') {
        return res.status(400).json({
          status: 'error',
          message: 'Deskripsi modul tidak boleh kosong.',
        });
      }
      updatePayload.deskripsi = body.deskripsi.trim();
    }

    if (uploadedFile) {
      if (!isValidPdfBuffer(uploadedFile.buffer)) {
        return res.status(400).json({
          status: 'error',
          message: 'Isi file bukan dokumen PDF yang valid.',
        });
      }
      const newStoragePath = buildStoragePath();
      await uploadPdfToStorage(newStoragePath, uploadedFile.buffer);
      uploadedStoragePath = newStoragePath;

      updatePayload.nama_file = sanitizePdfDisplayName(uploadedFile.originalname);
      updatePayload.file_path = newStoragePath;
    }

    const oldFilePath = existing.file_path;

    if (Object.keys(updatePayload).length > 0) {
      await Modul.update(updatePayload, {
        where: { id_modul: modulId },
      });
    }

    // Hapus file lama di Supabase hanya setelah update DB sukses
    if (uploadedStoragePath && uploadedStoragePath !== oldFilePath) {
      await removeStorageFile(oldFilePath);
    }

    const updatedModul = await Modul.findByPk(modulId, buildModulDetailOptions());

    return res.status(200).json({
      status: 'success',
      message: 'Modul berhasil diperbarui.',
      data: formatModul(updatedModul),
    });
  } catch (err) {
    if (uploadedStoragePath) {
      await removeStorageFile(uploadedStoragePath);
    }
    if (err.statusCode) {
      return res.status(err.statusCode).json({
        status: 'error',
        message: err.message,
      });
    }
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

    await removeStorageFile(existing.file_path);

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