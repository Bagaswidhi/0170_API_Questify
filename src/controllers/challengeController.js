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
