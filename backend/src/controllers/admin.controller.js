const { Op } = require('sequelize');
const { OperationFinanciere } = require('../models');
const { sequelize, User, Partenaire, Livreur, Stock, DemandeRamassage, Livraison, Litige, DemandeClient, StatutHistorique, VersementSalaire, VersementLivreur, Parametre, Notification, CommissionChauffeur } = require('../models');
const { sendNotification } = require('../services/notification.service');
const { gainsBalance, notifyPartnerDebtBalanceChange } = require('../services/finance.service');
const { calculerCaissesLivreur } = require('../services/driverCash.service');
const { sendTemplateEmail } = require('../services/email.service');
const { getIO } = require('../config/socket');

async function getDepensesLivreurs(req, res) {
  try {
    const operations = await OperationFinanciere.findAll({
      where: { type: 'depense_livreur' },
      include: [{ model: Livreur, as: 'livreur', include: [{ model: User, as: 'user', attributes: ['id', 'nom', 'email'] }] }],
      order: [['created_at', 'DESC']],
      limit: 100,
    });
    return res.json(operations);
  } catch (err) {
    return res.status(500).json({ message: 'Erreur lors du chargement des dépenses chauffeur.' });
  }
}

async function refuserDepenseLivreur(req, res) {
  try {
    const motif = String(req.body.motif || '').trim();
    if (!motif) return res.status(400).json({ message: 'Le motif de refus est obligatoire.' });
    const operation = await OperationFinanciere.findOne({ where: { id: req.params.id, type: 'depense_livreur', statut: 'valide' }, include: [{ model: Livreur, as: 'livreur' }] });
    if (!operation) return res.status(404).json({ message: 'Dépense active introuvable.' });
    await operation.update({ statut: 'annule', motif_refus: motif, refuse_par: req.user.id });
    if (operation.livreur) {
      await sendNotification({ destinataire_id: operation.livreur.user_id, type: 'depense_refusee', titre: 'Dépense refusée', message: `Votre dépense de ${Number(operation.montant).toLocaleString('fr-FR')} FCFA a été refusée : ${motif}` });
      const io = getIO();
      if (io) io.to(`user_${operation.livreur.user_id}`).emit('depense_refusee', { operation_id: operation.id, motif, montant: Number(operation.montant) });
    }
    return res.json({ message: 'Dépense refusée et retirée des totaux.', operation });
  } catch (err) {
    return res.status(500).json({ message: 'Erreur lors du refus de la dépense.' });
  }
}
async function getDashboardStats(req, res) {
  try {
    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);

    const sevenDaysAgo = new Date();
    sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);

    const [
      livraisons_aujourd_hui,
      livraisons_en_cours,
      livraisons_en_attente,
      litiges_ouverts,
      partenaires_actifs,
      livreurs_disponibles,
      inscriptions_en_attente,
      versements_en_attente,
      retraits_en_attente,
      notifications_non_lues,
      livraisons_semaine,
      repartition_statuts,
    ] = await Promise.all([
      Livraison.count({ where: { created_at: { [Op.gte]: todayStart } } }),
      Livraison.count({ where: { statut: 'en_cours' } }),
      Livraison.count({ where: { statut: 'en_attente' } }),
      Litige.count({ where: { statut: 'ouvert' } }),
      User.count({ where: { role: 'partenaire', statut: 'actif' } }),
      Livreur.count({ where: { disponible: true } }),
      User.count({ where: { statut: 'en_attente' } }),
      // Versements livreurs en attente de validation
      VersementLivreur.count({ where: { statut: 'en_attente' } }),
      // Retraits partenaires en attente
      OperationFinanciere.count({ where: { type: 'reversement_partenaire', statut: 'en_attente' } }),
      // Notifications admin non lues
      Notification.count({ where: { destinataire_id: req.user.id, lu: false } }),
      // Chart 1: Livraisons 7 derniers jours
      Livraison.findAll({
        attributes: [
          [sequelize.fn('DATE', sequelize.col('created_at')), 'date'],
          [sequelize.fn('COUNT', sequelize.col('id')), 'count'],
        ],
        where: { created_at: { [Op.gte]: sevenDaysAgo } },
        group: [sequelize.fn('DATE', sequelize.col('created_at'))],
        order: [[sequelize.fn('DATE', sequelize.col('created_at')), 'ASC']],
      }),
      // Chart 2: Répartition par statut
      Livraison.findAll({
        attributes: ['statut', [sequelize.fn('COUNT', sequelize.col('id')), 'count']],
        group: ['statut'],
      }),
    ]);

    // Résumé financier global
    const allOps = await OperationFinanciere.findAll({ where: { statut: 'valide' }, attributes: ['type', 'sens', 'montant'] });
    const codTotal = allOps.filter((o) => o.type === 'cod_collecte' && o.sens === 'credit').reduce((s, o) => s + Number(o.montant), 0);
    const fraisLivraisonTotal = allOps.filter((o) => o.type === 'frais_livraison').reduce((s, o) => s + Number(o.montant), 0);
    const reversementsTotal = allOps.filter((o) => o.type === 'reversement_partenaire').reduce((s, o) => s + Number(o.montant), 0);

    // Valeur totale des stocks
    const stocksValue = await Stock.sum('valeur_totale') || 0;

    return res.json({
      livraisons_aujourd_hui,
      livraisons_en_cours,
      livraisons_en_attente,
      litiges_ouverts,
      partenaires_actifs,
      livreurs_disponibles,
      inscriptions_en_attente,
      versements_en_attente,
      retraits_en_attente,
      notifications_non_lues,
      finances: {
        cod_total: codTotal,
        frais_livraison_total: fraisLivraisonTotal,
        reversements_total: reversementsTotal,
        valeur_stock: stocksValue,
      },
      livraisons_semaine,
      repartition_statuts,
    });
  } catch (err) {
    return res.status(500).json({ message: 'Erreur lors du chargement des statistiques admin.', error: err.message });
  }
}

async function getInscriptions(req, res) {
  try {
    const { statut = 'en_attente', role } = req.query;
    const whereClause = {};
    if (statut) whereClause.statut = statut;
    if (role) whereClause.role = role;

    const inscriptions = await User.findAll({
      where: whereClause,
      attributes: { exclude: ['mot_de_passe', 'refresh_token'] },
      include: [
        { model: Partenaire, as: 'partenaire' },
        { model: Livreur, as: 'livreur' },
      ],
      order: [['created_at', 'DESC']],
    });

    return res.json(inscriptions);
  } catch (err) {
    return res.status(500).json({ message: 'Erreur lors du chargement des inscriptions.', error: err.message });
  }
}

