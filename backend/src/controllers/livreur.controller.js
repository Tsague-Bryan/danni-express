const { Op } = require('sequelize');
const {
  sequelize,
  Livreur,
  Livraison,
  LivraisonCandidature,
  StatutHistorique,
  Facture,
  Notification,
  Partenaire,
  User,
  Stock,
  StockLivreur,
  AttributionStock,
  MouvementStock,
  OperationFinanciere,
  ConsommationMoto,
  VersementSalaire,
  VersementLivreur,
  CommissionChauffeur,
  Message,
  DemandeRamassage,
  TransfertStockLivreur,
  Parametre,
} = require('../models');
const { generateFactureNumber } = require('../utils/generateFacture');
const { sendNotification, sendNotificationToRole } = require('../services/notification.service');
const { notifyPartnerDebtTransition } = require('../services/finance.service');
const { getCurrentArticlePhotos } = require('../utils/currentArticlePhotos');
const { getIO } = require('../config/socket');
const { generateInvoicePDF } = require('../services/pdf.service');
const { calculerCaissesLivreur } = require('../services/driverCash.service');

async function refreshDriverAvailability(livreurId, transaction) {
  const activeCourses = await Livraison.count({
    where: { livreur_id: livreurId, statut: { [Op.in]: ['attribuee', 'en_cours'] } },
    transaction,
  });
  const activePickups = await DemandeRamassage.count({
    where: { livreur_id: livreurId, statut: 'en_attente', stock_cree: false },
    transaction,
  });
  await Livreur.update({ disponible: activeCourses === 0 && activePickups === 0 }, { where: { id: livreurId }, transaction });
}

async function resolveLivreur(req) {
  if (req.user?.livreur) return req.user.livreur;
  if (req.user?.id) {
    return await Livreur.findOne({ where: { user_id: req.user.id } });
  }
  return null;
}

async function updateMonProfil(req, res) {
  const transaction = await sequelize.transaction();
  try {
    const livreur = await resolveLivreur(req);
    if (!livreur) {
      await transaction.rollback();
      return res.status(404).json({ message: 'Profil livreur introuvable.' });
    }

    const nom = String(req.body.nom || '').trim();
    const email = String(req.body.email || '').trim().toLowerCase();
    const telephone = String(req.body.telephone || '').replace(/\D/g, '');
    const typeVehicule = String(req.body.type_vehicule || livreur.type_vehicule);
    const numeroPermis = String(req.body.numero_permis || '').trim();
    const zonesCouverture = String(req.body.zones_couverture || '').trim();
    const allowedVehicles = ['moto', 'voiture', 'camionnette', 'velo'];

    if (!nom || !email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      await transaction.rollback();
      return res.status(400).json({ message: 'Veuillez saisir un nom et une adresse e-mail valides.' });
    }
    if (telephone.length !== 9) {
      await transaction.rollback();
      return res.status(400).json({ message: 'Le téléphone doit comporter exactement 9 chiffres.' });
    }
    if (!allowedVehicles.includes(typeVehicule)) {
      await transaction.rollback();
      return res.status(400).json({ message: 'Type de véhicule invalide.' });
    }

    const emailOwner = await User.findOne({ where: { email, id: { [Op.ne]: req.user.id } }, transaction });
    if (emailOwner) {
      await transaction.rollback();
      return res.status(409).json({ message: 'Cette adresse e-mail est déjà utilisée.' });
    }

    const currentPassword = String(req.body.mot_de_passe_actuel || '');
    const newPassword = String(req.body.nouveau_mot_de_passe || '');
    if (newPassword) {
      if (!currentPassword || !(await req.user.comparePassword(currentPassword))) {
        await transaction.rollback();
        return res.status(400).json({ message: 'Le mot de passe actuel est incorrect.' });
      }
      if (newPassword.length < 8 || !/[a-zA-Z]/.test(newPassword) || !/[0-9]/.test(newPassword)) {
        await transaction.rollback();
        return res.status(400).json({ message: 'Le nouveau mot de passe doit contenir au moins 8 caractères, une lettre et un chiffre.' });
      }
    }

    await req.user.update({
      nom,
      email,
      ...(newPassword ? { mot_de_passe: newPassword } : {}),
    }, { transaction });
    await livreur.update({
      telephone,
      type_vehicule: typeVehicule,
      numero_permis: numeroPermis || null,
      zones_couverture: zonesCouverture || null,
    }, { transaction });
    await transaction.commit();

    const updatedUser = await User.findByPk(req.user.id, {
      attributes: { exclude: ['mot_de_passe', 'refresh_token'] },
      include: [{ model: Livreur, as: 'livreur' }],
    });
    return res.json({ message: 'Vos paramètres ont été enregistrés.', user: updatedUser, profil: updatedUser.livreur });
  } catch (err) {
    if (!transaction.finished) await transaction.rollback();
    console.error('Erreur updateMonProfil:', err);
    return res.status(500).json({ message: 'Impossible d’enregistrer vos paramètres.', error: err.message });
  }
}

// 1. Données complètes du Dashboard Chauffeur (4 KPI + Profil + Alertes)
async function getDashboardData(req, res) {
  try {
    const livreur = await resolveLivreur(req);
    if (!livreur) return res.status(404).json({ message: 'Profil livreur introuvable.' });

    const operations = await OperationFinanciere.findAll({
      where: { livreur_id: livreur.id },
      order: [['created_at', 'DESC']],
    });

    // KPI 1 : Total recouvrement encaissé (COD sur livraisons livrées)
    const recouvrementBrut = operations
      .filter((o) => o.type === 'cod_collecte' && o.statut === 'valide' && o.sens === 'credit')
      .reduce((sum, o) => sum + Number(o.montant), 0);

    // KPI 3 : Total des dépenses (dépenses déclarées comptées immédiatement, retirées si refusées)
    const totalDepenses = operations
      .filter((o) => o.type === 'depense_livreur' && o.statut === 'valide' && o.sens === 'debit')
      .reduce((sum, o) => sum + Number(o.montant), 0);

    // KPI 4 : Montant à verser = recouvrement encaissé - frais de livraison perçus (dépenses exclues de ce calcul)
    const versementsValides = await VersementLivreur.findAll({ where: { livreur_id: livreur.id, statut: 'valide' } });
    const recouvrementEncaisse = recouvrementBrut - versementsValides.reduce((sum, item) => sum + Number(item.montant_recouvrement), 0);
    const montantAVerser = recouvrementEncaisse - totalDepenses;

    // Livraisons actives du jour pour la tournée
    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);

    const livraisonsAujourdhui = await Livraison.findAll({
      where: {
        livreur_id: livreur.id,
      },
      include: [
        { model: Stock, as: 'stock' },
        { model: Partenaire, as: 'partenaire' },
      ],
      order: [['created_at', 'DESC']],
    });

    const coursesATraiterCount = livraisonsAujourdhui.filter(
      (l) => l.statut === 'attribuee' || l.statut === 'en_cours'
    ).length;

    return res.json({
      kpis: {
        recouvrement_encaisse: recouvrementEncaisse,
        frais_livraison_percus: 0,
        total_depenses: totalDepenses,
        montant_a_verser: montantAVerser,
      },
      chauffeur: {
        id: livreur.id,
        nom: req.user.nom,
        email: req.user.email,
        telephone: livreur.telephone,
        moto_matricule: livreur.moto_matricule || 'Moto #04',
        batterie_pct: livreur.batterie_pct ?? 92,
        zone_affectee: livreur.zone_affectee || 'Zone Douala Nord',
        salaire_fixe: Number(livreur.salaire_fixe || 75000),
        commission_fixe: Number(livreur.commission_fixe || 500),
        commission_active: livreur.commission_active,
        solde_commissions: Number(livreur.solde_commissions || 0),
        disponible: livreur.disponible,
        nb_livraisons: livreur.nb_livraisons,
      },
      courses_a_traiter_count: coursesATraiterCount,
      total_missions: livraisonsAujourdhui.length,
    });
  } catch (err) {
    console.error('Erreur getDashboardData:', err);
    return res.status(500).json({ message: 'Erreur lors du chargement du tableau de bord chauffeur.' });
  }
}

async function getMesRamassages(req, res) {
  try {
    const livreur = await resolveLivreur(req);
    if (!livreur) return res.status(404).json({ message: 'Profil livreur introuvable.' });
    const demandes = await DemandeRamassage.findAll({
      where: {
        statut: 'en_attente',
        stock_cree: false,
        [Op.or]: [
          { livreur_id: livreur.id },
          { transfert_vers_livreur_id: livreur.id, transfert_statut: 'en_attente' },
        ],
      },
      include: [
        { model: Partenaire, as: 'partenaire', include: [{ model: User, as: 'user', attributes: ['id', 'nom'] }] },
        { model: Livreur, as: 'transfertDepuisLivreur', include: [{ model: User, as: 'user', attributes: ['id', 'nom'] }] },
      ],
      order: [['created_at', 'DESC']],
    });
    const timerSettings = await Parametre.findAll({
      where: { cle: { [Op.in]: ['delai_confirmation_minutes', 'delai_livraison_minutes'] } },
      raw: true,
    });
    const timerMap = Object.fromEntries(timerSettings.map((setting) => [setting.cle, Number(setting.valeur)]));
    const confirmationMinutes = Math.max(1, timerMap.delai_confirmation_minutes || 2);
    const deliveryMinutes = Math.max(1, timerMap.delai_livraison_minutes || 60);
    return res.json(demandes.map((demande) => {
      const data = demande.toJSON();
      return {
        ...data,
        transfert_recu: Number(demande.transfert_vers_livreur_id) === Number(livreur.id) && demande.transfert_statut === 'en_attente',
        date_attribution_ramassage: data.updated_at || data.created_at,
        delai_confirmation_minutes: confirmationMinutes,
        delai_livraison_minutes: deliveryMinutes,
      };
    }));
  } catch (err) {
    console.error('Erreur getMesRamassages:', err);
    return res.status(500).json({ message: 'Erreur chargement des ramassages.' });
  }
}

async function transmettreRamassage(req, res) {
  try {
    const ancienLivreur = await resolveLivreur(req);
    if (!ancienLivreur) return res.status(404).json({ message: 'Profil livreur introuvable.' });
    const { nouveau_livreur_id, motif } = req.body;
    if (!nouveau_livreur_id) return res.status(400).json({ message: 'Veuillez sélectionner un livreur ou le Dispatch.' });

    const demande = await DemandeRamassage.findOne({
      where: { id: req.params.id, livreur_id: ancienLivreur.id, statut: 'en_attente', stock_cree: false },
      include: [{ model: Partenaire, as: 'partenaire' }],
    });
    if (!demande) return res.status(404).json({ message: 'Ramassage introuvable ou non attribué à ce livreur.' });
    if (demande.transfert_statut === 'en_attente') {
      return res.status(409).json({ message: 'Un transfert est déjà en attente pour ce ramassage.' });
    }

    const motifTexte = String(motif || '').trim() || 'Empêchement du livreur';
    const io = getIO();
    const isDispatch = nouveau_livreur_id === 'dispatch';
    let destinataire = null;

    if (!isDispatch) {
      if (Number(nouveau_livreur_id) === Number(ancienLivreur.id)) {
        return res.status(400).json({ message: 'Impossible de vous transmettre le ramassage à vous-même.' });
      }
      destinataire = await Livreur.findByPk(nouveau_livreur_id, { include: [{ model: User, as: 'user', attributes: ['id', 'nom', 'statut'] }] });
      if (!destinataire || !destinataire.user || destinataire.user.statut !== 'actif') {
        return res.status(404).json({ message: 'Le livreur sélectionné est introuvable ou inactif.' });
      }
    }

    if (isDispatch) {
      await demande.update({
        livreur_id: null,
        reception_confirmee_livreur: false,
        reception_date_livreur: null,
        transfert_statut: 'aucun',
        transfert_vers_livreur_id: null,
        transfert_depuis_livreur_id: ancienLivreur.id,
        transfert_motif: motifTexte.slice(0, 255),
        transfert_date: new Date(),
      });
      await refreshDriverAvailability(ancienLivreur.id);
      const payload = { demande_id: demande.id, statut: demande.statut, livreur_id: null, ancien_livreur_id: ancienLivreur.id, motif: motifTexte, demande };
      if (io) {
        io.to(`user_${req.user.id}`).emit('statut_ramassage_change', payload);
        io.to('dispatch').emit('statut_ramassage_change', payload);
        io.to('admin').emit('statut_ramassage_change', payload);
        if (demande.partenaire?.user_id) io.to(`user_${demande.partenaire.user_id}`).emit('statut_ramassage_change', payload);
      }
      await sendNotificationToRole({
        role: 'dispatch',
        type: 'ramassage_transmis_dispatch',
        titre: 'Ramassage remis au Dispatch',
        message: `${req.user.nom} a remis le ramassage de ${demande.nom_produit} au Dispatch. Motif : ${motifTexte}`,
      });
      return res.json({ message: 'Le ramassage a été remis au Dispatch pour réattribution.', demande });
    }

    await demande.update({
      transfert_statut: 'en_attente',
      transfert_vers_livreur_id: destinataire.id,
      transfert_depuis_livreur_id: ancienLivreur.id,
      transfert_motif: motifTexte.slice(0, 255),
      transfert_date: new Date(),
    });
    const payload = {
      demande_id: demande.id,
      partenaire_id: demande.partenaire_id,
      nom_produit: demande.nom_produit,
      ancien_livreur_id: ancienLivreur.id,
      ancien_livreur_nom: req.user.nom || `Livreur #${ancienLivreur.id}`,
      destinataire_livreur_id: destinataire.id,
      motif: motifTexte,
      demande,
    };
    if (io) {
      io.to(`user_${destinataire.user_id}`).emit('transfert_ramassage_recu', payload);
      io.to(`user_${destinataire.user_id}`).emit('statut_ramassage_change', payload);
      io.to(`user_${req.user.id}`).emit('statut_ramassage_change', payload);
      io.to('dispatch').emit('statut_ramassage_change', payload);
      io.to('admin').emit('statut_ramassage_change', payload);
      if (demande.partenaire?.user_id) io.to(`user_${demande.partenaire.user_id}`).emit('statut_ramassage_change', payload);
    }
    await sendNotification({
      destinataire_id: destinataire.user_id,
      type: 'ramassage',
      titre: 'Demande de transfert de ramassage',
      message: `${payload.ancien_livreur_nom} souhaite vous transférer le ramassage de ${demande.nom_produit}. Motif : ${motifTexte}.`,
    }).catch(() => {});
    return res.json({ message: `Demande de transfert envoyée à ${destinataire.user?.nom || 'votre collègue'}. Le ramassage lui sera attribué après son acceptation.`, demande });
  } catch (err) {
    console.error('Erreur transmettreRamassage:', err);
    return res.status(500).json({ message: 'Erreur lors de la transmission du ramassage.' });
  }
}

