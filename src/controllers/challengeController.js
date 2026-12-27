const { Op } = require('sequelize');
const {
  sequelize,
  Challenge,
  Modul,
  Dosen,
  Mahasiswa,
  SoalChallenge,
  HasilChallenge,
} = require('../models');
const { mapPgError } = require('../utils/pgErrorHelper');

const PG_INT_MAX = 2147483647;
const PG_SMALLINT_MAX = 32767;
const VALID_KUNCI = ['A', 'B', 'C', 'D'];
const JUDUL_CHALLENGE_REGEX = /^[A-Za-z0-9]+( [A-Za-z0-9]+)*$/;

const LABEL_PREDIKAT = {
  A: 'Excellent',
  AB: 'Very good',
  B: 'Good',
  BC: 'Fair',
  C: 'Satisfactory',
  D: 'Passing',
  E: 'Poor',
};

const BOBOT_PREDIKAT = {
  A: 4.0,
  AB: 3.5,
  B: 3.0,
  BC: 2.5,
  C: 2.0,
  D: 1.0,
  E: 0.0,
};

const parsePositiveInt = (raw, max = PG_INT_MAX) => {
  const num = Number(raw);
  return Number.isInteger(num) && num > 0 && num <= max ? num : null;
};

const getUserNomorInduk = async (idAkun, expectedRole) => {
  if (expectedRole === 'DOSEN') {
    const dosen = await Dosen.findOne({
      where: { id_akun: idAkun },
      attributes: ['nidn'],
    });
    return dosen?.nidn || null;
  }
  if (expectedRole === 'MAHASISWA') {
    const mhs = await Mahasiswa.findOne({
      where: { id_akun: idAkun },
      attributes: ['nim'],
    });
    return mhs?.nim || null;
  }
  return null;
};

const buildChallengeMetaOptions = (extra = {}) => ({
  attributes: {
    include: [
      [
        sequelize.cast(
          sequelize.fn('COUNT', sequelize.col('daftarSoal.id_soal')),
          'INTEGER'
        ),
        'jumlah_soal',
      ],
    ],
  },
  include: [
    {
      model: Modul,
      as: 'modul',
      attributes: ['judul_modul'],
      required: true,
    },
    {
      model: Dosen,
      as: 'dosen',
      attributes: ['nama_dosen'],
      required: true,
    },
    {
      model: SoalChallenge,
      as: 'daftarSoal',
      attributes: [],
      required: false,
    },
  ],
  group: ['Challenge.id_challenge', 'modul.id_modul', 'dosen.nidn'],
  subQuery: false,
  ...extra,
});

const formatChallengeMeta = (challenge) => ({
  id_challenge: challenge.id_challenge,
  id_modul: challenge.id_modul,
  judul_modul: challenge.modul?.judul_modul || null,
  nidn: challenge.nidn,
  nama_dosen: challenge.dosen?.nama_dosen || null,
  judul_challenge: challenge.judul_challenge,
  jumlah_soal: Number(challenge.get('jumlah_soal') || 0),
  created_at: challenge.created_at,
  updated_at: challenge.updated_at,
});

const formatHasilRow = (row) => {
  if (!row) return null;
  return {
    id_hasil: row.id_hasil,
    skor_mentah: Number(row.skor_mentah),
    skor_akhir: Number(row.skor_akhir),
    jumlah_percobaan: Number(row.jumlah_percobaan),
    predikat: row.predikat,
    label_predikat: LABEL_PREDIKAT[row.predikat] || null,
    bobot_nilai: BOBOT_PREDIKAT[row.predikat] !== undefined ? BOBOT_PREDIKAT[row.predikat] : 0,
    submitted_at: row.submitted_at,
    updated_at: row.updated_at,
  };
};

const validateJudulChallenge = (raw) => {
  if (typeof raw !== 'string' || raw.trim() === '') {
    return { error: 'Judul challenge wajib diisi.' };
  }
  const clean = raw.trim();
  if (clean.length > 100) {
    return { error: 'Judul challenge maksimal 100 karakter.' };
  }
  if (!JUDUL_CHALLENGE_REGEX.test(clean)) {
    return {
      error: 'Judul challenge hanya boleh berisi huruf, angka, dan spasi tunggal (tanpa simbol).',
    };
  }
  return { value: clean };
};