async function approuverInscription(req, res) {
  try {
    const { id } = req.params;
    const user = await User.findByPk(id);
    if (!user) {
      return res.status(404).json({ message: 'Utilisateur non trouvé.' });
    }

    await user.update({ statut: 'actif', valide_par: req.user.id });

    const io = getIO();
    io?.to('admin').emit('inscription_statut_change', { user_id: user.id, statut: 'actif' });

    // Send email & Socket notification
    await sendTemplateEmail(user.email, 'inscription_validee', { nom: user.nom });

    if (io) {
      io.to(`user_${user.id}`).emit('inscription_validee', { message: 'Compte activé !' });
    }

    await sendNotification({
      destinataire_id: user.id,
      type: 'compte',
      titre: 'Compte activé',
      message: 'Votre compte Danni Express a été validé par l\'administrateur.',
    });

    return res.json({ message: 'Compte activé avec succès.', user });
  } catch (err) {
    return res.status(500).json({ message: 'Erreur lors de l\'approbation.', error: err.message });
  }
}

async function rejeterInscription(req, res) {
  try {
    const { id } = req.params;
    const { motif } = req.body;
    const user = await User.findByPk(id);
    if (!user) {
      return res.status(404).json({ message: 'Utilisateur non trouvé.' });
    }

    await user.update({ statut: 'rejete', valide_par: req.user.id });

    getIO()?.to('admin').emit('inscription_statut_change', { user_id: user.id, statut: 'rejete' });

    await sendTemplateEmail(user.email, 'inscription_rejetee', { nom: user.nom, motif });

    await sendNotification({
      destinataire_id: user.id,
      type: 'compte',
      titre: 'Demande refusée',
      message: `Votre demande a été refusée. Motif : ${motif || 'Non spécifié'}`,
    });

    return res.json({ message: 'Inscription rejetée.', user });
  } catch (err) {
    return res.status(500).json({ message: 'Erreur lors du rejet.', error: err.message });
  }
}

async function suspendreInscription(req, res) {
  try {
    const { id } = req.params;
    const user = await User.findByPk(id);
    if (!user) {
      return res.status(404).json({ message: 'Utilisateur non trouvé.' });
    }

    await user.update({ statut: 'suspendu' });

    return res.json({ message: 'Compte suspendu.', user });
  } catch (err) {
    return res.status(500).json({ message: 'Erreur lors de la suspension.', error: err.message });
  }
}

async function getLivreurs(req, res) {
  try {
    const livreurs = await Livreur.findAll({
      include: [{ model: User, as: 'user', attributes: ['id', 'nom', 'email', 'statut'], where: { statut: 'actif' }, required: true }],
    });
    await Promise.all(livreurs.map(async (livreur) => {
      const caisses = await calculerCaissesLivreur(livreur.id);
      const salaireDisponible = Math.max(0, caisses.salaire - caisses.salaireReserve);
      livreur.setDataValue('solde_commissions', caisses.commission);
      livreur.setDataValue('salaire_disponible', salaireDisponible);
      livreur.setDataValue('total_a_payer_mois', salaireDisponible + caisses.commission);
    }));
    return res.json(livreurs);
  } catch (err) {
    return res.status(500).json({ message: 'Erreur lors de la récupération des livreurs.', error: err.message });
  }
}

async function getLivraisons(req, res) {
  try {
    const { statut, type_livraison, page = 1, limit = 20, dateDebut, dateFin } = req.query;
    const where = {};

    if (statut) where.statut = statut;
    if (type_livraison) where.type_livraison = type_livraison;
    if (dateDebut || dateFin) {
      where.created_at = {};
      if (dateDebut) where.created_at[Op.gte] = new Date(dateDebut);
      if (dateFin) {
        const end = new Date(dateFin);
        if (/^\d{4}-\d{2}-\d{2}$/.test(dateFin)) end.setHours(23, 59, 59, 999);
        where.created_at[Op.lte] = end;
      }
    }

    const offset = (parseInt(page, 10) - 1) * parseInt(limit, 10);
    const { rows: livraisons, count } = await Livraison.findAndCountAll({
      where,
      limit: Math.min(1000, Math.max(1, parseInt(limit, 10) || 20)),
      offset,
      include: [
        { model: Partenaire, as: 'partenaire' },
        { model: Livreur, as: 'livreur', include: [{ model: User, as: 'user', attributes: ['nom'] }] },
      ],
      order: [['created_at', 'DESC']],
    });

    return res.json({ livraisons, total: count, page: parseInt(page, 10), pages: Math.ceil(count / limit) });
  } catch (err) {
    return res.status(500).json({ message: 'Erreur lors du chargement des livraisons.', error: err.message });
  }
}

async function getPartenairesStocks(req, res) {
  try {
    const [partenaires, operations] = await Promise.all([Partenaire.findAll({
      include: [
        { model: User, as: 'user', attributes: ['id', 'nom', 'email', 'statut'], where: { statut: 'actif' }, required: true },
        { model: Stock, as: 'stocks' },
      ],
      order: [['raison_sociale', 'ASC']],
    }), OperationFinanciere.findAll({ where: { statut: 'valide', partenaire_id: { [Op.ne]: null } } })]);
    const operationsParPartenaire = new Map();
    operations.forEach((operation) => {
      const key = String(operation.partenaire_id);
      const group = operationsParPartenaire.get(key) || [];
      group.push(operation);
      operationsParPartenaire.set(key, group);
    });
    partenaires.forEach((partenaire) => {
      partenaire.setDataValue('solde_gains_actuel', gainsBalance(operationsParPartenaire.get(String(partenaire.id)) || []));
    });
    return res.json(partenaires);
  } catch (err) {
    console.error('Erreur partenaires et stocks admin:', err);
    return res.status(500).json({ message: 'Erreur chargement partenaires et stocks.' });
  }
}

async function getRapportQuotidien(req, res) {
  try {
    const requestedDate = String(req.query.date || new Date().toISOString().slice(0, 10));
    if (!/^\d{4}-\d{2}-\d{2}$/.test(requestedDate)) return res.status(400).json({ message: 'Date invalide.' });
    const start = new Date(`${requestedDate}T00:00:00`);
    const end = new Date(start);
    end.setDate(end.getDate() + 1);
    const period = { [Op.gte]: start, [Op.lt]: end };
    const [livraisons, expeditions, ramassages, audit] = await Promise.all([
      Livraison.findAll({ where: { created_at: period, type_livraison: { [Op.ne]: 'expedition' } }, include: [{ model: Partenaire, as: 'partenaire' }, { model: Stock, as: 'stock' }, { model: Livreur, as: 'livreur', include: [{ model: User, as: 'user', attributes: ['id', 'nom'] }] }], order: [['created_at', 'DESC']] }),
      Livraison.findAll({ where: { created_at: period, type_livraison: 'expedition' }, include: [{ model: Partenaire, as: 'partenaire' }, { model: Stock, as: 'stock' }, { model: Livreur, as: 'livreur', include: [{ model: User, as: 'user', attributes: ['id', 'nom'] }] }], order: [['created_at', 'DESC']] }),
      DemandeRamassage.findAll({ where: { created_at: period }, include: [{ model: Partenaire, as: 'partenaire' }], order: [['created_at', 'DESC']] }),
      StatutHistorique.findAll({ where: { created_at: period }, include: [{ model: Livraison, as: 'livraison' }, { model: User, as: 'auteur', attributes: ['id', 'nom', 'role'] }], order: [['created_at', 'DESC']], limit: 500 }),
    ]);
    return res.json({ date: requestedDate, livraisons, expeditions, ramassages, audit });
  } catch (err) {
    console.error('Erreur rapport quotidien admin:', err);
    return res.status(500).json({ message: 'Erreur chargement du rapport quotidien.' });
  }
}

