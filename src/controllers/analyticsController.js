const { Op } = require('sequelize');
const {
  sequelize,
  HasilChallenge,
  Challenge,
  Modul,
  Dosen,
  Mahasiswa,
} = require('../models');
const { mapPgError } = require('../utils/pgErrorHelper');

const PG_INT_MAX = 2147483647;
const VALID_PREDIKAT = ['A', 'AB', 'B', 'BC', 'C', 'D', 'E'];
const KELAS_REGEX = /^[A-Z]$/;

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

const parsePositiveInt = (raw) => {
  const num = Number(raw);
  return Number.isInteger(num) && num > 0 && num <= PG_INT_MAX ? num : null;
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

const buildDistribusiPredikat = (rows) => {
  const distribusi = { A: 0, AB: 0, B: 0, BC: 0, C: 0, D: 0, E: 0 };
  for (const row of rows) {
    if (distribusi[row.predikat] !== undefined) {
      distribusi[row.predikat] += 1;
    }
  }
  return distribusi;
};

const formatProgresRow = (row) => ({
  id_hasil: row.id_hasil,
  id_challenge: row.id_challenge,
  judul_challenge: row.challenge?.judul_challenge || null,
  id_modul: row.challenge?.id_modul || null,
  judul_modul: row.challenge?.modul?.judul_modul || null,
  nidn: row.challenge?.nidn || null,
  nama_dosen: row.challenge?.dosen?.nama_dosen || null,
  nim: row.nim,
  nama_mhs: row.mahasiswa?.nama_mhs || null,
  kelas: row.mahasiswa?.kelas || null,
  skor_mentah: Number(row.skor_mentah),
  skor_akhir: Number(row.skor_akhir),
  jumlah_percobaan: Number(row.jumlah_percobaan),
  predikat: row.predikat,
  label_predikat: LABEL_PREDIKAT[row.predikat] || null,
  bobot_nilai: BOBOT_PREDIKAT[row.predikat] !== undefined ? BOBOT_PREDIKAT[row.predikat] : 0,
  submitted_at: row.submitted_at,
  updated_at: row.updated_at,
});

const formatRingkasanChallengeRow = (row) => ({
  id_challenge: row.id_challenge,
  judul_challenge: row.judul_challenge,
  id_modul: row.id_modul,
  judul_modul: row.modul?.judul_modul || null,
  jumlah_peserta: Number(row.get('jumlah_peserta') || 0),
  rata_rata_skor_akhir: Number(row.get('rata_rata_skor_akhir') || 0),
  skor_tertinggi: Number(row.get('skor_tertinggi') || 0),
  skor_terendah: Number(row.get('skor_terendah') || 0),
  rata_rata_percobaan: Number(row.get('rata_rata_percobaan') || 0),
});

// GET /api/analytics/progress?id_challenge=...&id_modul=...&kelas=...&predikat=...&search=...
const getClassProgressAnalytics = async (req, res) => {
  try {
    const dosenNidn = await getUserNomorInduk(req.user.id_akun, 'DOSEN');
    if (!dosenNidn) {
      return res.status(403).json({
        status: 'error',
        message: 'Data dosen tidak ditemukan.',
      });
    }

    const progresWhere = {};
    const challengeWhere = { nidn: dosenNidn };
    const summaryWhere = { nidn: dosenNidn };
    const mhsWhere = {};

    if (req.query.id_challenge !== undefined && String(req.query.id_challenge).trim() !== '') {
      const idChallenge = parsePositiveInt(req.query.id_challenge);
      if (!idChallenge) {
        return res.status(400).json({
          status: 'error',
          message: 'Filter id_challenge tidak valid.',
        });
      }
      progresWhere.id_challenge = idChallenge;
      summaryWhere.id_challenge = idChallenge;
    }

    if (req.query.id_modul !== undefined && String(req.query.id_modul).trim() !== '') {
      const idModul = parsePositiveInt(req.query.id_modul);
      if (!idModul) {
        return res.status(400).json({
          status: 'error',
          message: 'Filter id_modul tidak valid.',
        });
      }
      challengeWhere.id_modul = idModul;
      summaryWhere.id_modul = idModul;
    }

    if (req.query.kelas !== undefined && String(req.query.kelas).trim() !== '') {
      const kelas = String(req.query.kelas).trim().toUpperCase();
      if (!KELAS_REGEX.test(kelas)) {
        return res.status(400).json({
          status: 'error',
          message: 'Filter kelas harus berupa 1 huruf abjad (A-Z).',
        });
      }
      mhsWhere.kelas = kelas;
    }

    if (req.query.predikat !== undefined && String(req.query.predikat).trim() !== '') {
      const predikat = String(req.query.predikat).trim().toUpperCase();
      if (!VALID_PREDIKAT.includes(predikat)) {
        return res.status(400).json({
          status: 'error',
          message: 'Filter predikat tidak valid. Gunakan A, AB, B, BC, C, D, atau E.',
        });
      }
      progresWhere.predikat = predikat;
    }

    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
    if (search) {
      const pattern = `%${search}%`;
      progresWhere[Op.or] = [
        { nim: { [Op.iLike]: pattern } },
        { '$mahasiswa.nama_mhs$': { [Op.iLike]: pattern } },
        { '$challenge.judul_challenge$': { [Op.iLike]: pattern } },
        { '$challenge.modul.judul_modul$': { [Op.iLike]: pattern } },
      ];
    }

    const [progresRows, summaryRows] = await Promise.all([
      HasilChallenge.findAll({
        where: progresWhere,
        include: [
          {
            model: Mahasiswa,
            as: 'mahasiswa',
            attributes: ['nim', 'nama_mhs', 'kelas'],
            where: Object.keys(mhsWhere).length > 0 ? mhsWhere : undefined,
            required: true,
          },
          {
            model: Challenge,
            as: 'challenge',
            attributes: ['id_challenge', 'judul_challenge', 'id_modul', 'nidn'],
            where: challengeWhere,
            required: true,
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
            ],
          },
        ],
        order: [['submitted_at', 'DESC']],
        subQuery: false,
      }),
      Challenge.findAll({
        where: summaryWhere,
        attributes: [
          'id_challenge',
          'judul_challenge',
          'id_modul',
          [
            sequelize.cast(
              sequelize.fn('COUNT', sequelize.col('hasilChallenge.id_hasil')),
              'INTEGER'
            ),
            'jumlah_peserta',
          ],
          [
            sequelize.fn(
              'COALESCE',
              sequelize.fn('ROUND', sequelize.fn('AVG', sequelize.col('hasilChallenge.skor_akhir')), 2),
              0
            ),
            'rata_rata_skor_akhir',
          ],
          [
            sequelize.fn(
              'COALESCE',
              sequelize.fn('MAX', sequelize.col('hasilChallenge.skor_akhir')),
              0
            ),
            'skor_tertinggi',
          ],
          [
            sequelize.fn(
              'COALESCE',
              sequelize.fn('MIN', sequelize.col('hasilChallenge.skor_akhir')),
              0
            ),
            'skor_terendah',
          ],
          [
            sequelize.fn(
              'COALESCE',
              sequelize.fn('ROUND', sequelize.fn('AVG', sequelize.col('hasilChallenge.jumlah_percobaan')), 2),
              0
            ),
            'rata_rata_percobaan',
          ],
        ],
        include: [
          {
            model: Modul,
            as: 'modul',
            attributes: ['judul_modul'],
            required: true,
          },
          {
            model: HasilChallenge,
            as: 'hasilChallenge',
            attributes: [],
            required: false,
          },
        ],
        group: ['Challenge.id_challenge', 'modul.id_modul'],
        order: [['id_challenge', 'DESC']],
        subQuery: false,
      }),
    ]);

    const detailProgres = progresRows.map(formatProgresRow);
    const totalPengumpulan = detailProgres.length;
    const totalMahasiswaUnik = new Set(detailProgres.map((r) => r.nim)).size;
    const rataRataSkorAkhir = totalPengumpulan > 0
      ? Number(
          (detailProgres.reduce((acc, r) => acc + r.skor_akhir, 0) / totalPengumpulan).toFixed(2)
        )
      : 0;
    const rataRataBobot = totalPengumpulan > 0
      ? Number(
          (detailProgres.reduce((acc, r) => acc + r.bobot_nilai, 0) / totalPengumpulan).toFixed(2)
        )
      : 0;

    return res.status(200).json({
      status: 'success',
      data: {
        ringkasan_keseluruhan: {
          total_pengumpulan: totalPengumpulan,
          total_mahasiswa_unik: totalMahasiswaUnik,
          rata_rata_skor_akhir: rataRataSkorAkhir,
          rata_rata_bobot: rataRataBobot,
          distribusi_predikat: buildDistribusiPredikat(detailProgres),
        },
        ringkasan_per_challenge: summaryRows.map(formatRingkasanChallengeRow),
        detail_progres: detailProgres,
      },
    });
  } catch (err) {
    console.error('getClassProgressAnalytics error:', err);
    const mapped = mapPgError(err, 'Gagal memuat dashboard progres mahasiswa.');
    return res.status(mapped.status).json({
      status: 'error',
      message: mapped.message,
    });
  }
};

