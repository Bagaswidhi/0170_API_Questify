require('dotenv').config();
const { Sequelize } = require('sequelize');
const pg = require('pg');

const useSSL =
  process.env.DB_SSL === 'true' ||
  Boolean(process.env.DATABASE_URL && process.env.NODE_ENV === 'production');

const baseOptions = {
  dialect: 'postgres',
  dialectModule: pg,
  logging: process.env.NODE_ENV === 'development' ? console.log : false,
  pool: {
    max: 5,
    min: 0,
    acquire: 30000,
    idle: 10000,
  },
  dialectOptions: useSSL
    ? {
        ssl: {
          require: true,
          rejectUnauthorized: false,
        },
      }
    : {},
};

const sequelize = process.env.DATABASE_URL
  ? new Sequelize(process.env.DATABASE_URL, baseOptions)
  : new Sequelize(
      process.env.DB_NAME,
      process.env.DB_USER,
      process.env.DB_PASSWORD,
      {
        host: process.env.DB_HOST || 'localhost',
        port: Number(process.env.DB_PORT) || 5432,
        ...baseOptions,
      }
    );

module.exports = sequelize;