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
const calculateAttemptBasedGrade = ({ skorMentah, jumlahPercobaan }) => {
  const raw = Number(skorMentah);

  // Tentukan faktor pengali berdasarkan jumlah percobaan
  let attemptMultiplier = 0.60; // Percobaan ke-5 dan seterusnya (maksimal C = 60.00)
  if (jumlahPercobaan === 1) {
    attemptMultiplier = 1.00; // Maksimal A (100.00)
  } else if (jumlahPercobaan === 2) {
    attemptMultiplier = 0.79; // Maksimal AB (79.00)
  } else if (jumlahPercobaan === 3) {
    attemptMultiplier = 0.74; // Maksimal B (74.00)
  } else if (jumlahPercobaan === 4) {
    attemptMultiplier = 0.65; // Maksimal BC (65.00)
  }

  const skorAkhir = Number((raw * attemptMultiplier).toFixed(2));

  // Konversi skor_akhir ke Predikat & Weight berdasarkan tabel Score Convention
  let predikat = 'E';
  let bobot = 0;

  if (skorAkhir >= 80) {
    predikat = 'A';
    bobot = 4;
  } else if (skorAkhir >= 75) {
    predikat = 'AB';
    bobot = 3.5;
  } else if (skorAkhir >= 66) {
    predikat = 'B';
    bobot = 3;
  } else if (skorAkhir >= 61) {
    predikat = 'BC';
    bobot = 2.5;
  } else if (skorAkhir >= 50) {
    predikat = 'C';
    bobot = 2;
  } else if (skorAkhir >= 35) {
    predikat = 'D';
    bobot = 1;
  } else {
    predikat = 'E';
    bobot = 0;
  }

  return {
    skor_mentah: Number(raw.toFixed(2)),
    skor_akhir: skorAkhir,
    predikat,
    bobot,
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

// POST /api/challenges (REQ-23 Create Challenge oleh Dosen)
const createChallenge = async (req, res) => {
  try {
    const {
      id_modul,
      judul_challenge,
      daftar_soal,
      kunci_jawaban,
      batas_skor_a = 85.0,
      batas_skor_b = 70.0,
      batas_skor_c = 55.0,
    } = req.body;

    if (!id_modul || !judul_challenge || judul_challenge.trim().length < 5) {
      return res.status(400).json({
        status: 'error',
        message: 'ID modul dan judul challenge (minimal 5 karakter) wajib diisi.',
      });
    }

    if (!Array.isArray(daftar_soal) || daftar_soal.length === 0) {
      return res.status(400).json({
        status: 'error',
        message: 'daftar_soal harus berupa array soal yang tidak kosong.',
      });
    }

    if (!Array.isArray(kunci_jawaban) || kunci_jawaban.length !== daftar_soal.length) {
      return res.status(400).json({
        status: 'error',
        message: 'kunci_jawaban harus berupa array dengan jumlah item yang sama dengan daftar_soal.',
      });
    }

    const a = Number(batas_skor_a);
    const b = Number(batas_skor_b);
    const c = Number(batas_skor_c);

    if (!(a <= 100 && a > b && b > c && c > 0)) {
      return res.status(400).json({
        status: 'error',
        message: 'Ambang batas skor harus memenuhi aturan: 100 >= batas_skor_a > batas_skor_b > batas_skor_c > 0.',
      });
    }

    const dosenId = await getDosenIdByAkun(pool, req.user.id_akun);
    if (!dosenId) {
      return res.status(403).json({
        status: 'error',
        message: 'Profil dosen pembuat challenge tidak valid.',
      });
    }

    // Pastikan modul ada di database
    const modulCheck = await pool.query('SELECT id_modul FROM modul WHERE id_modul = $1', [id_modul]);
    if (modulCheck.rows.length === 0) {
      return res.status(404).json({
        status: 'error',
        message: 'Modul IBD yang dipilih tidak ditemukan.',
      });
    }

    const insertQuery = `
      INSERT INTO challenge (
        id_modul, id_dosen, id_mhs, judul_challenge,
        daftar_soal, kunci_jawaban, batas_skor_a, batas_skor_b, batas_skor_c
      )
      VALUES ($1, $2, NULL, $3, $4::jsonb, $5::jsonb, $6, $7, $8)
      RETURNING *
    `;

    const result = await pool.query(insertQuery, [
      id_modul,
      dosenId,
      judul_challenge.trim(),
      JSON.stringify(daftar_soal),
      JSON.stringify(kunci_jawaban),
      a,
      b,
      c,
    ]);

    return res.status(201).json({
      status: 'success',
      message: 'Challenge berhasil ditambahkan.',
      data: result.rows[0],
    });
  } catch (err) {
    console.error('createChallenge error:', err);
    return res.status(500).json({
      status: 'error',
      message: 'Gagal membuat challenge.',
    });
  }
};

// PUT /api/challenges/:id (REQ-24 Update Challenge oleh Dosen Pemilik)
const updateChallenge = async (req, res) => {
  const client = await pool.connect();
  try {
    const { id } = req.params;
    const {
      id_modul,
      judul_challenge,
      daftar_soal,
      kunci_jawaban,
      batas_skor_a,
      batas_skor_b,
      batas_skor_c,
    } = req.body;

    await client.query('BEGIN');

    const existingRes = await client.query(
      'SELECT * FROM challenge WHERE id_challenge = $1 AND id_mhs IS NULL',
      [id]
    );
    if (existingRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({
        status: 'error',
        message: 'Challenge tidak ditemukan.',
      });
    }

    const oldData = existingRes.rows[0];
    const dosenId = await getDosenIdByAkun(client, req.user.id_akun);

    if (oldData.id_dosen !== dosenId) {
      await client.query('ROLLBACK');
      return res.status(403).json({
        status: 'error',
        message: 'Anda hanya dapat mengubah challenge yang Anda buat sendiri.',
      });
    }

    const nextModul = id_modul ?? oldData.id_modul;
    const nextJudul = judul_challenge ? judul_challenge.trim() : oldData.judul_challenge;
    const nextSoal = daftar_soal ?? oldData.daftar_soal;
    const nextKunci = kunci_jawaban ?? oldData.kunci_jawaban;
    const nextA = Number(batas_skor_a ?? oldData.batas_skor_a);
    const nextB = Number(batas_skor_b ?? oldData.batas_skor_b);
    const nextC = Number(batas_skor_c ?? oldData.batas_skor_c);

    if (nextJudul.length < 5 || nextJudul.length > 150) {
      await client.query('ROLLBACK');
      return res.status(400).json({
        status: 'error',
        message: 'Judul challenge harus terdiri atas 5 hingga 150 karakter.',
      });
    }

    if (!(nextA <= 100 && nextA > nextB && nextB > nextC && nextC > 0)) {
      await client.query('ROLLBACK');
      return res.status(400).json({
        status: 'error',
        message: 'Ambang batas skor harus memenuhi: 100 >= batas_skor_a > batas_skor_b > batas_skor_c > 0.',
      });
    }

    // Perbarui master challenge
    const updateMasterRes = await client.query(
      `UPDATE challenge
       SET id_modul = $1, judul_challenge = $2, daftar_soal = $3::jsonb,
           kunci_jawaban = $4::jsonb, batas_skor_a = $5, batas_skor_b = $6, batas_skor_c = $7
       WHERE id_challenge = $8
       RETURNING *`,
      [
        nextModul,
        nextJudul,
        JSON.stringify(nextSoal),
        JSON.stringify(nextKunci),
        nextA,
        nextB,
        nextC,
        id,
      ]
    );

    // Sinkronkan metadata pada baris pengerjaan mahasiswa yang terkait
    await client.query(
      `UPDATE challenge
       SET id_modul = $1, judul_challenge = $2, daftar_soal = $3::jsonb,
           kunci_jawaban = $4::jsonb, batas_skor_a = $5, batas_skor_b = $6, batas_skor_c = $7
       WHERE id_modul = $8 AND id_dosen = $9 AND judul_challenge = $10 AND id_mhs IS NOT NULL`,
      [
        nextModul,
        nextJudul,
        JSON.stringify(nextSoal),
        JSON.stringify(nextKunci),
        nextA,
        nextB,
        nextC,
        oldData.id_modul,
        oldData.id_dosen,
        oldData.judul_challenge,
      ]
    );

    await client.query('COMMIT');

    return res.status(200).json({
      status: 'success',
      message: 'Challenge berhasil diperbarui.',
      data: updateMasterRes.rows[0],
    });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('updateChallenge error:', err);
    return res.status(500).json({
      status: 'error',
      message: 'Gagal memperbarui challenge.',
    });
  } finally {
    client.release();
  }
};

// DELETE /api/challenges/:id (REQ-25 Delete Challenge oleh Dosen Pemilik)
const deleteChallenge = async (req, res) => {
  const client = await pool.connect();
  try {
    const { id } = req.params;

    await client.query('BEGIN');

    const existingRes = await client.query(
      'SELECT * FROM challenge WHERE id_challenge = $1 AND id_mhs IS NULL',
      [id]
    );
    if (existingRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({
        status: 'error',
        message: 'Challenge tidak ditemukan.',
      });
    }

    const oldData = existingRes.rows[0];
    const dosenId = await getDosenIdByAkun(client, req.user.id_akun);

    if (oldData.id_dosen !== dosenId) {
      await client.query('ROLLBACK');
      return res.status(403).json({
        status: 'error',
        message: 'Anda hanya dapat menghapus challenge yang Anda buat sendiri.',
      });
    }

    // Hapus master beserta seluruh riwayat pengerjaan mahasiswa untuk challenge ini
    await client.query(
      `DELETE FROM challenge
       WHERE id_modul = $1 AND id_dosen = $2 AND judul_challenge = $3`,
      [oldData.id_modul, oldData.id_dosen, oldData.judul_challenge]
    );

    await client.query('COMMIT');

    return res.status(200).json({
      status: 'success',
      message: 'Challenge berhasil dihapus.',
    });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('deleteChallenge error:', err);
    return res.status(500).json({
      status: 'error',
      message: 'Gagal menghapus challenge.',
    });
  } finally {
    client.release();
  }
};

// POST /api/challenges/:id/submit (REQ-26 & REQ-27 Attempt-Based Range Grading)
const submitChallenge = async (req, res) => {
  const client = await pool.connect();
  try {
    const { id } = req.params;
    const { jawaban } = req.body; // Array [{ id_soal: 1, jawaban_user: "A" }, ...]

    if (!Array.isArray(jawaban) || jawaban.length === 0) {
      return res.status(400).json({
        status: 'error',
        message: 'Jawaban soal wajib dikirimkan.',
      });
    }

    await client.query('BEGIN');

    const mhsId = await getMahasiswaIdByAkun(client, req.user.id_akun);
    if (!mhsId) {
      await client.query('ROLLBACK');
      return res.status(403).json({
        status: 'error',
        message: 'Profil mahasiswa tidak valid.',
      });
    }

    // 1. Ambil master challenge
    const masterRes = await client.query(
      'SELECT * FROM challenge WHERE id_challenge = $1 AND id_mhs IS NULL',
      [id]
    );
    if (masterRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({
        status: 'error',
        message: 'Challenge tidak ditemukan.',
      });
    }

    const master = masterRes.rows[0];
    const daftarSoal = master.daftar_soal || [];
    const kunciJawaban = master.kunci_jawaban || [];

    if (jawaban.length < daftarSoal.length) {
      await client.query('ROLLBACK');
      return res.status(400).json({
        status: 'error',
        message: 'Jawaban belum lengkap. Pastikan seluruh soal telah dijawab.',
      });
    }

    // 2. Hitung skor mentah berdasarkan bobot soal
    const userAnswerMap = new Map(
      jawaban.map((item) => [String(item.id_soal), String(item.jawaban_user).trim().toUpperCase()])
    );
    const keyMap = new Map(
      kunciJawaban.map((item) => [String(item.id_soal), String(item.jawaban_benar).trim().toUpperCase()])
    );

    let totalBobot = 0;
    let earnedBobot = 0;

    for (const soal of daftarSoal) {
      const soalId = String(soal.id_soal);
      const bobot = Number(soal.bobot) > 0 ? Number(soal.bobot) : 1;
      totalBobot += bobot;

      const userAns = userAnswerMap.get(soalId);
      const correctAns = keyMap.get(soalId);

      if (userAns && correctAns && userAns === correctAns) {
        earnedBobot += bobot;
      }
    }

    const skorMentah = totalBobot > 0 ? (earnedBobot / totalBobot) * 100 : 0;

    // 3. Cek apakah mahasiswa sudah pernah mengerjakan challenge ini sebelumnya
    const existingAttemptRes = await client.query(
      `SELECT id_challenge, jumlah_percobaan
       FROM challenge
       WHERE id_modul = $1 AND id_dosen = $2 AND judul_challenge = $3 AND id_mhs = $4
       FOR UPDATE`,
      [master.id_modul, master.id_dosen, master.judul_challenge, mhsId]
    );

    const prevAttempts =
      existingAttemptRes.rows.length > 0 ? existingAttemptRes.rows[0].jumlah_percobaan : 0;
    const nextAttempt = prevAttempts + 1;

    // 4. Jalankan Attempt-Based Range Grading
    const grading = calculateAttemptBasedGrade({
      skorMentah,
      jumlahPercobaan: nextAttempt,
      batasA: master.batas_skor_a,
      batasB: master.batas_skor_b,
      batasC: master.batas_skor_c,
    });

    let savedRecord;
    if (existingAttemptRes.rows.length > 0) {
      const updateRes = await client.query(
        `UPDATE challenge
         SET skor_mentah = $1,
             skor_akhir = $2,
             jumlah_percobaan = $3,
             predikat = $4,
             submitted_at = CURRENT_TIMESTAMP
         WHERE id_challenge = $5
         RETURNING id_challenge, id_modul, id_mhs, judul_challenge,
                   skor_mentah, skor_akhir, jumlah_percobaan, predikat, submitted_at`,
        [
          grading.skor_mentah,
          grading.skor_akhir,
          nextAttempt,
          grading.predikat,
          existingAttemptRes.rows[0].id_challenge,
        ]
      );
      savedRecord = updateRes.rows[0];
    } else {
      const insertRes = await client.query(
        `INSERT INTO challenge (
           id_modul, id_dosen, id_mhs, judul_challenge,
           daftar_soal, kunci_jawaban, batas_skor_a, batas_skor_b, batas_skor_c,
           skor_mentah, skor_akhir, jumlah_percobaan, predikat, submitted_at
         )
         VALUES ($1, $2, $3, $4, $5::jsonb, $6::jsonb, $7, $8, $9, $10, $11, $12, $13, CURRENT_TIMESTAMP)
         RETURNING id_challenge, id_modul, id_mhs, judul_challenge,
                   skor_mentah, skor_akhir, jumlah_percobaan, predikat, submitted_at`,
        [
          master.id_modul,
          master.id_dosen,
          mhsId,
          master.judul_challenge,
          JSON.stringify(master.daftar_soal),
          JSON.stringify(master.kunci_jawaban),
          master.batas_skor_a,
          master.batas_skor_b,
          master.batas_skor_c,
          grading.skor_mentah,
          grading.skor_akhir,
          nextAttempt,
          grading.predikat,
        ]
      );
      savedRecord = insertRes.rows[0];
    }

    await client.query('COMMIT');

    return res.status(200).json({
      status: 'success',
      message: 'Challenge selesai dinilai.',
      data: {
        ...savedRecord,
        is_first_attempt_a: grading.is_first_attempt_a,
      },
    });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('submitChallenge error:', err);
    return res.status(500).json({
      status: 'error',
      message: 'Gagal memproses pengiriman jawaban challenge.',
    });
  } finally {
    client.release();
  }
};

module.exports = {
  getAllChallenges,
  getChallengeById,
  createChallenge,
  updateChallenge,
  deleteChallenge,
  submitChallenge,
};