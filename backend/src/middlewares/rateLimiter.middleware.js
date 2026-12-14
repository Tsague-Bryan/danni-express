const rateLimit = require('express-rate-limit');

const loginRateLimiter = rateLimit({
  windowMs: 5 * 60 * 1000, // 5 minutes
  max: 5, // Limite à 5 requêtes par IP par fenêtre
  message: {
    message: 'Trop de tentatives de connexion. Veuillez réessayer dans 5 minutes.',
  },
  standardHeaders: true,
  legacyHeaders: false,
});

module.exports = { loginRateLimiter };
