const jwt = require('jsonwebtoken');
const { User, Partenaire, Livreur } = require('../models');

async function authMiddleware(req, res, next) {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({ message: 'Accès non autorisé. Token manquant.' });
    }

    const token = authHeader.split(' ')[1];
    const decoded = jwt.verify(token, process.env.JWT_SECRET || 'danni_express_jwt_secret_tres_long_2024');

    const user = await User.findByPk(decoded.id, {
      include: [
        { model: Partenaire, as: 'partenaire' },
        { model: Livreur, as: 'livreur' },
      ],
    });

    if (!user) {
      return res.status(401).json({ message: 'Utilisateur introuvable.' });
    }

    if (user.statut !== 'actif') {
      return res.status(403).json({ message: `Compte non actif (statut: ${user.statut}).` });
    }

    req.user = user;
    next();
  } catch (err) {
    return res.status(401).json({ message: 'Token invalide ou expiré.' });
  }
}

module.exports = authMiddleware;