const validateSoalList = (rawSoal) => {
  if (!Array.isArray(rawSoal) || rawSoal.length === 0) {
    return { error: 'Daftar soal wajib berupa array dan minimal berisi 1 soal.' };
  }

  const usedNomor = new Set();
  const cleanedList = [];

  for (let i = 0; i < rawSoal.length; i++) {
    const item = rawSoal[i];
    const label = `Soal ke-${i + 1}`;

    if (!item || typeof item !== 'object') {
      return { error: `${label} tidak valid.` };
    }

    let nomorSoal = i + 1;
    if (item.nomor_soal !== undefined && item.nomor_soal !== null && item.nomor_soal !== '') {
      const parsedNomor = parsePositiveInt(item.nomor_soal, PG_SMALLINT_MAX);
      if (!parsedNomor) {
        return { error: `${label}: nomor_soal harus berupa angka bulat 1-${PG_SMALLINT_MAX}.` };
      }
      nomorSoal = parsedNomor;
    }

    if (usedNomor.has(nomorSoal)) {
      return { error: `Nomor soal ${nomorSoal} terduplikasi di dalam daftar soal.` };
    }
    usedNomor.add(nomorSoal);

    const pertanyaan = typeof item.pertanyaan === 'string' ? item.pertanyaan.trim() : '';
    if (!pertanyaan) {
      return { error: `${label}: pertanyaan wajib diisi.` };
    }

    const opsiKeys = ['opsi_a', 'opsi_b', 'opsi_c', 'opsi_d'];
    const opsiClean = {};
    const opsiLowerSet = new Set();

    for (const key of opsiKeys) {
      const val = typeof item[key] === 'string' ? item[key].trim() : '';
      if (!val) {
        return { error: `${label}: ${key} wajib diisi.` };
      }
      if (val.length > 255) {
        return { error: `${label}: ${key} maksimal 255 karakter.` };
      }
      const lower = val.toLowerCase();
      if (opsiLowerSet.has(lower)) {
        return { error: `${label}: setiap pilihan jawaban (opsi A-D) harus berbeda.` };
      }
      opsiLowerSet.add(lower);
      opsiClean[key] = val;
    }

    const kunci = typeof item.kunci_jawaban === 'string'
      ? item.kunci_jawaban.trim().toUpperCase()
      : '';
    if (!VALID_KUNCI.includes(kunci)) {
      return { error: `${label}: kunci_jawaban wajib salah satu dari A, B, C, atau D.` };
    }

    cleanedList.push({
      nomor_soal: nomorSoal,
      pertanyaan,
      ...opsiClean,
      kunci_jawaban: kunci,
    });
  }

  return { value: cleanedList };
};