async function getLivraisonsMensuelles(req, res) {
  try {
    const year = Number(req.query.annee) || new Date().getFullYear();
    if (!Number.isInteger(year) || year < 2000 || year > 2200) return res.status(400).json({ message: 'Année invalide.' });
    const rows = await Livraison.findAll({
      attributes: [[sequelize.fn('DATE_FORMAT', sequelize.col('heure_fin'), '%Y-%m'), 'mois'], [sequelize.fn('COUNT', sequelize.col('id')), 'total']],
      where: { statut: 'livre', heure_fin: { [Op.gte]: new Date(`${year}-01-01T00:00:00`), [Op.lt]: new Date(`${year + 1}-01-01T00:00:00`) } },
      group: [sequelize.fn('DATE_FORMAT', sequelize.col('heure_fin'), '%Y-%m')],
      order: [[sequelize.fn('DATE_FORMAT', sequelize.col('heure_fin'), '%Y-%m'), 'ASC']],
    });
    const counts = Object.fromEntries(rows.map((row) => [row.get('mois'), Number(row.get('total'))]));
    return res.json(Array.from({ length: 12 }, (_, month) => {
      const key = `${year}-${String(month + 1).padStart(2, '0')}`;
      return { mois: key, total: counts[key] || 0 };
    }));
  } catch (err) {
    console.error('Erreur graphique mensuel admin:', err);
    return res.status(500).json({ message: 'Erreur chargement du graphique mensuel.' });
  }
}

async function attribuerLivraison(req, res) {
  try {
    const { id } = req.params;
    const { livreur_id } = req.body;

    const livraison = await Livraison.findByPk(id);
    if (!livraison) {
      return res.status(404).json({ message: 'Livraison non trouvée.' });
    }

    if (livraison.statut !== 'en_attente' || livraison.livreur_id) {
      return res.status(409).json({ message: 'Cette livraison est déjà attribuée ou ne peut plus être affectée.' });
    }
    if (livraison.client_joignable !== true || livraison.commande_confirmee !== true) {
      return res.status(409).json({ message: 'Le Dispatch doit d’abord confirmer que le client est joignable et reconnaît la commande.' });
    }

    const statutAvant = livraison.statut;
    const livreur = await Livreur.findByPk(livreur_id, { include: [{ model: User, as: 'user' }] });
    if (!livreur) {
      return res.status(404).json({ message: 'Livreur non trouvé.' });
    }
    if (!livreur.disponible) {
      return res.status(409).json({ message: 'Ce livreur n’est pas disponible.' });
    }

    await livraison.update({
      livreur_id,
      statut: 'attribuee',
      date_attribution: new Date(),
    });

    await livreur.update({ disponible: false });

    await StatutHistorique.create({
      livraison_id: livraison.id,
      statut_avant: statutAvant,
      statut_apres: 'attribuee',
      cree_par: req.user.id,
      commentaire: `Attribuée manuellement au livreur ${livreur.user.nom}`,
    });

    // Diffuser l'affectation au livreur et actualiser les vues Dispatch/Admin
    // ouvertes, sans attendre un rechargement manuel.
    const io = getIO();
    if (io) {
      const payload = {
        livraison_id: livraison.id,
        reference: livraison.reference,
        nouveau_statut: 'attribuee',
        livraison,
        details: livraison,
      };
      io.to(`user_${livreur.user_id}`).emit('livraison_attribuee', payload);
      io.to(`user_${livreur.user_id}`).emit('nouvelle_course', payload);
      io.to(`user_${livreur.user_id}`).emit('statut_livraison_change', payload);
      io.to('livreurs').emit('mission_attribuee', payload);
      io.to('dispatch').emit('statut_livraison_change', payload);
      io.to('admin').emit('statut_livraison_change', payload);
    }

    return res.json({ message: 'Livraison attribuée au livreur.', livraison });
  } catch (err) {
    return res.status(500).json({ message: 'Erreur lors de l\'attribution.', error: err.message });
  }
}

async function diffuserLivraison(req, res) {
  try {
    const { id } = req.params;
    const livraison = await Livraison.findByPk(id);
    if (!livraison) {
      return res.status(404).json({ message: 'Livraison non trouvée.' });
    }

    if (livraison.client_joignable !== true || livraison.commande_confirmee !== true) {
      return res.status(409).json({ message: 'La commande ne peut être diffusée qu’après confirmation du client par le Dispatch.' });
    }
    await livraison.update({ diffusee_a_tous: true });

    const io = getIO();
    if (io) {
      io.to('livreurs_libres').emit('nouvelle_livraison_disponible', {
        livraison_id: livraison.id,
        reference: livraison.reference,
        produit_nom: livraison.produit_nom,
        montant: livraison.montant,
      });
    }

    return res.json({ message: 'Livraison diffusée à tous les livreurs libres.', livraison });
  } catch (err) {
    return res.status(500).json({ message: 'Erreur lors de la diffusion.', error: err.message });
  }
}

async function getDemandesClients(req, res) {
  try {
    const demandes = await DemandeClient.findAll({ order: [['created_at', 'DESC']] });
    return res.json(demandes);
  } catch (err) {
    return res.status(500).json({ message: 'Erreur lors de la récupération des demandes clients.', error: err.message });
  }
}

async function getLitiges(req, res) {
  try {
    const litiges = await Litige.findAll({
      include: [
        { model: Livraison, as: 'livraison' },
      ],
      order: [['created_at', 'DESC']],
    });
    return res.json(litiges);
  } catch (err) {
    return res.status(500).json({ message: 'Erreur lors de la récupération des litiges.', error: err.message });
  }
}

