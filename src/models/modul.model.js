module.exports = (sequelize, DataTypes) => {
  const Modul = sequelize.define(
    'Modul',
    {
      id_modul: {
        type: DataTypes.INTEGER,
        primaryKey: true,
        autoIncrement: true,
      },
      nidn: {
        type: DataTypes.STRING(10),
        allowNull: false,
      },
      judul_modul: {
        type: DataTypes.STRING(100),
        allowNull: false,
        validate: {
          notEmpty: true,
        },
      },
      deskripsi: {
        type: DataTypes.TEXT,
        allowNull: false,
        validate: {
          notEmpty: true,
        },
      },
      nama_file: {
        type: DataTypes.STRING(100),
        allowNull: false,
        validate: {
          is: /^.+\.pdf$/i,
        },
      },
      file_path: {
        type: DataTypes.STRING(150),
        allowNull: false,
        unique: true,
        validate: {
          is: /^.+\.pdf$/i,
        },
      },
    },
    {
      tableName: 'modul',
      freezeTableName: true,
      timestamps: true,
      createdAt: 'created_at',
      updatedAt: 'updated_at',
      underscored: true,
    }
  );

  Modul.associate = (models) => {
    Modul.belongsTo(models.Dosen, {
      foreignKey: 'nidn',
      targetKey: 'nidn',
      as: 'dosen',
    });
    Modul.hasMany(models.Challenge, {
      foreignKey: 'id_modul',
      sourceKey: 'id_modul',
      as: 'daftarChallenge',
    });
  };

  return Modul;
};