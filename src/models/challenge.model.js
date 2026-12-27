module.exports = (sequelize, DataTypes) => {
  const Challenge = sequelize.define(
    'Challenge',
    {
      id_challenge: {
        type: DataTypes.INTEGER,
        primaryKey: true,
        autoIncrement: true,
      },
      id_modul: {
        type: DataTypes.INTEGER,
        allowNull: false,
      },
      nidn: {
        type: DataTypes.STRING(10),
        allowNull: false,
      },
      judul_challenge: {
        type: DataTypes.STRING(100),
        allowNull: false,
        validate: {
          is: /^[A-Za-z0-9]+( [A-Za-z0-9]+)*$/,
        },
      },
    },
    {
      tableName: 'challenge',
      freezeTableName: true,
      timestamps: true,
      createdAt: 'created_at',
      updatedAt: 'updated_at',
      underscored: true,
    }
  );

  Challenge.associate = (models) => {
    Challenge.belongsTo(models.Modul, {
      foreignKey: 'id_modul',
      targetKey: 'id_modul',
      as: 'modul',
    });
    Challenge.belongsTo(models.Dosen, {
      foreignKey: 'nidn',
      targetKey: 'nidn',
      as: 'dosen',
    });
    Challenge.hasMany(models.SoalChallenge, {
      foreignKey: 'id_challenge',
      sourceKey: 'id_challenge',
      as: 'daftarSoal',
    });
    Challenge.hasMany(models.HasilChallenge, {
      foreignKey: 'id_challenge',
      sourceKey: 'id_challenge',
      as: 'hasilChallenge',
    });
    Challenge.belongsToMany(models.Mahasiswa, {
      through: models.HasilChallenge,
      foreignKey: 'id_challenge',
      otherKey: 'nim',
      as: 'peserta',
    });
  };

  return Challenge;
};