async function resoudreLitige(req, res) {
  try {
    const { id } = req.params;
    const { resolution, montant_compensation, motif } = req.body;

    const litige = await Litige.findByPk(id);
    if (!litige) {
      return res.status(404).json({ message: 'Litige non trouvé.' });
    }

    await litige.update({
      statut: 'resolu',
      resolution,
      montant_compensation: montant_compensation || 0,
    });

    const livraison = await Livraison.findByPk(litige.livraison_id);
    if (livraison) {
      await sendTemplateEmail(process.env.ADMIN_EMAIL, 'litige_resolu', {
        ref: livraison.reference,
        resolution,
        motif,
      });
    }

    return res.json({ message: 'Litige résolu.', litige });
  } catch (err) {
    return res.status(500).json({ message: 'Erreur lors de la résolution du litige.', error: err.message });
  }
}


async function getRetraitsPartenaires(req, res) {
  try {
    const retraits = await OperationFinanciere.findAll({
      where: { type: 'reversement_partenaire' },
      include: [
        { model: Partenaire, as: 'partenaire', include: [{ model: User, as: 'user', attributes: ['id', 'nom', 'email'] }] },
      ],
      order: [['created_at', 'DESC']],
    });
    return res.json(retraits);
  } catch (err) {
    return res.status(500).json({ message: 'Erreur chargement retraits.' });
  }
}

async function validerRetrait(req, res) {
  try {
    const { id } = req.params;
    const { reference_transaction } = req.body || {};
    const op = await OperationFinanciere.findOne({
      where: { id, type: 'reversement_partenaire' },
      include: [{ model: Partenaire, as: 'partenaire' }],
    });
    if (!op) return res.status(404).json({ message: 'Demande de retrait introuvable.' });

    let motifFinal = op.motif || 'Demande de retrait caisse des gains';
    if (reference_transaction && reference_transaction.trim()) {
      motifFinal += ` [Réf Virement: ${reference_transaction.trim()}]`;
    }

    const updateData = { statut: 'valide', motif: motifFinal, date_validation: new Date(), valide_par: req.user.id };
    if (req.file) {
      updateData.justificatif_path = `/uploads/${req.file.filename}`;
    }
    await op.update(updateData);

    const io = getIO();
    if (io) {
      if (op.partenaire?.user_id) {
        io.to(`user_${op.partenaire.user_id}`).emit('finances_partenaire_mises_a_jour');
        io.to(`user_${op.partenaire.user_id}`).emit('retrait_valide', { operation_id: op.id, montant: op.montant });
      }
      io.to('dispatch').emit('retraits_mis_a_jour');
      io.to('admin').emit('retraits_mis_a_jour');
    }

    if (op.partenaire?.user_id) {
      await sendNotification({
        destinataire_id: op.partenaire.user_id,
        type: 'finance',
        titre: 'Retrait validé & Virement envoyé 💰',
        message: `Votre demande de retrait de ${Number(op.montant).toLocaleString('fr-FR')} FCFA a été validée. Le virement a été envoyé vers vos coordonnées.`,
      });
    }

    return res.json({ message: 'Retrait validé avec succès. Le montant a été soustrait de la caisse des gains.', operation: op });
  } catch (err) {
    return res.status(500).json({ message: 'Erreur validation retrait.' });
  }
}

async function refuserRetrait(req, res) {
  try {
    const { id } = req.params;
    const { motif } = req.body || {};
    const op = await OperationFinanciere.findOne({
      where: { id, type: 'reversement_partenaire' },
      include: [{ model: Partenaire, as: 'partenaire' }],
    });
    if (!op) return res.status(404).json({ message: 'Demande de retrait introuvable.' });
    await op.update({ statut: 'annule', motif_refus: motif || 'Refusé par l’administration', refuse_par: req.user.id, date_validation: new Date() });

    const io = getIO();
    if (io) {
      if (op.partenaire?.user_id) {
        io.to(`user_${op.partenaire.user_id}`).emit('finances_partenaire_mises_a_jour');
      }
      io.to('dispatch').emit('retraits_mis_a_jour');
      io.to('admin').emit('retraits_mis_a_jour');
    }

    if (op.partenaire?.user_id) {
      await sendNotification({
        destinataire_id: op.partenaire.user_id,
        type: 'finance',
        titre: 'Demande de retrait refusée ⚠️',
        message: `Votre demande de retrait de ${Number(op.montant).toLocaleString('fr-FR')} FCFA a été refusée. Motif : ${motif || 'Non précisé'}.`,
      });
    }

    return res.json({ message: 'Retrait refusé. Les fonds sont restitués au solde disponible.', operation: op });
  } catch (err) {
    return res.status(500).json({ message: 'Erreur refus retrait.' });
  }
}

async function setSalaireChauffeur(req, res) {
  try {
    const { id } = req.params;
    const { salaire_fixe, commission_fixe, salaire_actif, commission_active, moto_matricule, zone_affectee } = req.body;
    const livreur = await Livreur.findByPk(id);
    if (!livreur) return res.status(404).json({ message: 'Livreur introuvable.' });

    const updates = {};
    if (salaire_fixe !== undefined) updates.salaire_fixe = parseFloat(salaire_fixe);
    if (commission_fixe !== undefined) updates.commission_fixe = parseFloat(commission_fixe);
    if (salaire_actif !== undefined) updates.salaire_actif = Boolean(salaire_actif);
    if (commission_active !== undefined) updates.commission_active = Boolean(commission_active);
    if (moto_matricule !== undefined) updates.moto_matricule = moto_matricule;
    if (zone_affectee !== undefined) updates.zone_affectee = zone_affectee;

    await livreur.update(updates);
    const io = getIO();
    if (io) {
      io.to(`user_${livreur.user_id}`).emit('salaire_mis_a_jour', updates);
      io.to(`user_${livreur.user_id}`).emit('remuneration_mise_a_jour', updates);
      io.to('admin').emit('livreurs_mis_a_jour');
      io.to('dispatch').emit('livreurs_mis_a_jour');
    }

    return res.json({ message: 'Paramètres et rémunération du chauffeur mis à jour avec succès.', livreur });
  } catch (err) {
    return res.status(500).json({ message: 'Erreur mise à jour salaire chauffeur.' });
  }
}

