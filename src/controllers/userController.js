const bcrypt = require('bcryptjs');
const { Op } = require('sequelize');
const { sequelize, Akun, Tu, Dosen, Mahasiswa } = require('../models');
const { mapPgError } = require('../utils/pgErrorHelper');

const VALID_ROLES = ['ADMIN', 'DOSEN', 'MAHASISWA'];
const EMAIL_REGEX = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/;
const NAMA_REGEX = /^[A-Za-z]+( [A-Za-z]+)*$/;
const ANGKA_REGEX = /^[0-9]+$/;
const KELAS_REGEX = /^[A-Z]$/;

const { parseCsv } = require('../utils/csvParser');

const IMPORT_USER_REQUIRED_HEADERS = [
  'role',
  'email',
  'password',
  'nomor_induk',
  'nama_lengkap',
  'kelas',
];
const MAX_IMPORT_USER_ROWS = 500;

const MAX_LENGTH_BY_ROLE = {
  ADMIN: { field: 'nip', label: 'NIP', max: 18 },
  DOSEN: { field: 'nidn', label: 'NIDN', max: 10 },
  MAHASISWA: { field: 'nim', label: 'NIM', max: 11 },
};

const PROFILE_INCLUDES = [
  { model: Tu, as: 'profilTu', attributes: ['nip', 'nama_tu'] },
  { model: Dosen, as: 'profilDosen', attributes: ['nidn', 'nama_dosen'] },
  { model: Mahasiswa, as: 'profilMahasiswa', attributes: ['nim', 'nama_mhs', 'kelas'] },
];

const parsePositiveInt = (raw) => {
  const num = Number(raw);
  return Number.isInteger(num) && num > 0 ? num : null;
};

const buildHttpError = (statusCode, message) => {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
};

const formatUserFromAkun = (akun) => {
  if (!akun) return null;

  let nama_lengkap = null;
  let nomor_induk = null;
  let kelas = null;

  if (akun.role === 'ADMIN') {
    nama_lengkap = akun.profilTu?.nama_tu || null;
    nomor_induk = akun.profilTu?.nip || null;
  } else if (akun.role === 'DOSEN') {
    nama_lengkap = akun.profilDosen?.nama_dosen || null;
    nomor_induk = akun.profilDosen?.nidn || null;
  } else if (akun.role === 'MAHASISWA') {
    nama_lengkap = akun.profilMahasiswa?.nama_mhs || null;
    nomor_induk = akun.profilMahasiswa?.nim || null;
    kelas = akun.profilMahasiswa?.kelas || null;
  }

  return {
    id_akun: akun.id_akun,
    nip_tu: akun.nip_tu,
    email: akun.email,
    role: akun.role,
    nama_lengkap,
    nomor_induk,
    kelas,
    created_at: akun.created_at,
    updated_at: akun.updated_at,
  };
};

const extractRoleFields = (body, role) => {
  if (role === 'ADMIN') {
    return {
      rawNomor: body.nip,
      rawNama: body.nama_tu,
      rawKelas: undefined,
      nomorField: 'nip',
      nomorLabel: 'NIP',
      namaLabel: 'Nama TU',
    };
  }
  if (role === 'DOSEN') {
    return {
      rawNomor: body.nidn,
      rawNama: body.nama_dosen,
      rawKelas: undefined,
      nomorField: 'nidn',
      nomorLabel: 'NIDN',
      namaLabel: 'Nama Dosen',
    };
  }
  return {
    rawNomor: body.nim,
    rawNama: body.nama_mhs,
    rawKelas: body.kelas,
    nomorField: 'nim',
    nomorLabel: 'NIM',
    namaLabel: 'Nama Mahasiswa',
  };
};

const validateNomorInduk = (rawValue, role) => {
  const config = MAX_LENGTH_BY_ROLE[role];
  if (typeof rawValue !== 'string' || rawValue.trim() === '') {
    return { error: `${config.label} wajib diisi.` };
  }
  const clean = rawValue.trim();
  if (!ANGKA_REGEX.test(clean)) {
    return { error: `${config.label} hanya boleh berisi angka.` };
  }
  if (clean.length > config.max) {
    return { error: `${config.label} maksimal ${config.max} digit.` };
  }
  return { value: clean };
};