// GET /api/challenges?search=...&id_modul=...&nidn=...
const getAllChallenges = async (req, res) => {
  try {
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
    const nidn = typeof req.query.nidn === 'string' ? req.query.nidn.trim() : '';
    const rawIdModul = req.query.id_modul;

    const where = {};

    if (rawIdModul !== undefined && String(rawIdModul).trim() !== '') {
      const idModul = parsePositiveInt(rawIdModul);
      if (!idModul) {
        return res.status(400).json({
          status: 'error',
          message: 'Filter id_modul tidak valid.',
        });
      }
      where.id_modul = idModul;
    }

    if (nidn) {
      where.nidn = nidn;
    }

    if (search) {
      const pattern = `%${search}%`;
      where[Op.or] = [
        { judul_challenge: { [Op.iLike]: pattern } },
        { '$modul.judul_modul$': { [Op.iLike]: pattern } },
        { '$dosen.nama_dosen$': { [Op.iLike]: pattern } },
      ];
    }

    const challenges = await Challenge.findAll(
      buildChallengeMetaOptions({
        where,
        order: [['id_challenge', 'DESC']],
      })
    );

    let data = challenges.map(formatChallengeMeta);

    // Untuk mahasiswa, sisipkan status & hasil pengerjaan pribadinya jika sudah pernah submit
    if (req.user.role === 'MAHASISWA' && data.length > 0) {
      const mhsNim = await getUserNomorInduk(req.user.id_akun, 'MAHASISWA');
      if (mhsNim) {
        const hasilRows = await HasilChallenge.findAll({
          where: {
            nim: mhsNim,
            id_challenge: { [Op.in]: data.map((item) => item.id_challenge) },
          },
        });
        const hasilMap = new Map(hasilRows.map((r) => [r.id_challenge, formatHasilRow(r)]));
        data = data.map((item) => ({
          ...item,
          hasil_saya: hasilMap.get(item.id_challenge) || null,
        }));
      }
    }

    return res.status(200).json({
      status: 'success',
      data,
    });
  } catch (err) {
    console.error('getAllChallenges error:', err);
    const mapped = mapPgError(err, 'Gagal memuat daftar challenge.');
    return res.status(mapped.status).json({
      status: 'error',
      message: mapped.message,
    });
  }
};

// GET /api/challenges/:id
const getChallengeById = async (req, res) => {
  const challengeId = parsePositiveInt(req.params.id);
  if (!challengeId) {
    return res.status(400).json({
      status: 'error',
      message: 'ID challenge tidak valid.',
    });
  }

  try {
    const challenge = await Challenge.findByPk(challengeId, buildChallengeMetaOptions());

    if (!challenge) {
      return res.status(404).json({
        status: 'error',
        message: 'Challenge tidak ditemukan.',
      });
    }

    let soalRows;
    let hasilSaya = null;

    if (req.user.role === 'DOSEN') {
      soalRows = await SoalChallenge.findAll({
        where: { id_challenge: challengeId },
        order: [['nomor_soal', 'ASC']],
        raw: true,
      });
    } else {
      // Gunakan scope 'mahasiswa' agar kunci_jawaban tidak ikut terkirim
      soalRows = await SoalChallenge.scope('mahasiswa').findAll({
        where: { id_challenge: challengeId },
        order: [['nomor_soal', 'ASC']],
        raw: true,
      });

      const mhsNim = await getUserNomorInduk(req.user.id_akun, 'MAHASISWA');
      if (mhsNim) {
        const hasil = await HasilChallenge.findOne({
          where: { id_challenge: challengeId, nim: mhsNim },
        });
        hasilSaya = formatHasilRow(hasil);
      }
    }

    return res.status(200).json({
      status: 'success',
      data: {
        ...formatChallengeMeta(challenge),
        ...(req.user.role === 'MAHASISWA' ? { hasil_saya: hasilSaya } : {}),
        soal: soalRows,
      },
    });
  } catch (err) {
    console.error('getChallengeById error:', err);
    const mapped = mapPgError(err, 'Gagal memuat detail challenge.');
    return res.status(mapped.status).json({
      status: 'error',
      message: mapped.message,
    });
  }
};