async function attribuerCommissionManuelle(req, res) {
  try {
    const { id } = req.params;
    const { montant, motif, livraison_id } = req.body;
    const sens = req.body?.sens === 'debit' ? 'debit' : 'credit';

    const commissionMontant = parseFloat(montant);
    if (!commissionMontant || commissionMontant <= 0) {
      return res.status(400).json({ message: 'Le montant de la commission doit être supérieur à zéro.' });
    }

    const livreur = await Livreur.findByPk(id, {
      include: [{ model: User, as: 'user' }],
    });
    if (!livreur) return res.status(404).json({ message: 'Livreur introuvable.' });

    const motifTexte = motif && motif.trim() ? motif.trim() : 'Attribution manuelle de commission par l’administration';
    let soldeAvant = 0;
    let soldeApres = 0;

    await sequelize.transaction(async (t) => {
      const caissesAvant = await calculerCaissesLivreur(livreur.id, t);
      soldeAvant = Number(caissesAvant.commission || 0);

      await CommissionChauffeur.create(
        {
          livreur_id: livreur.id,
          livraison_id: livraison_id || null,
          type_calcul: 'fixe',
          montant: sens === 'credit' ? commissionMontant : -commissionMontant,
          statut: 'valide',
          date: new Date(),
          notes: motifTexte,
        },
        { transaction: t }
      );

      const caissesApres = await calculerCaissesLivreur(livreur.id, t);
      soldeApres = Number(caissesApres.commission || 0);
      await OperationFinanciere.create(
        {
          livreur_id: livreur.id,
          livraison_id: livraison_id || null,
          type: 'commission_livreur',
          sens,
          montant: commissionMontant,
          statut: 'valide',
          motif: motifTexte,
          solde_avant: soldeAvant,
          solde_apres: soldeApres,
          cree_par: req.user.id,
        },
        { transaction: t }
      );
      await livreur.update({ solde_commissions: soldeApres }, { transaction: t });
    });

    const io = getIO();
    if (io) {
      io.to(`user_${livreur.user_id}`).emit(sens === 'credit' ? 'commission_attribuee' : 'commission_deduite', { montant: commissionMontant, motif: motifTexte });
      io.to(`user_${livreur.user_id}`).emit('commissions_mises_a_jour');
      io.to('admin').emit('livreurs_mis_a_jour');
      io.to('dispatch').emit('livreurs_mis_a_jour');
    }

    if (livreur.user_id) {
      await sendNotification({
        destinataire_id: livreur.user_id,
        type: 'finance',
        titre: sens === 'credit' ? 'Commission créditée !' : 'Déduction sur vos commissions',
        message: `${sens === 'credit' ? 'Une prime de' : 'Une déduction de'} ${commissionMontant.toLocaleString('fr-FR')} FCFA a été ${sens === 'credit' ? 'créditée' : 'appliquée'} à vos commissions. Motif : ${motifTexte}.`,
      }).catch(() => {});
    }

    return res.json({
      message: `${sens === 'credit' ? 'Prime' : 'Déduction'} de ${commissionMontant.toLocaleString('fr-FR')} FCFA appliquée à ${livreur.user?.nom || 'ce livreur'}.`,
      livreur: { ...livreur.toJSON(), solde_commissions: soldeApres },
      solde_avant: soldeAvant,
      solde_apres: soldeApres,
    });
  } catch (err) {
    console.error('Erreur attribuerCommissionManuelle:', err);
    return res.status(500).json({ message: 'Erreur lors de l’attribution de la commission.', error: err.message });
  }
}

async function ajusterGainsPartenaire(req, res) {
  try {
    const partenaire = await Partenaire.findByPk(req.params.id, { include: [{ model: User, as: 'user' }] });
    if (!partenaire) return res.status(404).json({ message: 'Partenaire introuvable.' });
    const montant = Number(req.body?.montant);
    const sens = req.body?.sens;
    const motif = String(req.body?.motif || '').trim();
    if (!Number.isFinite(montant) || montant <= 0 || !['credit', 'debit'].includes(sens) || !motif) {
      return res.status(400).json({ message: 'Montant positif, sens et motif obligatoires.' });
    }
    const operations = await OperationFinanciere.findAll({ where: { partenaire_id: partenaire.id, statut: 'valide' } });
    const soldeAvant = operations.reduce((sum, op) => {
      const value = Number(op.montant || 0);
      if (['cod_collecte', 'versement_recouvrement'].includes(op.type) && op.sens === 'credit') return sum + value;
      if (['frais_expedition', 'frais_livraison', 'reversement_partenaire'].includes(op.type)) return sum - value;
      if (op.type === 'ajustement_partenaire') return sum + (op.sens === 'credit' ? value : -value);
      return sum;
    }, 0);
    const soldeApres = soldeAvant + (sens === 'credit' ? montant : -montant);
    const operationType = sens === 'credit' ? 'versement_recouvrement' : 'ajustement_partenaire';
    const operation = await OperationFinanciere.create({ partenaire_id: partenaire.id, type: operationType, sens, montant, statut: 'valide', motif, solde_avant: soldeAvant, solde_apres: soldeApres, cree_par: req.user.id });
    await notifyPartnerDebtBalanceChange(partenaire.id, soldeAvant, soldeApres);
    const message = sens === 'credit'
      ? `Versement de ${montant.toLocaleString('fr-FR')} FCFA reçu dans votre caisse de recouvrement. Motif : ${motif}. Solde gains après opération : ${soldeApres.toLocaleString('fr-FR')} FCFA.`
      : `Débit de ${montant.toLocaleString('fr-FR')} FCFA appliqué à votre caisse des gains. Motif : ${motif}. Solde après opération : ${soldeApres.toLocaleString('fr-FR')} FCFA.`;
    if (partenaire.user_id) await sendNotification({ destinataire_id: partenaire.user_id, type: 'finance', titre: sens === 'credit' ? 'Versement reçu en caisse de recouvrement' : 'Ajustement de votre caisse', message });
    const io = getIO();
    if (io) {
      io.to(`user_${partenaire.user_id}`).emit('finances_partenaire_mises_a_jour');
      io.to('admin').emit('finances_partenaire_mises_a_jour');
      io.to('dispatch').emit('finances_partenaire_mises_a_jour');
    }
    return res.json({ message, operation, solde_avant: soldeAvant, solde_apres: soldeApres });
  } catch (err) {
    console.error('Erreur ajustement partenaire:', err);
    return res.status(500).json({ message: 'Impossible d’ajuster la caisse du partenaire.' });
  }
}

async function getRetraitsCommissionsLivreurs(req, res) {
  try {
    const retraits = await OperationFinanciere.findAll({
      where: { type: 'retrait_commission_livreur' },
      include: [
        {
          model: Livreur,
          as: 'livreur',
          // Le téléphone appartient au modèle Livreur; users ne possède pas cette colonne.
          include: [{ model: User, as: 'user', attributes: ['id', 'nom', 'email'] }],
        },
      ],
      order: [['created_at', 'DESC']],
    });
    return res.json(retraits);
  } catch (err) {
    console.error('Erreur getRetraitsCommissionsLivreurs:', err);
    return res.status(500).json({ message: 'Erreur chargement des retraits de commissions.' });
  }
}

async function getAdminNotifications(req, res) {
  try {
    const notifications = await Notification.findAll({ where: { destinataire_id: req.user.id }, order: [['created_at', 'DESC']], limit: 100 });
    return res.json(notifications);
  } catch (err) {
    console.error('Erreur getAdminNotifications:', err);
    return res.status(500).json({ message: 'Erreur chargement des notifications.' });
  }
}

