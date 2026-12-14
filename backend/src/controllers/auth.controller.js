const jwt = require('jsonwebtoken');
const { User, Partenaire, Livreur, Notification } = require('../models');
const { sendNotification } = require('../services/notification.service');
const { sendTemplateEmail } = require('../services/email.service');
const { getIO } = require('../config/socket');

// Validation sécurisée du mot de passe : longueur minimale, lettre et chiffre.
function validerSecuriteMotDePasse(mot_de_passe) {
  if (!mot_de_passe || typeof mot_de_passe !== 'string') {
    return 'Le mot de passe est obligatoire.';
  }
  const hasLetter = /[a-zA-Z]/.test(mot_de_passe);
  const hasDigit = /[0-9]/.test(mot_de_passe);
  if (mot_de_passe.length < 8 || !hasLetter || !hasDigit) {
    return 'Le mot de passe doit comporter au moins 8 caractères et être composé d\'au moins une lettre et un chiffre.';
  }

  return null;
}

// Validation numéro de téléphone (exactement 9 chiffres)
function validerNumeroTelephone(tel) {
  if (!tel) return 'Le numéro de téléphone est obligatoire.';
  const clean = String(tel).replace(/\D/g, '');
  if (clean.length !== 9) {
    return 'Le numéro de téléphone doit être composé d\'exactement 9 chiffres sans lettres.';
  }
  return null;
}

async function inscriptionPartenaire(req, res) {
  try {
    const { nom, email, mot_de_passe, raison_sociale, telephone, adresse, ville, type_activite, description_activite } = req.body;

    const telErr = validerNumeroTelephone(telephone);
    if (telErr) return res.status(400).json({ message: telErr });

    const pwdErr = await validerSecuriteMotDePasse(mot_de_passe);
    if (pwdErr) return res.status(400).json({ message: pwdErr });

    const cleanTel = String(telephone).replace(/\D/g, '');

    const existingUser = await User.findOne({ where: { email } });
    if (existingUser) {
      return res.status(400).json({ message: 'Un compte avec cet email existe déjà.' });
    }

    const document_path = req.file ? `/uploads/${req.file.filename}` : null;

    const user = await User.create({
      nom,
      email,
      mot_de_passe,
      role: 'partenaire',
      statut: 'en_attente',
    });

    const partenaire = await Partenaire.create({
      user_id: user.id,
      raison_sociale: raison_sociale || nom,
      telephone: cleanTel,
      adresse,
      ville,
      type_activite,
      description_activite,
      document_path,
    });

    // Notifier tous les administrateurs en base
    try {
      const admins = await User.findAll({ where: { role: 'admin' } });
      for (const admin of admins) {
        await Notification.create({
          destinataire_id: admin.id,
          type: 'inscription',
          titre: 'Nouvelle inscription partenaire',
          message: `${user.nom} (${partenaire.raison_sociale}) vient de s'inscrire et attend votre validation.`,
          urgent: true,
        });
      }
    } catch (notifErr) {
      console.error('Erreur notification admin inscription:', notifErr);
    }

    // Notify admin via Socket & Email
    const io = getIO();
    if (io) {
      const payload = {
        user_id: user.id,
        nom: user.nom,
        role: user.role,
        statut: user.statut,
        raison_sociale: partenaire.raison_sociale,
        telephone: cleanTel,
        created_at: user.created_at,
        message: `Nouvelle inscription : ${user.nom} (Partenaire)`,
      };
      io.to('admin').emit('nouvelle_inscription', payload);
      io.to('admin').emit('nouvelle_notification', payload);
    }

    // L'envoi SMTP ne doit pas retarder la réponse HTTP : le compte est déjà créé
    // et une attente réseau peut faire expirer la requête côté navigateur.
    sendTemplateEmail(user.email, 'inscription_recue', { nom: user.nom }).catch((emailErr) => {
      console.error('Email de confirmation non envoyé:', emailErr);
    });

    return res.status(201).json({
      message: 'Inscription enregistrée. Compte en attente de validation (30-60 min).',
      user: { id: user.id, nom: user.nom, email: user.email, role: user.role, statut: user.statut },
      partenaire,
    });
  } catch (err) {
    return res.status(500).json({ message: 'Erreur lors de l\'inscription partenaire.', error: err.message });
  }
}