// POST /api/challenges
const createChallenge = async (req, res) => {
  const body = req.body || {};
  const idModul = parsePositiveInt(body.id_modul);
  if (!idModul) {
    return res.status(400).json({
      status: 'error',
      message: 'id_modul wajib diisi dengan angka bulat positif yang valid.',
    });
  }

  const judulRes = validateJudulChallenge(body.judul_challenge);
  if (judulRes.error) {
    return res.status(400).json({ status: 'error', message: judulRes.error });
  }

  const soalRes = validateSoalList(body.soal);
  if (soalRes.error) {
    return res.status(400).json({ status: 'error', message: soalRes.error });
  }

  try {
    const modulCheck = await Modul.findByPk(idModul, {
      attributes: ['id_modul'],
    });
    if (!modulCheck) {
      return res.status(404).json({
        status: 'error',
        message: 'Modul yang dipilih tidak ditemukan.',
      });
    }

    const dosenNidn = await getUserNomorInduk(req.user.id_akun, 'DOSEN');
    if (!dosenNidn) {
      return res.status(403).json({
        status: 'error',
        message: 'Data dosen pembuat challenge tidak ditemukan.',
      });
    }

    const newChallengeId = await sequelize.transaction(async (t) => {
      const challengeBaru = await Challenge.create(
        {
          id_modul: idModul,
          nidn: dosenNidn,
          judul_challenge: judulRes.value,
        },
        { transaction: t }
      );

      await SoalChallenge.bulkCreate(
        soalRes.value.map((s) => ({
          id_challenge: challengeBaru.id_challenge,
          nomor_soal: s.nomor_soal,
          pertanyaan: s.pertanyaan,
          opsi_a: s.opsi_a,
          opsi_b: s.opsi_b,
          opsi_c: s.opsi_c,
          opsi_d: s.opsi_d,
          kunci_jawaban: s.kunci_jawaban,
        })),
        { transaction: t, validate: true }
      );

      return challengeBaru.id_challenge;
    });

    const [createdMeta, createdSoal] = await Promise.all([
      Challenge.findByPk(newChallengeId, buildChallengeMetaOptions()),
      SoalChallenge.findAll({
        where: { id_challenge: newChallengeId },
        order: [['nomor_soal', 'ASC']],
        raw: true,
      }),
    ]);

    return res.status(201).json({
      status: 'success',
      message: 'Challenge beserta daftar soal berhasil dibuat.',
      data: {
        ...formatChallengeMeta(createdMeta),
        soal: createdSoal,
      },
    });
  } catch (err) {
    console.error('createChallenge error:', err);
    const mapped = mapPgError(err, 'Gagal menambahkan challenge.');
    return res.status(mapped.status).json({
      status: 'error',
      message: mapped.message,
    });
  }
};

// PUT /api/challenges/:id
const updateChallenge = async (req, res) => {
  const challengeId = parsePositiveInt(req.params.id);
  if (!challengeId) {
    return res.status(400).json({
      status: 'error',
      message: 'ID challenge tidak valid.',
    });
  }

  const body = req.body || {};
  const hasIdModul = body.id_modul !== undefined && body.id_modul !== null;
  const hasJudul = body.judul_challenge !== undefined && body.judul_challenge !== null;
  const hasSoal = body.soal !== undefined;

  if (!hasIdModul && !hasJudul && !hasSoal) {
    return res.status(400).json({
      status: 'error',
      message: 'Minimal satu field (id_modul, judul_challenge, atau soal) harus dikirim.',
    });
  }

  let idModulBaru = null;
  if (hasIdModul) {
    idModulBaru = parsePositiveInt(body.id_modul);
    if (!idModulBaru) {
      return res.status(400).json({
        status: 'error',
        message: 'id_modul tidak valid.',
      });
    }
  }

  let judulBaru = null;
  if (hasJudul) {
    const judulRes = validateJudulChallenge(body.judul_challenge);
    if (judulRes.error) {
      return res.status(400).json({ status: 'error', message: judulRes.error });
    }
    judulBaru = judulRes.value;
  }

  let soalBaru = null;
  if (hasSoal) {
    const soalRes = validateSoalList(body.soal);
    if (soalRes.error) {
      return res.status(400).json({ status: 'error', message: soalRes.error });
    }
    soalBaru = soalRes.value;
  }

  try {
    const existing = await Challenge.findByPk(challengeId, {
      attributes: ['id_challenge', 'nidn'],
    });
    if (!existing) {
      return res.status(404).json({
        status: 'error',
        message: 'Challenge tidak ditemukan.',
      });
    }

    const dosenNidn = await getUserNomorInduk(req.user.id_akun, 'DOSEN');
    if (!dosenNidn || dosenNidn !== existing.nidn) {
      return res.status(403).json({
        status: 'error',
        message: 'Anda hanya dapat mengubah challenge milik Anda sendiri.',
      });
    }

    if (idModulBaru !== null) {
      const modulCheck = await Modul.findByPk(idModulBaru, {
        attributes: ['id_modul'],
      });
      if (!modulCheck) {
        return res.status(404).json({
          status: 'error',
          message: 'Modul tujuan tidak ditemukan.',
        });
      }
    }

    await sequelize.transaction(async (t) => {
      const updatePayload = {};
      if (idModulBaru !== null) updatePayload.id_modul = idModulBaru;
      if (judulBaru !== null) updatePayload.judul_challenge = judulBaru;

      if (Object.keys(updatePayload).length > 0) {
        await Challenge.update(updatePayload, {
          where: { id_challenge: challengeId },
          transaction: t,
        });
      }

      if (soalBaru !== null) {
        await SoalChallenge.destroy({
          where: { id_challenge: challengeId },
          transaction: t,
        });

        await SoalChallenge.bulkCreate(
          soalBaru.map((s) => ({
            id_challenge: challengeId,
            nomor_soal: s.nomor_soal,
            pertanyaan: s.pertanyaan,
            opsi_a: s.opsi_a,
            opsi_b: s.opsi_b,
            opsi_c: s.opsi_c,
            opsi_d: s.opsi_d,
            kunci_jawaban: s.kunci_jawaban,
          })),
          { transaction: t, validate: true }
        );
      }
    });

    const [updatedMeta, updatedSoal] = await Promise.all([
      Challenge.findByPk(challengeId, buildChallengeMetaOptions()),
      SoalChallenge.findAll({
        where: { id_challenge: challengeId },
        order: [['nomor_soal', 'ASC']],
        raw: true,
      }),
    ]);

    return res.status(200).json({
      status: 'success',
      message: 'Challenge berhasil diperbarui.',
      data: {
        ...formatChallengeMeta(updatedMeta),
        soal: updatedSoal,
      },
    });
  } catch (err) {
    console.error('updateChallenge error:', err);
    const mapped = mapPgError(err, 'Gagal memperbarui challenge.');
    return res.status(mapped.status).json({
      status: 'error',
      message: mapped.message,
    });
  }
};

