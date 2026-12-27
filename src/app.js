const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const path = require('path');
require('dotenv').config();

const connectDatabase = require('./config/db');
const authRoutes = require('./routes/authRoutes');
const userRoutes = require('./routes/userRoutes');
const modulRoutes = require('./routes/modulRoutes');
const challengeRoutes = require('./routes/challengeRoutes');
const analyticsRoutes = require('./routes/analyticsRoutes');

const app = express();

// Global Middlewares
app.use(helmet());
app.use(cors());
app.use(morgan('dev'));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Static folder untuk berkas modul PDF (lokal)
app.use('/uploads', express.static(path.join(__dirname, '../uploads')));

// Health Check Endpoint
app.get('/', (req, res) => {
  res.status(200).json({
    status: 'success',
    message: 'Questify REST API v1.0 is running',
  });
});

// Routes
app.use('/api/auth', authRoutes);
app.use('/api/users', userRoutes);
app.use('/api/moduls', modulRoutes);
app.use('/api/challenges', challengeRoutes);
app.use('/api/analytics', analyticsRoutes);

// 404 Handler
app.use((req, res) => {
  res.status(404).json({
    status: 'error',
    message: 'Endpoint tidak ditemukan.',
  });
});

// Global Error Handler
app.use((err, req, res, next) => {
  if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
    return res.status(400).json({
      status: 'error',
      message: 'Format JSON pada request body tidak valid.',
    });
  }

  console.error('Unhandled error:', err);
  const status = err.status || err.statusCode || 500;
  return res.status(status).json({
    status: 'error',
    message: status < 500 ? err.message : 'Terjadi kesalahan internal pada server.',
  });
});

const PORT = process.env.PORT || 3000;

async function startServer() {
  try {
    await connectDatabase();
    app.listen(PORT, () => {
      console.log(`Server Questify berjalan pada http://localhost:${PORT}`);
    });
  } catch (err) {
    process.exit(1);
  }
}

if (require.main === module) {
  startServer();
}

module.exports = app;