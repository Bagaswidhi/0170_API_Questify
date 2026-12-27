module.exports = (sequelize, DataTypes) => {
  return sequelize.define(
    'Akun',
    {
      id_akun: {
        type: DataTypes.INTEGER,
        primaryKey: true,
        autoIncrement: true,
      },
      nip_tu: {
        type: DataTypes.STRING(18),
        allowNull: false,
      },
      email: {
        type: DataTypes.STRING(100),
        allowNull: false,
        validate: {
          isEmail: true,
        },
      },
      password: {
        type: DataTypes.STRING(60),
        allowNull: false,
      },
      role: {
        type: DataTypes.STRING(9),
        allowNull: false,
        validate: {
          isIn: [['MAHASISWA', 'DOSEN', 'ADMIN']],
        },
      },
    },
    {
      tableName: 'akun',
      freezeTableName: true,
      timestamps: true,
      createdAt: 'created_at',
      updatedAt: 'updated_at',
      underscored: true,
      defaultScope: {
        attributes: { exclude: ['password'] },
      },
      scopes: {
        withPassword: {
          attributes: {},
        },
      },
    }
  );
};