async function repondreTransfertRamassage(req, res) {
  try {
    const livreur = await resolveLivreur(req);
    if (!livreur) return res.status(404).json({ message: 'Profil livreur introuvable.' });
    const demande = await DemandeRamassage.findOne({
      where: {
        id: req.params.id,
        transfert_vers_livreur_id: livreur.id,
        transfert_statut: 'en_attente',
        statut: 'en_attente',
        stock_cree: false,
      },
      include: [
        { model: Partenaire, as: 'partenaire' },
        { model: Livreur, as: 'transfertDepuisLivreur', include: [{ model: User, as: 'user', attributes: ['id', 'nom'] }] },
      ],
    });
    if (!demande) return res.status(404).json({ message: 'Demande de transfert introuvable ou déjà traitée.' });

    const ancienLivreur = demande.transfertDepuisLivreur;
    const ancienNom = ancienLivreur?.user?.nom || `Livreur #${demande.transfert_depuis_livreur_id}`;
    const nouveauNom = req.user.nom || `Livreur #${livreur.id}`;
    const io = getIO();

    if (req.body.action === 'refuser') {
      await demande.update({ transfert_statut: 'refuse' });
      const payload = { demande_id: demande.id, partenaire_id: demande.partenaire_id, transfert_statut: 'refuse', livreur_id: demande.livreur_id, demande };
      if (io) {
        if (ancienLivreur?.user_id) io.to(`user_${ancienLivreur.user_id}`).emit('statut_ramassage_change', payload);
        io.to(`user_${req.user.id}`).emit('statut_ramassage_change', payload);
        io.to('dispatch').emit('statut_ramassage_change', payload);
        io.to('admin').emit('statut_ramassage_change', payload);
        if (demande.partenaire?.user_id) io.to(`user_${demande.partenaire.user_id}`).emit('statut_ramassage_change', payload);
      }
      if (ancienLivreur?.user_id) await sendNotification({
        destinataire_id: ancienLivreur.user_id,
        type: 'ramassage',
        titre: 'Transfert de ramassage refusé',
        message: `${nouveauNom} a refusé le transfert du ramassage de ${demande.nom_produit}.`,
      }).catch(() => {});
      return res.json({ message: 'Transfert refusé. Le ramassage reste attribué à son livreur actuel.', demande });
    }

    if (req.body.action !== 'accepter') return res.status(400).json({ message: 'Action invalide.' });
    await demande.update({
      livreur_id: livreur.id,
      transfert_statut: 'accepte',
      reception_confirmee_livreur: false,
      reception_date_livreur: null,
      frais_ramassage_encaisse: false,
    });
    if (ancienLivreur) await refreshDriverAvailability(ancienLivreur.id);
    await refreshDriverAvailability(livreur.id);
    const payload = { demande_id: demande.id, partenaire_id: demande.partenaire_id, livreur_id: livreur.id, nouveau_livreur_id: livreur.id, nouveau_livreur_nom: nouveauNom, ancien_livreur_nom: ancienNom, demande };
    if (io) {
      if (ancienLivreur?.user_id) io.to(`user_${ancienLivreur.user_id}`).emit('statut_ramassage_change', payload);
      io.to(`user_${req.user.id}`).emit('ramassage_attribue', payload);
      io.to(`user_${req.user.id}`).emit('statut_ramassage_change', payload);
      io.to('dispatch').emit('statut_ramassage_change', payload);
      io.to('admin').emit('statut_ramassage_change', payload);
      if (demande.partenaire?.user_id) io.to(`user_${demande.partenaire.user_id}`).emit('statut_ramassage_change', payload);
    }
    if (ancienLivreur?.user_id) await sendNotification({
      destinataire_id: ancienLivreur.user_id,
      type: 'ramassage',
      titre: 'Transfert de ramassage accepté',
      message: `${nouveauNom} a accepté le ramassage de ${demande.nom_produit}.`,
    }).catch(() => {});
    return res.json({ message: `Vous avez accepté le ramassage. Il est maintenant sous votre responsabilité.`, demande });
  } catch (err) {
    console.error('Erreur repondreTransfertRamassage:', err);
    return res.status(500).json({ message: 'Erreur lors du traitement du transfert de ramassage.' });
  }
}

async function confirmerReceptionRamassage(req, res) {
  try {
    const livreur = await resolveLivreur(req);
    if (!livreur) return res.status(404).json({ message: 'Profil livreur introuvable.' });
    const demande = await DemandeRamassage.findOne({ where: { id: req.params.id, livreur_id: livreur.id }, include: [{ model: Partenaire, as: 'partenaire' }] });
    if (!demande) return res.status(404).json({ message: 'Ramassage introuvable ou non attribué à ce livreur.' });
    if (demande.statut !== 'en_attente' || demande.stock_cree) return res.status(409).json({ message: 'Ce ramassage n’est plus en attente.' });
    if (!Number.isFinite(Number(demande.frais_ramassage)) || Number(demande.frais_ramassage) <= 0) {
      return res.status(409).json({ message: 'Le Dispatch doit d’abord fixer le tarif de ce ramassage.' });
    }
    if (demande.reception_confirmee_livreur) return res.json({ message: 'La réception de cette demande est déjà confirmée.', demande });

    await demande.update({ reception_confirmee_livreur: true, reception_date_livreur: new Date() });
    const io = getIO();
    if (io) {
      io.to('dispatch').emit('statut_ramassage_change', demande);
      io.to('admin').emit('statut_ramassage_change', demande);
      if (demande.partenaire?.user_id) io.to(`user_${demande.partenaire.user_id}`).emit('statut_ramassage_change', demande);
    }
    await sendNotificationToRole({
      role: 'dispatch',
      type: 'ramassage_reception_confirmee',
      titre: 'Demande de ramassage acceptée',
      message: `${req.user.nom} a accepté le ramassage de ${demande.nom_produit}. Tarif à encaisser : ${Number(demande.frais_ramassage).toLocaleString('fr-FR')} FCFA.`,
    });
    return res.json({ message: 'Demande reçue. Effectuez le ramassage, puis confirmez le produit et le tarif encaissé.', demande });
  } catch (err) {
    console.error('Erreur confirmerReceptionRamassage:', err);
    return res.status(500).json({ message: 'Erreur lors de la confirmation de réception.' });
  }
}

async function confirmerRamassage(req, res) {
  try {
    const livreur = await resolveLivreur(req);
    if (!livreur) return res.status(404).json({ message: 'Profil livreur introuvable.' });
    const demande = await DemandeRamassage.findOne({ where: { id: req.params.id, livreur_id: livreur.id }, include: [{ model: Partenaire, as: 'partenaire' }] });
    if (!demande) return res.status(404).json({ message: 'Ramassage introuvable ou non attribué à ce livreur.' });
    if (demande.statut !== 'en_attente' || demande.stock_cree) return res.status(409).json({ message: 'Ce ramassage a déjà été confirmé ou traité.' });
    if (!demande.reception_confirmee_livreur) return res.status(409).json({ message: 'Confirmez d’abord la réception de cette demande.' });
    if (!Number.isFinite(Number(demande.frais_ramassage)) || Number(demande.frais_ramassage) <= 0) return res.status(409).json({ message: 'Le tarif de ramassage n’est pas fixé.' });
    if (req.body.confirmation_paiement !== true) return res.status(400).json({ message: 'Confirmez que le montant du ramassage a bien été reçu.' });

    await sequelize.transaction(async (transaction) => {
      const lockedDemande = await DemandeRamassage.findByPk(demande.id, { transaction, lock: transaction.LOCK.UPDATE });
      if (!lockedDemande || lockedDemande.statut !== 'en_attente' || lockedDemande.stock_cree || lockedDemande.frais_ramassage_encaisse) {
        throw Object.assign(new Error('Ce ramassage a déjà été confirmé ou traité.'), { status: 409 });
      }
      await lockedDemande.update({ statut: 'ramasse', frais_ramassage_encaisse: true, ramassage_confirme_le: new Date() }, { transaction });
      await OperationFinanciere.create({
        partenaire_id: demande.partenaire_id,
        livreur_id: livreur.id,
        type: 'frais_livraison',
        sens: 'credit',
        montant: Number(demande.frais_ramassage),
        statut: 'valide',
        motif: `Frais de ramassage encaissés pour demande #${demande.id} (${demande.nom_produit})`,
        cree_par: req.user.id,
      }, { transaction });
    });
    await demande.reload();
    await livreur.update({ disponible: true });
    const io = getIO();
    if (io) {
      io.to('magasinier').emit('ramassage_a_receptionner', { demande_id: demande.id });
      io.to('magasinier').emit('nouvelle_demande_ramassage', demande);
      io.to('dispatch').emit('statut_ramassage_change', demande);
      io.to('admin').emit('statut_ramassage_change', demande);
      const partenaire = await Partenaire.findByPk(demande.partenaire_id);
      if (partenaire?.user_id) io.to('user_' + partenaire.user_id).emit('statut_ramassage_change', demande);
      io.to('user_' + req.user.id).emit('ramassage_confirme', demande);
    }
    await sendNotificationToRole({
      role: 'magasinier',
      type: 'entree_stock_a_confirmer',
      titre: 'Entrée en stock à confirmer',
      message: `Le livreur a confirmé le ramassage de ${demande.nom_produit} (${demande.quantite} unité(s)). Vérifiez et confirmez la réception en magasin.`,
    });
    await sendNotificationToRole({
      role: 'dispatch',
      type: 'ramassage_confirme',
      titre: 'Ramassage effectué et payé',
      message: `${req.user.nom} a confirmé le ramassage de ${demande.nom_produit} et l’encaissement de ${Number(demande.frais_ramassage).toLocaleString('fr-FR')} FCFA. La demande est transmise au magasinier.`,
    });
    return res.json({ message: 'Ramassage confirmé. Le magasinier a été averti pour contrôler la réception.', demande });
  } catch (err) {
    console.error('Erreur confirmerRamassage:', err);
    if (err.status === 409) return res.status(409).json({ message: err.message });
    return res.status(500).json({ message: 'Erreur lors de la confirmation du ramassage.' });
  }
}

async function refuserReceptionRamassage(req, res) {
  try {
    const livreur = await resolveLivreur(req);
    if (!livreur) return res.status(404).json({ message: 'Profil livreur introuvable.' });
    const motif = String(req.body.motif || '').trim();
    if (!motif) return res.status(400).json({ message: 'Veuillez préciser pourquoi vous refusez ce ramassage.' });

    const demande = await DemandeRamassage.findOne({
      where: { id: req.params.id, livreur_id: livreur.id, statut: 'en_attente', stock_cree: false },
    });
    if (!demande) return res.status(404).json({ message: 'Ramassage introuvable ou déjà traité.' });

    // La demande reste en attente afin que le Dispatch puisse la réaffecter.
    await demande.update({
      statut: 'en_attente',
      livreur_id: null,
      motif_refus: motif.slice(0, 500),
      reception_confirmee_livreur: false,
      reception_date_livreur: null,
    });
    await refreshDriverAvailability(livreur.id);

    const io = getIO();
    const payload = { demande_id: demande.id, statut: 'en_attente', livreur_id: null, ancien_livreur_id: livreur.id, motif };
    if (io) {
      io.to('dispatch').emit('statut_ramassage_change', payload);
      io.to('admin').emit('statut_ramassage_change', payload);
    }
    await sendNotificationToRole({
      role: 'dispatch',
      type: 'ramassage_refuse',
      titre: 'Ramassage refusé par le livreur',
      message: `${req.user.nom} a refusé le ramassage de ${demande.nom_produit}. Motif : ${motif}`,
    });
    return res.json({ message: 'Ramassage refusé et renvoyé au Dispatch.', demande });
  } catch (err) {
    console.error('Erreur refuserReceptionRamassage:', err);
    return res.status(500).json({ message: 'Erreur lors du refus du ramassage.' });
  }
}

async function downloadFacturePDF(req, res) {
  try {
    const livreur = await resolveLivreur(req);
    if (!livreur) return res.status(404).json({ message: 'Profil livreur introuvable.' });
    const livraison = await Livraison.findOne({ where: { id: req.params.id, livreur_id: livreur.id, statut: 'livre' }, include: [{ model: Partenaire, as: 'partenaire' }] });
    if (!livraison) return res.status(404).json({ message: 'Facture disponible après confirmation de la livraison.' });
    const facture = await Facture.findOne({ where: { livraison_id: livraison.id } });
    if (!facture) return res.status(404).json({ message: 'Facture introuvable.' });
    return generateInvoicePDF(facture, livraison, livraison.partenaire, res);
  } catch (err) {
    console.error('Erreur downloadFacturePDF livreur:', err);
    return res.status(500).json({ message: 'Erreur génération PDF facture.' });
  }
}

