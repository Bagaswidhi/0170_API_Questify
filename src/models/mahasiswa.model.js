module.exports = (sequelize, DataTypes) => {
  return sequelize.define(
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
};