// DELETE /api/challenges/:id
const deleteChallenge = async (req, res) => {
  const challengeId = parsePositiveInt(req.params.id);
  if (!challengeId) {
    return res.status(400).json({
      status: 'error',
      message: 'ID challenge tidak valid.',
    });
  }

  try {
    const existing = await Challenge.findByPk(challengeId, {
      attributes: ['id_challenge', 'nidn'],
    });
    if (!existing) {
      return res.status(404).json({
        status: 'error',
        message: 'Challenge tidak ditemukan.',
      });
    }

    const dosenNidn = await getUserNomorInduk(req.user.id_akun, 'DOSEN');
    if (!dosenNidn || dosenNidn !== existing.nidn) {
      return res.status(403).json({
        status: 'error',
        message: 'Anda hanya dapat menghapus challenge milik Anda sendiri.',
      });
    }

    await Challenge.destroy({
      where: { id_challenge: challengeId },
    });

    return res.status(200).json({
      status: 'success',
      message: 'Challenge berhasil dihapus.',
    });
  } catch (err) {
    console.error('deleteChallenge error:', err);
    const mapped = mapPgError(err, 'Gagal menghapus challenge.');
    return res.status(mapped.status).json({
      status: 'error',
      message: mapped.message,
    });
  }
};

// POST /api/challenges/:id/submit
const submitChallenge = async (req, res) => {
  const challengeId = parsePositiveInt(req.params.id);
  if (!challengeId) {
    return res.status(400).json({
      status: 'error',
      message: 'ID challenge tidak valid.',
    });
  }

  const body = req.body || {};
  const daftarJawaban = body.jawaban;

  if (!Array.isArray(daftarJawaban) || daftarJawaban.length === 0) {
    return res.status(400).json({
      status: 'error',
      message: 'Format body wajib berisi array "jawaban" yang tidak kosong.',
    });
  }

  try {
    const mhsNim = await getUserNomorInduk(req.user.id_akun, 'MAHASISWA');
    if (!mhsNim) {
      return res.status(403).json({
        status: 'error',
        message: 'Data mahasiswa tidak ditemukan.',
      });
    }

    const challenge = await Challenge.findByPk(challengeId, {
      attributes: ['id_challenge', 'judul_challenge'],
    });
    if (!challenge) {
      return res.status(404).json({
        status: 'error',
        message: 'Challenge tidak ditemukan.',
      });
    }

    const soalRows = await SoalChallenge.findAll({
      where: { id_challenge: challengeId },
      attributes: ['id_soal', 'kunci_jawaban'],
      order: [['nomor_soal', 'ASC']],
    });

    if (soalRows.length === 0) {
      return res.status(400).json({
        status: 'error',
        message: 'Challenge ini belum memiliki soal.',
      });
    }

    const kunciMap = new Map(soalRows.map((r) => [r.id_soal, r.kunci_jawaban]));
    const answeredIds = new Set();
    let jumlahBenar = 0;

    for (let i = 0; i < daftarJawaban.length; i++) {
      const item = daftarJawaban[i];
      if (!item || typeof item !== 'object') {
        return res.status(400).json({
          status: 'error',
          message: `Item jawaban ke-${i + 1} tidak valid.`,
        });
      }

      const idSoal = parsePositiveInt(item.id_soal);
      if (!idSoal || !kunciMap.has(idSoal)) {
        return res.status(400).json({
          status: 'error',
          message: `Item jawaban ke-${i + 1}: id_soal tidak ditemukan pada challenge ini.`,
        });
      }

      if (answeredIds.has(idSoal)) {
        return res.status(400).json({
          status: 'error',
          message: `Jawaban untuk id_soal ${idSoal} dikirim lebih dari satu kali.`,
        });
      }
      answeredIds.add(idSoal);

      const pilihan = typeof item.jawaban === 'string'
        ? item.jawaban.trim().toUpperCase()
        : '';
      if (!VALID_KUNCI.includes(pilihan)) {
        return res.status(400).json({
          status: 'error',
          message: `Item jawaban ke-${i + 1}: pilihan jawaban wajib A, B, C, atau D.`,
        });
      }

      if (pilihan === kunciMap.get(idSoal)) {
        jumlahBenar += 1;
      }
    }

    const totalSoal = soalRows.length;
    const skorMentah = Number(((jumlahBenar / totalSoal) * 100).toFixed(2));

    const hasilRecord = await sequelize.transaction(async (t) => {
      const existingHasil = await HasilChallenge.findOne({
        where: { id_challenge: challengeId, nim: mhsNim },
        lock: t.LOCK.UPDATE,
        transaction: t,
      });

      let saved;
      if (existingHasil) {
        saved = await existingHasil.update(
          {
            skor_mentah: skorMentah,
            jumlah_percobaan: Number(existingHasil.jumlah_percobaan) + 1,
            submitted_at: sequelize.literal('CURRENT_TIMESTAMP'),
          },
          { transaction: t }
        );
      } else {
        saved = await HasilChallenge.create(
          {
            id_challenge: challengeId,
            nim: mhsNim,
            skor_mentah: skorMentah,
            jumlah_percobaan: 1,
            submitted_at: sequelize.literal('CURRENT_TIMESTAMP'),
          },
          { transaction: t }
        );
      }

      // Muat ulang agar skor_akhir, predikat, dan submitted_at hasil trigger DB terbaca
      await saved.reload({ transaction: t });
      return saved;
    });

    return res.status(200).json({
      status: 'success',
      message: 'Jawaban challenge berhasil dikirim dan dinilai.',
      data: {
        id_challenge: challengeId,
        judul_challenge: challenge.judul_challenge,
        nim: mhsNim,
        total_soal: totalSoal,
        jumlah_benar: jumlahBenar,
        ...formatHasilRow(hasilRecord),
      },
    });
  } catch (err) {
    console.error('submitChallenge error:', err);
    const mapped = mapPgError(err, 'Gagal mengirim jawaban challenge.');
    return res.status(mapped.status).json({
      status: 'error',
      message: mapped.message,
    });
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