// 2. Tableau des commandes à livrer (Mes courses)
async function getMesCommandes(req, res) {
  try {
    const livreur = await resolveLivreur(req);
    if (!livreur) return res.status(404).json({ message: 'Profil livreur introuvable.' });

    // Filtre par date optionnel (si absent ou 'all', on retourne toutes les courses)
    const dateStr = req.query.date && req.query.date !== 'all' ? req.query.date : null;
    const dateDebut = dateStr ? new Date(`${dateStr}T00:00:00`) : null;
    const dateFin = dateStr ? new Date(`${dateStr}T23:59:59.999`) : null;

    // Les transferts vers le Dispatch peuvent remettre livreur_id à null.
    // Les opérations financières validées gardent le lien avec le livreur qui a
    // réellement effectué la livraison : elles permettent de retrouver son historique.
    const operationsCourses = await OperationFinanciere.findAll({
      where: {
        livreur_id: livreur.id,
        statut: 'valide',
        type: { [Op.in]: ['cod_collecte', 'frais_livraison'] },
        livraison_id: { [Op.not]: null },
      },
      attributes: ['livraison_id'],
      raw: true,
    });
    const historiqueLivraisonIds = [...new Set(
      operationsCourses.map((operation) => Number(operation.livraison_id)).filter(Number.isInteger)
    )];
    const conditionsVisibilite = [
      { livreur_id: livreur.id },
      { transfert_vers_livreur_id: livreur.id, transfert_statut: 'en_attente' },
      { statut: 'en_attente', diffusee_a_tous: true },
    ];
    if (historiqueLivraisonIds.length) {
      conditionsVisibilite.push({ id: { [Op.in]: historiqueLivraisonIds } });
    }

    // Filtre par date : appliqué seulement si une date spécifique est demandée
    // Conserver les courses annulées dans l'historique du livreur ; l'interface
    // les marque comme annulées et masque toutes les actions.
    const whereConditions = [{ [Op.or]: conditionsVisibilite }];
    if (dateStr && dateDebut && dateFin) {
      whereConditions.push({
        [Op.or]: [
          { date_souhaitee: dateStr },
          { date_souhaitee: null, date_attribution: { [Op.between]: [dateDebut, dateFin] } },
          { date_souhaitee: null, date_attribution: null, created_at: { [Op.between]: [dateDebut, dateFin] } },
        ],
      });
    }

    const livraisons = await Livraison.findAll({
      where: { [Op.and]: whereConditions },
      include: [
        { model: Stock, as: 'stock' },
        {
          model: Partenaire,
          as: 'partenaire',
          include: [{ model: User, as: 'user', attributes: ['id', 'nom', 'email'] }],
        },
        {
          model: Livreur,
          as: 'transfertDepuisLivreur',
          include: [{ model: User, as: 'user', attributes: ['id', 'nom'] }],
        },
      ],
      order: [['created_at', 'DESC']],
    });

    const articlePhotos = await getCurrentArticlePhotos(livraisons, Stock);

    const timerSettings = await Parametre.findAll({ where: { cle: { [Op.in]: ['delai_confirmation_minutes', 'delai_livraison_minutes'] } }, raw: true });
    const timerMap = Object.fromEntries(timerSettings.map((item) => [item.cle, Number(item.valeur)]));
    const confirmationMinutes = Math.max(1, timerMap.delai_confirmation_minutes || 2);
    const deliveryMinutes = Math.max(1, timerMap.delai_livraison_minutes || 60);
    const formatted = livraisons.map((l) => {
      const data = l.toJSON();
      data.delai_confirmation_minutes = confirmationMinutes;
      data.delai_livraison_minutes = deliveryMinutes;
      data.articles = articlePhotos.get(l.id) || [];
      data.numero_suivi = data.numero_suivi || data.reference;
      data.montant_recuperer = Number(data.montant || 0);
      data.frais_livraison = Number(data.frais_livraison || 0);
      data.heure_reception = data.created_at;
      data.heure_livraison_prevue = data.heure_souhaitee || data.creneau_livraison || '14:00';
      data.photo_produit = data.stock?.photo_path || data.photo_colis || null;
      data.telephone_partenaire = data.partenaire?.telephone || data.telephone_expediteur || data.partenaire?.user?.telephone || null;
      data.nom_partenaire = data.partenaire?.raison_sociale || data.nom_expediteur || data.partenaire?.user?.nom || 'Partenaire';

      // Calcul du statut dispatch textuel
      let statutDispatch = 'En attente';
      if (data.statut === 'livre') {
        statutDispatch = 'Livré';
      } else if (data.statut === 'echec' || data.statut === 'retourne') {
        statutDispatch = 'Non livrée';
      } else if (data.statut === 'annulee') {
        statutDispatch = 'Annulée';
      } else if (data.client_joignable === false) {
        statutDispatch = 'Injoignable';
      } else if (data.statut === 'en_cours') {
        statutDispatch = 'Livraison en cours';
      } else if (data.commande_confirmee || data.avis_dispatch === 'valide') {
        statutDispatch = 'Confirmée';
      }

      data.statut_dispatch = statutDispatch;
      return data;
    });

    return res.json(formatted);
  } catch (err) {
    console.error('Erreur getMesCommandes:', err);
    return res.status(500).json({ message: 'Erreur lors de la récupération des commandes.' });
  }
}

// 3. Action : Confirmer livraison
async function confirmerLivraison(req, res) {
  const { id } = req.params;
  const { frais_ajustes } = req.body;
  try {
    const livreur = await resolveLivreur(req);
    if (!livreur) return res.status(404).json({ message: 'Profil livreur introuvable.' });

    const livraison = await Livraison.findOne({
      where: { id, livreur_id: livreur.id },
      include: [{ model: Stock, as: 'stock', include: [{ model: Partenaire, as: 'partenaire', attributes: ['id', 'raison_sociale'] }] }],
    });

    if (!livraison) {
      return res.status(404).json({ message: 'Livraison introuvable ou non assignée à ce chauffeur.' });
    }

    if (livraison.statut === 'annulee') {
      return res.status(409).json({ message: 'Cette course a été annulée par le Dispatch.' });
    }

    if (livraison.statut === 'livre') {
      return res.json({ message: 'Cette livraison avait déjà été confirmée.', deja_confirmee: true, livraison });
    }

    if (livraison.reception_confirmee_livreur === false) {
      return res.status(400).json({ message: "Veuillez d'abord confirmer la réception du colis avant de valider la livraison." });
    }

    const now = new Date();
    const qteCommande = Number(livraison.quantite || 1);
    const commandeArticles = Array.isArray(livraison.articles) ? livraison.articles : [];
    const stocksADecompter = commandeArticles.length
      ? [...commandeArticles.reduce((map, article) => {
          const stockId = Number(article.stock_id);
          if (stockId) map.set(stockId, (map.get(stockId) || 0) + Number(article.quantite || 0));
          return map;
        }, new Map())].map(([stock_id, quantite]) => ({ stock_id, quantite }))
      : livraison.stock_id ? [{ stock_id: Number(livraison.stock_id), quantite: qteCommande }] : [];
    for (const item of stocksADecompter) {
      const allocation = await StockLivreur.findOne({ where: { stock_id: item.stock_id, livreur_id: livreur.id } });
      if (!allocation || Number(allocation.quantite) < item.quantite) {
        const stock = await Stock.findByPk(item.stock_id);
        return res.status(409).json({ message: `Stock embarqué insuffisant pour ${stock?.nom_produit || 'un article'} (${allocation?.quantite || 0}/${item.quantite}). Contactez le Dispatch et le magasinier.` });
      }
    }
    // Le tarif est fixé côté Dispatch et facturé au partenaire, jamais ajouté à la caisse du livreur.
    const fraisFinaux = Number(livraison.frais_livraison || 0);

    const montantCOD = Number(livraison.montant || 0);

    await sequelize.transaction(async (t) => {
      // Réservation atomique de la transition : deux requêtes simultanées ne peuvent
      // produire qu'un seul encaissement, mouvement de stock et historique.
      const [claimed] = await Livraison.update(
        { statut: 'livre' },
        { where: { id: livraison.id, livreur_id: livreur.id, statut: { [Op.in]: ['attribuee', 'en_cours'] }, reception_confirmee_livreur: true }, transaction: t }
      );
      if (!claimed) {
        const alreadyConfirmed = new Error('DELIVERY_ALREADY_CONFIRMED');
        alreadyConfirmed.code = 'DELIVERY_ALREADY_CONFIRMED';
        throw alreadyConfirmed;
      }
      // 1. Mettre à jour la livraison
      await livraison.update(
        {
          statut: 'livre',
          frais_livraison: fraisFinaux,
          heure_fin: now,
        },
        { transaction: t }
      );

      // 2. Mettre à jour le stock si rattaché
      for (const item of stocksADecompter) {
        const stock = await Stock.findByPk(item.stock_id, { transaction: t, lock: t.LOCK.UPDATE });
        if (!stock) throw new Error(`Article de stock #${item.stock_id} introuvable.`);
        const qteLivree = Number(item.quantite);
        const quantitePartenaireAvant = Number(stock.quantite_disponible || 0);
        if (quantitePartenaireAvant < qteLivree) throw new Error(`Stock partenaire insuffisant pour confirmer la livraison de ${stock.nom_produit}.`);
        await stock.decrement('quantite_disponible', { by: qteLivree, transaction: t });
        await stock.increment('quantite_livree', { by: qteLivree, transaction: t });
        await MouvementStock.create({
          stock_id: stock.id,
          partenaire_id: livraison.partenaire_id,
          livraison_id: livraison.id,
          type: 'sortie',
          quantite: qteLivree,
          quantite_avant: quantitePartenaireAvant,
          quantite_apres: quantitePartenaireAvant - qteLivree,
          motif: `Stock partenaire déduit après livraison confirmée ${livraison.reference}`,
          cree_par: req.user.id,
        }, { transaction: t });
        const stockLivreur = await StockLivreur.findOne({ where: { stock_id: stock.id, livreur_id: livreur.id }, transaction: t, lock: t.LOCK.UPDATE });
        if (!stockLivreur || Number(stockLivreur.quantite) < qteLivree) throw new Error(`Stock embarqué devenu insuffisant pour ${stock.nom_produit}.`);
        const qteAvant = Number(stockLivreur.quantite);
        const qteApres = qteAvant - qteLivree;
        await stockLivreur.decrement('quantite', { by: qteLivree, transaction: t });
        await stockLivreur.increment('quantite_livree', { by: qteLivree, transaction: t });
        await MouvementStock.create({
          stock_id: stock.id,
          partenaire_id: livraison.partenaire_id,
          livreur_id: livreur.id,
          livraison_id: livraison.id,
          type: 'sortie',
          quantite: qteLivree,
          quantite_avant: qteAvant,
          quantite_apres: qteApres,
          motif: `Livraison effectuée avec succès au client par ${req.user.nom}`,
          cree_par: req.user.id,
        }, { transaction: t });
      }

      // 3. Opération financière COD
      if (montantCOD > 0) {
        await OperationFinanciere.create(
          {
            partenaire_id: livraison.partenaire_id,
            livreur_id: livreur.id,
            livraison_id: livraison.id,
            type: 'cod_collecte',
            sens: 'credit',
            montant: montantCOD,
            statut: 'valide',
            motif: `Recouvrement COD pour commande #${livraison.numero_suivi || livraison.reference}`,
            cree_par: req.user.id,
          },
          { transaction: t }
        );
      }

      // Les frais restent une écriture partenaire. Ils ne sont jamais versés au livreur.
      if (fraisFinaux > 0) {
        await OperationFinanciere.create({
          partenaire_id: livraison.partenaire_id,
          livraison_id: livraison.id,
          type: 'frais_livraison',
          sens: 'credit',
          montant: fraisFinaux,
          statut: 'valide',
          motif: `Frais de livraison facturés au partenaire pour la course #${livraison.numero_suivi || livraison.reference}`,
          cree_par: req.user.id,
        }, { transaction: t });
      }

      // 4. Commission chauffeur automatique si activée et configurée
      const commissionMontant = Number(livreur.commission_fixe || 0);
      if (livreur.commission_active !== false && commissionMontant > 0) {
        await CommissionChauffeur.create(
          {
            livreur_id: livreur.id,
            livraison_id: livraison.id,
            type_calcul: 'par_course',
            montant: commissionMontant,
            base_calcul: fraisFinaux,
            statut: 'valide',
            date: now,
            notes: `Commission fixe pour course #${livraison.numero_suivi || livraison.reference}`,
          },
          { transaction: t }
        );
        await livreur.increment('solde_commissions', { by: commissionMontant, transaction: t });
      }

      // 6. Incrémenter les stats du livreur
      await livreur.increment('nb_livraisons', { by: 1, transaction: t });
      await refreshDriverAvailability(livreur.id, t);

      // 7. Statut historique
      await StatutHistorique.create(
        {
          livraison_id: livraison.id,
          statut_avant: livraison.statut,
          statut_apres: 'livre',
          cree_par: req.user.id,
          commentaire: `Commande validée livrée par le chauffeur ${req.user.nom}. Frais: ${fraisFinaux} FCFA.`,
        },
        { transaction: t }
      );

      // 8. Facture automatique (Statut payé dès livraison et encaissement des espèces)
      const countFactures = await Facture.count({ transaction: t });
      const numFacture = generateFactureNumber(countFactures + 1);
      const [factureItem, createdFacture] = await Facture.findOrCreate({
        where: { livraison_id: livraison.id },
        defaults: { numero_facture: numFacture, partenaire_id: livraison.partenaire_id, montant_total: montantCOD + fraisFinaux, statut_paiement: 'paye' },
        transaction: t,
      });
      if (!createdFacture) {
        await factureItem.update({ statut_paiement: 'paye', montant_total: montantCOD + fraisFinaux }, { transaction: t });
      }
    });

    await notifyPartnerDebtTransition(livraison.partenaire_id, livraison.id).catch((notifyError) => console.error('Alerte dette partenaire:', notifyError.message));

    // 9. Événements en temps réel Socket.IO & Push
    const io = getIO();
    if (io) {
      io.to('admin').emit('statut_livraison_change', { livraison_id: id, nouveau_statut: 'livre' });
      io.to('dispatch').emit('statut_livraison_change', { livraison_id: id, nouveau_statut: 'livre' });
      if (livraison.partenaire_id) {
        const partenaire = await Partenaire.findByPk(livraison.partenaire_id);
        if (partenaire) {
          io.to(`user_${partenaire.user_id}`).emit('statut_livraison_change', { livraison_id: id, nouveau_statut: 'livre' });
          io.to(`user_${partenaire.user_id}`).emit('stock_mis_a_jour');
          io.to(`user_${partenaire.user_id}`).emit('finances_partenaire_mises_a_jour');
        }
      }
      io.to(`user_${req.user.id}`).emit('finances_livreur_mises_a_jour');
    }

    return res.json({ message: 'Livraison confirmée avec succès.', livraison });
  } catch (err) {
    if (err.code === 'DELIVERY_ALREADY_CONFIRMED') {
      const livraison = await Livraison.findByPk(id);
      if (livraison?.statut === 'livre') return res.json({ message: 'Cette livraison avait déjà été confirmée.', deja_confirmee: true, livraison });
      return res.status(409).json({ message: livraison?.statut === 'annulee' ? 'Cette course a été annulée par le Dispatch.' : 'Cette course n’est plus disponible pour confirmation.' });
    }
    console.error('Erreur confirmerLivraison:', err);
    return res.status(500).json({ message: 'Erreur lors de la validation de la livraison.' });
  }
}

