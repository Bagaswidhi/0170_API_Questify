const path = require('path');
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
require('dotenv').config();

const connectDatabase = require('./config/db');
const openapiSpec = require('./docs/openapi');
const authRoutes = require('./routes/authRoutes');
const userRoutes = require('./routes/userRoutes');
const modulRoutes = require('./routes/modulRoutes');
const challengeRoutes = require('./routes/challengeRoutes');
const analyticsRoutes = require('./routes/analyticsRoutes');

const app = express();
const PUBLIC_DIR = path.join(__dirname, '../public');

// Global Middlewares
app.use(helmet());
app.use(cors());
app.use(morgan('dev'));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Static Web UI Testbench
app.use(express.static(PUBLIC_DIR));

// Web UI Landing Page
app.get('/', (req, res) => {
  res.sendFile(path.join(PUBLIC_DIR, 'index.html'));
});

// Health Check Endpoint
app.get('/api/health', (req, res) => {
  res.status(200).json({
    status: 'success',
    message: 'Questify REST API v1.0 is running',
  });
});

// Dokumentasi API (Swagger UI + OpenAPI JSON)
app.get('/api-docs.json', (req, res) => {
  res.status(200).json(openapiSpec);
});

const buildSwaggerHtml = () => `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Questify REST API Docs</title>
  <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/swagger-ui-dist@5/swagger-ui.css" />
</head>
<body>
  <div id="swagger-ui"></div>
  <script src="https://cdn.jsdelivr.net/npm/swagger-ui-dist@5/swagger-ui-bundle.js"></script>
  <script src="https://cdn.jsdelivr.net/npm/swagger-ui-dist@5/swagger-ui-standalone-preset.js"></script>
  <script>
    window.onload = () => {
      window.ui = SwaggerUIBundle({
        url: '/api-docs.json',
        dom_id: '#swagger-ui',
        presets: [SwaggerUIBundle.presets.apis, SwaggerUIStandalonePreset],
        layout: 'StandaloneLayout',
        persistAuthorization: true,
      });
    };
  </script>
</body>
</html>`;

if (process.env.VERCEL) {
  app.get(['/api-docs', '/api-docs/'], (req, res) => {
    res.removeHeader('Content-Security-Policy');
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    return res.status(200).send(buildSwaggerHtml());
  });
} else {
  const swaggerUi = require('swagger-ui-express');
  app.use(
    '/api-docs',
    (req, res, next) => {
      res.removeHeader('Content-Security-Policy');
      next();
    },
    swaggerUi.serve,
    swaggerUi.setup(openapiSpec, {
      customSiteTitle: 'Questify REST API Docs',
      swaggerOptions: {
        persistAuthorization: true,
      },
    })
  );
}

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
      console.log(`Swagger UI tersedia pada http://localhost:${PORT}/api-docs`);
    });
  } catch (err) {
    process.exit(1);
  }
}

if (require.main === module) {
  startServer();
}

module.exports = app;