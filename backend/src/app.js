const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const path = require('path');
const fs = require('fs');
const uploadsDir = require('./config/uploads');
const { corsOrigin } = require('./config/auth');

const authRoutes = require('./routes/auth.routes');
const adminRoutes = require('./routes/admin.routes');
const partenaireRoutes = require('./routes/partenaire.routes');
const livreurRoutes = require('./routes/livreur.routes');
const publicRoutes = require('./routes/public.routes');
const dispatchRoutes = require('./routes/dispatch.routes');
const magasinierRoutes = require('./routes/magasinier.routes');
const notificationRoutes = require('./routes/notification.routes');
const messagerieRoutes = require('./routes/messagerie.routes');

const app = express();

app.use(helmet({ crossOriginResourcePolicy: false }));
app.use(
  cors({
    origin: corsOrigin,
    credentials: true,
  })
);

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Dynamic static uploads
app.use('/api/uploads', express.static(uploadsDir));
// Older stock rows may store "photos-..." while Multer previously wrote
// "photo-..." (and vice versa). Resolve that legacy naming difference.
app.use('/uploads', (req, res, next) => {
  const requestedName = path.basename(req.path);
  if (!requestedName || requestedName !== req.path.replace(/^\//, '')) return next();

  let alternateName = null;
  if (requestedName.startsWith('photos-')) alternateName = requestedName.replace(/^photos-/, 'photo-');
  else if (requestedName.startsWith('photo-')) alternateName = requestedName.replace(/^photo-/, 'photos-');
  if (!alternateName) return next();

  const alternatePath = path.join(uploadsDir, alternateName);
  if (!fs.existsSync(alternatePath)) return next();
  return res.sendFile(alternatePath);
});
// Serve stored legacy URLs (/uploads/...) as well as the canonical /api/uploads path.
// Many existing stock and delivery rows already persist the legacy prefix.
app.use('/uploads', express.static(uploadsDir));

// API Routes
app.use('/api/auth', authRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/partenaire', partenaireRoutes);
app.use('/api/livreur', livreurRoutes);
app.use('/api/public', publicRoutes);
app.use('/api/dispatch', dispatchRoutes);
app.use('/api/magasinier', magasinierRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/messagerie', messagerieRoutes);

// Health check endpoint
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', service: 'danni-express-api', version: '1.0.0' });
});

// Global 404 handler
app.use((req, res) => {
  res.status(404).json({ message: 'Route introuvable.' });
});

// Global error handling middleware
app.use((err, req, res, next) => {
  console.error('Erreur Express:', err);
  res.status(err.status || 500).json({
    message: err.message || 'Erreur serveur interne.',
  });
});

module.exports = app;