const validateNama = (rawValue, label) => {
  if (typeof rawValue !== 'string' || rawValue.trim() === '') {
    return { error: `${label} wajib diisi.` };
  }
  const clean = rawValue.trim();
  if (!NAMA_REGEX.test(clean)) {
    return { error: `${label} hanya boleh berisi huruf dan spasi tunggal (tanpa angka/simbol).` };
  }
  if (clean.length > 100) {
    return { error: `${label} maksimal 100 karakter.` };
  }
  return { value: clean };
};

const validateKelas = (rawValue) => {
  if (typeof rawValue !== 'string' || rawValue.trim() === '') {
    return { error: 'Kelas wajib diisi.' };
  }
  const clean = rawValue.trim().toUpperCase();
  if (!KELAS_REGEX.test(clean)) {
    return { error: 'Kelas hanya boleh berupa 1 huruf abjad (A-Z).' };
  }
  return { value: clean };
};

const destroyProfileByRole = async (role, idAkun, transaction) => {
  if (role === 'ADMIN') {
    await Tu.destroy({ where: { id_akun: idAkun }, transaction });
  } else if (role === 'DOSEN') {
    await Dosen.destroy({ where: { id_akun: idAkun }, transaction });
  } else if (role === 'MAHASISWA') {
    await Mahasiswa.destroy({ where: { id_akun: idAkun }, transaction });
  }
};

const createProfileByRole = async (role, idAkun, nomorInduk, namaLengkap, kelas, transaction) => {
  if (role === 'ADMIN') {
    await Tu.create(
      { nip: nomorInduk, id_akun: idAkun, nama_tu: namaLengkap },
      { transaction }
    );
  } else if (role === 'DOSEN') {
    await Dosen.create(
      { nidn: nomorInduk, id_akun: idAkun, nama_dosen: namaLengkap },
      { transaction }
    );
  } else if (role === 'MAHASISWA') {
    await Mahasiswa.create(
      { nim: nomorInduk, id_akun: idAkun, nama_mhs: namaLengkap, kelas },
      { transaction }
    );
  }
};

// GET /api/users?search=...&role=...
const getAllUsers = async (req, res) => {
  try {
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
    const roleRaw = typeof req.query.role === 'string' ? req.query.role.trim().toUpperCase() : '';

    const where = {};

    if (roleRaw) {
      if (!VALID_ROLES.includes(roleRaw)) {
        return res.status(400).json({
          status: 'error',
          message: 'Filter role tidak valid. Gunakan ADMIN, DOSEN, atau MAHASISWA.',
        });
      }
      where.role = roleRaw;
    }

    if (search) {
      const pattern = `%${search}%`;
      where[Op.or] = [
        { email: { [Op.iLike]: pattern } },
        { '$profilTu.nama_tu$': { [Op.iLike]: pattern } },
        { '$profilTu.nip$': { [Op.iLike]: pattern } },
        { '$profilDosen.nama_dosen$': { [Op.iLike]: pattern } },
        { '$profilDosen.nidn$': { [Op.iLike]: pattern } },
        { '$profilMahasiswa.nama_mhs$': { [Op.iLike]: pattern } },
        { '$profilMahasiswa.nim$': { [Op.iLike]: pattern } },
      ];
    }

    const users = await Akun.findAll({
      where,
      include: PROFILE_INCLUDES,
      order: [['id_akun', 'DESC']],
      subQuery: false,
    });

    return res.status(200).json({
      status: 'success',
      data: users.map(formatUserFromAkun),
    });
  } catch (err) {
    console.error('getAllUsers error:', err);
    const mapped = mapPgError(err, 'Gagal memuat daftar pengguna.');
    return res.status(mapped.status).json({
      status: 'error',
      message: mapped.message,
    });
  }
};

