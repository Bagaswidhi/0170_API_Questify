const mapPgError = (err, fallbackMessage = 'Terjadi kesalahan pada server.') => {
  if (!err) {
    return { status: 500, message: fallbackMessage };
  }

  // Error bawaan validasi Sequelize (sebelum query dikirim ke PostgreSQL)
  if (err.name === 'SequelizeValidationError') {
    const details = Array.isArray(err.errors)
      ? err.errors.map((e) => e.message).join(', ')
      : '';
    return {
      status: 400,
      message: details ? `Data tidak valid: ${details}` : 'Data tidak memenuhi aturan validasi.',
    };
  }

  if (err.name === 'SequelizeUniqueConstraintError') {
    return {
      status: 409,
      message: 'Data duplikat: email, nomor induk, file path, atau nomor soal sudah terdaftar.',
    };
  }

  if (err.name === 'SequelizeForeignKeyConstraintError') {
    return {
      status: 409,
      message: 'Operasi ditolak karena data masih terhubung dengan data lain atau referensi tidak ditemukan.',
    };
  }

  // Sequelize menyimpan error asli driver pg di err.original / err.parent
  const pgErr = err.original || err.parent || err;

  if (!pgErr || !pgErr.code) {
    return { status: 500, message: fallbackMessage };
  }

  switch (pgErr.code) {
    case '23505': // unique_violation
      return {
        status: 409,
        message: 'Data duplikat: email, nomor induk, file path, atau nomor soal sudah terdaftar.',
      };
    case '23503': // foreign_key_violation
      return {
        status: 409,
        message: 'Operasi ditolak karena data masih terhubung dengan data lain atau referensi tidak ditemukan.',
      };
    case '23514': // check_violation
      return {
        status: 400,
        message: `Data tidak memenuhi aturan validasi (${pgErr.constraint || 'CHECK'}).`,
      };
    case '22001': // string_data_right_truncation
      return {
        status: 400,
        message: 'Panjang karakter melebihi batas maksimal kolom.',
      };
    case '22P02': // invalid_text_representation
      return {
        status: 400,
        message: 'Format nilai parameter tidak valid.',
      };
    case '23502': // not_null_violation
      return {
        status: 400,
        message: `Kolom wajib tidak boleh kosong (${pgErr.column || 'field wajib'}).`,
      };
    case 'P0001': { // RAISE EXCEPTION dari Stored Procedure
      const msg = pgErr.message || err.message || fallbackMessage;
      const status = msg.toLowerCase().includes('tidak ditemukan') ? 404 : 400;
      return { status, message: msg };
    }
    default:
      return { status: 500, message: fallbackMessage };
  }
};

module.exports = { mapPgError };