async function deleteAdminNotification(req, res) {
  try {
    const deleted = await Notification.destroy({ where: { id: req.params.id, destinataire_id: req.user.id } });
    if (!deleted) return res.status(404).json({ message: 'Notification introuvable.' });
    return res.json({ message: 'Notification supprimée.' });
  } catch (err) {
    console.error('Erreur deleteAdminNotification:', err);
    return res.status(500).json({ message: 'Erreur suppression notification.' });
  }
}

async function validerRetraitCommissionLivreur(req, res) {
  try {
    const { id } = req.params;
    const { reference_transaction, note } = req.body || {};
    const op = await OperationFinanciere.findOne({
      where: { id, type: 'retrait_commission_livreur' },
      include: [
        {
          model: Livreur,
          as: 'livreur',
          include: [{ model: User, as: 'user' }],
        },
      ],
    });

    if (!op) return res.status(404).json({ message: 'Demande de retrait introuvable.' });
    if (op.statut === 'valide') return res.status(400).json({ message: 'Ce retrait a déjà été validé.' });

    const livreur = op.livreur;
    if (!livreur) return res.status(404).json({ message: 'Profil livreur introuvable.' });

    let motifFinal = op.motif || 'Retrait de commissions livreur';
    if (reference_transaction && reference_transaction.trim()) {
      motifFinal += ` [Réf Virement: ${reference_transaction.trim()}]`;
    }
    if (note && note.trim()) {
      motifFinal += ` (${note.trim()})`;
    }

    await sequelize.transaction(async (t) => {
      const opUpdate = { statut: 'valide', motif: motifFinal, date_validation: new Date() };
      if (req.file) {
        opUpdate.justificatif_path = `/uploads/${req.file.filename}`;
      }
      await op.update(opUpdate, { transaction: t });
      const retraitSalaire = await VersementSalaire.findOne({ where: { livreur_id: livreur.id, reference_paiement: `retrait-global:${op.id}`, statut: 'en_attente' }, transaction: t, lock: t.LOCK.UPDATE });
      const montant = Math.max(0, Number(op.montant) - Number(retraitSalaire?.montant || 0));
      const nouveauSolde = Math.max(0, Number(livreur.solde_commissions || 0) - montant);
      await livreur.update({ solde_commissions: nouveauSolde }, { transaction: t });
      if (retraitSalaire) await retraitSalaire.update({ statut: 'paye', date_versement: new Date() }, { transaction: t });
    });

    const io = getIO();
    if (io) {
      if (livreur.user_id) {
        io.to(`user_${livreur.user_id}`).emit('retrait_commission_valide', { montant: op.montant });
        io.to(`user_${livreur.user_id}`).emit('commissions_mises_a_jour');
      }
      io.to('admin').emit('retraits_commissions_mis_a_jour');
      io.to('dispatch').emit('retraits_commissions_mis_a_jour');
    }

    if (livreur.user_id) {
      await sendNotification({
        destinataire_id: livreur.user_id,
        type: 'finance',
        titre: 'Retrait de commissions validé !',
        message: `Votre demande de retrait de ${Number(op.montant).toLocaleString('fr-FR')} FCFA a été validée. Le virement a été envoyé.`,
      }).catch(() => {});
    }

    return res.json({ message: 'Retrait validé avec succès. Le solde du livreur a été débité.', operation: op });
  } catch (err) {
    console.error('Erreur validerRetraitCommissionLivreur:', err);
    return res.status(500).json({ message: 'Erreur validation retrait commission.' });
  }
}

async function refuserRetraitCommissionLivreur(req, res) {
  try {
    const { id } = req.params;
    const { motif } = req.body;
    const op = await OperationFinanciere.findOne({
      where: { id, type: 'retrait_commission_livreur' },
      include: [{ model: Livreur, as: 'livreur', include: [{ model: User, as: 'user' }] }],
    });

    if (!op) return res.status(404).json({ message: 'Demande de retrait introuvable.' });
    if (op.statut === 'valide') return res.status(400).json({ message: 'Impossible de refuser un retrait déjà validé.' });

    await op.update({
      statut: 'annule', date_validation: new Date(),
      motif_refus: motif || 'Coordonnées non conformes',
      refuse_par: req.user.id,
    });
    await VersementSalaire.update({ statut: 'annule' }, { where: { livreur_id: op.livreur_id, reference_paiement: `retrait-global:${op.id}`, statut: 'en_attente' } });

    const io = getIO();
    if (io) {
      if (op.livreur?.user_id) {
        io.to(`user_${op.livreur.user_id}`).emit('retrait_commission_refuse', { montant: op.montant, motif });
        io.to(`user_${op.livreur.user_id}`).emit('commissions_mises_a_jour');
      }
      io.to('admin').emit('retraits_commissions_mis_a_jour');
      io.to('dispatch').emit('retraits_commissions_mis_a_jour');
    }

    if (op.livreur?.user_id) {
      await sendNotification({
        destinataire_id: op.livreur.user_id,
        type: 'finance',
        titre: 'Demande de retrait refusée',
        message: `Votre demande de retrait de ${Number(op.montant).toLocaleString('fr-FR')} FCFA a été refusée. Motif : ${motif || 'Non précisé'}. Les fonds restent disponibles sur votre compte.`,
      }).catch(() => {});
    }

    return res.json({ message: 'Retrait refusé. Le solde de commissions reste intact.', operation: op });
  } catch (err) {
    console.error('Erreur refuserRetraitCommissionLivreur:', err);
    return res.status(500).json({ message: 'Erreur refus retrait commission.' });
  }
}

async function creerVersementSalaire(req, res) {
  try {
    const { id } = req.params;
    const { montant, periode, mode_paiement, reference_paiement } = req.body;
    const livreur = await Livreur.findByPk(id);
    if (!livreur) return res.status(404).json({ message: 'Livreur introuvable.' });

    const versement = await VersementSalaire.create({
      livreur_id: livreur.id,
      montant: parseFloat(montant || livreur.salaire_fixe || 75000),
      periode: periode || 'Période en cours',
      mode_paiement: mode_paiement || 'Virement / Mobile Money',
      reference_paiement: reference_paiement || null,
      statut: 'paye',
      cree_par: req.user.id,
    });

    const io = getIO();
    if (io && livreur.user_id) io.to(`user_${livreur.user_id}`).emit('salaire_mis_a_jour');
    if (livreur.user_id) {
      await sendNotification({
        destinataire_id: livreur.user_id,
        type: 'finance',
        titre: 'Salaire versé 💰',
        message: `L’administration a versé ${Number(versement.montant).toLocaleString('fr-FR')} FCFA pour ${versement.periode || 'la période en cours'} via ${versement.mode_paiement || 'Virement / Mobile Money'}. Votre caisse salaire a été mise à jour.`,
      });
    }

    return res.status(201).json({ message: 'Versement de salaire enregistré.', versement });
  } catch (err) {
    return res.status(500).json({ message: 'Erreur création versement salaire.' });
  }
}