// 4. Action : Déclarer Non livrée (Échec avec motif obligatoire)
async function declarerNonLivree(req, res) {
  const { id } = req.params;
  const { motif } = req.body;

  if (!motif || !motif.trim()) {
    return res.status(400).json({ message: 'Le motif de non-livraison est obligatoire.' });
  }

  try {
    const livreur = await resolveLivreur(req);
    if (!livreur) return res.status(404).json({ message: 'Profil livreur introuvable.' });

    const livraison = await Livraison.findOne({
      where: { id, livreur_id: livreur.id },
      include: [{ model: Stock, as: 'stock' }],
    });

    if (!livraison) {
      return res.status(404).json({ message: 'Livraison introuvable.' });
    }

    if (livraison.statut === 'annulee') {
      return res.status(409).json({ message: 'Cette course a été annulée par le Dispatch.' });
    }

    if (livraison.reception_confirmee_livreur === false) {
      return res.status(400).json({ message: "Veuillez d'abord confirmer la réception du colis avant d'enregistrer un échec." });
    }

    const now = new Date();

    await sequelize.transaction(async (t) => {
      await livraison.update(
        {
          statut: 'echec',
          motif_refus: motif.trim(),
          heure_fin: now,
        },
        { transaction: t }
      );

      // Un échec ne diminue ni n'augmente le stock partenaire.

      await refreshDriverAvailability(livreur.id, t);

      await StatutHistorique.create(
        {
          livraison_id: livraison.id,
          statut_avant: livraison.statut,
          statut_apres: 'echec',
          cree_par: req.user.id,
          commentaire: `Non livrée par le chauffeur : ${motif.trim()}`,
        },
        { transaction: t }
      );

      // Notifier le partenaire automatiquement
      if (livraison.partenaire_id) {
        const partenaire = await Partenaire.findByPk(livraison.partenaire_id, { transaction: t });
        if (partenaire) {
          await Notification.create(
            {
              destinataire_id: partenaire.user_id,
              type: 'livraison',
              titre: `Échec de livraison #${livraison.numero_suivi || livraison.reference}`,
              message: `Le chauffeur signale un échec de livraison : ${motif.trim()}`,
              urgent: true,
            },
            { transaction: t }
          );

          // Enregistrer dans la messagerie
          await Message.create(
            {
              expediteur_id: req.user.id,
              destinataire_id: partenaire.user_id,
              partenaire_id: partenaire.id,
              livraison_id: livraison.id,
              contenu: `Alerte livraison #${livraison.numero_suivi || livraison.reference} : Non livrée. Motif : ${motif.trim()}`,
            },
            { transaction: t }
          );
        }
      }
    });

    const io = getIO();
    if (io) {
      io.to('admin').emit('statut_livraison_change', { livraison_id: id, nouveau_statut: 'echec', motif });
      io.to('dispatch').emit('statut_livraison_change', { livraison_id: id, nouveau_statut: 'echec', motif });
      if (livraison.partenaire_id) {
        const partenaire = await Partenaire.findByPk(livraison.partenaire_id);
        if (partenaire) {
          io.to(`user_${partenaire.user_id}`).emit('statut_livraison_change', { livraison_id: id, nouveau_statut: 'echec' });
          io.to(`user_${partenaire.user_id}`).emit('nouveau_message');
        }
      }
    }

    return res.json({ message: 'Non-livraison enregistrée et partenaire notifié.', livraison });
  } catch (err) {
    console.error('Erreur declarerNonLivree:', err);
    return res.status(500).json({ message: 'Erreur lors de la déclaration de non-livraison.' });
  }
}

// 5. Action : Modifier les frais de livraison (Ajustement avec historique)
async function modifierFraisLivraison(req, res) {
  try {
    const livreur = await resolveLivreur(req);
    if (!livreur) return res.status(404).json({ message: 'Profil livreur introuvable.' });

    const { id } = req.params;
    const nouveauMontant = Number(req.body.frais_livraison);

    if (!Number.isFinite(nouveauMontant) || nouveauMontant < 0) {
      return res.status(400).json({ message: 'Les frais doivent être un montant positif ou nul.' });
    }

    const livraison = await Livraison.findOne({
      where: { id, livreur_id: livreur.id },
    });

    if (!livraison) {
      return res.status(404).json({ message: 'Livraison introuvable.' });
    }

    if (livraison.statut === 'annulee') {
      return res.status(409).json({ message: 'Cette course a été annulée par le Dispatch.' });
    }

    const ancienMontant = Number(livraison.frais_livraison || 0);

    await sequelize.transaction(async (t) => {
      await livraison.update({ frais_livraison: nouveauMontant }, { transaction: t });

      // Mettre à jour l'opération financière correspondante
      const op = await OperationFinanciere.findOne({
        where: {
          livraison_id: livraison.id,
          livreur_id: livreur.id,
          type: 'frais_livraison',
        },
        transaction: t,
      });

      if (op) {
        await op.update({ montant: nouveauMontant }, { transaction: t });
      }

      // Tracer l'historique complet
      await StatutHistorique.create(
        {
          livraison_id: livraison.id,
          statut_avant: livraison.statut,
          statut_apres: livraison.statut,
          cree_par: req.user.id,
          commentaire: `Frais de livraison ajustés par le chauffeur ${req.user.nom} : ${ancienMontant.toLocaleString('fr-FR')} → ${nouveauMontant.toLocaleString('fr-FR')} FCFA.`,
        },
        { transaction: t }
      );
    });

    const io = getIO();
    if (io) {
      io.to(`user_${req.user.id}`).emit('finances_livreur_mises_a_jour');
      io.to('admin').emit('finances_mises_a_jour');
    }

    return res.json({
      message: 'Frais ajustés avec succès. Les totaux ont été recalculés.',
      ancien_montant: ancienMontant,
      nouveau_montant: nouveauMontant,
      livraison,
    });
  } catch (err) {
    console.error('Erreur modifierFraisLivraison:', err);
    return res.status(500).json({ message: 'Erreur lors de la modification des frais.' });
  }
}

// 6. Tableau des mouvements de stock du chauffeur (Capture 2)
async function getMouvementsStockChauffeur(req, res) {
  try {
    const livreur = await resolveLivreur(req);
    if (!livreur) return res.status(404).json({ message: 'Profil livreur introuvable.' });

    // Récupérer les mouvements liés aux livraisons du chauffeur
    const mouvements = await MouvementStock.findAll({
      include: [
        { model: Stock, as: 'stock', include: [{ model: Partenaire, as: 'partenaire', attributes: ['id', 'raison_sociale'] }] },
        { model: Livraison, as: 'livraison', include: [{ model: Partenaire, as: 'partenaire', attributes: ['id', 'raison_sociale'] }] },
      ],
      // Le tableau du chauffeur ne doit montrer que son stock embarqué.
      // Les mouvements Dispatch liés à la livraison concernent parfois le stock partenaire et faussent le reste affiché.
      // Une sortie liée à une course n'est visible qu'après livraison confirmée.
      // Les échecs, annulations et retours de course ne consomment pas le stock du livreur.
      where: {
        livreur_id: livreur.id,
        [Op.or]: [
          { livraison_id: { [Op.is]: null } },
          { '$livraison.statut$': 'livre' },
        ],
      },
      order: [['created_at', 'DESC']],
      limit: 50,
    });

    const formatted = mouvements.map((m) => {
      const data = m.toJSON();
      const dateObj = new Date(data.created_at);
      return {
        id: data.id,
        produit_nom: data.stock?.nom_produit || data.livraison?.produit_nom || 'Colis',
        photo_produit: data.stock?.photo_path || data.livraison?.photo_colis || null,
        quantite: data.quantite,
        date: dateObj.toLocaleDateString('fr-FR'),
        heure: dateObj.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
        type: data.type === 'entree' || data.type === 'attribution'
          ? 'Entrée'
          : data.type === 'retour'
            ? 'Retour'
            : data.type === 'sortie'
              ? 'Sortie'
              : data.type,
        quantite_avant: data.quantite_avant,
        reste_en_stock: data.quantite_apres ?? data.stock?.quantite_disponible ?? 0,
        livraison_reference: data.livraison?.numero_suivi || data.livraison?.reference || null,
        partenaire_id: data.stock?.partenaire?.id || data.livraison?.partenaire?.id || null,
        partenaire_nom: data.stock?.partenaire?.raison_sociale || data.livraison?.partenaire?.raison_sociale || 'Partenaire',
        motif: data.motif,
      };
    });

    return res.json(formatted);
  } catch (err) {
    console.error('Erreur getMouvementsStockChauffeur:', err);
    return res.status(500).json({ message: 'Erreur lors de la récupération des mouvements de stock.' });
  }
}

// 7. Consommations journalières moto électrique ("Mes consommations")
async function getConsommations(req, res) {
  try {
    const livreur = await resolveLivreur(req);
    if (!livreur) return res.status(404).json({ message: 'Profil livreur introuvable.' });

    const { dateDebut, dateFin } = req.query;
    const where = { livreur_id: livreur.id };
    if (dateDebut || dateFin) {
      where.date = {};
      if (dateDebut && /^\d{4}-\d{2}-\d{2}$/.test(dateDebut)) where.date[Op.gte] = dateDebut;
      if (dateFin && /^\d{4}-\d{2}-\d{2}$/.test(dateFin)) where.date[Op.lte] = dateFin;
    }

    const list = await ConsommationMoto.findAll({
      where,
      order: [['date', 'DESC'], ['created_at', 'DESC']],
    });
    return res.json(list);
  } catch (err) {
    return res.status(500).json({ message: 'Erreur chargement consommations.' });
  }
}

async function createConsommation(req, res) {
  try {
    const livreur = await resolveLivreur(req);
    if (!livreur) return res.status(404).json({ message: 'Profil livreur introuvable.' });

    const {
      kilometrage_depart,
      kilometrage_arrivee,
      batterie_depart,
      batterie_arrivee,
      recharge_effectuee,
      recharge_montant,
      recharge_kwh,
      notes,
    } = req.body;

    const now = new Date();
    const heure = now.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });

    const conso = await ConsommationMoto.create({
      livreur_id: livreur.id,
      date: now,
      heure,
      kilometrage_depart: kilometrage_depart ? parseFloat(kilometrage_depart) : null,
      kilometrage_arrivee: kilometrage_arrivee ? parseFloat(kilometrage_arrivee) : null,
      batterie_depart: batterie_depart ? parseInt(batterie_depart, 10) : null,
      batterie_arrivee: batterie_arrivee ? parseInt(batterie_arrivee, 10) : null,
      recharge_effectuee: Boolean(recharge_effectuee),
      recharge_montant: recharge_montant ? parseFloat(recharge_montant) : 0,
      recharge_kwh: recharge_kwh ? parseFloat(recharge_kwh) : null,
      notes: notes || null,
    });

    if (batterie_arrivee) {
      await livreur.update({ batterie_pct: parseInt(batterie_arrivee, 10) });
    }

    return res.status(201).json({ message: 'Consommation journalière enregistrée avec succès.', consommation: conso });
  } catch (err) {
    console.error('Erreur createConsommation:', err);
    return res.status(500).json({ message: 'Erreur enregistrement consommation.' });
  }
}

// 8. Dépenses déclarées ("Mes dépenses")
async function getDepenses(req, res) {
  try {
    const livreur = await resolveLivreur(req);
    if (!livreur) return res.status(404).json({ message: 'Profil livreur introuvable.' });

    const depenses = await OperationFinanciere.findAll({
      where: { livreur_id: livreur.id, type: 'depense_livreur' },
      order: [['created_at', 'DESC']],
    });

    const formatted = depenses.map((d) => ({
      id: d.id,
      montant: Number(d.montant),
      motif: d.motif,
      statut: d.statut === 'valide' ? 'Comptée' : 'Refusée',
      motif_refus: d.motif_refus,
      justificatif_path: d.justificatif_path,
      date: d.created_at,
    }));

    return res.json(formatted);
  } catch (err) {
    return res.status(500).json({ message: 'Erreur chargement dépenses.' });
  }
}

async function createDepense(req, res) {
  try {
    const livreur = await resolveLivreur(req);
    if (!livreur) return res.status(404).json({ message: 'Profil livreur introuvable.' });

    const { montant, motif } = req.body;
    const value = parseFloat(montant);

    if (!Number.isFinite(value) || value <= 0 || !motif || !motif.trim()) {
      return res.status(400).json({ message: 'Le montant doit être positif et le motif est obligatoire.' });
    }

    const justificatif_path = req.file ? `/uploads/${req.file.filename}` : null;

    // Statut comptée (valide) par défaut dès saisie
    const operation = await OperationFinanciere.create({
      livreur_id: livreur.id,
      type: 'depense_livreur',
      sens: 'debit',
      montant: value,
      statut: 'valide',
      motif: motif.trim(),
      justificatif_path,
      cree_par: req.user.id,
    });

    const io = getIO();
    if (io) {
      io.to('admin').emit('nouvelle_depense_chauffeur', { operation, chauffeur: req.user.nom });
      io.to(`user_${req.user.id}`).emit('finances_livreur_mises_a_jour');
    }

    return res.status(201).json({ message: 'Dépense enregistrée et comptabilisée immédiatement.', operation });
  } catch (err) {
    console.error('Erreur createDepense:', err);
    return res.status(500).json({ message: 'Erreur lors de l’enregistrement de la dépense.' });
  }
}

