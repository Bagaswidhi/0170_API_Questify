module.exports = (sequelize, DataTypes) => {
  const Tu = sequelize.define(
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

  Tu.associate = (models) => {
    Tu.belongsTo(models.Akun, {
      foreignKey: 'id_akun',
      targetKey: 'id_akun',
      as: 'akun',
    });
    Tu.hasMany(models.Akun, {
      foreignKey: 'nip_tu',
      sourceKey: 'nip',
      as: 'akunDikelola',
    });
  };

  return Tu;
};