async function ajouterJustificatifVersementSalaire(req, res) {
  try {
    if (!req.file) return res.status(400).json({ message: 'Aucune capture reçue.' });
    const versement = await VersementSalaire.findByPk(req.params.versementId);
    if (!versement) return res.status(404).json({ message: 'Versement de salaire introuvable.' });
    await versement.update({ justificatif_path: `/uploads/${req.file.filename}` });
    return res.json({ message: 'Capture du versement enregistrée.', versement });
  } catch (err) {
    console.error('Erreur ajout justificatif versement salaire:', err);
    return res.status(500).json({ message: 'Impossible d’enregistrer la capture du versement.' });
  }
}

async function modifierUtilisateur(req, res) {
  try {
    const { id } = req.params;
    const { nom, email, role, statut, telephone, mot_de_passe } = req.body;
    const user = await User.findByPk(id, {
      include: [
        { model: Partenaire, as: 'partenaire' },
        { model: Livreur, as: 'livreur' },
      ],
    });
    if (!user) return res.status(404).json({ message: 'Utilisateur introuvable.' });

    if (nom) user.nom = nom.trim();
    if (email) user.email = email.trim().toLowerCase();
    if (role) user.role = role;
    if (statut) user.statut = statut;
    if (mot_de_passe && mot_de_passe.trim()) {
      user.mot_de_passe = mot_de_passe.trim();
    }
    await user.save();

    if (telephone) {
      if (user.role === 'livreur' && user.livreur) {
        await user.livreur.update({ telephone: telephone.trim() });
      } else if (user.role === 'partenaire' && user.partenaire) {
        await user.partenaire.update({ telephone: telephone.trim() });
      }
    }

    const updatedUser = await User.findByPk(id, {
      include: [
        { model: Partenaire, as: 'partenaire' },
        { model: Livreur, as: 'livreur' },
      ],
    });

    return res.json({ message: 'Compte mis à jour avec succès.', user: updatedUser });
  } catch (err) {
    console.error('Erreur modifierUtilisateur:', err);
    return res.status(500).json({ message: 'Erreur lors de la modification du compte.', error: err.message });
  }
}

async function getParametres(req, res) {
  try {
    const params = await Parametre.findAll();
    const map = {};
    params.forEach((p) => {
      map[p.cle] = p.valeur;
    });

    return res.json({
      assistance_whatsapp: map.assistance_whatsapp || '+237 600 00 00 00',
      delai_confirmation_minutes: Number(map.delai_confirmation_minutes || 2),
      delai_livraison_minutes: Number(map.delai_livraison_minutes || 60),
      rappel_heure_avant_minutes: Number(map.rappel_heure_avant_minutes || 30),
      delai_rappel_injoignable_minutes: Number(map.delai_rappel_injoignable_minutes || 30),
      lieux_livraison: (() => { try { return JSON.parse(map.lieux_livraison || '[{"nom":"Arrondissement Douala 1er","prix_livraison":1500,"quartiers":[]},{"nom":"Arrondissement Douala 2e","prix_livraison":1500,"quartiers":[]},{"nom":"Arrondissement Douala 3e","prix_livraison":1500,"quartiers":[]},{"nom":"Arrondissement Douala 4e","prix_livraison":1500,"quartiers":[]},{"nom":"Arrondissement Douala 5e","prix_livraison":1500,"quartiers":[]}]'); } catch (_) { return []; } })(),
      promotions_livraison: (() => { try { return JSON.parse(map.promotions_livraison || '[]'); } catch (_) { return []; } })(),
      tarifs_promotionnels: (() => { try { return JSON.parse(map.tarifs_promotionnels || '{}'); } catch (_) { return {}; } })(),
    });
  } catch (err) {
    console.error('Erreur getParametres:', err);
    return res.status(500).json({ message: 'Erreur chargement des paramètres.' });
  }
}

async function updateParametres(req, res) {
  try {
    const { assistance_whatsapp, delai_confirmation_minutes, delai_livraison_minutes, rappel_heure_avant_minutes, delai_rappel_injoignable_minutes, lieux_livraison, promotions_livraison, tarifs_promotionnels } = req.body;

    if (assistance_whatsapp !== undefined) {
      await Parametre.upsert({
        cle: 'assistance_whatsapp',
        valeur: String(assistance_whatsapp).trim(),
        description: 'Numéro WhatsApp pour le support et assistance client Danni Express',
      });
    }

    for (const [cle, valeur, description] of [
      ['delai_confirmation_minutes', delai_confirmation_minutes, 'Délai avant confirmation de prise en charge par un chauffeur (minutes)'],
      ['delai_livraison_minutes', delai_livraison_minutes, 'Délai cible de livraison après confirmation par le chauffeur (minutes)'],
      ['rappel_heure_avant_minutes', rappel_heure_avant_minutes, 'Délai du rappel avant l’heure souhaitée de livraison (minutes)'],
      ['delai_rappel_injoignable_minutes', delai_rappel_injoignable_minutes, 'Délai avant rappel si le client reste injoignable (minutes)'],
      ['lieux_livraison', lieux_livraison, 'Arrondissements, quartiers et tarifs de livraison'],
      ['promotions_livraison', promotions_livraison, 'Tarifs promotionnels de livraison par partenaire et période'],
      ['tarifs_promotionnels', tarifs_promotionnels, 'Grille des tarifs promotionnels de livraison'],
    ]) {
      if (valeur !== undefined) {
        const defaults = { delai_confirmation_minutes: 2, delai_livraison_minutes: 60, rappel_heure_avant_minutes: 30, delai_rappel_injoignable_minutes: 30 };
        const parsed = cle.endsWith('_minutes') ? Math.max(1, Number(valeur) || defaults[cle] || 30) : valeur;
        await Parametre.upsert({ cle, valeur: typeof parsed === 'object' ? JSON.stringify(parsed) : String(parsed), description });
      }
    }

    return res.json({ message: 'Paramètres mis à jour avec succès.' });
  } catch (err) {
    console.error('Erreur updateParametres:', err);
    return res.status(500).json({ message: 'Erreur enregistrement des paramètres.', error: err.message });
  }
}