// GET /api/users/:id
const getUserById = async (req, res) => {
  const userId = parsePositiveInt(req.params.id);
  if (!userId) {
    return res.status(400).json({
      status: 'error',
      message: 'ID pengguna tidak valid.',
    });
  }

  try {
    const user = await Akun.findByPk(userId, {
      include: PROFILE_INCLUDES,
    });

    if (!user) {
      return res.status(404).json({
        status: 'error',
        message: 'Pengguna tidak ditemukan.',
      });
    }

    return res.status(200).json({
      status: 'success',
      data: formatUserFromAkun(user),
    });
  } catch (err) {
    console.error('getUserById error:', err);
    const mapped = mapPgError(err, 'Gagal memuat detail pengguna.');
    return res.status(mapped.status).json({
      status: 'error',
      message: mapped.message,
    });
  }
};

// POST /api/users
const createUser = async (req, res) => {
  try {
    const body = req.body || {};
    const emailRaw = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const passwordRaw = typeof body.password === 'string' ? body.password : '';
    const roleClean = typeof body.role === 'string' ? body.role.trim().toUpperCase() : '';

    if (!emailRaw || !EMAIL_REGEX.test(emailRaw) || emailRaw.length > 100) {
      return res.status(400).json({
        status: 'error',
        message: 'Email wajib diisi dengan format valid (maksimal 100 karakter).',
      });
    }

    if (!passwordRaw || passwordRaw.trim().length === 0) {
      return res.status(400).json({
        status: 'error',
        message: 'Password wajib diisi dan tidak boleh hanya spasi.',
      });
    }

    if (passwordRaw.length < 6 || passwordRaw.length > 72) {
      return res.status(400).json({
        status: 'error',
        message: 'Password harus memiliki panjang 6 sampai 72 karakter.',
      });
    }

    if (!VALID_ROLES.includes(roleClean)) {
      return res.status(400).json({
        status: 'error',
        message: 'Role tidak valid. Gunakan ADMIN, DOSEN, atau MAHASISWA.',
      });
    }

    const fields = extractRoleFields(body, roleClean);
    const nomorRes = validateNomorInduk(fields.rawNomor, roleClean);
    if (nomorRes.error) {
      return res.status(400).json({ status: 'error', message: nomorRes.error });
    }

    const namaRes = validateNama(fields.rawNama, fields.namaLabel);
    if (namaRes.error) {
      return res.status(400).json({ status: 'error', message: namaRes.error });
    }

    let kelasClean = null;
    if (roleClean === 'MAHASISWA') {
      const kelasRes = validateKelas(fields.rawKelas);
      if (kelasRes.error) {
        return res.status(400).json({ status: 'error', message: kelasRes.error });
      }
      kelasClean = kelasRes.value;
    }

    const passwordHash = await bcrypt.hash(passwordRaw, 10);

    const newIdAkun = await sequelize.transaction(async (t) => {
      // Ambil NIP terbaru Admin pembuat langsung dari DB (bukan claim JWT lama)
      const adminTu = await Tu.findOne({
        where: { id_akun: req.user.id_akun },
        attributes: ['nip'],
        transaction: t,
      });

      if (!adminTu) {
        throw buildHttpError(403, 'Data Admin (TU) pembuat tidak ditemukan.');
      }

      const existingEmail = await Akun.findOne({
        where: sequelize.where(
          sequelize.fn('LOWER', sequelize.col('Akun.email')),
          emailRaw
        ),
        attributes: ['id_akun'],
        transaction: t,
      });

      if (existingEmail) {
        throw buildHttpError(409, 'Email sudah terdaftar.');
      }

      const akunBaru = await Akun.create(
        {
          nip_tu: adminTu.nip,
          email: emailRaw,
          password: passwordHash,
          role: roleClean,
        },
        { transaction: t }
      );

      await createProfileByRole(
        roleClean,
        akunBaru.id_akun,
        nomorRes.value,
        namaRes.value,
        kelasClean,
        t
      );

      return akunBaru.id_akun;
    });

    const createdUser = await Akun.findByPk(newIdAkun, {
      include: PROFILE_INCLUDES,
    });

    return res.status(201).json({
      status: 'success',
      message: 'Data pengguna berhasil ditambahkan.',
      data: formatUserFromAkun(createdUser) || { id_akun: newIdAkun },
    });
  } catch (err) {
    if (err.statusCode) {
      return res.status(err.statusCode).json({
        status: 'error',
        message: err.message,
      });
    }
    console.error('createUser error:', err);
    const mapped = mapPgError(err, 'Gagal menambahkan data pengguna.');
    return res.status(mapped.status).json({
      status: 'error',
      message: mapped.message,
    });
  }
};

