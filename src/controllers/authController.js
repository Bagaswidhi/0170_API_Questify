const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { Op } = require('sequelize');
const { sequelize, Akun, Tu, Dosen, Mahasiswa, RefreshToken } = require('../models');
const { hashRefreshToken } = require('../utils/tokenHelper');
const { mapPgError } = require('../utils/pgErrorHelper');

const EMAIL_REGEX = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/;
const NAME_REGEX = /^[A-Za-z]+( [A-Za-z]+)*$/;
const DIGITS_REGEX = /^[0-9]+$/;
const KELAS_REGEX = /^[A-Z]$/;

const NOMOR_INDUK_MAX_LENGTH = {
  ADMIN: 18,
  DOSEN: 10,
  MAHASISWA: 11,
};

const PROFILE_INCLUDES = [
  { model: Tu, as: 'profilTu', attributes: ['nip', 'nama_tu'] },
  { model: Dosen, as: 'profilDosen', attributes: ['nidn', 'nama_dosen'] },
  { model: Mahasiswa, as: 'profilMahasiswa', attributes: ['nim', 'nama_mhs', 'kelas'] },
];

const mapProfileFromAkun = (akun) => {
  if (!akun) return null;
  if (akun.role === 'ADMIN' && akun.profilTu) {
    return {
      nip: akun.profilTu.nip,
      nama_tu: akun.profilTu.nama_tu,
    };
  }
  if (akun.role === 'DOSEN' && akun.profilDosen) {
    return {
      nidn: akun.profilDosen.nidn,
      nama_dosen: akun.profilDosen.nama_dosen,
    };
  }
  if (akun.role === 'MAHASISWA' && akun.profilMahasiswa) {
    return {
      nim: akun.profilMahasiswa.nim,
      nama_mhs: akun.profilMahasiswa.nama_mhs,
      kelas: akun.profilMahasiswa.kelas,
    };
  }
  return null;
};

const getNomorIndukFromAkun = (akun) => {
  if (!akun) return null;
  if (akun.role === 'ADMIN') return akun.profilTu?.nip || null;
  if (akun.role === 'DOSEN') return akun.profilDosen?.nidn || null;
  if (akun.role === 'MAHASISWA') return akun.profilMahasiswa?.nim || null;
  return null;
};

const generateTokens = (payload) => {
  const accessToken = jwt.sign(payload, process.env.JWT_ACCESS_SECRET, {
    expiresIn: process.env.JWT_ACCESS_EXPIRES || '15m',
  });
  // jti menjamin hash SHA-256 refresh token selalu unik walau dibuat di detik yang sama
  const refreshToken = jwt.sign(
    { ...payload, jti: crypto.randomUUID() },
    process.env.JWT_REFRESH_SECRET,
    { expiresIn: process.env.JWT_REFRESH_EXPIRES || '7d' }
  );
  return { accessToken, refreshToken };
};

const getTokenTtlSeconds = (token) => {
  const decoded = jwt.decode(token);
  if (!decoded || !decoded.exp) return 60;
  return Math.max(1, Math.floor(decoded.exp - Math.floor(Date.now() / 1000)));
};

const buildHttpError = (statusCode, message) => {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
};

