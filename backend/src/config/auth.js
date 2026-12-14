function isProduction() {
  return process.env.NODE_ENV === 'production';
}

function getJwtSecret() {
  const secret = process.env.JWT_SECRET;
  const weakDefaults = ['danni_express_jwt_secret_tres_long_2024', 'secret', 'changeme'];

  if (isProduction()) {
    if (!secret || secret.length < 32 || weakDefaults.includes(secret)) {
      throw new Error(
        "JWT_SECRET invalide en production : définissez un secret unique d'au moins 32 caractères dans backend/.env"
      );
    }
    return secret;
  }

  return secret || 'danni_express_jwt_secret_tres_long_2024';
}

function parseOrigins() {
  const localOrigins = ['http://localhost:5173', 'http://127.0.0.1:5173', 'http://localhost:4173'];
  const raw = String(process.env.FRONTEND_URL || '').trim();
  if (!raw) {
    if (isProduction()) {
      throw new Error('FRONTEND_URL doit contenir le domaine du frontend en production.');
    }
    return localOrigins;
  }

  const origins = raw
    .split(',')
    .map((value) => value.trim().replace(/\/+$/, ''))
    .filter(Boolean);

  if (isProduction() && origins.some((origin) => /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin))) {
    throw new Error('FRONTEND_URL en production ne doit pas contenir une origine localhost.');
  }

  return isProduction() ? origins : [...new Set([...origins, ...localOrigins])];
}

function corsOrigin(origin, callback) {
  if (!origin || configuredOrigins.includes(origin)) {
    return callback(null, true);
  }
  return callback(new Error(`Origine CORS non autorisée : ${origin}`));
}

// Valider la configuration au démarrage, avant d’accepter des requêtes.
const configuredOrigins = parseOrigins();

module.exports = { isProduction, getJwtSecret, parseOrigins, corsOrigin };
