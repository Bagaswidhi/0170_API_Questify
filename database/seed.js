const bcrypt = require('bcryptjs');
const pool = require('../src/config/db');

async function seed() {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const hashedAdminPass = await bcrypt.hash('admin123', 10);
    const hashedDosenPass = await bcrypt.hash('dosen123', 10);
    const hashedMhsPass = await bcrypt.hash('mhs123', 10);

    // 1. Seed Admin (TU)
    await client.query(
      `INSERT INTO akun (id_akun, id_tu, email, password, role)
       VALUES (1, 1, 'admin@questify.ac.id', $1, 'ADMIN')
       ON CONFLICT (id_akun) DO NOTHING`,
      [hashedAdminPass]
    );
    await client.query(
      `INSERT INTO tu (id_tu, id_akun, nip, nama_tu)
       VALUES (1, 1, '198501012010011001', 'Staf Tata Usaha IBD')
       ON CONFLICT (id_tu) DO NOTHING`
    );

    // 2. Seed Dosen Utama (id_dosen = 1 untuk acuan DEFAULT 1 pada tabel mahasiswa)
    await client.query(
      `INSERT INTO akun (id_akun, id_tu, email, password, role)
       VALUES (2, 1, 'dosen@questify.ac.id', $1, 'DOSEN')
       ON CONFLICT (id_akun) DO NOTHING`,
      [hashedDosenPass]
    );
    await client.query(
      `INSERT INTO dosen (id_dosen, id_akun, nidn, nama_dosen)
       VALUES (1, 2, '0512088901', 'Dosen Pengampu IBD, S.Kom., M.Kom.')
       ON CONFLICT (id_dosen) DO NOTHING`
    );

    // 3. Seed Contoh Mahasiswa (otomatis terhubung ke id_dosen = 1)
    await client.query(
      `INSERT INTO akun (id_akun, id_tu, email, password, role)
       VALUES (3, 1, 'mahasiswa@questify.ac.id', $1, 'MAHASISWA')
       ON CONFLICT (id_akun) DO NOTHING`,
      [hashedMhsPass]
    );
    await client.query(
      `INSERT INTO mahasiswa (id_mhs, id_akun, nim, nama_mhs, kelas)
       VALUES (1, 3, '20240140001', 'Bagas Satya Widhi', 'IBD-A')
       ON CONFLICT (id_mhs) DO NOTHING`
    );

    // Sinkronisasi ulang sequence SERIAL agar INSERT berikutnya tidak bentrok ID
    await client.query(`SELECT setval('akun_id_akun_seq', (SELECT MAX(id_akun) FROM akun))`);
    await client.query(`SELECT setval('tu_id_tu_seq', (SELECT MAX(id_tu) FROM tu))`);
    await client.query(`SELECT setval('dosen_id_dosen_seq', (SELECT MAX(id_dosen) FROM dosen))`);
    await client.query(`SELECT setval('mahasiswa_id_mhs_seq', (SELECT MAX(id_mhs) FROM mahasiswa))`);

    await client.query('COMMIT');
    console.log('Seeding awal berhasil (Admin, Dosen Utama, dan Mahasiswa contoh siap digunakan).');
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('Gagal melakukan seeding:', err);
  } finally {
    client.release();
    pool.end();
  }
}

seed();