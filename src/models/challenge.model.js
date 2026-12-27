module.exports = (sequelize, DataTypes) => {
  return sequelize.define(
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
};