// 9. Mon salaire (Fixe défini par Admin + Versements)
async function getSalaire(req, res) {
  try {
    const livreur = await resolveLivreur(req);
    if (!livreur) return res.status(404).json({ message: 'Profil livreur introuvable.' });

    const versements = await VersementSalaire.findAll({
      where: { livreur_id: livreur.id },
      order: [['date_versement', 'DESC']],
    });

    // Les retraits globaux (salaire + commissions) gardent leur capture sur
    // l'opération financière. Relier cette capture au versement de salaire
    // correspondant permet de l'afficher dans le même historique.
    const retraitIds = versements
      .map((v) => String(v.reference_paiement || '').match(/^retrait-global:(\d+)$/)?.[1])
      .filter(Boolean);
    if (retraitIds.length) {
      const retraits = await OperationFinanciere.findAll({
        where: { id: { [Op.in]: retraitIds }, livreur_id: livreur.id, type: 'retrait_commission_livreur' },
        attributes: ['id', 'justificatif_path'],
      });
      const capturesParRetrait = new Map(retraits.map((op) => [String(op.id), op.justificatif_path]));
      versements.forEach((v) => {
        const retraitId = String(v.reference_paiement || '').match(/^retrait-global:(\d+)$/)?.[1];
        if (!v.justificatif_path && retraitId && capturesParRetrait.get(retraitId)) {
          v.setDataValue('justificatif_path', capturesParRetrait.get(retraitId));
        }
      });
    }

    const totalVerse = versements
      .filter((v) => v.statut === 'paye')
      .reduce((sum, v) => sum + Number(v.montant), 0);
    const caisses = await calculerCaissesLivreur(livreur.id);
    const salaireDisponible = Math.max(0, caisses.salaire - caisses.salaireReserve);

    return res.json({
      salaire_fixe: Number(livreur.salaire_fixe || 75000),
      salaire_disponible: salaireDisponible,
      salaire_contractuel: Number(livreur.salaire_fixe || 75000),
      total_verse: totalVerse,
      versements,
    });
  } catch (err) {
    console.error('Erreur getSalaire:', err);
    return res.status(500).json({ message: 'Erreur lors de la récupération du salaire.' });
  }
}

// 10. Mes commissions
async function getCommissions(req, res) {
  try {
    const livreur = await resolveLivreur(req);
    if (!livreur) return res.status(404).json({ message: 'Profil livreur introuvable.' });

    // Filtre par date (par défaut : aujourd'hui)
    const whereClause = { livreur_id: livreur.id };
    const { dateDebut, dateFin } = req.query;
    if (dateDebut && dateFin) {
      whereClause.date = { [Op.between]: [dateDebut, dateFin] };
    } else if (dateDebut) {
      whereClause.date = { [Op.gte]: dateDebut };
    } else if (dateFin) {
      whereClause.date = { [Op.lte]: dateFin };
    }

    const commissions = await CommissionChauffeur.findAll({
      where: whereClause,
      include: [{ model: Livraison, as: 'livraison', attributes: ['id', 'numero_suivi', 'reference', 'produit_nom', 'nom_destinataire', 'heure_fin', 'created_at'] }],
      order: [['date', 'DESC']],
    });

    const retraitsValides = await OperationFinanciere.findAll({ where: { livreur_id: livreur.id, type: 'retrait_commission_livreur', statut: 'valide' }, order: [['created_at', 'ASC']] });
    const retraitReferences = retraitsValides.map((operation) => `retrait-global:${operation.id}`);
    const salaireRetirements = retraitReferences.length
      ? await VersementSalaire.findAll({ where: { livreur_id: livreur.id, reference_paiement: { [Op.in]: retraitReferences }, statut: 'paye' }, attributes: ['reference_paiement', 'montant'] })
      : [];
    const salaireParRetrait = new Map(salaireRetirements.map((row) => [row.reference_paiement, Number(row.montant || 0)]));
    const caisses = await calculerCaissesLivreur(livreur.id);
    const ledger = [
      ...commissions.map((commission) => ({ id: `commission-${commission.id}`, date: commission.date, montant: Number(commission.montant), sens: Number(commission.montant) < 0 ? 'debit' : 'credit', type: Number(commission.montant) < 0 ? 'Déduction' : (commission.livraison_id ? 'Commission course' : 'Prime'), motif: commission.notes, reference: commission.livraison?.numero_suivi || commission.livraison?.reference, produit: commission.livraison?.produit_nom })),
      ...retraitsValides.map((operation) => ({ id: `retrait-${operation.id}`, date: operation.date_validation || operation.updated_at || operation.created_at, montant: -Math.max(0, Number(operation.montant) - Number(salaireParRetrait.get(`retrait-global:${operation.id}`) || 0)), montant_total: Number(operation.montant || 0), sens: 'debit', type: 'Retrait validé', motif: operation.motif })),
      ...caisses.compensations.map((compensation, index) => ({ id: `compensation-salaire-${index}`, date: compensation.date, montant: compensation.montant, sens: 'credit', type: 'Dette remboursée par salaire', motif: 'Une partie de la caisse salaire a compensé le solde négatif des commissions.' })),
    ].sort((a, b) => new Date(a.date) - new Date(b.date));
    let soldeProgressif = 0;
    const historiqueSolde = ledger.map((item) => {
      const avant = soldeProgressif;
      soldeProgressif += item.montant;
      return { ...item, avant, apres: soldeProgressif };
    });

    return res.json({
      commission_fixe_par_course: Number(livreur.commission_fixe || 500),
      total_commissions: caisses.commission,
      compensations_commissions: caisses.compensations,
      commissions,
      historique_solde: historiqueSolde.reverse(),
    });
  } catch (err) {
    return res.status(500).json({ message: 'Erreur lors de la récupération des commissions.' });
  }
}

// 11. Relance et suivi (Rappels de livraisons actives du jour)
async function getRelances(req, res) {
  try {
    const livreur = await resolveLivreur(req);
    if (!livreur) return res.status(404).json({ message: 'Profil livreur introuvable.' });

    // Livraisons actives non terminées
    const missions = await Livraison.findAll({
      where: {
        livreur_id: livreur.id,
        statut: { [Op.in]: ['attribuee', 'en_cours'] },
      },
      order: [['created_at', 'ASC']],
    });

    const now = new Date();
    const currentMinutes = now.getHours() * 60 + now.getMinutes();

    const rappels = missions.map((m) => {
      const heureStr = m.heure_souhaitee || m.creneau_livraison || '14:00';
      const [h, min] = heureStr.split(':').map((x) => parseInt(x, 10) || 0);
      const targetMinutes = h * 60 + min;
      const diffMinutes = targetMinutes - currentMinutes;

      let type = 'a_venir';
      let message = `À livrer bientôt à ${heureStr}`;
      let urgent = false;

      if (diffMinutes < 0) {
        type = 'en_retard';
        message = `Heure de livraison dépassée (${heureStr}) !`;
        urgent = true;
      } else if (diffMinutes <= 30) {
        type = 'imminent';
        message = `Livraison prévue dans moins de 30 min (${heureStr})`;
        urgent = true;
      }

      return {
        id: m.id,
        reference: m.numero_suivi || m.reference,
        produit_nom: m.produit_nom || 'Colis',
        destinataire_nom: m.nom_destinataire,
        telephone_destinataire: m.telephone_destinataire,
        adresse_livraison: m.adresse_livraison,
        heure_prevue: heureStr,
        type,
        message,
        urgent,
      };
    });

    return res.json({
      total_rappels: rappels.length,
      urgents_count: rappels.filter((r) => r.urgent).length,
      rappels,
    });
  } catch (err) {
    console.error('Erreur getRelances:', err);
    return res.status(500).json({ message: 'Erreur lors de la génération des rappels.' });
  }
}

// 12. Relevé de compte complet du chauffeur
async function getReleveCompte(req, res) {
  try {
    const livreur = await resolveLivreur(req);
    if (!livreur) return res.status(404).json({ message: 'Profil livreur introuvable.' });

    const [operations, versementsCaisse, versementsSalaire, commissions] = await Promise.all([
      OperationFinanciere.findAll({
        where: { livreur_id: livreur.id },
        include: [{ model: Livraison, as: 'livraison' }],
        order: [['created_at', 'DESC']],
      }),
      VersementLivreur.findAll({ where: { livreur_id: livreur.id }, order: [['date_demande', 'DESC']] }),
      VersementSalaire.findAll({ where: { livreur_id: livreur.id }, order: [['date_versement', 'DESC']] }),
      CommissionChauffeur.findAll({
        where: { livreur_id: livreur.id, statut: { [Op.in]: ['valide', 'paye'] } },
        include: [{ model: Livraison, as: 'livraison', attributes: ['id', 'numero_suivi', 'reference', 'produit_nom'] }],
        order: [['date', 'DESC']],
      }),
    ]);
    const caisses = await calculerCaissesLivreur(livreur.id);

    const codCollecte = operations
      .filter((o) => o.type === 'cod_collecte' && o.statut === 'valide' && o.sens === 'credit')
      .reduce((sum, o) => sum + Number(o.montant), 0);

    const fraisLivraison = operations
      .filter((o) => o.type === 'frais_livraison' && o.statut === 'valide')
      .reduce((sum, o) => sum + Number(o.montant), 0);

    const totalDepenses = operations
      .filter((o) => o.type === 'depense_livreur' && o.statut === 'valide')
      .reduce((sum, o) => sum + Number(o.montant), 0);

    return res.json({
      cod_collecte: codCollecte,
      frais_livraison: fraisLivraison,
      total_depenses: totalDepenses,
      montant_a_verser: codCollecte - totalDepenses,
      operations,
      versements_caisse: versementsCaisse,
      versements_salaire: versementsSalaire,
      commissions,
      compensations_commissions: caisses.compensations,
      commission_solde_reference: caisses.commission,
      total_solde_reference: Math.max(0, Number(caisses.salaire || 0) - Number(caisses.salaireReserve || 0)) + Number(caisses.commission || 0),
    });
  } catch (err) {
    return res.status(500).json({ message: 'Erreur relevé de compte.' });
  }
}

async function getStockEmbarqueChauffeur(req, res) {
  try {
    const livreur = await resolveLivreur(req);
    if (!livreur) return res.status(404).json({ message: 'Profil livreur introuvable.' });

    const includeStock = {
      model: Stock, as: 'stock',
      include: [{ model: Partenaire, as: 'partenaire', attributes: ['id', 'raison_sociale'] }],
    };

    // Filtre optionnel par partenaire
    const { partenaire_id } = req.query;
    if (partenaire_id) {
      includeStock.where = { partenaire_id: Number(partenaire_id) };
      includeStock.required = true;
    }

    const stocks = await StockLivreur.findAll({
      where: { livreur_id: livreur.id, quantite: { [Op.gt]: 0 } },
      include: [includeStock],
      order: [['updated_at', 'DESC']],
    });

    return res.json(stocks);
  } catch (err) {
    return res.status(500).json({ message: 'Erreur chargement stock embarqué.' });
  }
}

// 7. Attributions de stock envoyées par le magasinier en attente de confirmation
async function getAttributionsEnAttente(req, res) {
  try {
    const livreur = await resolveLivreur(req);
    if (!livreur) return res.status(404).json({ message: 'Profil livreur introuvable.' });

    const attributions = await AttributionStock.findAll({
      where: { livreur_id: livreur.id, statut: 'en_attente' },
      include: [
        {
          model: Stock,
          as: 'stock',
          include: [{ model: Partenaire, as: 'partenaire', attributes: ['id', 'raison_sociale', 'telephone'] }],
        },
      ],
      order: [['created_at', 'DESC']],
    });

    return res.json(attributions);
  } catch (err) {
    console.error('Erreur getAttributionsEnAttente:', err);
    return res.status(500).json({ message: 'Erreur lors de la récupération des dotations en attente.' });
  }
}

async function confirmerAttributionStock(req, res) {
  try {
    const { id } = req.params;
    const livreur = await resolveLivreur(req);
    if (!livreur) return res.status(404).json({ message: 'Profil livreur introuvable.' });

    const attribution = await AttributionStock.findOne({
      where: { id, livreur_id: livreur.id, statut: 'en_attente' },
      include: [{ model: Stock, as: 'stock' }],
    });

    if (!attribution) {
      return res.status(404).json({ message: 'Attribution introuvable ou déjà traitée.' });
    }

    const qte = Number(attribution.quantite);
    let nouveauSoldeLivreur = 0;

    await sequelize.transaction(async (t) => {
      await attribution.update(
        {
          statut: 'confirme',
          date_confirmation: new Date(),
        },
        { transaction: t }
      );

      let [stockLivreur] = await StockLivreur.findOrCreate({
        where: { stock_id: attribution.stock_id, livreur_id: livreur.id },
        defaults: {
          stock_id: attribution.stock_id,
          livreur_id: livreur.id,
          quantite: 0,
          quantite_allouee_cumul: 0,
          quantite_livree: 0,
          derniere_attribution: new Date(),
        },
        transaction: t,
      });

      const qteAvantLivreur = Number(stockLivreur.quantite);
      nouveauSoldeLivreur = qteAvantLivreur + qte;

      await stockLivreur.increment(
        {
          quantite: qte,
          quantite_allouee_cumul: qte,
        },
        { transaction: t }
      );
      await stockLivreur.update({ derniere_attribution: new Date() }, { transaction: t });

      await MouvementStock.create(
        {
          stock_id: attribution.stock_id,
          partenaire_id: attribution.stock.partenaire_id,
          livreur_id: livreur.id,
          type: 'attribution',
          quantite: qte,
          quantite_avant: qteAvantLivreur,
          quantite_apres: nouveauSoldeLivreur,
          motif: `Dotation confirmée par le livreur (${qte}x ${attribution.stock?.nom_produit || 'Produit'})`,
          cree_par: req.user.id,
        },
        { transaction: t }
      );
    });

    const io = getIO();
    if (io) {
      io.to(`user_${livreur.user_id}`).emit('stock_mis_a_jour', {
        stock_id: attribution.stock_id,
        quantite: nouveauSoldeLivreur,
      });
      io.to('magasinier').emit('stock_mis_a_jour');
      io.to('admin').emit('stock_mis_a_jour');
      io.to('dispatch').emit('stock_mis_a_jour');
    }

    // Signaler au Dispatch les courses en attente que ce livreur peut
    // maintenant prendre avec le stock qu'il vient de confirmer.
    try {
      const allocations = await StockLivreur.findAll({
        where: { livreur_id: livreur.id },
        attributes: ['stock_id', 'quantite'],
      });
      const quantitesDisponibles = new Map(allocations.map((row) => [Number(row.stock_id), Number(row.quantite)]));
      const coursesEnAttente = await Livraison.findAll({
        where: { statut: 'en_attente', avis_dispatch: 'valide', client_joignable: true },
        attributes: ['id', 'reference', 'stock_id', 'quantite', 'articles', 'created_at'],
        order: [['created_at', 'ASC']],
      });
      const coursePrete = coursesEnAttente.find((course) => {
        let articles = course.articles;
        if (typeof articles === 'string') {
          try { articles = JSON.parse(articles); } catch (_) { articles = []; }
        }
        const requirements = Array.isArray(articles) && articles.length
          ? [...articles.reduce((map, article) => {
              const stockId = Number(article.stock_id);
              if (stockId) map.set(stockId, (map.get(stockId) || 0) + Number(article.quantite || 0));
              return map;
            }, new Map())]
          : course.stock_id ? [[Number(course.stock_id), Number(course.quantite || 1)]] : [];
        return requirements.some(([stockId]) => stockId === Number(attribution.stock_id))
          && requirements.length > 0
          && requirements.every(([stockId, required]) => (quantitesDisponibles.get(stockId) || 0) >= required);
      });

      if (coursePrete) {
        const user = await User.findByPk(livreur.user_id, { attributes: ['nom'] });
        const payload = {
          livraison_id: coursePrete.id,
          reference: coursePrete.reference,
          livreur_id: livreur.id,
          livreur_nom: user?.nom || `Livreur #${livreur.id}`,
          stock_id: attribution.stock_id,
          produit_nom: attribution.stock?.nom_produit || 'Article',
          quantite: qte,
        };
        if (io) io.to('dispatch').emit('course_stock_disponible', payload);
        void sendNotificationToRole({
          role: 'dispatch',
          type: 'course_stock_disponible',
          titre: 'Course prête après dotation de stock',
          message: `${payload.livreur_nom} a confirmé le stock. La course ${payload.reference} peut maintenant lui être attribuée. Vous pouvez aussi choisir un autre livreur disposant du stock requis.`,
          livraison_id: coursePrete.id,
        }).catch((notificationError) => console.error('Erreur notification Dispatch après dotation:', notificationError));
      }
    } catch (notificationError) {
      // La confirmation de stock reste acquise même si la notification échoue.
      console.error('Erreur recherche des courses prêtes après dotation:', notificationError);
    }

    return res.json({
      message: `Entrée en stock confirmée avec succès ! Votre nouveau solde est de ${nouveauSoldeLivreur} unité(s).`,
      attribution,
      nouveauSolde: nouveauSoldeLivreur,
    });
  } catch (err) {
    console.error('Erreur confirmerAttributionStock:', err);
    return res.status(500).json({ message: 'Erreur lors de la confirmation de la dotation.' });
  }
}

