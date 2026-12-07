const pool = require('../config/db');

// Helper: Ambil id_dosen dari id_akun JWT
const getDosenIdByAkun = async (client, id_akun) => {
  const res = await client.query('SELECT id_dosen FROM dosen WHERE id_akun = $1', [id_akun]);
  return res.rows[0]?.id_dosen || null;
};

// Helper: Ambil id_mhs dari id_akun JWT
const getMahasiswaIdByAkun = async (client, id_akun) => {
  const res = await client.query('SELECT id_mhs FROM mahasiswa WHERE id_akun = $1', [id_akun]);
  return res.rows[0]?.id_mhs || null;
};

// Helper: Mesin Kalkulasi Attempt-Based Range Grading (REQ-27)
const calculateAttemptBasedGrade = ({
  skorMentah,
  jumlahPercobaan,
  batasA,
  batasB,
  batasC,
}) => {
  const raw = Number(skorMentah);
  const aThreshold = Number(batasA);
  const bThreshold = Number(batasB);
  const cThreshold = Number(batasC);

  // Penalti 5% per pengulangan setelah percobaan ke-1 (maksimal potongan 30%)
  const penaltyMultiplier =
    jumlahPercobaan === 1 ? 1.0 : Math.max(0.7, 1 - (jumlahPercobaan - 1) * 0.05);

  const skorAkhir = Number((raw * penaltyMultiplier).toFixed(2));
  let predikat = 'E';

  // Predikat A hanya bisa diraih jika skor memenuhi batas_skor_a pada percobaan pertama
  if (jumlahPercobaan === 1 && raw >= aThreshold) {
    predikat = 'A';
  } else if (skorAkhir >= bThreshold) {
    predikat = 'B';
  } else if (skorAkhir >= cThreshold) {
    predikat = 'C';
  } else if (skorAkhir >= Number((cThreshold * 0.6).toFixed(2))) {
    predikat = 'D';
  } else {
    predikat = 'E';
  }

  return {
    skor_mentah: Number(raw.toFixed(2)),
    skor_akhir: skorAkhir,
    predikat,
    is_first_attempt_a: predikat === 'A' && jumlahPercobaan === 1,
  };
};

// GET /api/challenges?id_modul=...&search=... (REQ-21 Read & REQ-22 Search)
const getAllChallenges = async (req, res) => {
  try {
    const { id_modul = '', search = '' } = req.query;
    const isMahasiswa = req.user.role === 'MAHASISWA';
    const mhsId = isMahasiswa ? await getMahasiswaIdByAkun(pool, req.user.id_akun) : null;

    const conditions = ['c.id_mhs IS NULL']; // Hanya ambil master challenge
    const values = [];

    if (id_modul && !Number.isNaN(Number(id_modul))) {
      values.push(Number(id_modul));
      conditions.push(`c.id_modul = $${values.length}`);
    }

    if (search.trim() !== '') {
      values.push(`%${search.trim()}%`);
      conditions.push(`c.judul_challenge ILIKE $${values.length}`);
    }

    let mhsJoin = '';
    let mhsSelect = '';
    if (isMahasiswa && mhsId) {
      values.push(mhsId);
      const mhsIdx = values.length;
      mhsJoin = `
        LEFT JOIN challenge attempt
          ON attempt.id_modul = c.id_modul
          AND attempt.id_dosen = c.id_dosen
          AND attempt.judul_challenge = c.judul_challenge
          AND attempt.id_mhs = $${mhsIdx}
      `;
      mhsSelect = `,
        COALESCE(attempt.skor_mentah, 0.00) AS skor_mentah_mhs,
        COALESCE(attempt.skor_akhir, 0.00) AS skor_akhir_mhs,
        COALESCE(attempt.jumlah_percobaan, 0) AS jumlah_percobaan_mhs,
        attempt.predikat AS predikat_mhs,
        attempt.submitted_at AS submitted_at_mhs
      `;
    }

    const query = `
      SELECT
        c.id_challenge,
        c.id_modul,
        m.judul_modul,
        c.id_dosen,
        d.nama_dosen,
        c.judul_challenge,
        c.daftar_soal,
        ${isMahasiswa ? '' : 'c.kunci_jawaban,'}
        c.batas_skor_a,
        c.batas_skor_b,
        c.batas_skor_c,
        c.created_at,
        c.updated_at
        ${mhsSelect}
      FROM challenge c
      JOIN modul m ON m.id_modul = c.id_modul
      JOIN dosen d ON d.id_dosen = c.id_dosen
      ${mhsJoin}
      WHERE ${conditions.join(' AND ')}
      ORDER BY c.id_challenge ASC
    `;

    const result = await pool.query(query, values);

    return res.status(200).json({
      status: 'success',
      total: result.rows.length,
      data: result.rows,
    });
  } catch (err) {
    console.error('getAllChallenges error:', err);
    return res.status(500).json({
      status: 'error',
      message: 'Gagal mengambil daftar challenge.',
    });
  }
};

// GET /api/challenges/:id
const getChallengeById = async (req, res) => {
  try {
    const { id } = req.params;
    const isMahasiswa = req.user.role === 'MAHASISWA';
    const mhsId = isMahasiswa ? await getMahasiswaIdByAkun(pool, req.user.id_akun) : null;

    const query = `
      SELECT
        c.id_challenge,
        c.id_modul,
        m.judul_modul,
        c.id_dosen,
        d.nama_dosen,
        c.judul_challenge,
        c.daftar_soal,
        ${isMahasiswa ? '' : 'c.kunci_jawaban,'}
        c.batas_skor_a,
        c.batas_skor_b,
        c.batas_skor_c,
        c.created_at,
        c.updated_at
      FROM challenge c
      JOIN modul m ON m.id_modul = c.id_modul
      JOIN dosen d ON d.id_dosen = c.id_dosen
      WHERE c.id_challenge = $1 AND c.id_mhs IS NULL
    `;

    const result = await pool.query(query, [id]);
    if (result.rows.length === 0) {
      return res.status(404).json({
        status: 'error',
        message: 'Challenge tidak ditemukan.',
      });
    }

    const challengeData = result.rows[0];

    // Sertakan progres terakhir mahasiswa jika role adalah MAHASISWA
    if (isMahasiswa && mhsId) {
      const attemptRes = await pool.query(
        `SELECT skor_mentah, skor_akhir, jumlah_percobaan, predikat, submitted_at
         FROM challenge
         WHERE id_modul = $1 AND id_dosen = $2 AND judul_challenge = $3 AND id_mhs = $4`,
        [challengeData.id_modul, challengeData.id_dosen, challengeData.judul_challenge, mhsId]
      );
      challengeData.riwayat_mahasiswa = attemptRes.rows[0] || {
        skor_mentah: 0,
        skor_akhir: 0,
        jumlah_percobaan: 0,
        predikat: null,
        submitted_at: null,
      };
    }

    return res.status(200).json({
      status: 'success',
      data: challengeData,
    });
  } catch (err) {
    console.error('getChallengeById error:', err);
    return res.status(500).json({
      status: 'error',
      message: 'Gagal mengambil detail challenge.',
    });
  }
};
