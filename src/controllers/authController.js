const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const pool = require('../config/db');

// Menyimpan refresh token yang telah di-logout selama runtime server
const revokedRefreshTokens = new Set();

const fetchProfileByRole = async (id_akun, role) => {
  if (role === 'ADMIN') {
    const res = await pool.query(
      'SELECT id_tu, nip, nama_tu FROM tu WHERE id_akun = $1',
      [id_akun]
    );
    return res.rows[0] || null;
  }
  if (role === 'DOSEN') {
    const res = await pool.query(
      'SELECT id_dosen, nidn, nama_dosen FROM dosen WHERE id_akun = $1',
      [id_akun]
    );
    return res.rows[0] || null;
  }
  if (role === 'MAHASISWA') {
    const res = await pool.query(
      'SELECT id_mhs, id_dosen, nim, nama_mhs, kelas FROM mahasiswa WHERE id_akun = $1',
      [id_akun]
    );
    return res.rows[0] || null;
  }
  return null;
};

const generateTokens = (payload) => {
  const accessToken = jwt.sign(payload, process.env.JWT_ACCESS_SECRET, {
    expiresIn: process.env.JWT_ACCESS_EXPIRES || '15m',
  });
  const refreshToken = jwt.sign(payload, process.env.JWT_REFRESH_SECRET, {
    expiresIn: process.env.JWT_REFRESH_EXPIRES || '7d',
  });
  return { accessToken, refreshToken };
};

// POST /api/auth/login
const login = async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({
        status: 'error',
        message: 'Email dan password wajib diisi.',
      });
    }

    const akunResult = await pool.query(
      'SELECT id_akun, id_tu, email, password, role FROM akun WHERE email = $1',
      [email.trim()]
    );

    if (akunResult.rows.length === 0) {
      return res.status(401).json({
        status: 'error',
        message: 'Email atau password salah.',
      });
    }

    const akun = akunResult.rows[0];
    const isPasswordValid = await bcrypt.compare(password, akun.password);

    if (!isPasswordValid) {
      return res.status(401).json({
        status: 'error',
        message: 'Email atau password salah.',
      });
    }

    const profile = await fetchProfileByRole(akun.id_akun, akun.role);
    const profile_id =
      akun.role === 'ADMIN'
        ? profile?.id_tu
        : akun.role === 'DOSEN'
        ? profile?.id_dosen
        : profile?.id_mhs;

    const tokenPayload = {
      id_akun: akun.id_akun,
      email: akun.email,
      role: akun.role,
      profile_id,
    };

    const { accessToken, refreshToken } = generateTokens(tokenPayload);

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
          profile,
        },
      },
    });
  } catch (err) {
    console.error('Login error:', err);
    return res.status(500).json({
      status: 'error',
      message: 'Terjadi kesalahan pada server saat proses login.',
    });
  }
};

// POST /api/auth/refresh
const refresh = async (req, res) => {
  try {
    const { refreshToken } = req.body;

    if (!refreshToken) {
      return res.status(400).json({
        status: 'error',
        message: 'Refresh Token wajib disertakan.',
      });
    }

    if (revokedRefreshTokens.has(refreshToken)) {
      return res.status(401).json({
        status: 'error',
        message: 'Refresh Token sudah tidak berlaku. Silakan login kembali.',
      });
    }

    const decoded = jwt.verify(refreshToken, process.env.JWT_REFRESH_SECRET);
    const newPayload = {
      id_akun: decoded.id_akun,
      email: decoded.email,
      role: decoded.role,
      profile_id: decoded.profile_id,
    };

    const newAccessToken = jwt.sign(newPayload, process.env.JWT_ACCESS_SECRET, {
      expiresIn: process.env.JWT_ACCESS_EXPIRES || '15m',
    });

    return res.status(200).json({
      status: 'success',
      message: 'Access Token berhasil diperbarui.',
      data: {
        accessToken: newAccessToken,
      },
    });
  } catch (err) {
    return res.status(401).json({
      status: 'error',
      message: 'Refresh Token kedaluwarsa atau tidak valid. Silakan login kembali.',
    });
  }
};

// POST /api/auth/logout
const logout = async (req, res) => {
  const { refreshToken } = req.body || {};
  if (refreshToken) {
    revokedRefreshTokens.add(refreshToken);
  }
  return res.status(200).json({
    status: 'success',
    message: 'Berhasil Logout.',
  });
};

// GET /api/auth/me
const getMe = async (req, res) => {
  try {
    const profile = await fetchProfileByRole(req.user.id_akun, req.user.role);
    return res.status(200).json({
      status: 'success',
      data: {
        id_akun: req.user.id_akun,
        email: req.user.email,
        role: req.user.role,
        profile,
      },
    });
  } catch (err) {
    console.error('GetMe error:', err);
    return res.status(500).json({
      status: 'error',
      message: 'Gagal mengambil profil pengguna.',
    });
  }
};

module.exports = { login, refresh, logout, getMe };