async function refuserAttributionStock(req, res) {
  try {
    const { id } = req.params;
    const { motif } = req.body || {};
    const livreur = await resolveLivreur(req);
    if (!livreur) return res.status(404).json({ message: 'Profil livreur introuvable.' });

    const attribution = await AttributionStock.findOne({
      where: { id, livreur_id: livreur.id, statut: 'en_attente' },
      include: [{ model: Stock, as: 'stock' }],
    });

    if (!attribution) {
      return res.status(404).json({ message: 'Attribution introuvable ou déjà traitée.' });
    }

    const qte = Number(attribution.quantite);

    await sequelize.transaction(async (t) => {
      await attribution.update(
        {
          statut: 'refuse',
          motif: motif || 'Dotation refusée par le livreur',
        },
        { transaction: t }
      );

      if (attribution.stock) {
        await attribution.stock.increment('quantite_magasin', { by: qte, transaction: t });
      }
    });

    const io = getIO();
    if (io) {
      io.to('magasinier').emit('stock_mis_a_jour');
      io.to('admin').emit('stock_mis_a_jour');
    }

    return res.json({
      message: 'Dotation refusée. La marchandise a été réintégrée au stock du magasinier.',
      attribution,
    });
  } catch (err) {
    console.error('Erreur refuserAttributionStock:', err);
    return res.status(500).json({ message: 'Erreur lors du refus de la dotation.' });
  }
}

// 10. Liste des collègues livreurs pour transmission de course
async function getColleguesDisponibles(req, res) {
  try {
    const livreur = await resolveLivreur(req);
    if (!livreur) return res.status(404).json({ message: 'Profil livreur introuvable.' });

    const collegues = await Livreur.findAll({
      where: {
        id: { [Op.ne]: livreur.id },
      },
      include: [
        {
          model: User,
          as: 'user',
          attributes: ['id', 'nom', 'email', 'statut'],
          where: { statut: 'actif' },
        },
      ],
      attributes: ['id', 'telephone', 'type_vehicule', 'moto_matricule', 'zone_affectee', 'disponible', 'note_moyenne'],
      order: [
        ['disponible', 'DESC'],
        ['zone_affectee', 'ASC'],
      ],
    });

    const formatted = collegues.map((c) => ({
      id: c.id,
      nom: c.user?.nom || `Livreur #${c.id}`,
      telephone: c.telephone || '',
      type_vehicule: c.type_vehicule || 'moto',
      moto_matricule: c.moto_matricule || '',
      zone_affectee: c.zone_affectee || 'Douala',
      disponible: c.disponible,
      note_moyenne: c.note_moyenne || 5.0,
    }));

    return res.json(formatted);
  } catch (err) {
    console.error('Erreur getColleguesDisponibles:', err);
    return res.status(500).json({ message: 'Erreur lors de la récupération des collègues livreurs.' });
  }
}

// 11. Transmettre une commande à un autre livreur (ou au Dispatch)
async function transmettreLivraison(req, res) {
  const { id } = req.params;
  const { nouveau_livreur_id, motif } = req.body;

  try {
    const ancienLivreur = await resolveLivreur(req);
    if (!ancienLivreur) return res.status(404).json({ message: 'Profil livreur introuvable.' });

    if (!nouveau_livreur_id) {
      return res.status(400).json({ message: 'Veuillez spécifier le livreur destinataire ou choisir le Dispatch.' });
    }

    const livraison = await Livraison.findOne({
      where: { id, livreur_id: ancienLivreur.id },
      include: [
        { model: Stock, as: 'stock' },
        { model: Partenaire, as: 'partenaire', include: [{ model: User, as: 'user', attributes: ['id', 'nom', 'email'] }] },
      ],
    });

    if (!livraison) {
      return res.status(404).json({ message: 'Livraison introuvable ou non assignée à votre tournée.' });
    }

    if (livraison.statut === 'livre') {
      return res.status(400).json({ message: 'Cette commande a déjà été marquée comme livrée.' });
    }
    if (livraison.statut === 'annulee') {
      return res.status(400).json({ message: 'Cette commande a été annulée.' });
    }

    const motifTexte = motif && motif.trim() ? motif.trim() : 'Empêchement du livreur initial';
    const qteCommande = Number(livraison.quantite || 1);
    const ancienLivreurNom = req.user.nom || `Livreur #${ancienLivreur.id}`;

    const isDispatch = nouveau_livreur_id === 'dispatch' || nouveau_livreur_id === null;
    let nouveauLivreur = null;

    if (!isDispatch) {
      if (Number(nouveau_livreur_id) === Number(ancienLivreur.id)) {
        return res.status(400).json({ message: 'Impossible de vous transmettre la commande à vous-même.' });
      }

      nouveauLivreur = await Livreur.findByPk(nouveau_livreur_id, {
        include: [{ model: User, as: 'user', attributes: ['id', 'nom', 'email'] }],
      });
      if (!nouveauLivreur) {
        return res.status(404).json({ message: 'Le livreur sélectionné est introuvable.' });
      }
    }

    const nouveauLivreurNom = isDispatch ? 'Dispatch (Pool central)' : (nouveauLivreur.user?.nom || `Livreur #${nouveauLivreur.id}`);

    if (!isDispatch) {
      // Transfert entre livreurs : nécessite l'acceptation préalable du collègue
      await livraison.update({
        transfert_statut: 'en_attente',
        transfert_vers_livreur_id: nouveauLivreur.id,
        transfert_depuis_livreur_id: ancienLivreur.id,
        transfert_motif: motifTexte,
        transfert_date: new Date(),
      });

      const io = getIO();
      const payload = {
        livraison_id: livraison.id,
        reference: livraison.reference,
        numero_suivi: livraison.numero_suivi || livraison.reference,
        ancien_livreur_nom: ancienLivreurNom,
        ancien_livreur_id: ancienLivreur.id,
        destinataire_livreur_id: nouveauLivreur.id,
        motif: motifTexte,
      };

      if (io) {
        io.to(`user_${nouveauLivreur.user_id}`).emit('demande_transfert_course', payload);
        io.to(`user_${nouveauLivreur.user_id}`).emit('livraisons_mises_a_jour');
        io.to(`user_${req.user.id}`).emit('livraisons_mises_a_jour');
        io.to('dispatch').emit('livraison_mise_a_jour', payload);
        io.to('admin').emit('livraison_mise_a_jour', payload);
      }

      if (nouveauLivreur.user_id) {
        await sendNotification({
          destinataire_id: nouveauLivreur.user_id,
          type: 'livraison',
          titre: 'Demande de transfert de course',
          message: `${ancienLivreurNom} souhaite vous transférer la commande #${livraison.numero_suivi || livraison.reference}. Motif : ${motifTexte}.`,
          livraison_id: livraison.id,
        }).catch(() => {});
      }

      return res.json({
        message: `Demande de transfert transmise à ${nouveauLivreurNom}. La commande sera transférée dès son acceptation.`,
        livraison,
      });
    }

    // Cas où la commande est retournée au pool central du Dispatch
    await sequelize.transaction(async (t) => {
      await livraison.update(
        {
          livreur_id: null,
          statut: 'en_attente',
          diffusee_a_tous: true,
          reception_confirmee_livreur: false,
          transfert_statut: 'aucun',
        },
        { transaction: t }
      );

      if (livraison.stock_id) {
        const stockLivreurAncien = await StockLivreur.findOne({
          where: { stock_id: livraison.stock_id, livreur_id: ancienLivreur.id },
          transaction: t,
          lock: t.LOCK.UPDATE,
        });

        if (stockLivreurAncien && Number(stockLivreurAncien.quantite) >= qteCommande) {
          await stockLivreurAncien.decrement('quantite', { by: qteCommande, transaction: t });

          if (livraison.stock) {
            await livraison.stock.increment('quantite_disponible', { by: qteCommande, transaction: t });
            await MouvementStock.create(
              {
                stock_id: livraison.stock_id,
                partenaire_id: livraison.partenaire_id,
                livreur_id: ancienLivreur.id,
                livraison_id: livraison.id,
                type: 'retour',
                quantite: qteCommande,
                quantite_avant: Number(stockLivreurAncien.quantite),
                quantite_apres: Number(stockLivreurAncien.quantite) - qteCommande,
                motif: `Colis retourné au Dispatch par ${ancienLivreurNom} (Motif : ${motifTexte})`,
                cree_par: req.user.id,
              },
              { transaction: t }
            );
          }
        }
      }

      await StatutHistorique.create(
        {
          livraison_id: livraison.id,
          statut_avant: livraison.statut,
          statut_apres: 'en_attente',
          cree_par: req.user.id,
          commentaire: `Course remise au Dispatch par ${ancienLivreurNom}. Motif : ${motifTexte}`,
        },
        { transaction: t }
      );
    });

    const io = getIO();
    const payloadDispatch = {
      livraison_id: livraison.id,
      reference: livraison.reference,
      numero_suivi: livraison.numero_suivi || livraison.reference,
      livraison,
      ancien_livreur_id: ancienLivreur.id,
      ancien_livreur_nom: ancienLivreurNom,
      motif: motifTexte,
    };

    if (io) {
      io.to(`user_${req.user.id}`).emit('livraisons_mises_a_jour');
      io.to(`user_${req.user.id}`).emit('stock_mis_a_jour');
      io.to('dispatch').emit('livraison_mise_a_jour', payloadDispatch);
      io.to('dispatch').emit('course_transmise', payloadDispatch);
      io.to('admin').emit('livraison_mise_a_jour', payloadDispatch);
      if (livraison.partenaire?.user_id) {
        io.to(`user_${livraison.partenaire.user_id}`).emit('livraison_mise_a_jour', payloadDispatch);
      }
    }

    await sendNotificationToRole({
      role: 'dispatch',
      type: 'course_transmise_dispatch',
      titre: 'Course transmise au Dispatch',
      message: `${ancienLivreurNom} a remis la commande #${livraison.numero_suivi || livraison.reference} au Dispatch. Motif : ${motifTexte}.`,
      livraison_id: livraison.id,
    });

    return res.json({
      message: `La commande a été remise au Dispatch avec succès.`,
      livraison,
    });
  } catch (err) {
    console.error('Erreur transmettreLivraison:', err);
    return res.status(500).json({ message: 'Erreur lors de la transmission de la commande.', error: err.message });
  }
}

