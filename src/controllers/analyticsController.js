const pool = require('../config/db');

// GET /api/analytics/progress?id_mhs=...&id_modul=... (REQ-29 s.d. REQ-33 Khusus Dosen)
const getClassProgressAnalytics = async (req, res) => {
  try {
    const { id_mhs = '', id_modul = '' } = req.query;

    const dosenRes = await pool.query('SELECT id_dosen FROM dosen WHERE id_akun = $1', [
      req.user.id_akun,
    ]);
    const dosenId = dosenRes.rows[0]?.id_dosen;

    if (!dosenId) {
      return res.status(403).json({
        status: 'error',
        message: 'Profil dosen tidak valid.',
      });
    }

    const conditions = ['c.id_mhs IS NOT NULL', 'mhs.id_dosen = $1'];
    const values = [dosenId];

    if (id_mhs && !Number.isNaN(Number(id_mhs))) {
      values.push(Number(id_mhs));
      conditions.push(`c.id_mhs = $${values.length}`);
    }

    if (id_modul && !Number.isNaN(Number(id_modul))) {
      values.push(Number(id_modul));
      conditions.push(`c.id_modul = $${values.length}`);
    }

    const whereClause = `WHERE ${conditions.join(' AND ')}`;

    // 1. Rincian riwayat pengerjaan per mahasiswa & challenge (REQ-32)
    const detailQuery = `
      SELECT
        c.id_challenge,
        c.id_modul,
        mod.judul_modul,
        c.judul_challenge,
        mhs.id_mhs,
        mhs.nim,
        mhs.nama_mhs,
        mhs.kelas,
        c.skor_mentah,
        c.skor_akhir,
        c.jumlah_percobaan,
        c.predikat,
        (c.predikat = 'A' AND c.jumlah_percobaan = 1) AS is_first_attempt_a,
        c.submitted_at
      FROM challenge c
      JOIN mahasiswa mhs ON mhs.id_mhs = c.id_mhs
      JOIN modul mod ON mod.id_modul = c.id_modul
      ${whereClause}
      ORDER BY c.submitted_at DESC NULLS LAST, mhs.nama_mhs ASC
    `;

    // 2. Agregasi per Challenge untuk komponen Chart Jetpack Compose (REQ-30)
    const chartQuery = `
      SELECT
        c.judul_challenge,
        mod.judul_modul,
        COUNT(c.id_mhs)::int AS total_peserta,
        ROUND(AVG(c.skor_akhir), 2) AS rata_rata_skor,
        ROUND(AVG(c.jumlah_percobaan), 2) AS rata_rata_percobaan,
        COUNT(*) FILTER (WHERE c.predikat = 'A' AND c.jumlah_percobaan = 1)::int AS total_predikat_a_pertama
      FROM challenge c
      JOIN mahasiswa mhs ON mhs.id_mhs = c.id_mhs
      JOIN modul mod ON mod.id_modul = c.id_modul
      ${whereClause}
      GROUP BY c.judul_challenge, mod.judul_modul
      ORDER BY MIN(c.id_challenge) ASC
    `;

    const [detailRes, chartRes] = await Promise.all([
      pool.query(detailQuery, values),
      pool.query(chartQuery, values),
    ]);

    const rows = detailRes.rows;
    const totalRecords = rows.length;

    const gradeDistribution = { A: 0, B: 0, C: 0, D: 0, E: 0 };
    let sumScore = 0;
    let sumAttempts = 0;

    for (const r of rows) {
      sumScore += Number(r.skor_akhir || 0);
      sumAttempts += Number(r.jumlah_percobaan || 0);
      if (r.predikat && Object.prototype.hasOwnProperty.call(gradeDistribution, r.predikat)) {
        gradeDistribution[r.predikat] += 1;
      }
    }

    return res.status(200).json({
      status: 'success',
      data: {
        summary: {
          total_pengerjaan: totalRecords,
          rata_rata_skor_kelas: totalRecords > 0 ? Number((sumScore / totalRecords).toFixed(2)) : 0,
          rata_rata_percobaan: totalRecords > 0 ? Number((sumAttempts / totalRecords).toFixed(2)) : 0,
          distribusi_predikat: gradeDistribution,
        },
        chart_series: chartRes.rows,
        riwayat_detail: rows,
      },
    });
  } catch (err) {
    console.error('getClassProgressAnalytics error:', err);
    return res.status(500).json({
      status: 'error',
      message: 'Gagal memuat data analitik perkembangan mahasiswa.',
    });
  }
};

// GET /api/analytics/my-progress (Riwayat Nilai & Progress Pribadi Mahasiswa)
const getMyProgress = async (req, res) => {
  try {
    const mhsRes = await pool.query('SELECT id_mhs, nim, nama_mhs, kelas FROM mahasiswa WHERE id_akun = $1', [
      req.user.id_akun,
    ]);
    const mahasiswa = mhsRes.rows[0];

    if (!mahasiswa) {
      return res.status(403).json({
        status: 'error',
        message: 'Profil mahasiswa tidak valid.',
      });
    }

    const historyRes = await pool.query(
      `SELECT
         c.id_challenge,
         c.id_modul,
         mod.judul_modul,
         c.judul_challenge,
         c.skor_mentah,
         c.skor_akhir,
         c.jumlah_percobaan,
         c.predikat,
         (c.predikat = 'A' AND c.jumlah_percobaan = 1) AS is_first_attempt_a,
         c.submitted_at
       FROM challenge c
       JOIN modul mod ON mod.id_modul = c.id_modul
       WHERE c.id_mhs = $1
       ORDER BY c.submitted_at DESC NULLS LAST`,
      [mahasiswa.id_mhs]
    );

    const items = historyRes.rows;
    const totalCompleted = items.length;
    const avgScore =
      totalCompleted > 0
        ? Number(
            (items.reduce((acc, cur) => acc + Number(cur.skor_akhir || 0), 0) / totalCompleted).toFixed(2)
          )
        : 0;

    return res.status(200).json({
      status: 'success',
      data: {
        mahasiswa,
        summary: {
          total_challenge_selesai: totalCompleted,
          rata_rata_skor: avgScore,
          total_predikat_a_pertama: items.filter((i) => i.is_first_attempt_a).length,
        },
        riwayat: items,
      },
    });
  } catch (err) {
    console.error('getMyProgress error:', err);
    return res.status(500).json({
      status: 'error',
      message: 'Gagal mengambil riwayat nilai mahasiswa.',
    });
  }
};

module.exports = {
  getClassProgressAnalytics,
  getMyProgress,
};