// GET /api/analytics/my-progress?id_challenge=...&id_modul=...&search=...
const getMyProgress = async (req, res) => {
  try {
    const mhsNim = await getUserNomorInduk(req.user.id_akun, 'MAHASISWA');
    if (!mhsNim) {
      return res.status(403).json({
        status: 'error',
        message: 'Data mahasiswa tidak ditemukan.',
      });
    }

    const progresWhere = { nim: mhsNim };
    const challengeWhere = {};

    if (req.query.id_challenge !== undefined && String(req.query.id_challenge).trim() !== '') {
      const idChallenge = parsePositiveInt(req.query.id_challenge);
      if (!idChallenge) {
        return res.status(400).json({
          status: 'error',
          message: 'Filter id_challenge tidak valid.',
        });
      }
      progresWhere.id_challenge = idChallenge;
    }

    if (req.query.id_modul !== undefined && String(req.query.id_modul).trim() !== '') {
      const idModul = parsePositiveInt(req.query.id_modul);
      if (!idModul) {
        return res.status(400).json({
          status: 'error',
          message: 'Filter id_modul tidak valid.',
        });
      }
      challengeWhere.id_modul = idModul;
    }

    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
    if (search) {
      const pattern = `%${search}%`;
      progresWhere[Op.or] = [
        { '$challenge.judul_challenge$': { [Op.iLike]: pattern } },
        { '$challenge.modul.judul_modul$': { [Op.iLike]: pattern } },
      ];
    }

    const [riwayatRows, totalChallengeTersedia] = await Promise.all([
      HasilChallenge.findAll({
        where: progresWhere,
        include: [
          {
            model: Mahasiswa,
            as: 'mahasiswa',
            attributes: ['nim', 'nama_mhs', 'kelas'],
            required: true,
          },
          {
            model: Challenge,
            as: 'challenge',
            attributes: ['id_challenge', 'judul_challenge', 'id_modul', 'nidn'],
            where: Object.keys(challengeWhere).length > 0 ? challengeWhere : undefined,
            required: true,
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
            ],
          },
        ],
        order: [['submitted_at', 'DESC']],
        subQuery: false,
      }),
      Challenge.count(),
    ]);

    const riwayat = riwayatRows.map(formatProgresRow);
    const totalDikerjakan = riwayat.length;
    const rataRataSkorAkhir = totalDikerjakan > 0
      ? Number((riwayat.reduce((acc, r) => acc + r.skor_akhir, 0) / totalDikerjakan).toFixed(2))
      : 0;
    const rataRataBobot = totalDikerjakan > 0
      ? Number((riwayat.reduce((acc, r) => acc + r.bobot_nilai, 0) / totalDikerjakan).toFixed(2))
      : 0;
    const skorTertinggi = totalDikerjakan > 0
      ? Math.max(...riwayat.map((r) => r.skor_akhir))
      : 0;

    return res.status(200).json({
      status: 'success',
      data: {
        ringkasan: {
          total_challenge_tersedia: totalChallengeTersedia,
          total_challenge_dikerjakan: totalDikerjakan,
          rata_rata_skor_akhir: rataRataSkorAkhir,
          rata_rata_bobot: rataRataBobot,
          skor_tertinggi: skorTertinggi,
          distribusi_predikat: buildDistribusiPredikat(riwayat),
        },
        riwayat,
      },
    });
  } catch (err) {
    console.error('getMyProgress error:', err);
    const mapped = mapPgError(err, 'Gagal memuat riwayat progres pribadi.');
    return res.status(mapped.status).json({
      status: 'error',
      message: mapped.message,
    });
  }
};

module.exports = {
  getClassProgressAnalytics,
  getMyProgress,
};