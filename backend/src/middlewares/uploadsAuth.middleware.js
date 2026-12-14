const jwt = require('jsonwebtoken');
const {
  User,
  Partenaire,
  Livreur,
  Livraison,
  Stock,
  DemandeRamassage,
  OperationFinanciere,
  MouvementStock,
} = require('../models');
const { getJwtSecret } = require('../config/auth');

async function canReadFile(user, filePath) {
  if (user.role === 'admin' || user.role === 'dispatch') return true;

  if (user.role === 'partenaire') {
    const partner = await Partenaire.findOne({ where: { user_id: user.id } });
    if (!partner) return false;
    const partnerId = partner.id;
    const checks = await Promise.all([
      Partenaire.findOne({ where: { id: partnerId, document_path: filePath } }),
      Stock.findOne({ where: { partenaire_id: partnerId, photo_path: filePath } }),
      Livraison.findOne({ where: { partenaire_id: partnerId, photo_colis: filePath } }),
      DemandeRamassage.findOne({ where: { partenaire_id: partnerId, photo_path: filePath } }),
      OperationFinanciere.findOne({ where: { partenaire_id: partnerId, justificatif_path: filePath } }),
      MouvementStock.findOne({ where: { partenaire_id: partnerId, justificatif_path: filePath } }),
    ]);
    return checks.some(Boolean);
  }

  if (user.role === 'livreur') {
    const driver = await Livreur.findOne({ where: { user_id: user.id } });
    if (!driver) return false;
    const driverId = driver.id;
    const checks = await Promise.all([
      Livreur.findOne({ where: { id: driverId, permis_path: filePath } }),
      Livraison.findOne({ where: { livreur_id: driverId, photo_colis: filePath } }),
      Stock.findOne({
        where: { photo_path: filePath },
        include: [{ model: Livraison, as: 'livraisons', where: { livreur_id: driverId }, required: true }],
      }),
      Stock.findOne({
        where: { photo_path: filePath },
        include: [{ model: MouvementStock, as: 'mouvements', where: { livreur_id: driverId }, required: true }],
      }),
      DemandeRamassage.findOne({ where: { livreur_id: driverId, photo_path: filePath } }),
      OperationFinanciere.findOne({ where: { livreur_id: driverId, justificatif_path: filePath } }),
      MouvementStock.findOne({ where: { livreur_id: driverId, justificatif_path: filePath } }),
    ]);
    return checks.some(Boolean);
  }

  return false;
}

async function uploadsAuth(req, res, next) {
  const header = req.headers.authorization;
  const token = header && header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return res.status(401).json({ message: 'Accès aux fichiers non autorisé.' });

  try {
    const decoded = jwt.verify(token, getJwtSecret());
    const user = await User.findByPk(decoded.id);
    if (!user || user.statut !== 'actif') {
      return res.status(401).json({ message: 'Compte inactif ou introuvable.' });
    }

    const filename = decodeURIComponent(req.path.split('/').pop() || '');
    if (!filename || filename !== require('path').basename(filename)) {
      return res.status(404).json({ message: 'Fichier introuvable.' });
    }
    const filePath = `/uploads/${filename}`;
    if (!(await canReadFile(user, filePath))) {
      return res.status(403).json({ message: 'Vous n’êtes pas autorisé à consulter ce fichier.' });
    }
    return next();
  } catch (err) {
    if (err.name === 'JsonWebTokenError' || err.name === 'TokenExpiredError' || err.name === 'URIError') {
      return res.status(401).json({ message: 'Token invalide ou expiré.' });
    }
    console.error('Erreur d’autorisation du fichier:', err);
    return res.status(500).json({ message: 'Impossible de vérifier l’accès au fichier.' });
  }
}

module.exports = uploadsAuth;