// PUT /api/users/:id
const updateUser = async (req, res) => {
  const userId = parsePositiveInt(req.params.id);
  if (!userId) {
    return res.status(400).json({
      status: 'error',
      message: 'ID pengguna tidak valid.',
    });
  }

  try {
    const existingAkun = await Akun.findByPk(userId, {
      attributes: ['id_akun', 'role'],
    });

    if (!existingAkun) {
      return res.status(404).json({
        status: 'error',
        message: 'Pengguna tidak ditemukan.',
      });
    }

    const body = req.body || {};
    const roleLama = existingAkun.role;
    const roleInput =
      body.role !== undefined && body.role !== null && String(body.role).trim() !== ''
        ? String(body.role).trim().toUpperCase()
        : roleLama;

    if (!VALID_ROLES.includes(roleInput)) {
      return res.status(400).json({
        status: 'error',
        message: 'Role tidak valid. Gunakan ADMIN, DOSEN, atau MAHASISWA.',
      });
    }

    const isRoleBerubah = roleInput !== roleLama;

    // Email opsional saat edit; jika dikirim tidak boleh kosong/invalid
    let emailClean = null;
    if (body.email !== undefined && body.email !== null) {
      if (typeof body.email !== 'string' || body.email.trim() === '') {
        return res.status(400).json({ status: 'error', message: 'Email tidak boleh kosong.' });
      }
      const trimmedEmail = body.email.trim().toLowerCase();
      if (!EMAIL_REGEX.test(trimmedEmail) || trimmedEmail.length > 100) {
        return res.status(400).json({
          status: 'error',
          message: 'Format email tidak valid (maksimal 100 karakter).',
        });
      }
      emailClean = trimmedEmail;
    }

    // Password opsional saat edit; jika "" atau tidak dikirim, biarkan password lama
    let passwordHash = null;
    if (body.password !== undefined && body.password !== null && body.password !== '') {
      if (typeof body.password !== 'string' || body.password.trim().length === 0) {
        return res.status(400).json({
          status: 'error',
          message: 'Password tidak boleh hanya spasi.',
        });
      }
      if (body.password.length < 6 || body.password.length > 72) {
        return res.status(400).json({
          status: 'error',
          message: 'Password harus memiliki panjang 6 sampai 72 karakter.',
        });
      }
      passwordHash = await bcrypt.hash(body.password, 10);
    }

    const fields = extractRoleFields(body, roleInput);

    // Jika role diubah, seluruh field profil role baru wajib diisi
    let nomorIndukClean = null;
    if (isRoleBerubah || (fields.rawNomor !== undefined && fields.rawNomor !== null)) {
      const nomorRes = validateNomorInduk(fields.rawNomor, roleInput);
      if (nomorRes.error) {
        return res.status(400).json({ status: 'error', message: nomorRes.error });
      }
      nomorIndukClean = nomorRes.value;
    }

    let namaLengkapClean = null;
    if (isRoleBerubah || (fields.rawNama !== undefined && fields.rawNama !== null)) {
      const namaRes = validateNama(fields.rawNama, fields.namaLabel);
      if (namaRes.error) {
        return res.status(400).json({ status: 'error', message: namaRes.error });
      }
      namaLengkapClean = namaRes.value;
    }

    let kelasClean = null;
    if (
      roleInput === 'MAHASISWA' &&
      (isRoleBerubah || (fields.rawKelas !== undefined && fields.rawKelas !== null))
    ) {
      const kelasRes = validateKelas(fields.rawKelas);
      if (kelasRes.error) {
        return res.status(400).json({ status: 'error', message: kelasRes.error });
      }
      kelasClean = kelasRes.value;
    }

    await sequelize.transaction(async (t) => {
      const akunUpdate = { role: roleInput };
      if (emailClean !== null) akunUpdate.email = emailClean;
      if (passwordHash !== null) akunUpdate.password = passwordHash;

      await Akun.update(akunUpdate, {
        where: { id_akun: userId },
        transaction: t,
      });

      if (isRoleBerubah) {
        await destroyProfileByRole(roleLama, userId, t);
        await createProfileByRole(
          roleInput,
          userId,
          nomorIndukClean,
          namaLengkapClean,
          kelasClean,
          t
        );
      } else if (roleInput === 'ADMIN') {
        const tuUpdate = {};
        if (nomorIndukClean !== null) tuUpdate.nip = nomorIndukClean;
        if (namaLengkapClean !== null) tuUpdate.nama_tu = namaLengkapClean;
        if (Object.keys(tuUpdate).length > 0) {
          await Tu.update(tuUpdate, { where: { id_akun: userId }, transaction: t });
        }
      } else if (roleInput === 'DOSEN') {
        const dosenUpdate = {};
        if (nomorIndukClean !== null) dosenUpdate.nidn = nomorIndukClean;
        if (namaLengkapClean !== null) dosenUpdate.nama_dosen = namaLengkapClean;
        if (Object.keys(dosenUpdate).length > 0) {
          await Dosen.update(dosenUpdate, { where: { id_akun: userId }, transaction: t });
        }
      } else if (roleInput === 'MAHASISWA') {
        const mhsUpdate = {};
        if (nomorIndukClean !== null) mhsUpdate.nim = nomorIndukClean;
        if (namaLengkapClean !== null) mhsUpdate.nama_mhs = namaLengkapClean;
        if (kelasClean !== null) mhsUpdate.kelas = kelasClean;
        if (Object.keys(mhsUpdate).length > 0) {
          await Mahasiswa.update(mhsUpdate, { where: { id_akun: userId }, transaction: t });
        }
      }
    });

    const updatedUser = await Akun.findByPk(userId, {
      include: PROFILE_INCLUDES,
    });

    return res.status(200).json({
      status: 'success',
      message: 'Data pengguna berhasil diperbarui.',
      data: formatUserFromAkun(updatedUser),
    });
  } catch (err) {
    if (err.statusCode) {
      return res.status(err.statusCode).json({
        status: 'error',
        message: err.message,
      });
    }
    console.error('updateUser error:', err);
    const mapped = mapPgError(err, 'Gagal memperbarui data pengguna.');
    return res.status(mapped.status).json({
      status: 'error',
      message: mapped.message,
    });
  }
};

