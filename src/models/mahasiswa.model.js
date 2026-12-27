module.exports = (sequelize, DataTypes) => {
  const Mahasiswa = sequelize.define(
    'Mahasiswa',
    {
      nim: {
        type: DataTypes.STRING(11),
        primaryKey: true,
        validate: {
          is: /^[0-9]+$/,
        },
      },
      id_akun: {
        type: DataTypes.INTEGER,
        allowNull: false,
        unique: true,
      },
      nama_mhs: {
        type: DataTypes.STRING(100),
        allowNull: false,
        validate: {
          is: /^[A-Za-z]+( [A-Za-z]+)*$/,
        },
      },
      kelas: {
        type: DataTypes.CHAR(1),
        allowNull: false,
        validate: {
          is: /^[A-Z]$/,
        },
      },
    },
    {
      tableName: 'mahasiswa',
      freezeTableName: true,
      timestamps: true,
      createdAt: 'created_at',
      updatedAt: 'updated_at',
      underscored: true,
    }
  );

  Mahasiswa.associate = (models) => {
    Mahasiswa.belongsTo(models.Akun, {
      foreignKey: 'id_akun',
      targetKey: 'id_akun',
      as: 'akun',
    });
    Mahasiswa.hasMany(models.HasilChallenge, {
      foreignKey: 'nim',
      sourceKey: 'nim',
      as: 'hasilChallenge',
    });
    Mahasiswa.belongsToMany(models.Challenge, {
      through: models.HasilChallenge,
      foreignKey: 'nim',
      otherKey: 'id_challenge',
      as: 'challengeDikerjakan',
    });
  };

  return Mahasiswa;
};