async function getJournalMouvementsFinanciers(req, res) {
  try {
    const { OperationFinanciere, VersementLivreur, Partenaire, Livreur, User } = require('../models');
    const operations = await OperationFinanciere.findAll({
      include: [
        { model: Partenaire, as: 'partenaire', include: [{ model: User, as: 'user', attributes: ['id', 'nom', 'email'] }] },
        { model: Livreur, as: 'livreur', include: [{ model: User, as: 'user', attributes: ['id', 'nom', 'email'] }] },
        { model: User, as: 'validateur', attributes: ['id', 'nom', 'role'] },
        { model: User, as: 'refuseur', attributes: ['id', 'nom', 'role'] },
        { model: User, as: 'createur', attributes: ['id', 'nom', 'role'] },
      ],
      order: [['created_at', 'DESC']],
      limit: 300,
    });

    const versements = await VersementLivreur.findAll({
      include: [
        { model: Livreur, as: 'livreur', include: [{ model: User, as: 'user', attributes: ['id', 'nom', 'email'] }] },
        { model: User, as: 'validateur', attributes: ['id', 'nom', 'role'] },
      ],
      order: [['created_at', 'DESC']],
      limit: 150,
    });

    const journal = [];

    operations.forEach((op) => {
      let typeLabel = op.type;
      let categorie = 'Autre';
      if (op.type === 'reversement_partenaire') {
        typeLabel = 'Retrait Partenaire (Gains)';
        categorie = 'Retrait Partenaire';
      } else if (op.type === 'retrait_commission_livreur') {
        typeLabel = 'Retrait Commission Livreur';
        categorie = 'Retrait Livreur';
      } else if (op.type === 'ajustement_partenaire') {
        typeLabel = `Ajustement Partenaire (${op.sens === 'credit' ? 'Crédit' : 'Débit'})`;
        categorie = 'Ajustement Partenaire';
      } else if (op.type === 'ajustement_livreur') {
        typeLabel = `Ajustement Livreur (${op.sens === 'credit' ? 'Crédit' : 'Débit'})`;
        categorie = 'Ajustement Livreur';
      } else if (op.type === 'versement_recouvrement') {
        typeLabel = 'Versement caisse de recouvrement';
        categorie = 'Versement Partenaire';
      } else if (op.type === 'cod_collecte') {
        typeLabel = 'Encaissement COD Client';
        categorie = 'Livraison';
      } else if (op.type === 'frais_livraison') {
        typeLabel = 'Frais de Livraison';
        categorie = 'Livraison';
      }

      const cibleNom = op.partenaire?.raison_sociale || op.partenaire?.user?.nom || op.livreur?.user?.nom || 'Non spécifié';
      const cibleRole = op.partenaire ? 'Partenaire' : (op.livreur ? 'Livreur' : 'Système');
      const cibleVille = op.partenaire?.ville || op.livreur?.zone_affectee || '';
      const cibleTel = op.partenaire?.telephone || op.partenaire?.user?.telephone || op.livreur?.telephone || op.livreur?.user?.telephone || '';

      let operateur = 'Automatique / Système';
      if (op.statut === 'valide' && op.validateur) {
        operateur = `${op.validateur.nom} (${op.validateur.role})`;
      } else if (op.statut === 'annule' && op.refuseur) {
        operateur = `${op.refuseur.nom} (${op.refuseur.role})`;
      } else if (op.createur) {
        operateur = `${op.createur.nom} (${op.createur.role})`;
      }

      journal.push({
        id: `OP-${op.id}`,
        raw_id: op.id,
        source: 'operation',
        reference: `#OP-${String(op.id).padStart(4, '0')}`,
        type: typeLabel,
        categorie,
        sens: op.sens,
        montant: Number(op.montant),
        solde_avant: op.solde_avant !== null ? Number(op.solde_avant) : null,
        solde_apres: op.solde_apres !== null ? Number(op.solde_apres) : null,
        statut: op.statut,
        date: op.date_validation || op.created_at,
        date_creation: op.created_at,
        date_validation: op.date_validation,
        cible_nom: cibleNom,
        cible_role: cibleRole,
        cible_ville: cibleVille,
        cible_telephone: cibleTel,
        operateur,
        motif: op.motif || (op.statut === 'annule' ? `Refusé : ${op.motif_refus || 'Non précisé'}` : ''),
        motif_refus: op.motif_refus,
        justificatif_path: op.justificatif_path,
      });
    });

    versements.forEach((v) => {
      const cibleNom = v.livreur?.user?.nom || `Livreur #${v.livreur_id}`;
      const operateur = v.validateur ? `${v.validateur.nom} (${v.validateur.role})` : 'En attente';

      journal.push({
        id: `VER-${v.id}`,
        raw_id: v.id,
        source: 'versement',
        reference: `#VER-${String(v.id).padStart(4, '0')}`,
        type: 'Versement Caisse Livreur',
        categorie: 'Versement Caisse',
        sens: 'debit',
        montant: Number(v.montant_net),
        solde_avant: null,
        solde_apres: null,
        statut: v.statut,
        date: v.date_validation || v.date_demande || v.created_at,
        date_creation: v.date_demande || v.created_at,
        date_validation: v.date_validation,
        cible_nom: cibleNom,
        cible_role: 'Livreur',
        cible_ville: v.livreur?.zone_affectee || '',
        cible_telephone: v.livreur?.telephone || v.livreur?.user?.telephone || '',
        operateur,
        motif: `Versement caisse (Recouv: ${Number(v.montant_recouvrement || 0).toLocaleString('fr-FR')} - Frais: ${Number(v.montant_frais || 0).toLocaleString('fr-FR')})`,
        motif_refus: v.motif_refus,
        justificatif_path: v.justificatif_path,
      });
    });

    journal.sort((a, b) => new Date(b.date) - new Date(a.date));
    return res.json(journal);
  } catch (err) {
    console.error('Erreur getJournalMouvementsFinanciers:', err);
    return res.status(500).json({ message: 'Erreur lors du chargement du journal financier.' });
  }
}

module.exports = {
  getJournalMouvementsFinanciers,
  modifierUtilisateur,
  getParametres,
  updateParametres,
  getDepensesLivreurs,
  refuserDepenseLivreur,
  getDashboardStats,
  getInscriptions,
  approuverInscription,
  rejeterInscription,
  suspendreInscription,
  getLivreurs,
  getLivraisons,
  getPartenairesStocks,
  getRapportQuotidien,
  getLivraisonsMensuelles,
  attribuerLivraison,
  diffuserLivraison,
  getDemandesClients,
  getLitiges,
  resoudreLitige,
  getRetraitsPartenaires,
  validerRetrait,
  refuserRetrait,
  setSalaireChauffeur,
  creerVersementSalaire,
  ajouterJustificatifVersementSalaire,
  attribuerCommissionManuelle,
  ajusterGainsPartenaire,
  getRetraitsCommissionsLivreurs,
  getAdminNotifications,
  deleteAdminNotification,
  validerRetraitCommissionLivreur,
  refuserRetraitCommissionLivreur,
};
