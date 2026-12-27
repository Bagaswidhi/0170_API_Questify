module.exports = (sequelize, DataTypes) => {
  return sequelize.define(
    'HasilChallenge',
    {
      id_hasil: {
        type: DataTypes.INTEGER,
        primaryKey: true,
        autoIncrement: true,
      },
      id_challenge: {
        type: DataTypes.INTEGER,
        allowNull: false,
      },
      nim: {
        type: DataTypes.STRING(11),
        allowNull: false,
      },
      skor_mentah: {
        type: DataTypes.DECIMAL(5, 2),
        allowNull: false,
        defaultValue: 0.0,
        validate: {
          min: 0,
          max: 100,
        },
      },
      skor_akhir: {
        type: DataTypes.DECIMAL(5, 2),
        allowNull: false,
        defaultValue: 0.0, // otomatis ditimpa trigger BEFORE INSERT/UPDATE di PostgreSQL
      },
      jumlah_percobaan: {
        type: DataTypes.SMALLINT,
        allowNull: false,
        defaultValue: 1,
        validate: {
          min: 1,
        },
      },
      predikat: {
        type: DataTypes.STRING(2),
        allowNull: false,
        defaultValue: 'E', // placeholder agar lolos validasi Sequelize sebelum trigger DB menghitung ulang
      },
      submitted_at: {
        type: DataTypes.DATE,
        allowNull: false,
        defaultValue: DataTypes.NOW,
      },
    },
    {
      tableName: 'hasil_challenge',
      freezeTableName: true,
      timestamps: true,
      createdAt: 'created_at',
      updatedAt: 'updated_at',
      underscored: true,
    }
  );
};