// DELETE /api/users/:id
const deleteUser = async (req, res) => {
  const userId = parsePositiveInt(req.params.id);
  if (!userId) {
    return res.status(400).json({
      status: 'error',
      message: 'ID pengguna tidak valid.',
    });
  }

  try {
    if (userId === req.user.id_akun) {
      return res.status(400).json({
        status: 'error',
        message: 'Anda tidak dapat menghapus akun Anda sendiri yang sedang aktif digunakan.',
      });
    }

    const deletedCount = await Akun.destroy({
      where: { id_akun: userId },
    });

    if (deletedCount === 0) {
      return res.status(404).json({
        status: 'error',
        message: `Pengguna dengan ID ${userId} tidak ditemukan.`,
      });
    }

    return res.status(200).json({
      status: 'success',
      message: 'Data pengguna berhasil dihapus.',
    });
  } catch (err) {
    console.error('deleteUser error:', err);
    const mapped = mapPgError(err, 'Gagal menghapus data pengguna.');
    return res.status(mapped.status).json({
      status: 'error',
      message: mapped.message,
    });
  }
};

const findExistingNomorInduk = async (role, nomorInduk, transaction) => {
  if (role === 'ADMIN') {
    return Tu.findByPk(nomorInduk, { attributes: ['nip'], transaction });
  }
  if (role === 'DOSEN') {
    return Dosen.findByPk(nomorInduk, { attributes: ['nidn'], transaction });
  }
  return Mahasiswa.findByPk(nomorInduk, { attributes: ['nim'], transaction });
};