// 12. Répondre à une demande de transfert de course (Accepter / Refuser)
async function repondreTransfertLivraison(req, res) {
  const { id } = req.params;
  const { action } = req.body; // 'accepter' | 'refuser'

  try {
    const livreur = await resolveLivreur(req);
    if (!livreur) return res.status(404).json({ message: 'Profil livreur introuvable.' });

    const livraison = await Livraison.findOne({
      where: {
        id,
        transfert_vers_livreur_id: livreur.id,
        transfert_statut: 'en_attente',
      },
      include: [
        { model: Stock, as: 'stock' },
        { model: Partenaire, as: 'partenaire', include: [{ model: User, as: 'user' }] },
        { model: Livreur, as: 'transfertDepuisLivreur', include: [{ model: User, as: 'user' }] },
      ],
    });

    if (!livraison) {
      return res.status(404).json({ message: 'Demande de transfert introuvable ou déjà traitée.' });
    }

    const ancienLivreur = livraison.transfertDepuisLivreur;
    const ancienLivreurNom = ancienLivreur?.user?.nom || `Livreur #${livraison.transfert_depuis_livreur_id}`;
    const nouveauLivreurNom = req.user.nom || `Livreur #${livreur.id}`;
    const qteCommande = Number(livraison.quantite || 1);

    if (action === 'refuser') {
      await livraison.update({
        transfert_statut: 'refuse',
      });

      const io = getIO();
      if (io) {
        if (ancienLivreur?.user_id) {
          io.to(`user_${ancienLivreur.user_id}`).emit('transfert_course_refuse', { livraison_id: livraison.id });
          io.to(`user_${ancienLivreur.user_id}`).emit('livraisons_mises_a_jour');
        }
        io.to(`user_${req.user.id}`).emit('livraisons_mises_a_jour');
        io.to('dispatch').emit('livraison_mise_a_jour', { id: livraison.id });
      }

      if (ancienLivreur?.user_id) {
        await sendNotification({
          destinataire_id: ancienLivreur.user_id,
          type: 'livraison',
          titre: 'Transfert de course refusé',
          message: `${nouveauLivreurNom} a refusé votre demande de transfert pour la commande #${livraison.numero_suivi || livraison.reference}.`,
          livraison_id: livraison.id,
        }).catch(() => {});
      }

      return res.json({ message: 'Demande de transfert refusée.', livraison });
    }

    // Action === 'accepter'
    if (livraison.stock_id) {
      const stockDisponible = await StockLivreur.findOne({ where: { stock_id: livraison.stock_id, livreur_id: livreur.id } });
      if (!stockDisponible || Number(stockDisponible.quantite) < qteCommande) {
        return res.status(409).json({ message: `Stock insuffisant chez le livreur destinataire (${stockDisponible?.quantite || 0}/${qteCommande}). Le stock du livreur qui transmet la course reste inchangé.` });
      }
    }
    await sequelize.transaction(async (t) => {
      // 1. Réassigner la livraison au nouveau livreur avec confirmation de réception
      await livraison.update(
        {
          livreur_id: livreur.id,
          date_attribution: new Date(),
          transfert_statut: 'accepte',
          reception_confirmee_livreur: true,
          reception_date_livreur: new Date(),
          statut: 'en_cours',
        },
        { transaction: t }
      );

      // 3. Statut Historique
      await StatutHistorique.create(
        {
          livraison_id: livraison.id,
          statut_avant: livraison.statut,
          statut_apres: 'en_cours',
          cree_par: req.user.id,
          commentaire: `Transfert accepté : Course reprise par ${nouveauLivreurNom} (transférée par ${ancienLivreurNom}).`,
        },
        { transaction: t }
      );
    });

    // 4. Notifications & Sockets
    const io = getIO();
    const payload = {
      livraison_id: livraison.id,
      livraison,
      nouveau_livreur_id: livreur.id,
      nouveau_livreur_nom: nouveauLivreurNom,
    };

    if (io) {
      if (ancienLivreur?.user_id) {
        io.to(`user_${ancienLivreur.user_id}`).emit('transfert_course_accepte', payload);
        io.to(`user_${ancienLivreur.user_id}`).emit('livraisons_mises_a_jour');
        io.to(`user_${ancienLivreur.user_id}`).emit('stock_mis_a_jour');
      }
      io.to(`user_${req.user.id}`).emit('livraisons_mises_a_jour');
      io.to(`user_${req.user.id}`).emit('stock_mis_a_jour');
      io.to('dispatch').emit('livraison_mise_a_jour', payload);
      io.to('admin').emit('livraison_mise_a_jour', payload);
      if (livraison.partenaire?.user_id) {
        io.to(`user_${livraison.partenaire.user_id}`).emit('livraison_mise_a_jour', payload);
      }
    }

    if (ancienLivreur?.user_id) {
      await sendNotification({
        destinataire_id: ancienLivreur.user_id,
        type: 'livraison',
        titre: 'Transfert de course accepté',
        message: `${nouveauLivreurNom} a accepté votre transfert pour la commande #${livraison.numero_suivi || livraison.reference}. La course lui est désormais attribuée.`,
        livraison_id: livraison.id,
      }).catch(() => {});
    }

    return res.json({ message: `Vous avez accepté la course avec succès. Bonne livraison !`, livraison });
  } catch (err) {
    console.error('Erreur repondreTransfertLivraison:', err);
    return res.status(500).json({ message: 'Erreur lors du traitement du transfert.', error: err.message });
  }
}

// 13. Confirmer la réception physique du colis par le livreur
async function confirmerReceptionCommande(req, res) {
  try {
    const { id } = req.params;
    const livreur = await resolveLivreur(req);
    if (!livreur) return res.status(404).json({ message: 'Profil livreur introuvable.' });

    const livraison = await Livraison.findOne({
      where: { id, livreur_id: livreur.id },
      include: [{ model: Partenaire, as: 'partenaire' }],
    });

    if (!livraison) {
      return res.status(404).json({ message: 'Commande introuvable ou non assignée à votre profil.' });
    }

    if (livraison.statut === 'annulee') {
      return res.status(409).json({ message: 'Cette course a été annulée par le Dispatch.' });
    }
    if (!['attribuee', 'en_cours'].includes(livraison.statut)) {
      return res.status(409).json({ message: 'Cette course n’est plus disponible dans votre tournée.' });
    }

    if (livraison.reception_confirmee_livreur) {
      return res.json({ message: 'Réception déjà confirmée.', livraison });
    }

    const now = new Date();
    await livraison.update({
      reception_confirmee_livreur: true,
      reception_date_livreur: now,
      statut: 'en_cours',
    });

    await StatutHistorique.create({
      livraison_id: livraison.id,
      statut_avant: livraison.statut,
      statut_apres: 'en_cours',
      cree_par: req.user.id,
      commentaire: `Réception du colis confirmée par le chauffeur ${req.user.nom}. Prêt pour la livraison.`,
    });

    const io = getIO();
    if (io) {
      const payload = {
        livraison_id: livraison.id,
        livraison,
        reception_confirmee_livreur: true,
        reception_date_livreur: now,
        statut: 'en_cours',
      };
      io.to('dispatch').emit('livraison_mise_a_jour', payload);
      io.to('admin').emit('livraison_mise_a_jour', payload);
      if (livraison.partenaire?.user_id) {
        io.to(`user_${livraison.partenaire.user_id}`).emit('livraison_mise_a_jour', payload);
      }
    }

    return res.json({ message: 'Réception du colis confirmée avec succès. Vous pouvez maintenant effectuer la livraison.', livraison });
  } catch (err) {
    console.error('Erreur confirmerReceptionCommande:', err);
    return res.status(500).json({ message: 'Erreur confirmation réception.' });
  }
}

async function refuserReceptionCommande(req, res) {
  try {
    const livreur = await resolveLivreur(req);
    if (!livreur) return res.status(404).json({ message: 'Profil livreur introuvable.' });
    const motif = String(req.body.motif || '').trim();
    if (!motif) return res.status(400).json({ message: 'Veuillez préciser pourquoi vous refusez cette course.' });

    const livraison = await Livraison.findOne({
      where: { id: req.params.id, livreur_id: livreur.id },
      include: [{ model: Partenaire, as: 'partenaire' }],
    });
    if (!livraison) return res.status(404).json({ message: 'Course introuvable ou non attribuée à votre profil.' });
    if (livraison.reception_confirmee_livreur || !['attribuee', 'en_cours'].includes(livraison.statut)) {
      return res.status(409).json({ message: 'Cette course ne peut plus être refusée après la confirmation de réception.' });
    }

    const previousStatus = livraison.statut;
    await sequelize.transaction(async (transaction) => {
      await livraison.update({
        livreur_id: null,
        statut: 'en_attente',
        heure_debut: null,
        reception_confirmee_livreur: false,
        reception_date_livreur: null,
        // Après un refus, la course revient dans la file Dispatch sans être
        // rediffusée à tous les livreurs (sinon elle réapparaît immédiatement
        // dans le tableau du livreur qui vient de la refuser).
        diffusee_a_tous: false,
        transfert_statut: 'aucun',
        transfert_vers_livreur_id: null,
        transfert_depuis_livreur_id: null,
        transfert_motif: null,
        motif_refus: motif.slice(0, 255),
      }, { transaction });
      await StatutHistorique.create({
        livraison_id: livraison.id,
        statut_avant: previousStatus,
        statut_apres: 'en_attente',
        cree_par: req.user.id,
        commentaire: `Course refusée avant réception par ${req.user.nom}. Motif : ${motif}`,
      }, { transaction });
    });
    await refreshDriverAvailability(livreur.id);

    const payload = {
      livraison_id: livraison.id,
      nouveau_statut: 'en_attente',
      livreur_id: null,
      reception_confirmee_livreur: false,
      motif_refus: motif,
      livraison,
    };
    const io = getIO();
    if (io) {
      io.to('dispatch').emit('livraison_mise_a_jour', payload);
      io.to('admin').emit('livraison_mise_a_jour', payload);
      io.to(`user_${req.user.id}`).emit('livraisons_mises_a_jour');
      if (livraison.partenaire?.user_id) io.to(`user_${livraison.partenaire.user_id}`).emit('livraison_mise_a_jour', payload);
    }
    await sendNotificationToRole({
      role: 'dispatch',
      type: 'reception_course_refusee',
      titre: 'Réception de course refusée',
      message: `${req.user.nom} a refusé la course #${livraison.numero_suivi || livraison.reference}. Motif : ${motif}`,
      livraison_id: livraison.id,
    });
    return res.json({ message: 'Course refusée et renvoyée au Dispatch pour réaffectation.', livraison });
  } catch (err) {
    console.error('Erreur refuserReceptionCommande:', err);
    return res.status(500).json({ message: 'Erreur lors du refus de la course.' });
  }
}

// 14. Demander un transfert de stock à un collègue livreur
async function demanderTransfertStock(req, res) {
  try {
    const { destinataire_livreur_id, stock_id, quantite, motif } = req.body;
    const expediteur = await resolveLivreur(req);
    if (!expediteur) return res.status(404).json({ message: 'Profil livreur introuvable.' });

    const qte = parseInt(quantite, 10);
    if (!qte || qte <= 0) return res.status(400).json({ message: 'Quantité invalide.' });

    if (!destinataire_livreur_id || Number(destinataire_livreur_id) === Number(expediteur.id)) {
      return res.status(400).json({ message: 'Veuillez choisir un collègue destinataire valide.' });
    }

    const destinataire = await Livreur.findByPk(destinataire_livreur_id, {
      include: [{ model: User, as: 'user' }],
    });
    if (!destinataire) return res.status(404).json({ message: 'Collègue destinataire introuvable.' });

    const stockLivreur = await StockLivreur.findOne({
      where: { livreur_id: expediteur.id, stock_id },
      include: [{ model: Stock, as: 'stock' }],
    });

    if (!stockLivreur || Number(stockLivreur.quantite) < qte) {
      return res.status(400).json({ message: 'Stock embarqué insuffisant pour ce transfert.' });
    }

    const transfert = await TransfertStockLivreur.create({
      expediteur_livreur_id: expediteur.id,
      destinataire_livreur_id: destinataire.id,
      stock_id,
      quantite: qte,
      motif: motif || 'Dépannage en cours de mission',
      statut: 'en_attente',
      date_demande: new Date(),
    });

    const io = getIO();
    if (io) {
      io.to(`user_${destinataire.user_id}`).emit('transfert_stock_recu', {
        id: transfert.id,
        expediteur_nom: req.user.nom,
        article: stockLivreur.stock?.nom_article || 'Article',
        quantite: qte,
        motif: transfert.motif,
      });
      io.to(`user_${destinataire.user_id}`).emit('transferts_stock_mis_a_jour');
      io.to(`user_${req.user.id}`).emit('transferts_stock_mis_a_jour');
      io.to('dispatch').emit('transferts_stock_mis_a_jour');
    }

    if (destinataire.user_id) {
      await sendNotification({
        destinataire_id: destinataire.user_id,
        type: 'stock',
        titre: 'Proposition de transfert de stock',
        message: `${req.user.nom} souhaite vous transférer ${qte} unité(s) de ${stockLivreur.stock?.nom_article || 'produit'}. En attente de votre acceptation.`,
      }).catch(() => {});
    }

    await sendNotificationToRole({
      role: 'dispatch',
      type: 'transfert_stock_livreur',
      titre: 'Transfert de stock entre livreurs',
      message: `${req.user.nom} propose ${qte} unité(s) de ${stockLivreur.stock?.nom_article || 'stock'} à ${destinataire.user?.nom || 'un livreur'}. En attente de réponse.`,
    });

    return res.json({
      message: `Demande de transfert de stock envoyée à ${destinataire.user?.nom || 'votre collègue'}. Le stock sera transféré dès son acceptation.`,
      transfert,
    });
  } catch (err) {
    console.error('Erreur demanderTransfertStock:', err);
    return res.status(500).json({ message: 'Erreur lors de la demande de transfert de stock.', error: err.message });
  }
}

