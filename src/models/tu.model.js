module.exports = (sequelize, DataTypes) => {
  return sequelize.define(
    'Tu',
    {
      nip: {
        type: DataTypes.STRING(18),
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
      nama_tu: {
        type: DataTypes.STRING(100),
        allowNull: false,
        validate: {
          is: /^[A-Za-z]+( [A-Za-z]+)*$/,
        },
      },
    },
    {
      tableName: 'tu',
      freezeTableName: true,
      timestamps: true,
      createdAt: 'created_at',
      updatedAt: 'updated_at',
      underscored: true,
    }
  );
};