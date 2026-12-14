const { VersementLivreur, Livreur, User, sequelize } = require('../models');
const { getIO } = require('../config/socket');
const { sendNotification } = require('../services/notification.service');

async function getAll(req, res) {
  try {
    const versements = await VersementLivreur.findAll({
      include: [{ model: Livreur, as: 'livreur', include: [{ model: User, as: 'user', attributes: ['id', 'nom', 'email'] }] }],
      order: [['date_demande', 'DESC']],
    });
    return res.json(versements);
  } catch (err) {
    return res.status(500).json({ message: 'Erreur de chargement des versements livreur.' });
  }
}

async function valider(req, res) {
  try {
    const versement = await VersementLivreur.findByPk(req.params.id, { include: [{ model: Livreur, as: 'livreur' }] });
    if (!versement) return res.status(404).json({ message: 'Versement introuvable.' });
    if (versement.statut !== 'en_attente') return res.status(409).json({ message: 'Ce versement a déjà été traité.' });
    await sequelize.transaction(async (transaction) => {
      await versement.update({ statut: 'valide', date_validation: new Date(), valide_par: req.user.id }, { transaction });
    });
    const io = getIO();
    if (io) {
      io.to(`user_${versement.livreur?.user_id}`).emit('versements_livreur_mis_a_jour');
      io.to(`user_${versement.livreur?.user_id}`).emit('finances_livreur_mises_a_jour');
      io.to('admin').emit('versements_livreurs_mis_a_jour');
      io.to('dispatch').emit('versements_livreurs_mis_a_jour');
    }
    if (versement.livreur?.user_id) await sendNotification({ destinataire_id: versement.livreur.user_id, type: 'finance', titre: 'Versement validé', message: `Votre versement net de ${Number(versement.montant_net).toLocaleString('fr-FR')} FCFA a été validé.` });
    return res.json({ message: 'Versement validé. Les caisses du livreur ont été débitées.', versement });
  } catch (err) {
    return res.status(500).json({ message: 'Erreur de validation du versement.' });
  }
}

async function refuser(req, res) {
  try {
    const versement = await VersementLivreur.findByPk(req.params.id, { include: [{ model: Livreur, as: 'livreur' }] });
    if (!versement) return res.status(404).json({ message: 'Versement introuvable.' });
    if (versement.statut !== 'en_attente') return res.status(409).json({ message: 'Ce versement a déjà été traité.' });
    const motif = String(req.body?.motif || '').trim();
    if (!motif) return res.status(400).json({ message: 'Le motif du refus est obligatoire.' });
    await versement.update({ statut: 'refuse', motif_refus: motif, valide_par: req.user.id, date_validation: new Date() });
    const io = getIO();
    if (io) {
      io.to(`user_${versement.livreur?.user_id}`).emit('versements_livreur_mis_a_jour');
      io.to('admin').emit('versements_livreurs_mis_a_jour');
      io.to('dispatch').emit('versements_livreurs_mis_a_jour');
    }
    if (versement.livreur?.user_id) await sendNotification({ destinataire_id: versement.livreur.user_id, type: 'finance', titre: 'Versement refusé', message: `Votre versement a été refusé : ${motif}. Les montants restent dans vos caisses.` });
    return res.json({ message: 'Versement refusé. Les caisses n’ont pas été modifiées.', versement });
  } catch (err) {
    return res.status(500).json({ message: 'Erreur de refus du versement.' });
  }
}

async function ajouterJustificatif(req, res) {
  try {
    if (!req.file) return res.status(400).json({ message: 'Sélectionnez une capture JPG ou PNG.' });
    const versement = await VersementLivreur.findByPk(req.params.id);
    if (!versement) return res.status(404).json({ message: 'Versement introuvable.' });
    await versement.update({ justificatif_path: `/uploads/${req.file.filename}` });
    const io = getIO();
    if (io) { io.to('admin').emit('versements_livreurs_mis_a_jour'); io.to('dispatch').emit('versements_livreurs_mis_a_jour'); }
    return res.json({ message: 'Justificatif de dépôt enregistré.', versement });
  } catch (err) {
    return res.status(500).json({ message: 'Impossible d’enregistrer le justificatif.' });
  }
}

module.exports = { getAll, valider, refuser, ajouterJustificatif };