// 15. Répondre à un transfert de stock (Accepter / Refuser)
async function repondreTransfertStock(req, res) {
  try {
    const { id } = req.params;
    const { action } = req.body; // 'accepter' | 'refuser'
    const destinataire = await resolveLivreur(req);
    if (!destinataire) return res.status(404).json({ message: 'Profil livreur introuvable.' });

    const transfert = await TransfertStockLivreur.findOne({
      where: { id, destinataire_livreur_id: destinataire.id, statut: 'en_attente' },
      include: [
        { model: Stock, as: 'stock' },
        { model: Livreur, as: 'expediteur', include: [{ model: User, as: 'user' }] },
      ],
    });

    if (!transfert) {
      return res.status(404).json({ message: 'Demande de transfert introuvable ou déjà traitée.' });
    }

    const expediteur = transfert.expediteur;
    const expediteurNom = expediteur?.user?.nom || `Livreur #${transfert.expediteur_livreur_id}`;
    const destinataireNom = req.user.nom || `Livreur #${destinataire.id}`;
    const qte = Number(transfert.quantite);

    if (action === 'refuser') {
      await transfert.update({ statut: 'refuse', date_reponse: new Date() });

      const io = getIO();
      if (io) {
        if (expediteur?.user_id) {
          io.to(`user_${expediteur.user_id}`).emit('transfert_stock_refuse', { id: transfert.id });
          io.to(`user_${expediteur.user_id}`).emit('transferts_stock_mis_a_jour');
        }
        io.to(`user_${req.user.id}`).emit('transferts_stock_mis_a_jour');
      }

      if (expediteur?.user_id) {
        await sendNotification({
          destinataire_id: expediteur.user_id,
          type: 'stock',
          titre: 'Transfert de stock refusé',
          message: `${destinataireNom} a refusé votre transfert de stock pour l'article ${transfert.stock?.nom_article || ''}.`,
        }).catch(() => {});
      }

      return res.json({ message: 'Transfert de stock refusé.', transfert });
    }

    // Action === 'accepter'
    await sequelize.transaction(async (t) => {
      const stockExpediteur = await StockLivreur.findOne({
        where: { stock_id: transfert.stock_id, livreur_id: expediteur.id },
        transaction: t,
        lock: t.LOCK.UPDATE,
      });

      if (!stockExpediteur || Number(stockExpediteur.quantite) < qte) {
        throw new Error("L'expéditeur ne dispose plus d'assez de stock pour ce transfert.");
      }

      await stockExpediteur.decrement('quantite', { by: qte, transaction: t });

      const [stockDestinataire] = await StockLivreur.findOrCreate({
        where: { stock_id: transfert.stock_id, livreur_id: destinataire.id },
        defaults: {
          stock_id: transfert.stock_id,
          livreur_id: destinataire.id,
          quantite: 0,
          quantite_allouee_cumul: 0,
          quantite_livree: 0,
        },
        transaction: t,
        lock: t.LOCK.UPDATE,
      });

      await stockDestinataire.increment('quantite', { by: qte, transaction: t });
      await stockDestinataire.update({ derniere_attribution: new Date() }, { transaction: t });

      await MouvementStock.create(
        {
          stock_id: transfert.stock_id,
          partenaire_id: transfert.stock?.partenaire_id || null,
          livreur_id: expediteur.id,
          type: 'sortie',
          quantite: qte,
          quantite_avant: Number(stockExpediteur.quantite),
          quantite_apres: Number(stockExpediteur.quantite) - qte,
          motif: `Transfert de stock vers ${destinataireNom} (Motif : ${transfert.motif || 'Dépannage'})`,
          cree_par: req.user.id,
        },
        { transaction: t }
      );

      await MouvementStock.create(
        {
          stock_id: transfert.stock_id,
          partenaire_id: transfert.stock?.partenaire_id || null,
          livreur_id: destinataire.id,
          type: 'entree',
          quantite: qte,
          quantite_avant: Number(stockDestinataire.quantite),
          quantite_apres: Number(stockDestinataire.quantite) + qte,
          motif: `Stock reçu par transfert de ${expediteurNom} (Motif : ${transfert.motif || 'Dépannage'})`,
          cree_par: req.user.id,
        },
        { transaction: t }
      );

      await transfert.update({ statut: 'accepte', date_reponse: new Date() }, { transaction: t });
    });

    const io = getIO();
    if (io) {
      if (expediteur?.user_id) {
        io.to(`user_${expediteur.user_id}`).emit('transfert_stock_accepte', { id: transfert.id });
        io.to(`user_${expediteur.user_id}`).emit('stock_mis_a_jour');
        io.to(`user_${expediteur.user_id}`).emit('transferts_stock_mis_a_jour');
      }
      io.to(`user_${req.user.id}`).emit('stock_mis_a_jour');
      io.to(`user_${req.user.id}`).emit('transferts_stock_mis_a_jour');
      io.to('dispatch').emit('stock_mis_a_jour');
    }

    if (expediteur?.user_id) {
      await sendNotification({
        destinataire_id: expediteur.user_id,
        type: 'stock',
        titre: 'Transfert de stock accepté',
        message: `${destinataireNom} a accepté votre transfert de ${qte} unité(s) de ${transfert.stock?.nom_article || 'produit'}. Le stock a été crédité sur son compte.`,
      }).catch(() => {});
    }

    return res.json({ message: `Transfert accepté. ${qte} unité(s) ont été ajoutées à votre stock embarqué !`, transfert });
  } catch (err) {
    console.error('Erreur repondreTransfertStock:', err);
    return res.status(500).json({ message: err.message || 'Erreur lors du traitement du transfert de stock.' });
  }
}

// 16. Liste des transferts de stock
async function getTransfertsStock(req, res) {
  try {
    const livreur = await resolveLivreur(req);
    if (!livreur) return res.status(404).json({ message: 'Profil livreur introuvable.' });

    const transferts = await TransfertStockLivreur.findAll({
      where: {
        [Op.or]: [
          { expediteur_livreur_id: livreur.id },
          { destinataire_livreur_id: livreur.id },
        ],
      },
      include: [
        { model: Stock, as: 'stock' },
        // Le téléphone appartient au profil Livreur, pas à la table users.
        { model: Livreur, as: 'expediteur', include: [{ model: User, as: 'user', attributes: ['id', 'nom'] }] },
        { model: Livreur, as: 'destinataire', include: [{ model: User, as: 'user', attributes: ['id', 'nom'] }] },
      ],
      order: [['date_demande', 'DESC']],
    });

    return res.json(transferts);
  } catch (err) {
    console.error('Erreur getTransfertsStock:', err);
    return res.status(500).json({ message: 'Erreur chargement transferts stock.' });
  }
}

// 17. Demande de retrait des gains / commissions
async function demanderRetraitCommissions(req, res) {
  try {
    const { montant, telephone_paiement, moyen_paiement, notes } = req.body;
    const livreur = await resolveLivreur(req);
    if (!livreur) return res.status(404).json({ message: 'Profil livreur introuvable.' });

    const retraitMontant = parseFloat(montant);
    if (!retraitMontant || retraitMontant <= 0) {
      return res.status(400).json({ message: 'Le montant du retrait doit être supérieur à zéro.' });
    }

    const caisses = await calculerCaissesLivreur(livreur.id);
    const salaireDisponible = Math.max(0, caisses.salaire - caisses.salaireReserve);
    const commissionsNettesDisponibles = caisses.commission - caisses.commissionReservee;
    const commissionDisponible = Math.max(0, commissionsNettesDisponibles);
    const soldeDisponible = Math.max(0, salaireDisponible + commissionsNettesDisponibles);

    if (retraitMontant > soldeDisponible) {
      return res.status(400).json({
        message: `Solde total salaire + commissions insuffisant. Solde disponible : ${soldeDisponible.toLocaleString('fr-FR')} FCFA.`,
      });
    }

    const op = await OperationFinanciere.create({
      livreur_id: livreur.id,
      type: 'retrait_commission_livreur',
      sens: 'debit',
      montant: retraitMontant,
      statut: 'en_attente',
      motif: `Retrait commissions (${moyen_paiement || 'Mobile Money'}: ${telephone_paiement || req.user.telephone || ''}) ${notes ? '- ' + notes : ''}`,
      solde_avant: soldeDisponible,
      solde_apres: soldeDisponible - retraitMontant,
      cree_par: req.user.id,
    });

    const partSalaire = Math.max(0, retraitMontant - commissionDisponible);
    if (partSalaire > 0) {
      await VersementSalaire.create({ livreur_id: livreur.id, montant: partSalaire, periode: `Retrait global #${op.id}`, statut: 'en_attente', mode_paiement: moyen_paiement || 'Mobile Money', reference_paiement: `retrait-global:${op.id}`, cree_par: req.user.id });
    }

    try {
      const staffUsers = await User.findAll({
        where: {
          role: { [Op.in]: ['dispatch', 'admin'] },
          statut: 'actif',
        },
      });
      for (const staff of staffUsers) {
        await Notification.create({
          destinataire_id: staff.id,
          type: 'retrait',
          titre: 'Demande de retrait commission livreur',
          message: `${req.user.nom} sollicite un retrait de commission de ${retraitMontant.toLocaleString('fr-FR')} FCFA.`,
          urgent: true,
        });
      }
    } catch (notifErr) {
      console.error('Erreur notification staff retrait commission livreur:', notifErr);
    }

    const io = getIO();
    if (io) {
      const payloadLivreur = {
        operation_id: op.id,
        montant: retraitMontant,
        motif: op.motif,
        livreur_nom: req.user.nom,
        role: 'livreur',
        created_at: op.created_at,
        operation: op,
      };
      io.to('admin').emit('nouvelle_demande_retrait', payloadLivreur);
      io.to('admin').emit('nouvelle_demande_retrait_commission', payloadLivreur);
      io.to('admin').emit('retraits_commissions_mis_a_jour');
      io.to('admin').emit('retraits_mis_a_jour');
      io.to('dispatch').emit('nouvelle_demande_retrait', payloadLivreur);
      io.to('dispatch').emit('nouvelle_demande_retrait_commission', payloadLivreur);
      io.to('dispatch').emit('retraits_commissions_mis_a_jour');
      io.to('dispatch').emit('retraits_mis_a_jour');
      io.to(`user_${req.user.id}`).emit('commissions_mises_a_jour');
    }

    return res.json({
      message: "Votre demande de retrait de commissions a été envoyée. Elle sera validée par le Dispatch ou l'Admin.",
      operation: op,
    });
  } catch (err) {
    console.error('Erreur demanderRetraitCommissions:', err);
    return res.status(500).json({ message: 'Erreur lors de la demande de retrait de commissions.', error: err.message });
  }
}

// 18. Historique des retraits de commissions
async function getRetraitsCommissions(req, res) {
  try {
    const livreur = await resolveLivreur(req);
    if (!livreur) return res.status(404).json({ message: 'Profil livreur introuvable.' });

    const retraits = await OperationFinanciere.findAll({
      where: {
        livreur_id: livreur.id,
        type: 'retrait_commission_livreur',
      },
      order: [['created_at', 'DESC']],
    });

    return res.json(retraits);
  } catch (err) {
    console.error('Erreur getRetraitsCommissions:', err);
    return res.status(500).json({ message: 'Erreur chargement historique des retraits.' });
  }
}

async function getVersementsCaisse(req, res) {
  try {
    const livreur = await resolveLivreur(req);
    if (!livreur) return res.status(404).json({ message: 'Profil livreur introuvable.' });
    return res.json(await VersementLivreur.findAll({ where: { livreur_id: livreur.id }, order: [['date_demande', 'DESC']] }));
  } catch (err) {
    return res.status(500).json({ message: 'Erreur lors du chargement des versements.' });
  }
}

async function demanderVersementCaisse(req, res) {
  try {
    const livreur = await resolveLivreur(req);
    if (!livreur) return res.status(404).json({ message: 'Profil livreur introuvable.' });
    const montantRecouvrement = Number(req.body.montant_recouvrement || 0);
    // Les frais de livraison sont facturés au partenaire; le livreur ne les verse pas.
    const montantFrais = 0;
    if (!Number.isFinite(montantRecouvrement) || !Number.isFinite(montantFrais) || montantRecouvrement < 0 || montantFrais < 0 || montantRecouvrement + montantFrais <= 0) {
      return res.status(400).json({ message: 'Les montants à verser sont invalides.' });
    }
    const demande = await sequelize.transaction(async (transaction) => {
      const pending = await VersementLivreur.findOne({ where: { livreur_id: livreur.id, statut: 'en_attente' }, transaction, lock: transaction.LOCK.UPDATE });
      if (pending) throw Object.assign(new Error('Un versement est déjà en attente de validation.'), { status: 409 });
      const operations = await OperationFinanciere.findAll({ where: { livreur_id: livreur.id, statut: 'valide' }, transaction });
      const paid = await VersementLivreur.findAll({ where: { livreur_id: livreur.id, statut: 'valide' }, transaction });
      const availableCOD = operations.filter((op) => op.type === 'cod_collecte' && op.sens === 'credit').reduce((sum, op) => sum + Number(op.montant), 0) - paid.reduce((sum, v) => sum + Number(v.montant_recouvrement), 0);
      const expenses = operations.filter((op) => op.type === 'depense_livreur' && op.sens === 'debit').reduce((sum, op) => sum + Number(op.montant), 0);
      const availableNet = Math.max(0, availableCOD - expenses);
      if (montantRecouvrement > availableNet) throw Object.assign(new Error('La somme demandée dépasse le montant net à verser (recouvrement moins dépenses).'), { status: 409 });
      return VersementLivreur.create({ livreur_id: livreur.id, montant_recouvrement: montantRecouvrement, montant_frais: montantFrais, montant_net: montantRecouvrement - montantFrais, statut: 'en_attente', cree_par: req.user.id }, { transaction });
    });
    const io = getIO();
    if (io) { io.to('admin').emit('versements_livreurs_mis_a_jour'); io.to('dispatch').emit('versements_livreurs_mis_a_jour'); io.to(`user_${req.user.id}`).emit('versements_livreur_mis_a_jour'); }
    await sendNotificationToRole({ role: 'admin', type: 'versement_livreur', titre: 'Nouveau versement livreur', message: `${req.user.nom} demande la validation d’un versement net de ${Number(demande.montant_net).toLocaleString('fr-FR')} FCFA.` });
    await sendNotificationToRole({ role: 'dispatch', type: 'versement_livreur', titre: 'Nouveau versement livreur', message: `${req.user.nom} demande la validation d’un versement net de ${Number(demande.montant_net).toLocaleString('fr-FR')} FCFA.` });
    return res.status(201).json({ message: 'Demande de versement transmise pour validation.', versement: demande });
  } catch (err) {
    return res.status(err.status || 500).json({ message: err.message || 'Erreur lors de la demande de versement.' });
  }
}

module.exports = {
  updateMonProfil,
  getDashboardData,
  getMesCommandes,
  getMesRamassages,
  transmettreRamassage,
  repondreTransfertRamassage,
  confirmerReceptionRamassage,
  confirmerRamassage,
  refuserReceptionRamassage,
  downloadFacturePDF,
  confirmerLivraison,
  declarerNonLivree,
  modifierFraisLivraison,
  getMouvementsStockChauffeur,
  getConsommations,
  createConsommation,
  getDepenses,
  createDepense,
  getSalaire,
  getCommissions,
  getRelances,
  getReleveCompte,
  getStockEmbarqueChauffeur,
  getAttributionsEnAttente,
  confirmerAttributionStock,
  refuserAttributionStock,
  getColleguesDisponibles,
  transmettreLivraison,
  repondreTransfertLivraison,
  confirmerReceptionCommande,
  refuserReceptionCommande,
  demanderTransfertStock,
  repondreTransfertStock,
  getTransfertsStock,
  demanderRetraitCommissions,
  getRetraitsCommissions,
  getVersementsCaisse,
  demanderVersementCaisse,
};