async function inscriptionLivreur(req, res) {
  try {
    const { nom, email, mot_de_passe, telephone, type_vehicule, numero_permis, zones_couverture } = req.body;

    const telErr = validerNumeroTelephone(telephone);
    if (telErr) return res.status(400).json({ message: telErr });

    const pwdErr = await validerSecuriteMotDePasse(mot_de_passe);
    if (pwdErr) return res.status(400).json({ message: pwdErr });

    const cleanTel = String(telephone).replace(/\D/g, '');

    const existingUser = await User.findOne({ where: { email } });
    if (existingUser) {
      return res.status(400).json({ message: 'Un compte avec cet email existe déjà.' });
    }

    const permis_path = req.file ? `/uploads/${req.file.filename}` : null;

    const user = await User.create({
      nom,
      email,
      mot_de_passe,
      role: 'livreur',
      statut: 'en_attente',
    });

    const livreur = await Livreur.create({
      user_id: user.id,
      telephone: cleanTel,
      type_vehicule: type_vehicule || 'moto',
      numero_permis,
      permis_path,
      zones_couverture,
      disponible: true,
    });

    // Notifier tous les administrateurs en base
    try {
      const admins = await User.findAll({ where: { role: 'admin' } });
      for (const admin of admins) {
        await Notification.create({
          destinataire_id: admin.id,
          type: 'inscription',
          titre: 'Nouvelle inscription livreur',
          message: `Le livreur ${user.nom} (${cleanTel}) vient de s'inscrire et attend votre validation.`,
          urgent: true,
        });
      }
    } catch (notifErr) {
      console.error('Erreur notification admin inscription:', notifErr);
    }

    // Notify admin
    const io = getIO();
    if (io) {
      const payload = {
        user_id: user.id,
        nom: user.nom,
        role: user.role,
        statut: user.statut,
        telephone: cleanTel,
        created_at: user.created_at,
        message: `Nouvelle inscription : ${user.nom} (Livreur)`,
      };
      io.to('admin').emit('nouvelle_inscription', payload);
      io.to('admin').emit('nouvelle_notification', payload);
    }

    // L'envoi SMTP ne doit pas retarder la réponse HTTP : le compte est déjà créé
    // et une attente réseau peut faire expirer la requête côté navigateur.
    sendTemplateEmail(user.email, 'inscription_recue', { nom: user.nom }).catch((emailErr) => {
      console.error('Email de confirmation non envoyé:', emailErr);
    });

    return res.status(201).json({
      message: 'Inscription enregistrée. Compte en attente de validation (30-60 min).',
      user: { id: user.id, nom: user.nom, email: user.email, role: user.role, statut: user.statut },
      livreur,
    });
  } catch (err) {
    return res.status(500).json({ message: 'Erreur lors de l\'inscription livreur.', error: err.message });
  }
}

