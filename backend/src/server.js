const path = require('path');
const fs = require('fs');
const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
const helmet = require('helmet');
const cookieParser = require('cookie-parser');
const bcrypt = require('bcryptjs');

const { config, validateProductionConfig } = require('./config');
const Admin = require('./models/Admin');
const authRoutes = require('./routes/authRoutes');
const technicianRoutes = require('./routes/technicianRoutes');
const invitationRoutes = require('./routes/invitationRoutes');
const scanRoutes = require('./routes/scanRoutes');
const reportRoutes = require('./routes/reportRoutes');

async function seedDefaultAdmin() {
  if (!config.adminEmail || !config.adminPassword) return;
  const existing = await Admin.findOne({ email: config.adminEmail });
  if (existing) return;

  const passwordHash = await bcrypt.hash(config.adminPassword, 12);
  await Admin.create({
    email: config.adminEmail,
    name: config.adminName,
    passwordHash,
    role: 'admin',
  });
  console.log(`Seeded default admin account: ${config.adminEmail}`);
}

function createApp() {
  const app = express();
  app.set('trust proxy', 1);

  app.use(
    helmet({
      contentSecurityPolicy: false,
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    })
  );

  const allowedOrigins = config.corsOrigin
    ? config.corsOrigin.split(',').map((s) => s.trim()).filter(Boolean)
    : [];

  if (allowedOrigins.length > 0) {
    app.use(
      cors({
        origin: (origin, cb) => {
          if (!origin || allowedOrigins.includes(origin)) return cb(null, true);
          return cb(new Error('Origin not allowed by CORS'));
        },
        credentials: true,
      })
    );
  } else if (!config.isProduction) {
    app.use(
      cors({
        origin: true,
        credentials: true,
      })
    );
  }

  app.use(express.json({ limit: '5mb' }));
  app.use(cookieParser());

  app.get('/api/health', (req, res) => {
    const dbState = mongoose.connection.readyState;
    res.json({
      status: 'ok',
      dbConnected: dbState === 1,
      event: config.eventInfo,
      timestamp: new Date().toISOString(),
    });
  });

  app.use('/api/auth', authRoutes);
  app.use('/api/technicians', technicianRoutes);
  app.use('/api/invitations', invitationRoutes);
  app.use('/api/scan', scanRoutes);
  app.use('/api/reports', reportRoutes);

  app.use('/api/*', (req, res) => {
    res.status(404).json({ error: 'API route not found.' });
  });

  // Serve built React frontend in production (single-service Render deployment)
  const frontendDist = path.resolve(__dirname, '../../frontend/dist');
  if (fs.existsSync(frontendDist)) {
    app.use(express.static(frontendDist));
    app.get('*', (req, res) => {
      res.sendFile(path.join(frontendDist, 'index.html'));
    });
  }

  // Global error handler
  app.use((err, req, res, next) => {
    console.error('Unhandled server error:', err);
    if (res.headersSent) return next(err);
    res.status(500).json({ error: 'Internal server error.' });
  });

  return app;
}

async function startServer() {
  validateProductionConfig();

  if (!config.mongoUri) {
    throw new Error('MONGODB_URI is required. Set it in .env (see .env.example).');
  }

  await mongoose.connect(config.mongoUri, {
    serverSelectionTimeoutMS: 10000,
  });
  console.log('Connected to MongoDB.');

  await seedDefaultAdmin();

  const app = createApp();
  const server = app.listen(config.port, '0.0.0.0', () => {
    console.log(`Mahendra & Co. Technician Meet API running on port ${config.port}`);
  });

  const shutdown = async () => {
    console.log('Shutting down gracefully...');
    server.close();
    await mongoose.disconnect();
    process.exit(0);
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

if (require.main === module) {
  startServer().catch((err) => {
    console.error('Startup failed:', err.message);
    process.exit(1);
  });
}

module.exports = { createApp, seedDefaultAdmin };
