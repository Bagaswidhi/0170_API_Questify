const bcrypt = require('bcryptjs');
const pool = require('../config/db');

// Helper: Ambil id_tu milik Admin yang sedang login
const getAdminTuId = async (client, id_akun) => {
  const res = await client.query('SELECT id_tu FROM tu WHERE id_akun = $1', [id_akun]);
  return res.rows[0]?.id_tu || null;
};

// GET /api/users?search=...&role=... (REQ-07 Read & REQ-08 Search)
const getAllUsers = async (req, res) => {
  try {
    const { search = '', role = '' } = req.query;
    const conditions = [];
    const values = [];

    if (role && ['ADMIN', 'DOSEN', 'MAHASISWA'].includes(role.toUpperCase())) {
      values.push(role.toUpperCase());
      conditions.push(`a.role = $${values.length}`);
    }

    if (search.trim() !== '') {
      values.push(`%${search.trim()}%`);
      const idx = values.length;
      conditions.push(`(
        a.email ILIKE $${idx} OR
        t.nama_tu ILIKE $${idx} OR t.nip ILIKE $${idx} OR
        d.nama_dosen ILIKE $${idx} OR d.nidn ILIKE $${idx} OR
        m.nama_mhs ILIKE $${idx} OR m.nim ILIKE $${idx} OR m.kelas ILIKE $${idx}
      )`);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const query = `
      SELECT
        a.id_akun,
        a.id_tu AS created_by_tu,
        a.email,
        a.role,
        a.created_at,
        a.updated_at,
        COALESCE(t.nama_tu, d.nama_dosen, m.nama_mhs) AS nama_lengkap,
        COALESCE(t.nip, d.nidn, m.nim) AS nomor_induk,
        t.id_tu,
        d.id_dosen,
        m.id_mhs,
        m.kelas
      FROM akun a
      LEFT JOIN tu t ON t.id_akun = a.id_akun
      LEFT JOIN dosen d ON d.id_akun = a.id_akun
      LEFT JOIN mahasiswa m ON m.id_akun = a.id_akun
      ${whereClause}
      ORDER BY a.id_akun ASC
    `;

    const result = await pool.query(query, values);

    return res.status(200).json({
      status: 'success',
      total: result.rows.length,
      data: result.rows,
    });
  } catch (err) {
    console.error('getAllUsers error:', err);
    return res.status(500).json({
      status: 'error',
      message: 'Gagal mengambil daftar pengguna.',
    });
  }
};

// GET /api/users/:id
const getUserById = async (req, res) => {
  try {
    const { id } = req.params;
    const query = `
      SELECT
        a.id_akun,
        a.id_tu AS created_by_tu,
        a.email,
        a.role,
        a.created_at,
        a.updated_at,
        COALESCE(t.nama_tu, d.nama_dosen, m.nama_mhs) AS nama_lengkap,
        COALESCE(t.nip, d.nidn, m.nim) AS nomor_induk,
        t.id_tu,
        d.id_dosen,
        m.id_mhs,
        m.kelas
      FROM akun a
      LEFT JOIN tu t ON t.id_akun = a.id_akun
      LEFT JOIN dosen d ON d.id_akun = a.id_akun
      LEFT JOIN mahasiswa m ON m.id_akun = a.id_akun
      WHERE a.id_akun = $1
    `;

    const result = await pool.query(query, [id]);
    if (result.rows.length === 0) {
      return res.status(404).json({
        status: 'error',
        message: 'Pengguna tidak ditemukan.',
      });
    }

    return res.status(200).json({
      status: 'success',
      data: result.rows[0],
    });
  } catch (err) {
    console.error('getUserById error:', err);
    return res.status(500).json({
      status: 'error',
      message: 'Gagal mengambil detail pengguna.',
    });
  }
};

// POST /api/users (REQ-09 Create Pengguna Terpusat oleh Admin)
const createUser = async (req, res) => {
  const client = await pool.connect();
  try {
    const { email, password, role, nip, nama_tu, nidn, nama_dosen, nim, nama_mhs, kelas } = req.body;
    const normalizedRole = role ? role.toUpperCase() : '';

    if (!email || !password || !['ADMIN', 'DOSEN', 'MAHASISWA'].includes(normalizedRole)) {
      return res.status(400).json({
        status: 'error',
        message: 'Email, password, dan role (ADMIN, DOSEN, atau MAHASISWA) wajib diisi.',
      });
    }

    // Validasi atribut spesifik tiap peran sesuai Kamus Data
    if (normalizedRole === 'ADMIN' && (!nip || !nama_tu)) {
      return res.status(400).json({
        status: 'error',
        message: 'Untuk peran ADMIN, NIP dan nama_tu wajib diisi.',
      });
    }
    if (normalizedRole === 'DOSEN' && (!nidn || !nama_dosen)) {
      return res.status(400).json({
        status: 'error',
        message: 'Untuk peran DOSEN, NIDN dan nama_dosen wajib diisi.',
      });
    }
    if (normalizedRole === 'MAHASISWA' && (!nim || !nama_mhs || !kelas)) {
      return res.status(400).json({
        status: 'error',
        message: 'Untuk peran MAHASISWA, NIM, nama_mhs, dan kelas wajib diisi.',
      });
    }

    await client.query('BEGIN');

    const adminTuId = await getAdminTuId(client, req.user.id_akun);
    if (!adminTuId) {
      await client.query('ROLLBACK');
      return res.status(403).json({
        status: 'error',
        message: 'Profil Tata Usaha (Admin) tidak valid.',
      });
    }

    const hashedPassword = await bcrypt.hash(password, 10);

    // 1. Insert ke tabel akun
    const akunRes = await client.query(
      `INSERT INTO akun (id_tu, email, password, role)
       VALUES ($1, $2, $3, $4)
       RETURNING id_akun, email, role, created_at`,
      [adminTuId, email.trim(), hashedPassword, normalizedRole]
    );
    const newAkun = akunRes.rows[0];

    // 2. Insert ke tabel profil sesuai peran
    let profileData = null;
    if (normalizedRole === 'ADMIN') {
      const tuRes = await client.query(
        `INSERT INTO tu (id_akun, nip, nama_tu)
         VALUES ($1, $2, $3)
         RETURNING id_tu, nip, nama_tu`,
        [newAkun.id_akun, nip.trim(), nama_tu.trim()]
      );
      profileData = tuRes.rows[0];
    } else if (normalizedRole === 'DOSEN') {
      const dosenRes = await client.query(
        `INSERT INTO dosen (id_akun, nidn, nama_dosen)
         VALUES ($1, $2, $3)
         RETURNING id_dosen, nidn, nama_dosen`,
        [newAkun.id_akun, nidn.trim(), nama_dosen.trim()]
      );
      profileData = dosenRes.rows[0];
    } else if (normalizedRole === 'MAHASISWA') {
      // id_dosen otomatis terisi DEFAULT 1 oleh PostgreSQL
      const mhsRes = await client.query(
        `INSERT INTO mahasiswa (id_akun, nim, nama_mhs, kelas)
         VALUES ($1, $2, $3, $4)
         RETURNING id_mhs, id_dosen, nim, nama_mhs, kelas`,
        [newAkun.id_akun, nim.trim(), nama_mhs.trim(), kelas.trim()]
      );
      profileData = mhsRes.rows[0];
    }

    await client.query('COMMIT');

    return res.status(201).json({
      status: 'success',
      message: 'Data pengguna berhasil ditambahkan.',
      data: {
        ...newAkun,
        profile: profileData,
      },
    });
  } catch (err) {
    await client.query('ROLLBACK');
    if (err.code === '23505') {
      return res.status(409).json({
        status: 'error',
        message: 'Email atau nomor induk (NIP/NIDN/NIM) sudah terdaftar.',
      });
    }
    console.error('createUser error:', err);
    return res.status(500).json({
      status: 'error',
      message: 'Gagal menambahkan data pengguna.',
    });
  } finally {
    client.release();
  }
};

// PUT /api/users/:id (REQ-10 Update Profil & Hak Akses Peran)
const updateUser = async (req, res) => {
  const client = await pool.connect();
  try {
    const { id } = req.params;
    const { email, password, role, nip, nama_tu, nidn, nama_dosen, nim, nama_mhs, kelas } = req.body;

    await client.query('BEGIN');

    const existingRes = await client.query(
      'SELECT id_akun, email, role FROM akun WHERE id_akun = $1',
      [id]
    );
    if (existingRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({
        status: 'error',
        message: 'Pengguna tidak ditemukan.',
      });
    }

    const existingUser = existingRes.rows[0];
    const targetRole = role ? role.toUpperCase() : existingUser.role;

    if (!['ADMIN', 'DOSEN', 'MAHASISWA'].includes(targetRole)) {
      await client.query('ROLLBACK');
      return res.status(400).json({
        status: 'error',
        message: 'Role tidak valid. Pilih ADMIN, DOSEN, atau MAHASISWA.',
      });
    }

    // Update tabel akun (password hanya diperbarui jika diisi)
    if (password && password.trim() !== '') {
      const hashedPassword = await bcrypt.hash(password, 10);
      await client.query(
        'UPDATE akun SET email = COALESCE($1, email), password = $2, role = $3 WHERE id_akun = $4',
        [email ? email.trim() : null, hashedPassword, targetRole, id]
      );
    } else {
      await client.query(
        'UPDATE akun SET email = COALESCE($1, email), role = $2 WHERE id_akun = $3',
        [email ? email.trim() : null, targetRole, id]
      );
    }

    // Jika role berubah, hapus profil lama lalu buat profil baru
    if (targetRole !== existingUser.role) {
      if (existingUser.role === 'ADMIN') await client.query('DELETE FROM tu WHERE id_akun = $1', [id]);
      if (existingUser.role === 'DOSEN') await client.query('DELETE FROM dosen WHERE id_akun = $1', [id]);
      if (existingUser.role === 'MAHASISWA') await client.query('DELETE FROM mahasiswa WHERE id_akun = $1', [id]);

      if (targetRole === 'ADMIN') {
        if (!nip || !nama_tu) throw new Error('VALIDATION_ADMIN');
        await client.query('INSERT INTO tu (id_akun, nip, nama_tu) VALUES ($1, $2, $3)', [id, nip.trim(), nama_tu.trim()]);
      } else if (targetRole === 'DOSEN') {
        if (!nidn || !nama_dosen) throw new Error('VALIDATION_DOSEN');
        await client.query('INSERT INTO dosen (id_akun, nidn, nama_dosen) VALUES ($1, $2, $3)', [id, nidn.trim(), nama_dosen.trim()]);
      } else if (targetRole === 'MAHASISWA') {
        if (!nim || !nama_mhs || !kelas) throw new Error('VALIDATION_MHS');
        await client.query('INSERT INTO mahasiswa (id_akun, nim, nama_mhs, kelas) VALUES ($1, $2, $3, $4)', [id, nim.trim(), nama_mhs.trim(), kelas.trim()]);
      }
    } else {
      // Role tetap sama: perbarui atribut pada tabel profil terkait
      if (targetRole === 'ADMIN') {
        await client.query(
          'UPDATE tu SET nip = COALESCE($1, nip), nama_tu = COALESCE($2, nama_tu) WHERE id_akun = $3',
          [nip ? nip.trim() : null, nama_tu ? nama_tu.trim() : null, id]
        );
      } else if (targetRole === 'DOSEN') {
        await client.query(
          'UPDATE dosen SET nidn = COALESCE($1, nidn), nama_dosen = COALESCE($2, nama_dosen) WHERE id_akun = $3',
          [nidn ? nidn.trim() : null, nama_dosen ? nama_dosen.trim() : null, id]
        );
      } else if (targetRole === 'MAHASISWA') {
        await client.query(
          'UPDATE mahasiswa SET nim = COALESCE($1, nim), nama_mhs = COALESCE($2, nama_mhs), kelas = COALESCE($3, kelas) WHERE id_akun = $4',
          [nim ? nim.trim() : null, nama_mhs ? nama_mhs.trim() : null, kelas ? kelas.trim() : null, id]
        );
      }
    }

    await client.query('COMMIT');

    return res.status(200).json({
      status: 'success',
      message: 'Data pengguna berhasil diperbarui.',
    });
  } catch (err) {
    await client.query('ROLLBACK');
    if (err.message === 'VALIDATION_ADMIN' || err.message === 'VALIDATION_DOSEN' || err.message === 'VALIDATION_MHS') {
      return res.status(400).json({
        status: 'error',
        message: 'Lengkapi seluruh atribut profil (NIP/NIDN/NIM, nama, dan kelas) saat mengubah peran pengguna.',
      });
    }
    if (err.code === '23505') {
      return res.status(409).json({
        status: 'error',
        message: 'Email atau nomor induk (NIP/NIDN/NIM) sudah digunakan akun lain.',
      });
    }
    if (err.code === '23503') {
      return res.status(409).json({
        status: 'error',
        message: 'Peran tidak dapat diubah karena profil lama masih terhubung dengan modul, challenge, atau akun lain.',
      });
    }
    console.error('updateUser error:', err);
    return res.status(500).json({
      status: 'error',
      message: 'Gagal memperbarui data pengguna.',
    });
  } finally {
    client.release();
  }
};

// DELETE /api/users/:id (REQ-11 Delete Pengguna & Pencegahan Hapus Akun Aktif)
const deleteUser = async (req, res) => {
  try {
    const { id } = req.params;

    if (parseInt(id, 10) === req.user.id_akun) {
      return res.status(400).json({
        status: 'error',
        message: 'Anda tidak dapat menghapus akun Anda sendiri yang sedang aktif digunakan.',
      });
    }

    const result = await pool.query(
      'DELETE FROM akun WHERE id_akun = $1 RETURNING id_akun, email, role',
      [id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({
        status: 'error',
        message: 'Pengguna tidak ditemukan.',
      });
    }

    return res.status(200).json({
      status: 'success',
      message: 'Data pengguna berhasil dihapus.',
      data: result.rows[0],
    });
  } catch (err) {
    if (err.code === '23503') {
      return res.status(409).json({
        status: 'error',
        message: 'Pengguna tidak dapat dihapus karena masih memiliki data terkait (akun kelolaan, modul, atau challenge).',
      });
    }
    console.error('deleteUser error:', err);
    return res.status(500).json({
      status: 'error',
      message: 'Gagal menghapus data pengguna.',
    });
  }
};

module.exports = {
  getAllUsers,
  getUserById,
  createUser,
  updateUser,
  deleteUser,
};