// POST /api/auth/register (Khusus ADMIN/TU)
const register = async (req, res) => {
  try {
    const {
      email,
      password,
      role,
      nomor_induk,
      nama_lengkap,
      kelas,
    } = req.body || {};

    if (!email || !password || !role || !nomor_induk || !nama_lengkap) {
      return res.status(400).json({
        status: 'error',
        message: 'email, password, role, nomor_induk, dan nama_lengkap wajib diisi.',
      });
    }

    const emailNormalized = String(email).trim().toLowerCase();
    if (!EMAIL_REGEX.test(emailNormalized) || emailNormalized.length > 100) {
      return res.status(400).json({
        status: 'error',
        message: 'Format email tidak valid atau melebihi 100 karakter.',
      });
    }

    if (typeof password !== 'string' || password.trim().length < 6 || password.length > 72) {
      return res.status(400).json({
        status: 'error',
        message: 'Password harus berupa teks dengan panjang 6 sampai 72 karakter.',
      });
    }

    const roleNormalized = String(role).trim().toUpperCase();
    if (!['ADMIN', 'DOSEN', 'MAHASISWA'].includes(roleNormalized)) {
      return res.status(400).json({
        status: 'error',
        message: 'Role tidak valid. Pilihan yang diperbolehkan: ADMIN, DOSEN, atau MAHASISWA.',
      });
    }

    const nomorIndukNormalized = String(nomor_induk).trim();
    const maxLen = NOMOR_INDUK_MAX_LENGTH[roleNormalized];
    if (!DIGITS_REGEX.test(nomorIndukNormalized) || nomorIndukNormalized.length > maxLen) {
      return res.status(400).json({
        status: 'error',
        message: `nomor_induk untuk role ${roleNormalized} harus berupa angka maksimal ${maxLen} digit.`,
      });
    }

    const namaNormalized = String(nama_lengkap).trim();
    if (!NAME_REGEX.test(namaNormalized) || namaNormalized.length > 100) {
      return res.status(400).json({
        status: 'error',
        message: 'nama_lengkap hanya boleh berisi huruf dan spasi tunggal (maksimal 100 karakter).',
      });
    }

    let kelasNormalized = null;
    if (roleNormalized === 'MAHASISWA') {
      kelasNormalized = kelas ? String(kelas).trim().toUpperCase() : '';
      if (!KELAS_REGEX.test(kelasNormalized)) {
        return res.status(400).json({
          status: 'error',
          message: 'kelas wajib diisi tepat 1 huruf kapital (A-Z) untuk role MAHASISWA.',
        });
      }
    }

    const hashedPassword = await bcrypt.hash(password, 10);

    const createdUser = await sequelize.transaction(async (t) => {
      // Ambil NIP Admin/TU langsung dari DB berdasarkan JWT yang sedang aktif
      const adminTu = await Tu.findOne({
        where: { id_akun: req.user.id_akun },
        attributes: ['nip'],
        transaction: t,
      });

      if (!adminTu) {
        throw buildHttpError(
          403,
          'Profil Admin/TU tidak ditemukan. Hanya akun Admin/TU terdaftar yang dapat mendaftarkan pengguna.'
        );
      }

      const existingEmail = await Akun.findOne({
        where: sequelize.where(
          sequelize.fn('LOWER', sequelize.col('Akun.email')),
          emailNormalized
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
          email: emailNormalized,
          password: hashedPassword,
          role: roleNormalized,
        },
        { transaction: t }
      );

      let profile;
      if (roleNormalized === 'ADMIN') {
        await Tu.create(
          {
            nip: nomorIndukNormalized,
            id_akun: akunBaru.id_akun,
            nama_tu: namaNormalized,
          },
          { transaction: t }
        );
        profile = { nip: nomorIndukNormalized, nama_tu: namaNormalized };
      } else if (roleNormalized === 'DOSEN') {
        await Dosen.create(
          {
            nidn: nomorIndukNormalized,
            id_akun: akunBaru.id_akun,
            nama_dosen: namaNormalized,
          },
          { transaction: t }
        );
        profile = { nidn: nomorIndukNormalized, nama_dosen: namaNormalized };
      } else {
        await Mahasiswa.create(
          {
            nim: nomorIndukNormalized,
            id_akun: akunBaru.id_akun,
            nama_mhs: namaNormalized,
            kelas: kelasNormalized,
          },
          { transaction: t }
        );
        profile = {
          nim: nomorIndukNormalized,
          nama_mhs: namaNormalized,
          kelas: kelasNormalized,
        };
      }

      return {
        id_akun: akunBaru.id_akun,
        nip_tu: akunBaru.nip_tu,
        email: akunBaru.email,
        role: akunBaru.role,
        profile,
      };
    });

    return res.status(201).json({
      status: 'success',
      message: 'Registrasi akun berhasil.',
      data: createdUser,
    });
  } catch (err) {
    if (err.statusCode) {
      return res.status(err.statusCode).json({
        status: 'error',
        message: err.message,
      });
    }
    console.error('Register error:', err);
    const mapped = mapPgError(err, 'Gagal mendaftarkan akun pengguna.');
    return res.status(mapped.status).json({
      status: 'error',
      message: mapped.message,
    });
  }
};

// POST /api/auth/login
const login = async (req, res) => {
  try {
    const { email, password } = req.body || {};

    if (!email || !password) {
      return res.status(400).json({
        status: 'error',
        message: 'Email dan password wajib diisi.',
      });
    }

    const emailNormalized = String(email).trim().toLowerCase();

    const akun = await Akun.scope('withPassword').findOne({
      where: sequelize.where(
        sequelize.fn('LOWER', sequelize.col('Akun.email')),
        emailNormalized
      ),
      include: PROFILE_INCLUDES,
    });

    if (!akun) {
      return res.status(401).json({
        status: 'error',
        message: 'Email atau password salah.',
      });
    }

    const isPasswordValid = await bcrypt.compare(String(password), akun.password);

    if (!isPasswordValid) {
      return res.status(401).json({
        status: 'error',
        message: 'Email atau password salah.',
      });
    }

    const tokenPayload = {
      id_akun: akun.id_akun,
      email: akun.email,
      role: akun.role,
      nomor_induk: getNomorIndukFromAkun(akun),
    };

    const { accessToken, refreshToken } = generateTokens(tokenPayload);
    const refreshTokenHash = hashRefreshToken(refreshToken);
    const refreshTtlSeconds = getTokenTtlSeconds(refreshToken);

    await RefreshToken.create({
      id_akun: akun.id_akun,
      token_hash: refreshTokenHash,
      created_at: sequelize.literal('CURRENT_TIMESTAMP'),
      expires_at: sequelize.literal(
        `(CURRENT_TIMESTAMP + make_interval(secs => ${refreshTtlSeconds}))::timestamp`
      ),
    });

    return res.status(200).json({
      status: 'success',
      message: 'Login berhasil.',
      data: {
        accessToken,
        refreshToken,
        user: {
          id_akun: akun.id_akun,
          email: akun.email,
          role: akun.role,
          profile: mapProfileFromAkun(akun),
        },
      },
    });
  } catch (err) {
    console.error('Login error:', err);
    const mapped = mapPgError(err, 'Terjadi kesalahan pada server saat proses login.');
    return res.status(mapped.status).json({
      status: 'error',
      message: mapped.message,
    });
  }
};

// POST /api/auth/refresh
const refresh = async (req, res) => {
  const { refreshToken } = req.body || {};

  if (!refreshToken || typeof refreshToken !== 'string') {
    return res.status(400).json({
      status: 'error',
      message: 'Refresh Token wajib disertakan.',
    });
  }

  let decoded;
  try {
    decoded = jwt.verify(refreshToken, process.env.JWT_REFRESH_SECRET);
  } catch (err) {
    return res.status(401).json({
      status: 'error',
      message: 'Refresh Token kedaluwarsa atau tidak valid. Silakan login kembali.',
    });
  }

  try {
    const oldTokenHash = hashRefreshToken(refreshToken);

    const newTokens = await sequelize.transaction(async (t) => {
      // Cabut token lama secara atomik (cegah reuse saat request konkuren)
      const [affectedCount] = await RefreshToken.update(
        { revoked_at: sequelize.literal('CURRENT_TIMESTAMP') },
        {
          where: {
            token_hash: oldTokenHash,
            id_akun: decoded.id_akun,
            revoked_at: { [Op.is]: null },
            expires_at: { [Op.gt]: sequelize.literal('CURRENT_TIMESTAMP') },
          },
          transaction: t,
        }
      );

      if (affectedCount === 0) {
        throw buildHttpError(
          401,
          'Refresh Token sudah tidak berlaku atau dicabut. Silakan login kembali.'
        );
      }

      // Ambil ulang profil terbaru agar perubahan email/role/nomor_induk langsung terbawa
      const akun = await Akun.findByPk(decoded.id_akun, {
        include: PROFILE_INCLUDES,
        transaction: t,
      });

      if (!akun) {
        throw buildHttpError(
          401,
          'Akun pengguna tidak ditemukan. Silakan login kembali.'
        );
      }

      const newPayload = {
        id_akun: akun.id_akun,
        email: akun.email,
        role: akun.role,
        nomor_induk: getNomorIndukFromAkun(akun),
      };

      const tokens = generateTokens(newPayload);
      const newTokenHash = hashRefreshToken(tokens.refreshToken);
      const refreshTtlSeconds = getTokenTtlSeconds(tokens.refreshToken);

      await RefreshToken.create(
        {
          id_akun: akun.id_akun,
          token_hash: newTokenHash,
          created_at: sequelize.literal('CURRENT_TIMESTAMP'),
          expires_at: sequelize.literal(
            `(CURRENT_TIMESTAMP + make_interval(secs => ${refreshTtlSeconds}))::timestamp`
          ),
        },
        { transaction: t }
      );

      return tokens;
    });

    return res.status(200).json({
      status: 'success',
      message: 'Access Token berhasil diperbarui.',
      data: {
        accessToken: newTokens.accessToken,
        refreshToken: newTokens.refreshToken,
      },
    });
  } catch (err) {
    if (err.statusCode) {
      return res.status(err.statusCode).json({
        status: 'error',
        message: err.message,
      });
    }
    console.error('Refresh error:', err);
    const mapped = mapPgError(err, 'Gagal memperbarui Access Token.');
    return res.status(mapped.status).json({
      status: 'error',
      message: mapped.message,
    });
  }
};

// POST /api/auth/logout
const logout = async (req, res) => {
  try {
    const { refreshToken } = req.body || {};
    if (refreshToken && typeof refreshToken === 'string') {
      const tokenHash = hashRefreshToken(refreshToken);
      await RefreshToken.update(
        { revoked_at: sequelize.literal('CURRENT_TIMESTAMP') },
        {
          where: {
            token_hash: tokenHash,
            revoked_at: { [Op.is]: null },
          },
        }
      );
    }

    return res.status(200).json({
      status: 'success',
      message: 'Berhasil Logout.',
    });
  } catch (err) {
    console.error('Logout error:', err);
    const mapped = mapPgError(err, 'Gagal memproses logout.');
    return res.status(mapped.status).json({
      status: 'error',
      message: mapped.message,
    });
  }
};

// GET /api/auth/me
const getMe = async (req, res) => {
  try {
    const akun = await Akun.findByPk(req.user.id_akun, {
      include: PROFILE_INCLUDES,
    });

    if (!akun) {
      return res.status(404).json({
        status: 'error',
        message: 'Pengguna tidak ditemukan.',
      });
    }

    return res.status(200).json({
      status: 'success',
      data: {
        id_akun: akun.id_akun,
        email: akun.email,
        role: akun.role,
        profile: mapProfileFromAkun(akun),
      },
    });
  } catch (err) {
    console.error('GetMe error:', err);
    const mapped = mapPgError(err, 'Gagal mengambil profil pengguna.');
    return res.status(mapped.status).json({
      status: 'error',
      message: mapped.message,
    });
  }
};

module.exports = { register, login, refresh, logout, getMe };