const getRoleLabels = (role) => {
  if (role === 'ADMIN') return { nomorLabel: 'NIP', namaLabel: 'Nama TU' };
  if (role === 'DOSEN') return { nomorLabel: 'NIDN', namaLabel: 'Nama Dosen' };
  return { nomorLabel: 'NIM', namaLabel: 'Nama Mahasiswa' };
};

// POST /api/users/import-csv
const importUsersCsv = async (req, res) => {
  try {
    if (!req.file || !req.file.buffer) {
      return res.status(400).json({
        status: 'error',
        message: 'File CSV wajib diunggah menggunakan key "file".',
      });
    }

    if (req.file.buffer.length === 0) {
      return res.status(400).json({
        status: 'error',
        message: 'File CSV yang diunggah kosong.',
      });
    }

    // Cegah file biner (mis. .xlsx) yang sekadar diganti ekstensi menjadi .csv
    if (req.file.buffer.includes(0)) {
      return res.status(400).json({
        status: 'error',
        message: 'File tidak terbaca sebagai teks CSV UTF-8 yang valid.',
      });
    }

    let parsed;
    try {
      parsed = parseCsv(
        req.file.buffer.toString('utf8'),
        IMPORT_USER_REQUIRED_HEADERS
      );
    } catch (parseErr) {
      return res.status(400).json({
        status: 'error',
        message: parseErr.message || 'Gagal membaca format file CSV.',
      });
    }

    const { records } = parsed;
    if (records.length === 0) {
      return res.status(200).json({
        status: 'success',
        message: 'File CSV tidak memiliki baris data untuk diimpor.',
        data: {
          total_baris: 0,
          berhasil: 0,
          gagal: 0,
          errors: [],
        },
      });
    }

    if (records.length > MAX_IMPORT_USER_ROWS) {
      return res.status(400).json({
        status: 'error',
        message: `Jumlah baris maksimal per impor adalah ${MAX_IMPORT_USER_ROWS} pengguna.`,
      });
    }

    // Pastikan akun Admin TU pembuat ada sebelum memproses baris
    const adminTu = await Tu.findOne({
      where: { id_akun: req.user.id_akun },
      attributes: ['nip'],
    });
    if (!adminTu) {
      return res.status(403).json({
        status: 'error',
        message: 'Data Admin (TU) pembuat tidak ditemukan.',
      });
    }

    let berhasil = 0;
    const errors = [];

    for (const record of records) {
      const { lineNumber, data, hasExtraColumns } = record;
      const roleClean = typeof data.role === 'string' ? data.role.trim().toUpperCase() : '';
      const emailClean = typeof data.email === 'string' ? data.email.trim().toLowerCase() : '';
      const passwordRaw = typeof data.password === 'string' ? data.password : '';
      const nomorIndukRaw = typeof data.nomor_induk === 'string' ? data.nomor_induk : '';
      const namaLengkapRaw = typeof data.nama_lengkap === 'string' ? data.nama_lengkap : '';
      const kelasRaw = typeof data.kelas === 'string' ? data.kelas : '';

      const catatGagal = (pesan) => {
        errors.push({
          baris: lineNumber,
          email: emailClean || null,
          nomor_induk: nomorIndukRaw.trim() || null,
          pesan,
        });
      };

      if (hasExtraColumns) {
        catatGagal('Jumlah kolom melebihi header CSV. Periksa pemisah koma/titik koma pada baris ini.');
        continue;
      }

      if (!VALID_ROLES.includes(roleClean)) {
        catatGagal('Role tidak valid. Gunakan ADMIN, DOSEN, atau MAHASISWA.');
        continue;
      }

      if (!emailClean || !EMAIL_REGEX.test(emailClean) || emailClean.length > 100) {
        catatGagal('Email wajib diisi dengan format valid (maksimal 100 karakter).');
        continue;
      }

      if (!passwordRaw || passwordRaw.trim().length === 0) {
        catatGagal('Password wajib diisi dan tidak boleh hanya spasi.');
        continue;
      }

      if (passwordRaw.length < 6 || passwordRaw.length > 72) {
        catatGagal('Password harus memiliki panjang 6 sampai 72 karakter.');
        continue;
      }

      const { nomorLabel, namaLabel } = getRoleLabels(roleClean);
      const nomorRes = validateNomorInduk(nomorIndukRaw, roleClean);
      if (nomorRes.error) {
        catatGagal(nomorRes.error);
        continue;
      }

      const namaRes = validateNama(namaLengkapRaw, namaLabel);
      if (namaRes.error) {
        catatGagal(namaRes.error);
        continue;
      }

      let kelasClean = null;
      if (roleClean === 'MAHASISWA') {
        const kelasRes = validateKelas(kelasRaw);
        if (kelasRes.error) {
          catatGagal(kelasRes.error);
          continue;
        }
        kelasClean = kelasRes.value;
      }

      try {
        // Hash dilakukan setelah seluruh validasi sinkron lolos agar hemat CPU
        const passwordHash = await bcrypt.hash(passwordRaw, 10);

        await sequelize.transaction(async (t) => {
          const existingEmail = await Akun.findOne({
            where: sequelize.where(
              sequelize.fn('LOWER', sequelize.col('Akun.email')),
              emailClean
            ),
            attributes: ['id_akun'],
            transaction: t,
          });
          if (existingEmail) {
            throw buildHttpError(409, `Email "${emailClean}" sudah terdaftar.`);
          }

          const existingNomor = await findExistingNomorInduk(roleClean, nomorRes.value, t);
          if (existingNomor) {
            throw buildHttpError(409, `${nomorLabel} "${nomorRes.value}" sudah terdaftar.`);
          }

          const akunBaru = await Akun.create(
            {
              nip_tu: adminTu.nip,
              email: emailClean,
              password: passwordHash,
              role: roleClean,
            },
            { transaction: t }
          );

          await createProfileByRole(
            roleClean,
            akunBaru.id_akun,
            nomorRes.value,
            namaRes.value,
            kelasClean,
            t
          );
        });

        berhasil++;
      } catch (rowErr) {
        if (rowErr.statusCode) {
          catatGagal(rowErr.message);
        } else {
          const mapped = mapPgError(rowErr, 'Gagal menyimpan baris pengguna ke database.');
          catatGagal(mapped.message);
        }
      }
    }

    const gagal = errors.length;
    const totalBaris = records.length;

    let status = 'success';
    let message = `Berhasil mengimpor ${berhasil} pengguna dari ${totalBaris} baris.`;
    if (berhasil > 0 && gagal > 0) {
      status = 'partial';
      message = `${berhasil} pengguna berhasil diimpor, ${gagal} baris gagal dan dilewati.`;
    } else if (berhasil === 0 && gagal > 0) {
      status = 'error';
      message = `Tidak ada pengguna yang berhasil diimpor (${gagal} baris gagal).`;
    }

    // Tetap HTTP 200 agar frontend menampilkan dialog ringkasan & daftar baris gagal
    return res.status(200).json({
      status,
      message,
      data: {
        total_baris: totalBaris,
        berhasil,
        gagal,
        errors,
      },
    });
  } catch (err) {
    console.error('importUsersCsv error:', err);
    const mapped = mapPgError(err, 'Gagal mengimpor file CSV pengguna.');
    return res.status(mapped.status).json({
      status: 'error',
      message: mapped.message,
    });
  }
};

module.exports = {
  getAllUsers,
  getUserById,
  createUser,
  updateUser,
  deleteUser,
  importUsersCsv,
};