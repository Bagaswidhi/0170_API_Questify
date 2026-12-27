const db = require('../models');

async function connectDatabase() {
  try {
    await db.sequelize.authenticate();
    console.log('Database PostgreSQL (Sequelize) berhasil terhubung.');
  } catch (err) {
    console.error('Gagal menghubungkan database:', err.message);
    throw err;
  }
}

module.exports = connectDatabase;