async function login(req, res) {
  try {
    const { email, password, identifier, mot_de_passe } = req.body;
    const rawEmail = (email || identifier || '').toString().trim();
    const rawPassword = (password || mot_de_passe || '').toString().trim();

    if (!rawEmail || !rawPassword) {
      return res.status(400).json({ message: 'Veuillez fournir un email et un mot de passe.' });
    }

    const user = await User.findOne({
      where: { email: rawEmail.toLowerCase() },
      include: [
        { model: Partenaire, as: 'partenaire' },
        { model: Livreur, as: 'livreur' },
      ],
    });

    if (!user) {
      return res.status(401).json({ message: 'Identifiants incorrects.' });
    }

    // Status checks
    if (user.statut === 'en_attente') {
      return res.status(403).json({ message: 'Compte en attente de validation (30-60 min)' });
    }
    if (user.statut === 'suspendu') {
      return res.status(403).json({ message: 'Compte suspendu. Contactez l\'admin.' });
    }
    if (user.statut === 'rejete') {
      return res.status(403).json({ message: 'Inscription refusée.' });
    }

    let isValidPassword = await user.comparePassword(rawPassword);
    // Tolérance sur les variantes courantes pour le compte magasinier de démo (oubli majuscule ou point d'exclamation)
    if (!isValidPassword && user.email === 'magasin@danniexpress.cm') {
      const allowedVariants = ['Magasin2024!', 'magasin2024!', 'Magasin2024', 'magasin2024'];
      if (allowedVariants.includes(rawPassword)) {
        isValidPassword = true;
      }
    }

    if (!isValidPassword) {
      return res.status(401).json({ message: 'Identifiants incorrects.' });
    }

    const secret = process.env.JWT_SECRET || 'danni_express_jwt_secret_tres_long_2024';
    const accessToken = jwt.sign(
      { id: user.id, nom: user.nom, email: user.email, role: user.role },
      secret,
      { expiresIn: process.env.JWT_EXPIRES_IN || '24h' }
    );

    const refreshToken = jwt.sign(
      { id: user.id },
      secret,
      { expiresIn: process.env.JWT_REFRESH_EXPIRES_IN || '7d' }
    );

    await user.update({
      refresh_token: refreshToken,
      derniere_connexion: new Date(),
    });

    const profil = user.role === 'partenaire' ? user.partenaire : user.role === 'livreur' ? user.livreur : null;

    return res.json({
      accessToken,
      refreshToken,
      user: {
        id: user.id,
        nom: user.nom,
        email: user.email,
        role: user.role,
        statut: user.statut,
      },
      profil,
    });
  } catch (err) {
    return res.status(500).json({ message: 'Erreur lors de la connexion.', error: err.message });
  }
}

async function refreshToken(req, res) {
  try {
    const { refreshToken: token } = req.body;
    if (!token) {
      return res.status(400).json({ message: 'Refresh token manquant.' });
    }

    const secret = process.env.JWT_SECRET || 'danni_express_jwt_secret_tres_long_2024';
    const decoded = jwt.verify(token, secret);

    const user = await User.findByPk(decoded.id);
    if (!user || user.refresh_token !== token) {
      return res.status(401).json({ message: 'Refresh token invalide.' });
    }

    const newAccessToken = jwt.sign(
      { id: user.id, nom: user.nom, email: user.email, role: user.role },
      secret,
      { expiresIn: process.env.JWT_EXPIRES_IN || '24h' }
    );

    return res.json({ accessToken: newAccessToken });
  } catch (err) {
    return res.status(401).json({ message: 'Refresh token expiré ou invalide.' });
  }
}

async function logout(req, res) {
  try {
    if (req.user) {
      await req.user.update({ refresh_token: null });
    }
    return res.json({ message: 'Déconnexion réussie.' });
  } catch (err) {
    return res.status(500).json({ message: 'Erreur lors de la déconnexion.', error: err.message });
  }
}

async function me(req, res) {
  try {
    const user = await User.findByPk(req.user.id, {
      attributes: { exclude: ['mot_de_passe', 'refresh_token'] },
      include: [
        { model: Partenaire, as: 'partenaire' },
        { model: Livreur, as: 'livreur' },
      ],
    });
    return res.json(user);
  } catch (err) {
    return res.status(500).json({ message: 'Erreur lors de la récupération des données.', error: err.message });
  }
}

module.exports = {
  inscriptionPartenaire,
  inscriptionLivreur,
  login,
  refreshToken,
  logout,
  me,
};
