const { DemandeClient, Livraison, StatutHistorique } = require('../models');
const { generateTrackingNumber } = require('../utils/generateReference');
const { getIO } = require('../config/socket');

async function createDemandeClient(req, res) {
  try {
    const { type, expediteur_nom, expediteur_tel, ville_depart, ville_arrivee, point_a, point_b, destinataire_nom, destinataire_tel, description_colis } = req.body;

    const numero_suivi = generateTrackingNumber();

    const demande = await DemandeClient.create({
      numero_suivi,
      type: type || 'expedition',
      expediteur_nom,
      expediteur_tel,
      ville_depart,
      ville_arrivee,
      point_a,
      point_b,
      destinataire_nom,
      destinataire_tel,
      description_colis,
      statut: 'recue',
    });

    const io = getIO();
    if (io) {
      io.to('admin').emit('nouvelle_demande_client', {
        demande_id: demande.id,
        type: demande.type,
        numero_suivi: demande.numero_suivi,
      });
    }

    return res.status(201).json({
      message: 'Votre demande de livraison a bien été enregistrée.',
      demande,
    });
  } catch (err) {
    return res.status(500).json({ message: 'Erreur lors de la création de la demande.', error: err.message });
  }
}

async function suivreColis(req, res) {
  try {
    const { numero } = req.params;

    // Check DemandeClient first
    let demande = await DemandeClient.findOne({ where: { numero_suivi: numero } });
    if (demande) {
      return res.json({ type: 'demande_client', data: demande });
    }

    // Check Livraison by reference or numero_suivi
    const livraison = await Livraison.findOne({
      where: {
        [require('sequelize').Op.or]: [{ reference: numero }, { numero_suivi: numero }],
      },
      include: [{ model: StatutHistorique, as: 'statutHistorique' }],
    });

    if (livraison) {
      return res.json({ type: 'livraison', data: livraison });
    }

    return res.status(404).json({ message: 'Aucun colis ou livraison trouvé avec ce numéro de suivi.' });
  } catch (err) {
    return res.status(500).json({ message: 'Erreur lors de la recherche du suivi.', error: err.message });
  }
}

module.exports = {
  createDemandeClient,
  suivreColis,
};
