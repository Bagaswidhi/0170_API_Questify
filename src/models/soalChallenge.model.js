module.exports = (sequelize, DataTypes) => {
  const SoalChallenge = sequelize.define(
    'SoalChallenge',
    {
      id_soal: {
        type: DataTypes.INTEGER,
        primaryKey: true,
        autoIncrement: true,
      },
      id_challenge: {
        type: DataTypes.INTEGER,
        allowNull: false,
      },
      nomor_soal: {
        type: DataTypes.SMALLINT,
        allowNull: false,
        validate: {
          min: 1,
        },
      },
      pertanyaan: {
        type: DataTypes.TEXT,
        allowNull: false,
        validate: {
          notEmpty: true,
        },
      },
      opsi_a: {
        type: DataTypes.STRING(255),
        allowNull: false,
        validate: { notEmpty: true },
      },
      opsi_b: {
        type: DataTypes.STRING(255),
        allowNull: false,
        validate: { notEmpty: true },
      },
      opsi_c: {
        type: DataTypes.STRING(255),
        allowNull: false,
        validate: { notEmpty: true },
      },
      opsi_d: {
        type: DataTypes.STRING(255),
        allowNull: false,
        validate: { notEmpty: true },
      },
      kunci_jawaban: {
        type: DataTypes.CHAR(1),
        allowNull: false,
        validate: {
          isIn: [['A', 'B', 'C', 'D']],
        },
      },
    },
    {
      tableName: 'soal_challenge',
      freezeTableName: true,
      timestamps: true,
      createdAt: 'created_at',
      updatedAt: 'updated_at',
      underscored: true,
      scopes: {
        mahasiswa: {
          attributes: { exclude: ['kunci_jawaban', 'created_at', 'updated_at'] },
        },
      },
    }
  );

  SoalChallenge.associate = (models) => {
    SoalChallenge.belongsTo(models.Challenge, {
      foreignKey: 'id_challenge',
      targetKey: 'id_challenge',
      as: 'challenge',
    });
  };

  return SoalChallenge;
};