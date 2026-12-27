module.exports = (sequelize, DataTypes) => {
  const Dosen = sequelize.define(
    'Dosen',
    {
      nidn: {
        type: DataTypes.STRING(10),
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
      nama_dosen: {
        type: DataTypes.STRING(100),
        allowNull: false,
        validate: {
          is: /^[A-Za-z]+( [A-Za-z]+)*$/,
        },
      },
    },
    {
      tableName: 'dosen',
      freezeTableName: true,
      timestamps: true,
      createdAt: 'created_at',
      updatedAt: 'updated_at',
      underscored: true,
    }
  );

  Dosen.associate = (models) => {
    Dosen.belongsTo(models.Akun, {
      foreignKey: 'id_akun',
      targetKey: 'id_akun',
      as: 'akun',
    });
    Dosen.hasMany(models.Modul, {
      foreignKey: 'nidn',
      sourceKey: 'nidn',
      as: 'daftarModul',
    });
    Dosen.hasMany(models.Challenge, {
      foreignKey: 'nidn',
      sourceKey: 'nidn',
      as: 'daftarChallenge',
    });
  };

  return Dosen;
};