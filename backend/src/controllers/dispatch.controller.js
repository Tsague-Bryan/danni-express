const { Op } = require('sequelize');
const { getIO } = require('../config/socket');
const { sendNotification, sendNotificationToRole } = require('../services/notification.service');
const {
  Livraison,
  Partenaire,
  Livreur,
  User,
  Stock,
  StockLivreur,
  MouvementStock,
  OperationFinanciere,
  Facture,
  StatutHistorique,
  DemandeRamassage,
  Message,
  CommissionChauffeur,
  VersementSalaire,
  VersementLivreur,
  ConsommationMoto,
  Parametre,
  sequelize,
} = require('../models');
const { generateFactureNumber } = require('../utils/generateFacture');
const { findMatchingStock } = require('../utils/stockImageMatch');
const { lireTarifs } = require('../services/tarifs.service');
const { notifyPartnerDebtTransition } = require('../services/finance.service');
const { calculerCaissesLivreur } = require('../services/driverCash.service');

function serializeLivraison(livraison) {
  const data = livraison.toJSON ? livraison.toJSON() : livraison;
  return {
    ...data,
    numero_suivi: data.numero_suivi || data.reference,
    montant_cod: Number(data.montant || 0),
    tarif_livraison: Number(data.frais_livraison || 0),
  };
}

async function refreshDriverAvailability(livreurId) {
  if (!livreurId) return;
  const [activeCourses, activePickups] = await Promise.all([
    Livraison.count({ where: { livreur_id: livreurId, statut: { [Op.in]: ['attribuee', 'en_cours'] } } }),
    DemandeRamassage.count({ where: { livreur_id: livreurId, statut: 'en_attente' } }),
  ]);
  await Livreur.update({ disponible: activeCourses === 0 && activePickups === 0 }, { where: { id: livreurId } });
}

// 1. File d'attente globale et liste complète des commandes
async function getQueue(req, res) {
  try {
    const requestedDate = typeof req.query.date === 'string' ? req.query.date.trim() : '';
    const where = {};
    if (req.query.includeCancelled !== 'true') where.statut = { [Op.ne]: 'annulee' };

    if (requestedDate && requestedDate !== 'all') {
      if (/^\d{4}-\d{2}-\d{2}$/.test(requestedDate)) {
        const [year, month, day] = requestedDate.split('-').map(Number);
        const startOfDay = new Date(year, month - 1, day);
        if (Number.isNaN(startOfDay.getTime()) || startOfDay.getFullYear() !== year || startOfDay.getMonth() !== month - 1 || startOfDay.getDate() !== day) {
          return res.status(400).json({ message: 'Date invalide.' });
        }
        const endOfDay = new Date(year, month - 1, day + 1);
        where[Op.or] = [
          { date_souhaitee: requestedDate },
          { [Op.and]: [{ date_souhaitee: null }, { created_at: { [Op.gte]: startOfDay, [Op.lt]: endOfDay } }] },
        ];
      }
    }

    const livraisons = await Livraison.findAll({
      where,
      include: [
        { model: Partenaire, as: 'partenaire', include: [{ model: User, as: 'user', attributes: ['id', 'nom'] }] },
        { model: Stock, as: 'stock' },
        { model: Livreur, as: 'livreur', include: [{ model: User, as: 'user', attributes: ['id', 'nom'] }] },
      ],
      order: [['created_at', 'DESC']],
    });
    const [placesRow, promotionsRow, reminderRow] = await Promise.all([
      Parametre.findOne({ where: { cle: 'lieux_livraison' } }),
      Parametre.findOne({ where: { cle: 'promotions_livraison' } }),
      Parametre.findOne({ where: { cle: 'delai_confirmation_minutes' } }),
    ]);
    const dispatchReminderMinutes = Math.max(1, Number(reminderRow?.valeur || 2));
    const places = placesRow?.valeur ? JSON.parse(placesRow.valeur) : [1, 2, 3, 4, 5].map((n) => ({ nom: `Arrondissement Douala ${n}${n === 1 ? 'er' : 'e'}`, prix_livraison: 1500, quartiers: [] }));
    const promotions = promotionsRow?.valeur ? JSON.parse(promotionsRow.valeur) : [];
    const normalizePlace = (value) => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLocaleLowerCase('fr');
    const today = new Date().toISOString().slice(0, 10);
    const result = livraisons.map((livraison) => {
      const data = serializeLivraison(livraison);
      data.delai_confirmation_minutes = dispatchReminderMinutes;
      const address = normalizePlace(data.adresse_livraison);
      const matched = (Array.isArray(places) ? places : []).flatMap((district) => (district.quartiers || []).map((quartier) => ({ district, quartier })))
        .find(({ quartier }) => {
          const name = normalizePlace(typeof quartier === 'string' ? quartier : quartier.nom);
          return address && (address === name || address.startsWith(`${name} `) || address.startsWith(`${name},`) || address.startsWith(`${name} ·`));
        });
      if (matched) {
        const regularFee = Number(matched.district.prix_livraison ?? 0);
        const promotion = (Array.isArray(promotions) ? promotions : []).find((item) => Number(item.partenaire_id) === Number(data.partenaire_id) && item.actif && item.date_debut <= today && item.date_fin >= today);
        const promoFee = promotion?.tarifs?.find((tarif) => normalizePlace(tarif.arrondissement) === normalizePlace(matched.district.nom));
        data.tarif_lieu = promoFee ? Number(promoFee.prix) : regularFee;
        data.tarif_lieu_arrondissement = matched.district.nom;
        data.tarif_lieu_promotionnel = Boolean(promoFee);
      }
      return data;
    });
    return res.json(result);
  } catch (err) {
    console.error('Erreur getQueue dispatch:', err);
    return res.status(500).json({ message: 'Erreur lors du chargement de la file Dispatch.' });
  }
}

// Statistiques Dispatch
async function getStats(req, res) {
  try {
    const [enAttente, enCours, livrees, echecs] = await Promise.all([
      Livraison.count({ where: { statut: 'en_attente' } }),
      Livraison.count({ where: { statut: { [Op.in]: ['attribuee', 'en_cours'] } } }),
      Livraison.count({ where: { statut: 'livre' } }),
      Livraison.count({ where: { statut: { [Op.in]: ['echec', 'annulee', 'retourne'] } } }),
    ]);
    return res.json({ en_attente: enAttente, en_cours: enCours, livrees, echecs });
  } catch (err) {
    return res.status(500).json({ message: 'Erreur stats dispatch.' });
  }
}

async function getTarifs(req, res) {
  try {
    return res.json(await lireTarifs());
  } catch (err) {
    console.error('Erreur chargement tarifs dispatch:', err);
    return res.status(500).json({ message: 'Erreur lors du chargement des tarifs.' });
  }
}

// Liste des livreurs disponibles
async function getLivreursDisponibles(req, res) {
  try {
    const selectedDate = typeof req.query.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.date) ? req.query.date : '';
    let dayStart = null;
    let dayEnd = null;
    if (selectedDate) {
      const [year, month, day] = selectedDate.split('-').map(Number);
      dayStart = new Date(year, month - 1, day);
      dayEnd = new Date(year, month - 1, day + 1);
    }
    const deliveryDayFilter = selectedDate ? { [Op.or]: [
      { date_souhaitee: selectedDate },
      { [Op.and]: [{ date_souhaitee: null }, { created_at: { [Op.gte]: dayStart, [Op.lt]: dayEnd } }] },
    ] } : {};
    const pickupDayFilter = selectedDate ? { [Op.or]: [
      { date_ramassage: selectedDate },
      { [Op.and]: [{ date_ramassage: null }, { created_at: { [Op.gte]: dayStart, [Op.lt]: dayEnd } }] },
    ] } : {};
    const livreurs = await Livreur.findAll({
      // Le téléphone est porté par le profil Livreur, pas par la table users.
      include: [{ model: User, as: 'user', attributes: ['id', 'nom', 'email'], where: { statut: 'actif' }, required: true }],
    });
    const livreurIds = livreurs.map((livreur) => livreur.id);
    const [operations, versements, stocksEmbarques, coursesActives, ramassagesActifs] = livreurIds.length ? await Promise.all([
      OperationFinanciere.findAll({
        where: { livreur_id: { [Op.in]: livreurIds } },
        attributes: ['livreur_id', 'type', 'sens', 'statut', 'montant'],
      }),
      VersementLivreur.findAll({
        where: { livreur_id: { [Op.in]: livreurIds }, statut: { [Op.in]: ['valide', 'en_attente'] } },
        attributes: ['livreur_id', 'montant_recouvrement', 'montant_frais', 'montant_net', 'statut'],
      }),
      StockLivreur.findAll({
        where: { livreur_id: { [Op.in]: livreurIds }, quantite: { [Op.gt]: 0 } },
        include: [{ model: Stock, as: 'stock', attributes: ['id', 'nom_produit'] }],
      }),
      Livraison.findAll({
        where: { livreur_id: { [Op.in]: livreurIds }, statut: { [Op.in]: ['attribuee', 'en_cours'] }, ...deliveryDayFilter },
        attributes: ['id', 'livreur_id', 'reference', 'numero_suivi', 'produit_nom', 'quantite', 'articles', 'ville_destination', 'adresse_livraison', 'statut', 'date_souhaitee', 'date_attribution', 'reception_confirmee_livreur', 'reception_date_livreur'],
        order: [['date_attribution', 'ASC'], ['created_at', 'ASC']],
      }),
      DemandeRamassage.findAll({
        where: { livreur_id: { [Op.in]: livreurIds }, statut: 'en_attente', stock_cree: false, ...pickupDayFilter },
        attributes: ['id', 'livreur_id', 'nom_produit', 'quantite', 'articles', 'ville', 'date_ramassage', 'heure_ramassage', 'reception_confirmee_livreur', 'reception_date_livreur', 'updated_at', 'created_at'],
        order: [['updated_at', 'ASC'], ['created_at', 'ASC']],
      }),
    ]) : [[], [], [], [], []];

    for (const livreur of livreurs) {
      const stocks = stocksEmbarques.filter((allocation) => Number(allocation.livreur_id) === Number(livreur.id));
      livreur.setDataValue('stocks_embarques', stocks.map((allocation) => ({
        stock_id: allocation.stock_id,
        produit: allocation.stock?.nom_produit || 'Produit',
        quantite: Number(allocation.quantite || 0),
      })));
      const activeCourses = coursesActives.filter((course) => Number(course.livreur_id) === Number(livreur.id));
      livreur.setDataValue('courses_actives', activeCourses.map((course) => {
        let articles = course.articles;
        if (typeof articles === 'string') { try { articles = JSON.parse(articles); } catch (_) { articles = []; } }
        const productList = Array.isArray(articles) && articles.length
          ? articles.map((article) => `${article.produit_nom || article.nom_produit || 'Produit'} × ${Number(article.quantite || 1)}`).join(', ')
          : `${course.produit_nom || 'Colis'} × ${Number(course.quantite || 1)}`;
        const normalizeZone = (value) => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLocaleLowerCase('fr');
        const villeNormalisee = normalizeZone(course.ville_destination);
        const adresseParts = String(course.adresse_livraison || '').split(/[·,|]/).map((part) => part.trim()).filter((part) => part && normalizeZone(part) !== villeNormalisee);
        const quartier = adresseParts.join(' · ') || (normalizeZone(course.adresse_livraison) !== villeNormalisee ? String(course.adresse_livraison || '').trim() : '');
        return {
          id: course.id,
          reference: course.numero_suivi || course.reference || `#${course.id}`,
          produits: productList,
          zone: quartier || 'Quartier non précisé',
          statut: course.statut,
          reception_confirmee_livreur: Boolean(course.reception_confirmee_livreur),
          date_attribution: course.date_attribution,
          reception_date_livreur: course.reception_date_livreur,
        };
      }));
      const activePickups = ramassagesActifs.filter((pickup) => Number(pickup.livreur_id) === Number(livreur.id));
      livreur.setDataValue('ramassages_actifs', activePickups.map((pickup) => {
        let articles = pickup.articles;
        if (typeof articles === 'string') { try { articles = JSON.parse(articles); } catch (_) { articles = []; } }
        const productList = Array.isArray(articles) && articles.length
          ? articles.map((article) => `${article.nom_produit || article.produit_nom || 'Produit'} × ${Number(article.quantite || 1)}`).join(', ')
          : `${pickup.nom_produit || 'Produit'} × ${Number(pickup.quantite || 1)}`;
        return {
          id: pickup.id,
          reference: `RAM-${pickup.id}`,
          produits: productList,
          zone: String(pickup.ville || '').trim() || 'Quartier non précisé',
          statut: pickup.reception_confirmee_livreur ? 'en_cours' : 'attribuee',
          date_ramassage: pickup.date_ramassage,
          heure_ramassage: pickup.heure_ramassage,
          date_attribution: pickup.updated_at || pickup.created_at,
          reception_confirmee_livreur: Boolean(pickup.reception_confirmee_livreur),
          reception_date_livreur: pickup.reception_date_livreur,
          type: 'ramassage',
        };
      }));
    }

    await Promise.all(livreurs.map(async (livreur) => {
      const caisses = await calculerCaissesLivreur(livreur.id);
      const driverOperations = operations.filter((operation) => Number(operation.livreur_id) === Number(livreur.id));
      const driverVersements = versements.filter((versement) => Number(versement.livreur_id) === Number(livreur.id));
      const recouvrementBrut = driverOperations
        .filter((operation) => operation.type === 'cod_collecte' && operation.statut === 'valide' && operation.sens === 'credit')
        .reduce((sum, operation) => sum + Number(operation.montant || 0), 0);
      const depensesLivreur = driverOperations
        .filter((operation) => operation.type === 'depense_livreur' && operation.statut === 'valide' && operation.sens === 'debit')
        .reduce((sum, operation) => sum + Number(operation.montant || 0), 0);
      const versementsValides = driverVersements.filter((versement) => versement.statut === 'valide');
      const versementsAttente = driverVersements.filter((versement) => versement.statut === 'en_attente');
      const recouvrementRestant = recouvrementBrut - versementsValides.reduce((sum, versement) => sum + Number(versement.montant_recouvrement || 0), 0);
      const fraisRestants = 0;
      livreur.setDataValue('recouvrement_a_verser', recouvrementRestant);
      livreur.setDataValue('frais_a_verser', fraisRestants);
      livreur.setDataValue('montant_net_a_verser', recouvrementRestant - depensesLivreur);
      livreur.setDataValue('versement_en_attente', versementsAttente.reduce((sum, versement) => sum + Number(versement.montant_net || (Number(versement.montant_recouvrement || 0) - Number(versement.montant_frais || 0))), 0));
      livreur.setDataValue('solde_commissions', Number(caisses.commission || 0));
      livreur.setDataValue('salaire_disponible', Math.max(0, Number(caisses.salaire || 0) - Number(caisses.salaireReserve || 0)));
    }));
    return res.json(livreurs);
  } catch (err) {
    return res.status(500).json({ message: 'Erreur récupération des livreurs.' });
  }
}

async function getConsommationsFlotte(req, res) {
  try {
    const { dateDebut, dateFin } = req.query;
    const where = {};
    if (dateDebut || dateFin) {
      where.date = {};
      if (dateDebut && /^\d{4}-\d{2}-\d{2}$/.test(dateDebut)) where.date[Op.gte] = dateDebut;
      if (dateFin && /^\d{4}-\d{2}-\d{2}$/.test(dateFin)) where.date[Op.lte] = dateFin;
    }
    const consommations = await ConsommationMoto.findAll({
      where,
      include: [{ model: Livreur, as: 'livreur', include: [{ model: User, as: 'user', attributes: ['id', 'nom'] }] }],
      order: [['date', 'DESC'], ['created_at', 'DESC']],
    });
    return res.json(consommations);
  } catch (err) {
    console.error('Erreur chargement consommations flotte:', err);
    return res.status(500).json({ message: 'Erreur chargement des consommations des livreurs.' });
  }
}

// Étape b : Appel client (Joignable / Injoignable)
async function enregistrerAppel(req, res) {
  try {
    const { id } = req.params;
    const { client_joignable } = req.body;

    const livraison = await Livraison.findByPk(id, {
      include: [{ model: Partenaire, as: 'partenaire' }],
    });
    if (!livraison) return res.status(404).json({ message: 'Commande introuvable.' });
    if (['livre', 'echec', 'annulee', 'retourne'].includes(livraison.statut)) {
      return res.status(409).json({ message: 'Cette commande est clôturée; son appel ne peut plus être modifié.' });
    }

    const now = new Date();
    const isJoignable = Boolean(client_joignable);
    await livraison.update({ client_joignable: isJoignable, heure_appel: now });
    await StatutHistorique.create({
      livraison_id: livraison.id,
      statut_avant: livraison.statut,
      statut_apres: livraison.statut,
      cree_par: req.user.id,
      commentaire: isJoignable
        ? 'Client joint au téléphone par le Dispatch.'
        : 'Client non joint au téléphone. Commande maintenue active; motif à communiquer au partenaire si nécessaire.',
    });

    const io = getIO();
    const payload = { livraison_id: livraison.id, nouveau_statut: livraison.statut, livraison: serializeLivraison(livraison) };
    if (io) {
      io.to('admin').emit('statut_livraison_change', payload);
      io.to('dispatch').emit('statut_livraison_change', payload);
      if (livraison.partenaire?.user_id) {
        io.to(`user_${livraison.partenaire.user_id}`).emit('statut_livraison_change', payload);
        if (isJoignable) {
          await sendNotification({
            destinataire_id: livraison.partenaire.user_id,
            type: 'livraison',
            titre: 'Client joint par le Dispatch',
            message: `Le client pour la commande ${livraison.reference} a été joint avec succès.`,
            livraison_id: livraison.id,
          });
        }
      }
    }

    return res.json({ message: 'Appel enregistré.', livraison: serializeLivraison(livraison) });
  } catch (err) {
    console.error('Erreur enregistrerAppel:', err);
    return res.status(500).json({ message: 'Erreur lors de l’enregistrement de l’appel.' });
  }
}

// Étape c : Avis (Validé / Annulé)
async function enregistrerAvis(req, res) {
  try {
    const { id } = req.params;
    const { avis, heure_souhaitee } = req.body; // avis: 'valide' | 'annule'

    const livraison = await Livraison.findByPk(id, {
      include: [{ model: Partenaire, as: 'partenaire' }],
    });
    if (!livraison) return res.status(404).json({ message: 'Commande introuvable.' });

    if (avis === 'valide') {
      await livraison.update({
        avis_dispatch: 'valide',
        commande_confirmee: true,
        heure_souhaitee: heure_souhaitee || livraison.heure_souhaitee,
        creneau_livraison: heure_souhaitee || livraison.creneau_livraison,
      });
      await StatutHistorique.create({
        livraison_id: livraison.id,
        statut_avant: livraison.statut,
        statut_apres: livraison.statut,
        cree_par: req.user.id,
        commentaire: 'Commande validée par le client.',
      });
    } else {
      await livraison.update({
        avis_dispatch: 'annule',
        commande_confirmee: false,
        statut: 'annulee',
        motif_refus: 'Le client ne reconnaît pas la commande',
      });
      await StatutHistorique.create({
        livraison_id: livraison.id,
        statut_avant: livraison.statut,
        statut_apres: 'annulee',
        cree_par: req.user.id,
        commentaire: 'Le client ne reconnaît pas la commande : annulée.',
      });

      // Une commande annulée n'avait pas diminué le stock réel.
    }

    const io = getIO();
    const payload = { livraison_id: livraison.id, nouveau_statut: livraison.statut, livraison: serializeLivraison(livraison) };
    if (io) {
      io.to('admin').emit('statut_livraison_change', payload);
      io.to('dispatch').emit('statut_livraison_change', payload);
      if (livraison.partenaire?.user_id) {
        io.to(`user_${livraison.partenaire.user_id}`).emit('statut_livraison_change', payload);
        await sendNotification({
          destinataire_id: livraison.partenaire.user_id,
          type: 'livraison',
          titre: avis === 'valide' ? 'Commande validée' : 'Commande annulée par le client',
          message: avis === 'valide'
            ? `La commande ${livraison.reference} a été confirmée par le client.`
            : `Le client ne reconnaît pas la commande ${livraison.reference}.`,
          livraison_id: livraison.id,
        });
      }
    }

    return res.json({ message: 'Avis enregistré.', livraison: serializeLivraison(livraison) });
  } catch (err) {
    console.error('Erreur enregistrerAvis:', err);
    return res.status(500).json({ message: 'Erreur lors de l’enregistrement de l’avis.' });
  }
}

// Étape d : Heure souhaitée
async function enregistrerHeure(req, res) {
  try {
    const { id } = req.params;
    const { heure_souhaitee, date_souhaitee } = req.body;

    const livraison = await Livraison.findByPk(id, {
      include: [{ model: Partenaire, as: 'partenaire' }],
    });
    if (!livraison) return res.status(404).json({ message: 'Commande introuvable.' });

    const updates = {};
    if (heure_souhaitee !== undefined) {
      updates.heure_souhaitee = String(heure_souhaitee || '').trim() || null;
      updates.creneau_livraison = updates.heure_souhaitee;
    }
    if (date_souhaitee !== undefined) {
      const dateValue = String(date_souhaitee || '').trim();
      const [year, month, day] = dateValue.split('-').map(Number);
      const dateCheck = new Date(Date.UTC(year, month - 1, day));
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dateValue) || !year || dateCheck.getUTCFullYear() !== year || dateCheck.getUTCMonth() + 1 !== month || dateCheck.getUTCDate() !== day) {
        return res.status(400).json({ message: 'Choisissez une date de course valide.' });
      }
      const now = new Date();
      const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
      if (dateValue < today) return res.status(400).json({ message: 'La date de la course doit être aujourd’hui ou ultérieure.' });
      updates.date_souhaitee = dateValue;
    }
    if (!Object.keys(updates).length) return res.status(400).json({ message: 'Renseignez une date ou une heure de course.' });
    const oldDate = livraison.date_souhaitee;
    await livraison.update(updates);
    await StatutHistorique.create({
      livraison_id: livraison.id,
      statut_avant: livraison.statut,
      statut_apres: livraison.statut,
      cree_par: req.user.id,
      commentaire: updates.date_souhaitee && updates.date_souhaitee !== oldDate
        ? `Course reprogrammée du ${oldDate || 'jour initial'} au ${updates.date_souhaitee}${updates.heure_souhaitee ? ` à ${updates.heure_souhaitee}` : ''}.`
        : `Heure de course mise à jour${updates.heure_souhaitee ? ` : ${updates.heure_souhaitee}` : ''}.`,
    });

    const io = getIO();
    const payload = { livraison_id: livraison.id, livraison: serializeLivraison(livraison) };
    if (io) {
      io.to('admin').emit('statut_livraison_change', payload);
      io.to('dispatch').emit('statut_livraison_change', payload);
      if (livraison.partenaire?.user_id) {
        io.to(`user_${livraison.partenaire.user_id}`).emit('statut_livraison_change', payload);
      }
    }

    if (updates.date_souhaitee && updates.date_souhaitee !== oldDate && livraison.partenaire?.user_id) {
      await sendNotification({
        destinataire_id: livraison.partenaire.user_id,
        type: 'commande_reprogrammee',
        titre: 'Date de course reprogrammée',
        message: `La commande ${livraison.numero_suivi || livraison.reference} est reprogrammée au ${updates.date_souhaitee}${updates.heure_souhaitee ? ` à ${updates.heure_souhaitee}` : ''}.`,
        livraison_id: livraison.id,
      });
    }

    return res.json({ message: updates.date_souhaitee ? 'Date de course enregistrée.' : 'Heure souhaitée enregistrée.', livraison: serializeLivraison(livraison) });
  } catch (err) {
    return res.status(500).json({ message: 'Erreur heure souhaitée.' });
  }
}

async function modifierFraisLivraison(req, res) {
  try {
    const frais = Number(req.body.frais_livraison);
    if (!Number.isFinite(frais) || frais < 0) {
      return res.status(400).json({ message: 'Les frais de livraison doivent être un montant positif ou nul.' });
    }

    const livraison = await Livraison.findByPk(req.params.id, {
      include: [
        { model: Partenaire, as: 'partenaire' },
        { model: Livreur, as: 'livreur', include: [{ model: User, as: 'user', attributes: ['id', 'nom'] }] },
      ],
    });
    if (!livraison) return res.status(404).json({ message: 'Commande introuvable.' });
    const oldAmount = Number(livraison.frais_livraison || 0);
    if (livraison.statut === 'livre') {
      const transaction = await sequelize.transaction();
      try {
        const locked = await Livraison.findByPk(livraison.id, { transaction, lock: transaction.LOCK.UPDATE });
        if (!locked || locked.statut !== 'livre') throw new Error('La course n’est plus au statut livré. Actualisez puis réessayez.');
        const operationType = locked.type_livraison === 'expedition' ? 'frais_expedition' : 'frais_livraison';
        const operation = await OperationFinanciere.findOne({ where: { livraison_id: locked.id, type: operationType, statut: 'valide' }, transaction, lock: transaction.LOCK.UPDATE });
        if (operation) await operation.update({ montant: frais, motif: `Frais de course ajustés par Dispatch : ${oldAmount} → ${frais} FCFA.` }, { transaction });
        else if (frais > 0) await OperationFinanciere.create({ partenaire_id: locked.partenaire_id, livraison_id: locked.id, type: operationType, sens: operationType === 'frais_expedition' ? 'debit' : 'credit', montant: frais, statut: 'valide', motif: `Frais de course ajustés par Dispatch.`, cree_par: req.user.id }, { transaction });
        const updates = { frais_livraison: frais };
        if (locked.type_livraison === 'expedition') updates.frais_expedition = frais;
        await locked.update(updates, { transaction });
        const facture = await Facture.findOne({ where: { livraison_id: locked.id }, transaction, lock: transaction.LOCK.UPDATE });
        if (facture) await facture.update({ montant_total: Number(locked.montant || 0) + frais }, { transaction });
        await StatutHistorique.create({ livraison_id: locked.id, statut_avant: 'livre', statut_apres: 'livre', cree_par: req.user.id, commentaire: `Frais de livraison ajustés après livraison : ${oldAmount} → ${frais} FCFA.` }, { transaction });
        await transaction.commit();
        livraison.setDataValue('frais_livraison', frais);
        if (livraison.type_livraison === 'expedition') livraison.setDataValue('frais_expedition', frais);
        await notifyPartnerDebtTransition(livraison.partenaire_id, livraison.id).catch((notifyError) => console.error('Alerte dette partenaire:', notifyError.message));
      } catch (error) {
        if (!transaction.finished) await transaction.rollback();
        return res.status(409).json({ message: error.message || 'Impossible d’ajuster les frais après livraison.' });
      }
    } else if (livraison.statut !== 'en_attente' || livraison.livreur_id) {
      return res.status(409).json({ message: 'Le tarif doit être fixé avant l’affectation au livreur ou après confirmation de la livraison.' });
    } else {
    const updates = { frais_livraison: frais };
    if (livraison.type_livraison === 'expedition') updates.frais_expedition = frais;
    await livraison.update(updates);
    await StatutHistorique.create({
      livraison_id: livraison.id,
      statut_avant: livraison.statut,
      statut_apres: livraison.statut,
      cree_par: req.user.id,
      commentaire: `Frais de livraison modifiés : ${oldAmount} → ${frais} FCFA.`,
    });
    }

    const payload = { livraison_id: livraison.id, livraison: serializeLivraison(livraison), frais_livraison: frais };
    const io = getIO();
    if (io) {
      io.to('admin').emit('statut_livraison_change', payload);
      io.to('dispatch').emit('statut_livraison_change', payload);
      if (livraison.partenaire?.user_id) io.to(`user_${livraison.partenaire.user_id}`).emit('statut_livraison_change', payload);
      if (livraison.livreur?.user_id) io.to(`user_${livraison.livreur.user_id}`).emit('statut_livraison_change', payload);
    }
    return res.json({ message: 'Frais de livraison enregistrés.', livraison: serializeLivraison(livraison) });
  } catch (err) {
    console.error('Erreur modification frais livraison:', err);
    return res.status(500).json({ message: 'Erreur lors de l’enregistrement des frais de livraison.' });
  }
}

async function modifierMontantCommande(req, res) {
  const transaction = await sequelize.transaction();
  try {
    const montant = Number(req.body.montant);
    if (!Number.isFinite(montant) || montant < 0) {
      await transaction.rollback();
      return res.status(400).json({ message: 'Le montant de la commande doit être positif ou nul.' });
    }

    const livraison = await Livraison.findByPk(req.params.id, {
      include: [
        { model: Partenaire, as: 'partenaire' },
        { model: Livreur, as: 'livreur' },
      ],
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!livraison) {
      await transaction.rollback();
      return res.status(404).json({ message: 'Commande introuvable.' });
    }
    if (['livre', 'echec', 'annulee', 'retourne'].includes(livraison.statut)) {
      await transaction.rollback();
      return res.status(409).json({ message: 'Le montant ne peut plus être modifié : cette livraison est clôturée.' });
    }

    const encaissementExistant = await OperationFinanciere.findOne({
      where: { livraison_id: livraison.id, type: 'cod_collecte', statut: 'valide' },
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (encaissementExistant) {
      await transaction.rollback();
      return res.status(409).json({ message: 'Le montant ne peut plus être modifié après l’encaissement du client.' });
    }

    const ancienMontant = Number(livraison.montant || 0);
    await livraison.update({ montant }, { transaction });

    const facture = await Facture.findOne({ where: { livraison_id: livraison.id }, transaction, lock: transaction.LOCK.UPDATE });
    if (facture && facture.statut_paiement !== 'paye') {
      await facture.update({ montant_total: montant + Number(livraison.frais_livraison || 0) }, { transaction });
    }

    await StatutHistorique.create({
      livraison_id: livraison.id,
      statut_avant: livraison.statut,
      statut_apres: livraison.statut,
      cree_par: req.user.id,
      commentaire: `Montant de la commande modifié par Dispatch : ${ancienMontant} → ${montant} FCFA.`,
    }, { transaction });

    await transaction.commit();

    const payload = { livraison_id: livraison.id, livraison: serializeLivraison(livraison), ancien_montant: ancienMontant, montant };
    const io = getIO();
    if (io) {
      io.to('admin').emit('statut_livraison_change', payload);
      io.to('dispatch').emit('statut_livraison_change', payload);
      if (livraison.partenaire?.user_id) io.to(`user_${livraison.partenaire.user_id}`).emit('statut_livraison_change', payload);
      if (livraison.livreur?.user_id) io.to(`user_${livraison.livreur.user_id}`).emit('statut_livraison_change', payload);
    }

    return res.json({ message: 'Montant de la commande mis à jour.', livraison: serializeLivraison(livraison) });
  } catch (err) {
    if (!transaction.finished) await transaction.rollback();
    console.error('Erreur modification montant commande:', err);
    return res.status(500).json({ message: 'Erreur lors de la mise à jour du montant de la commande.' });
  }
}

// Étape e : Course (En cours avec livreur ou Annuler)
async function lancerCourse(req, res) {
  try {
    const { id } = req.params;
    const { action, livreur_id, frais_livraison } = req.body; // 'en_cours' | 'annuler' | 'reactiver'

    const livraison = await Livraison.findByPk(id, {
      include: [{ model: Partenaire, as: 'partenaire' }, { model: Livreur, as: 'livreur', include: [{ model: User, as: 'user', attributes: ['id', 'nom'] }] }],
    });
    if (!livraison) return res.status(404).json({ message: 'Commande introuvable.' });

    const now = new Date();

    if (action === 'reactiver') {
      if (livraison.statut !== 'annulee') return res.status(409).json({ message: 'Seule une course annulée peut être réactivée.' });
      const dateNow = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
      const heureNow = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
      const previousStatus = livraison.statut;
      const previousDriverId = livraison.livreur_id;
      await livraison.update({ statut: 'en_attente', date_souhaitee: dateNow, heure_souhaitee: heureNow, created_at: now, heure_debut: null, heure_fin: null, motif_refus: null, livreur_id: null, date_attribution: null, reception_confirmee_livreur: false, reception_date_livreur: null, client_joignable: null, avis_dispatch: 'en_attente' });
      await StatutHistorique.create({ livraison_id: livraison.id, statut_avant: previousStatus, statut_apres: 'en_attente', cree_par: req.user.id, commentaire: `Course réactivée par le Dispatch le ${dateNow} à ${heureNow}.` });
      await refreshDriverAvailability(previousDriverId);
    } else if (action === 'en_cours') {
      const targetDriverId = Number(livreur_id || livraison.livreur_id);
      if (!targetDriverId) return res.status(400).json({ message: 'Sélectionnez un livreur avant de lancer la course.' });
      const finalFee = Number(frais_livraison ?? livraison.frais_livraison ?? 0);
      if (!Number.isFinite(finalFee) || finalFee < 0) return res.status(400).json({ message: 'Saisissez des frais de livraison valides.' });
      const targetDriver = await Livreur.findByPk(targetDriverId, { include: [{ model: User, as: 'user', attributes: ['id', 'nom'] }] });
      if (!targetDriver) return res.status(404).json({ message: 'Livreur introuvable.' });
      let expeditionArticles = livraison.articles;
      if (typeof expeditionArticles === 'string') { try { expeditionArticles = JSON.parse(expeditionArticles); } catch (_) { expeditionArticles = []; } }
      if (!Array.isArray(expeditionArticles)) expeditionArticles = [];
      const courseProducts = expeditionArticles.length
        ? expeditionArticles.map((article) => `${article.produit_nom || article.nom_produit || 'Produit'} × ${Number(article.quantite || 1)}`).join(', ')
        : `${livraison.produit_nom || 'Colis'} × ${Number(livraison.quantite || 1)}`;
      const stockRequirements = expeditionArticles.length
        ? [...expeditionArticles.reduce((map, article) => {
            const stockId = Number(article.stock_id);
            if (stockId) map.set(stockId, (map.get(stockId) || 0) + Number(article.quantite || 0));
            return map;
          }, new Map())].map(([stockId, needed]) => ({ stockId, needed }))
        : livraison.stock_id ? [{ stockId: Number(livraison.stock_id), needed: Number(livraison.quantite || 1) }] : [];
      for (const requirement of stockRequirements) {
        const allocation = await StockLivreur.findOne({ where: { stock_id: requirement.stockId, livreur_id: targetDriverId } });
        if (!allocation || Number(allocation.quantite) < requirement.needed) {
          const stock = await Stock.findByPk(requirement.stockId);
          const requestPayload = { livraison_id: livraison.id, reference: livraison.reference, stock_id: requirement.stockId, produit_nom: stock?.nom_produit, quantite_requise: requirement.needed, quantite_livreur: Number(allocation?.quantite || 0), livreur_id: targetDriverId, livreur: targetDriver.user?.nom };
          const io = getIO();
          if (io) { io.to('magasinier').emit('stock_requis_pour_commande', requestPayload); io.to('admin').emit('stock_requis_pour_commande', requestPayload); }
          void sendNotificationToRole({
            role: 'magasinier',
            type: 'stock_requis',
            titre: 'Réapprovisionnement nécessaire',
            message: `La commande ${livraison.reference} nécessite ${requirement.needed} unité(s) de ${stock?.nom_produit || 'stock'} pour le livreur ${targetDriver.user?.nom || targetDriver.id}.`,
            livraison_id: livraison.id,
          }).catch((notificationError) => console.error('Erreur notification stock requis:', notificationError));
          // Les livreurs peuvent recevoir plusieurs courses en parallèle. Inclure aussi
          // ceux déjà en mission lorsqu'ils disposent de tout le stock requis.
          const candidates = await Livreur.findAll({ include: [{ model: User, as: 'user', attributes: ['id', 'nom'] }] });
          const suggestedDrivers = [];
          for (const candidate of candidates) {
            let hasAllRequiredStock = true;
            for (const neededStock of stockRequirements) {
              const candidateAllocation = await StockLivreur.findOne({ where: { stock_id: neededStock.stockId, livreur_id: candidate.id } });
              if (Number(candidateAllocation?.quantite || 0) < neededStock.needed) { hasAllRequiredStock = false; break; }
            }
            if (hasAllRequiredStock) suggestedDrivers.push({ id: candidate.id, nom: candidate.user?.nom || `Livreur #${candidate.id}`, disponible: Boolean(candidate.disponible) });
          }
          return res.status(409).json({ message: 'Le livreur sélectionné n’a pas tout le stock requis. Les livreurs qui possèdent le stock complet sont proposés.', suggested_livreurs: suggestedDrivers, stock_manquant: { produit: stock?.nom_produit, requis: requirement.needed, disponible: Number(allocation?.quantite || 0) } });
        }
      }
      const updates = { statut: 'en_cours', heure_debut: now, livreur_id: targetDriverId, frais_livraison: finalFee };
      if (Number(livraison.livreur_id) !== targetDriverId || !livraison.date_attribution) {
        updates.date_attribution = now;
        updates.reception_confirmee_livreur = false;
        updates.reception_date_livreur = null;
      }
      if (livraison.type_livraison === 'expedition') updates.frais_expedition = finalFee;
      await livraison.update(updates);
      await targetDriver.update({ disponible: false });
      {
        const assignedDriver = targetDriver;
        if (assignedDriver?.user_id) {
          const io = getIO();
          if (io) {
            const assignmentPayload = {
              livraison_id: livraison.id,
              reference: livraison.reference,
              details: serializeLivraison(livraison),
            };
            io.to(`user_${assignedDriver.user_id}`).emit('livraison_attribuee', assignmentPayload);
            io.to(`user_${assignedDriver.user_id}`).emit('nouvelle_course', assignmentPayload);
            io.to(`user_${assignedDriver.user_id}`).emit('mission_attribuee', assignmentPayload);
            io.to(`user_${assignedDriver.user_id}`).emit('statut_livraison_change', {
              livraison_id: livraison.id,
              nouveau_statut: 'en_cours',
              livraison: serializeLivraison(livraison),
            });
            io.to('livreurs').emit('mission_attribuee', assignmentPayload);
          }
          void sendNotification({
            destinataire_id: assignedDriver.user_id,
            type: 'livraison_attribuee',
            titre: livraison.type_livraison === 'expedition' ? 'Nouvelle expédition attribuée' : 'Nouvelle commande attribuée',
            message: `La ${livraison.type_livraison === 'expedition' ? 'expédition' : 'commande'} ${livraison.reference} vient de vous être attribuée. À livrer : ${courseProducts}.`,
            livraison_id: livraison.id,
          }).catch((notificationError) => console.error('Erreur notification course attribuée:', notificationError));
        }
      }

      await StatutHistorique.create({
        livraison_id: livraison.id,
        statut_avant: livraison.statut,
        statut_apres: 'en_cours',
        cree_par: req.user.id,
        commentaire: 'Position client confirmée. Course lancée par le Dispatch.',
      });
    } else {
      await livraison.update({
        statut: 'annulee',
        motif_refus: 'Annulé lors du rappel avant départ',
      });
      await StatutHistorique.create({
        livraison_id: livraison.id,
        statut_avant: livraison.statut,
        statut_apres: 'annulee',
        cree_par: req.user.id,
        commentaire: 'Course annulée lors du rappel client.',
      });
      await refreshDriverAvailability(livraison.livreur_id);

      // Le stock reste inchangé lors d'une annulation.
    }

    const io = getIO();
    const payload = { livraison_id: livraison.id, nouveau_statut: livraison.statut, livraison: serializeLivraison(livraison) };
    if (io) {
      io.to('admin').emit('statut_livraison_change', payload);
      io.to('dispatch').emit('statut_livraison_change', payload);
      if (action === 'annuler' && livraison.livreur?.user_id) {
        io.to(`user_${livraison.livreur.user_id}`).emit('statut_livraison_change', payload);
      }
      if (livraison.partenaire?.user_id) {
        io.to(`user_${livraison.partenaire.user_id}`).emit('statut_livraison_change', payload);
        void sendNotification({
          destinataire_id: livraison.partenaire.user_id,
          type: 'livraison',
          titre: action === 'en_cours' ? 'Course en cours' : action === 'reactiver' ? 'Course réactivée' : 'Course annulée',
          message: action === 'en_cours'
            ? `Votre livraison ${livraison.reference} est en cours d'acheminement.`
            : action === 'reactiver' ? `La course ${livraison.reference} a été réactivée et reprogrammée pour maintenant.` : `La course ${livraison.reference} a été annulée.`,
          livraison_id: livraison.id,
        }).catch((notificationError) => console.error('Erreur notification course partenaire:', notificationError));
      }
    }

    return res.json({
      message: action === 'annuler' ? 'Course annulée et conservée dans l’historique.' : 'Course mise à jour.',
      livraison: serializeLivraison(livraison),
    });
  } catch (err) {
    console.error('Erreur lancerCourse:', err);
    return res.status(500).json({ message: 'Erreur lors de la mise à jour de la course.' });
  }
}

async function supprimerCourseAncienneNonConfirmee(req, res) {
  const transaction = await sequelize.transaction();
  try {
    const livraison = await Livraison.findByPk(req.params.id, {
      include: [
        { model: Partenaire, as: 'partenaire' },
        { model: Livreur, as: 'livreur', include: [{ model: User, as: 'user', attributes: ['id', 'nom'] }] },
      ],
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!livraison) {
      await transaction.rollback();
      return res.status(404).json({ message: 'Course introuvable.' });
    }

    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);
    const oldUnconfirmed = livraison.created_at && new Date(livraison.created_at) < startOfToday;
    if (!oldUnconfirmed || !livraison.livreur_id || livraison.reception_confirmee_livreur || !['attribuee', 'en_cours'].includes(livraison.statut)) {
      await transaction.rollback();
      return res.status(409).json({ message: 'Seules les courses d’hier ou plus anciennes, attribuées et sans réception confirmée, peuvent être supprimées.' });
    }

    // Les courses en attente ne diminuent plus le stock partenaire.

    const driverUserId = livraison.livreur?.user_id;
    const deliveryId = livraison.id;
    const reference = livraison.numero_suivi || livraison.reference;
    await livraison.destroy({ transaction });
    await transaction.commit();

    if (driverUserId) {
      await sendNotification({
        destinataire_id: driverUserId,
        type: 'livraison_supprimee',
        titre: 'Course retirée de votre tournée',
        message: `La course #${reference} a été supprimée par le Dispatch car sa réception n’avait pas été confirmée avant le lendemain.`,
      });
    }
    await refreshDriverAvailability(livraison.livreur_id);
    const io = getIO();
    const payload = { livraison_id: deliveryId, reference };
    if (io) {
      io.to('dispatch').emit('livraison_supprimee', payload);
      io.to('admin').emit('livraison_supprimee', payload);
      if (driverUserId) io.to(`user_${driverUserId}`).emit('livraison_supprimee', payload);
      if (livraison.partenaire?.user_id) io.to(`user_${livraison.partenaire.user_id}`).emit('livraison_supprimee', payload);
    }
    return res.json({ message: `La course #${reference} a été supprimée et son stock rendu disponible.` });
  } catch (err) {
    if (!transaction.finished) await transaction.rollback();
    console.error('Erreur supprimerCourseAncienneNonConfirmee:', err);
    return res.status(500).json({ message: 'Erreur lors de la suppression de la course.' });
  }
}

async function supprimerCommandeDispatch(req, res) {
  const transaction = await sequelize.transaction();
  try {
    const livraison = await Livraison.findByPk(req.params.id, {
      include: [
        { model: Partenaire, as: 'partenaire' },
        { model: Livreur, as: 'livreur', include: [{ model: User, as: 'user', attributes: ['id', 'nom'] }] },
      ],
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!livraison) {
      await transaction.rollback();
      return res.status(404).json({ message: 'Commande introuvable.' });
    }
    if (!['en_attente', 'attribuee', 'en_cours', 'annulee'].includes(livraison.statut)) {
      await transaction.rollback();
      return res.status(409).json({ message: 'Seules les commandes en attente, en cours ou déjà annulées peuvent être supprimées.' });
    }
    if (livraison.statut !== 'annulee' && livraison.reception_confirmee_livreur) {
      await transaction.rollback();
      return res.status(409).json({ message: 'Le livreur a déjà confirmé la réception de cette commande. Elle ne peut plus être supprimée depuis la file Dispatch.' });
    }

    const [operationsFinancieres, factures, commissions] = await Promise.all([
      OperationFinanciere.count({ where: { livraison_id: livraison.id, statut: { [Op.ne]: 'annule' } }, transaction }),
      Facture.count({ where: { livraison_id: livraison.id, statut_paiement: { [Op.ne]: 'annule' } }, transaction }),
      CommissionChauffeur.count({ where: { livraison_id: livraison.id }, transaction }),
    ]);
    if (operationsFinancieres || factures || commissions) {
      await transaction.rollback();
      return res.status(409).json({ message: 'Cette commande possède déjà des opérations financières. Elle ne peut pas être supprimée depuis la file Dispatch.' });
    }

    const wasCancelled = livraison.statut === 'annulee';
    // La suppression ou l'annulation d'une course ne modifie jamais le stock.

    const reference = livraison.numero_suivi || livraison.reference;
    const driverId = livraison.livreur_id;
    const driverUserId = livraison.livreur?.user_id;
    const partnerUserId = livraison.partenaire?.user_id;
    const deliveryId = livraison.id;
    await livraison.destroy({ transaction });
    await transaction.commit();

    await refreshDriverAvailability(driverId);
    if (driverUserId) {
      void sendNotification({
        destinataire_id: driverUserId,
        type: 'livraison_supprimee',
        titre: 'Course supprimée',
        message: `La course #${reference} a été supprimée de la file Dispatch.`,
      }).catch((error) => console.error('Erreur notification suppression course:', error));
    }
    if (partnerUserId) {
      void sendNotification({
        destinataire_id: partnerUserId,
        type: 'livraison_supprimee',
        titre: 'Course supprimée',
        message: `La course ${reference} a été supprimée de la file Dispatch.`,
      }).catch((error) => console.error('Erreur notification suppression course partenaire:', error));
    }
    const io = getIO();
    const payload = { livraison_id: deliveryId, reference };
    if (io) {
      io.to('dispatch').emit('livraison_supprimee', payload);
      io.to('admin').emit('livraison_supprimee', payload);
      io.to('magasinier').emit('stock_mis_a_jour');
      if (driverUserId) io.to(`user_${driverUserId}`).emit('livraison_supprimee', payload);
      if (partnerUserId) io.to(`user_${partnerUserId}`).emit('livraison_supprimee', payload);
    }
    return res.json({ message: `La course #${reference} a été supprimée${wasCancelled ? '' : ' et son stock rendu disponible'}.` });
  } catch (err) {
    if (!transaction.finished) await transaction.rollback();
    console.error('Erreur supprimerCommandeDispatch:', err);
    return res.status(500).json({ message: 'Erreur lors de la suppression de la commande.' });
  }
}

// Étape f : Résultat (Livrée ou en Échec) + débits financiers automatiques
async function validerResultat(req, res) {
  try {
    const { id } = req.params;
    const { resultat, motif_refus, frais_expedition, frais_livraison, montant_recouvre } = req.body;
    // resultat: 'livre' | 'echec'

    const livraison = await Livraison.findByPk(id, {
      include: [
        { model: Partenaire, as: 'partenaire' },
        { model: Livreur, as: 'livreur', include: [{ model: User, as: 'user' }] },
      ],
    });
    if (!livraison) return res.status(404).json({ message: 'Commande introuvable.' });

    const now = new Date();
    const io = getIO();

    if (resultat === 'livre') {
      const montantFinal = montant_recouvre !== undefined ? parseFloat(montant_recouvre) : Number(livraison.montant || 0);
      const fraisFinal = frais_livraison !== undefined ? parseFloat(frais_livraison) : Number(livraison.frais_livraison || 2000);

      let livraisonArticles = livraison.articles;
      if (typeof livraisonArticles === 'string') { try { livraisonArticles = JSON.parse(livraisonArticles); } catch (_) { livraisonArticles = []; } }
      const quantitesLivrees = Array.isArray(livraisonArticles) && livraisonArticles.length
        ? [...livraisonArticles.reduce((map, article) => {
            const stockId = Number(article.stock_id);
            if (stockId) map.set(stockId, (map.get(stockId) || 0) + Number(article.quantite || 0));
            return map;
          }, new Map())]
        : livraison.stock_id ? [[Number(livraison.stock_id), Number(livraison.quantite || 1)]] : [];
      const stocksALivrer = [];
      for (const [stockId, quantity] of quantitesLivrees) {
        const stock = await Stock.findByPk(stockId);
        if (!stock) continue;
        if (Number(stock.quantite_disponible || 0) < quantity) {
          return res.status(409).json({ message: `Stock insuffisant pour confirmer la livraison de ${stock.nom_produit}.` });
        }
        stocksALivrer.push({ stock, quantity });
      }

      await livraison.update({
        statut: 'livre',
        heure_fin: now,
        montant: montantFinal,
        frais_livraison: fraisFinal,
      });

      if (livraison.livreur_id) {
        await refreshDriverAvailability(livraison.livreur_id);
      }

      // 1. Stock : mise à jour quantité livrée et mouvement sortie
      for (const { stock, quantity } of stocksALivrer) {
        const before = Number(stock.quantite_disponible || 0);
        await stock.update({ quantite_disponible: before - quantity });
        await stock.increment('quantite_livree', { by: quantity });
        await MouvementStock.create({
          stock_id: stock.id,
          partenaire_id: livraison.partenaire_id,
          livraison_id: livraison.id,
          type: 'sortie',
          quantite: quantity,
          quantite_avant: before,
          quantite_apres: before - quantity,
          motif: 'Commande livrée au destinataire',
          cree_par: req.user.id,
        });
      }

      // 2. Logique financière automatique
      if (livraison.type_livraison === 'expedition') {
        // Expédition fret : débit automatique des frais de la caisse de recouvrement
        const fraisExp = frais_expedition !== undefined ? parseFloat(frais_expedition) : fraisFinal;
        await livraison.update({ frais_expedition: fraisExp });
        await OperationFinanciere.create({
          partenaire_id: livraison.partenaire_id,
          livraison_id: livraison.id,
          type: 'frais_expedition',
          sens: 'debit',
          montant: fraisExp,
          statut: 'valide',
          motif: `Frais expédition fret ${livraison.reference} débités de la caisse de recouvrement`,
          cree_par: req.user.id,
        });
      } else {
        // Livraison standard / express : COD crédité + Frais de livraison enregistrés
        await OperationFinanciere.create({
          partenaire_id: livraison.partenaire_id,
          livreur_id: livraison.livreur_id,
          livraison_id: livraison.id,
          type: 'cod_collecte',
          sens: 'credit',
          montant: montantFinal,
          statut: 'valide',
          motif: `Recouvrement COD encaissé pour ${livraison.reference}`,
          cree_par: req.user.id,
        });

        await OperationFinanciere.create({
          partenaire_id: livraison.partenaire_id,
          livreur_id: livraison.livreur_id,
          livraison_id: livraison.id,
          type: 'frais_livraison',
          sens: 'credit',
          montant: fraisFinal,
          statut: 'valide',
          motif: `Frais de transport pour la course ${livraison.reference}`,
          cree_par: req.user.id,
        });

        // Commission livreur automatique
        if (livraison.livreur) {
          const commChauffeur = Number(livraison.livreur.commission_fixe || 0);
          if (livraison.livreur.commission_active !== false && commChauffeur > 0) {
            await CommissionChauffeur.create({
              livreur_id: livraison.livreur_id,
              livraison_id: livraison.id,
              type_calcul: 'par_course',
              montant: commChauffeur,
              base_calcul: fraisFinal,
              statut: 'valide',
              date: now,
              notes: `Commission course #${livraison.numero_suivi || livraison.reference} validée par Dispatch`,
            });
            await livraison.livreur.increment('solde_commissions', { by: commChauffeur });
            if (livraison.livreur.user_id) {
              io.to(`user_${livraison.livreur.user_id}`).emit('commissions_mises_a_jour');
            }
          }
        }
      }

      // 3. Facture générée automatiquement
      const countFactures = await Facture.count();
      const numFacture = generateFactureNumber(countFactures + 1);
      await Facture.create({
        numero_facture: numFacture,
        livraison_id: livraison.id,
        partenaire_id: livraison.partenaire_id,
        montant_total: montantFinal + fraisFinal,
        statut_paiement: 'paye',
      });

      // 4. Notification partenaire
      if (livraison.partenaire?.user_id) {
        await notifyPartnerDebtTransition(livraison.partenaire_id, livraison.id).catch((notifyError) => console.error('Alerte dette partenaire:', notifyError.message));
        await sendNotification({
          destinataire_id: livraison.partenaire.user_id,
          type: 'livraison',
          titre: 'Commande livrée avec succès !',
          message: `La commande ${livraison.reference} a été livrée. Montant recouvré : ${montantFinal.toLocaleString('fr-FR')} FCFA.`,
          livraison_id: livraison.id,
        });
      }
    } else {
      // Échec de la livraison
      const motif = motif_refus || 'Refus client ou non conforme';
      await livraison.update({
        statut: 'echec',
        motif_refus: motif,
        heure_fin: now,
      });

      if (livraison.livreur_id) {
        await refreshDriverAvailability(livraison.livreur_id);
      }

      // Une course en échec ne change pas le stock partenaire.

      // Message automatique du gestionnaire de stock dans la messagerie du partenaire
      if (livraison.partenaire_id) {
        const autoMsg = await Message.create({
          expediteur_id: req.user.id,
          destinataire_id: livraison.partenaire?.user_id || null,
          partenaire_id: livraison.partenaire_id,
          livraison_id: livraison.id,
          contenu: `Alerte livraison #${livraison.reference} : la course a échoué (${motif}). Veuillez nous donner vos consignes ou contacter le client.`,
          lu: false,
        });

        if (io) {
          io.to(`user_${livraison.partenaire?.user_id}`).emit('nouveau_message', autoMsg);
        }
      }

      // Notification au partenaire
      if (livraison.partenaire?.user_id) {
        await sendNotification({
          destinataire_id: livraison.partenaire.user_id,
          type: 'alerte',
          titre: 'Échec de livraison',
          message: `La livraison ${livraison.reference} n'a pas pu aboutir : ${motif}. Consultez vos notifications et messages.`,
          livraison_id: livraison.id,
          urgent: true,
        });
      }
    }

    const payload = { livraison_id: livraison.id, nouveau_statut: livraison.statut, livraison: serializeLivraison(livraison) };
    if (io) {
      io.to('admin').emit('statut_livraison_change', payload);
      io.to('dispatch').emit('statut_livraison_change', payload);
      if (livraison.partenaire?.user_id) {
        io.to(`user_${livraison.partenaire.user_id}`).emit('statut_livraison_change', payload);
        io.to(`user_${livraison.partenaire.user_id}`).emit('stock_mis_a_jour');
        io.to(`user_${livraison.partenaire.user_id}`).emit('finances_partenaire_mises_a_jour');
      }
    }

    return res.json({ message: 'Résultat enregistré avec succès.', livraison: serializeLivraison(livraison) });
  } catch (err) {
    console.error('Erreur validerResultat:', err);
    return res.status(500).json({ message: 'Erreur lors de la validation du résultat.' });
  }
}

// Gestion des demandes de ramassage de stock
async function fixerTarifRamassage(req, res) {
  try {
    const frais = Number(req.body.frais_ramassage);
    if (!Number.isFinite(frais) || frais <= 0) {
      return res.status(400).json({ message: 'Le tarif du ramassage doit être supérieur à 0 FCFA.' });
    }
    const demande = await DemandeRamassage.findByPk(req.params.id, { include: [{ model: Partenaire, as: 'partenaire' }] });
    if (!demande) return res.status(404).json({ message: 'Demande de ramassage introuvable.' });
    if (demande.statut !== 'en_attente' || demande.livreur_id) {
      return res.status(409).json({ message: 'Le tarif doit être fixé avant l’affectation du livreur.' });
    }
    await demande.update({ frais_ramassage: frais });
    const payload = demande.toJSON();
    const io = getIO();
    if (io) {
      io.to('dispatch').emit('statut_ramassage_change', payload);
      io.to('admin').emit('statut_ramassage_change', payload);
      if (demande.partenaire?.user_id) io.to(`user_${demande.partenaire.user_id}`).emit('statut_ramassage_change', payload);
    }
    if (demande.partenaire?.user_id) {
      await sendNotification({
        destinataire_id: demande.partenaire.user_id,
        type: 'ramassage_tarife',
        titre: 'Tarif du ramassage fixé',
        message: `Le tarif du ramassage de ${demande.nom_produit} est fixé à ${frais.toLocaleString('fr-FR')} FCFA. Le Dispatch va l’affecter à un livreur.`,
      });
    }
    return res.json({ message: 'Tarif enregistré. Vous pouvez maintenant affecter un livreur.', demande: payload });
  } catch (err) {
    console.error('Erreur fixerTarifRamassage:', err);
    return res.status(500).json({ message: 'Erreur lors de l’enregistrement du tarif.' });
  }
}

async function assignerRamassage(req, res) {
  try {
    const demande = await DemandeRamassage.findByPk(req.params.id, {
      include: [{ model: Partenaire, as: 'partenaire' }],
    });
    if (!demande) return res.status(404).json({ message: 'Demande de ramassage introuvable.' });
    if (demande.statut !== 'en_attente' || demande.livreur_id) {
      return res.status(409).json({ message: 'Cette demande est déjà traitée ou affectée.' });
    }
    if (!Number.isFinite(Number(demande.frais_ramassage)) || Number(demande.frais_ramassage) <= 0) {
      return res.status(409).json({ message: 'Fixez et enregistrez le tarif du ramassage avant de choisir un livreur.' });
    }

    const livreur = await Livreur.findByPk(req.body.livreur_id, {
      include: [{ model: User, as: 'user', attributes: ['id', 'nom'] }],
    });
    if (!livreur) return res.status(404).json({ message: 'Livreur introuvable.' });
    // Un livreur peut recevoir plusieurs courses et ramassages en parallèle.
    await demande.update({
      livreur_id: livreur.id,
      stock_cree: false,
      motif_refus: null,
      reception_confirmee_livreur: false,
      reception_date_livreur: null,
      frais_ramassage_encaisse: false,
      ramassage_confirme_le: null,
    });
    await livreur.update({ disponible: false });

    const payload = { ...demande.toJSON(), livreur: { id: livreur.id, user: livreur.user } };
    const io = getIO();
    if (io && livreur.user_id) io.to(`user_${livreur.user_id}`).emit('ramassage_attribue', payload);
    if (livreur.user_id) {
      let articlesRamassage = demande.articles;
      if (typeof articlesRamassage === 'string') { try { articlesRamassage = JSON.parse(articlesRamassage); } catch (_) { articlesRamassage = []; } }
      const detailsProduits = Array.isArray(articlesRamassage) && articlesRamassage.length
        ? articlesRamassage.map((article) => `${article.nom_produit || article.produit_nom || 'Produit'} × ${Number(article.quantite || 1)}`).join(', ')
        : `${demande.nom_produit} × ${Number(demande.quantite || 1)}`;
      await sendNotification({
        destinataire_id: livreur.user_id,
        type: 'ramassage_attribue',
        titre: 'Nouveau ramassage attribué',
        message: `Le ramassage vous a été attribué. Produits et quantités : ${detailsProduits} (${demande.ville}).`,
      });
    }
    if (io) {
      io.to('admin').emit('nouvelle_demande_ramassage', payload);
      io.to('dispatch').emit('nouvelle_demande_ramassage', payload);
      if (demande.partenaire?.user_id) io.to(`user_${demande.partenaire.user_id}`).emit('ramassage_attribue', payload);
    }
    if (demande.partenaire?.user_id) {
      await sendNotification({
        destinataire_id: demande.partenaire.user_id,
        type: 'ramassage_attribue',
        titre: 'Livreur affecté au ramassage',
        message: `${livreur.user?.nom || 'Un livreur'} a été affecté au ramassage de ${demande.nom_produit}. Tarif : ${Number(demande.frais_ramassage).toLocaleString('fr-FR')} FCFA.`,
      });
    }
    return res.json({ message: 'Ramassage attribué au livreur.', demande: payload });
  } catch (err) {
    console.error('Erreur assignerRamassage:', err);
    return res.status(500).json({ message: 'Erreur lors de l’affectation du ramassage.' });
  }
}

async function getRamassages(req, res) {
  try {
    const reminderRow = await Parametre.findOne({ where: { cle: 'delai_confirmation_minutes' } });
    const dispatchReminderMinutes = Math.max(1, Number(reminderRow?.valeur || 2));
    const ramassages = await DemandeRamassage.findAll({
      include: [
        { model: Partenaire, as: 'partenaire', include: [{ model: User, as: 'user', attributes: ['id', 'nom'] }] },
        { model: Livreur, as: 'livreur', include: [{ model: User, as: 'user', attributes: ['id', 'nom'] }] },
      ],
      order: [['created_at', 'DESC']],
    });
    return res.json(ramassages.map((item) => ({ ...item.toJSON(), delai_confirmation_minutes: dispatchReminderMinutes })));
  } catch (err) {
    return res.status(500).json({ message: 'Erreur chargement ramassages.' });
  }
}

async function reactiverRamassageDispatch(req, res) {
  try {
    const demande = await DemandeRamassage.findByPk(req.params.id, { include: [{ model: Partenaire, as: 'partenaire' }, { model: Livreur, as: 'livreur' }] });
    if (!demande) return res.status(404).json({ message: 'Demande de ramassage introuvable.' });
    if (!['annule', 'refusee'].includes(demande.statut) || demande.stock_cree || demande.frais_ramassage_encaisse) return res.status(409).json({ message: 'Seul un ramassage annulé, non effectué, peut être réactivé.' });
    const now = new Date();
    const date = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const heure = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    const previousDriverId = demande.livreur_id;
    await demande.update({ statut: 'en_attente', date_ramassage: date, heure_ramassage: heure, created_at: now, livreur_id: null, reception_confirmee_livreur: false, reception_date_livreur: null, motif_refus: null, frais_ramassage_encaisse: false, ramassage_confirme_le: null });
    await refreshDriverAvailability(previousDriverId);
    const refreshed = await DemandeRamassage.findByPk(demande.id, { include: [{ model: Partenaire, as: 'partenaire', include: [{ model: User, as: 'user', attributes: ['id', 'nom'] }] }] });
    const payload = { ...refreshed.toJSON(), delai_confirmation_minutes: Number((await Parametre.findOne({ where: { cle: 'delai_confirmation_minutes' } }))?.valeur || 2) };
    const io = getIO();
    if (io) {
      io.to('dispatch').emit('statut_ramassage_change', payload);
      io.to('admin').emit('statut_ramassage_change', payload);
      if (demande.partenaire?.user_id) io.to(`user_${demande.partenaire.user_id}`).emit('statut_ramassage_change', payload);
    }
    return res.json({ message: 'Ramassage réactivé et reprogrammé pour maintenant.', demande: payload });
  } catch (err) {
    console.error('Erreur reactiverRamassageDispatch:', err);
    return res.status(500).json({ message: 'Erreur lors de la réactivation du ramassage.' });
  }
}

async function supprimerRamassageDispatch(req, res) {
  try {
    const demande = await DemandeRamassage.findByPk(req.params.id, {
      include: [{ model: Partenaire, as: 'partenaire' }, { model: Livreur, as: 'livreur', include: [{ model: User, as: 'user', attributes: ['id', 'nom'] }] }],
    });
    if (!demande) return res.status(404).json({ message: 'Demande de ramassage introuvable.' });
    if (!['en_attente', 'annule', 'refusee'].includes(demande.statut) || demande.stock_cree || demande.ramassage_confirme_le || demande.frais_ramassage_encaisse) {
      return res.status(409).json({ message: 'Un ramassage déjà effectué ou réceptionné ne peut pas être supprimé.' });
    }

    const wasCancelled = demande.statut === 'annule' || demande.statut === 'refusee';
    const pickupId = demande.id;
    const driverUserId = demande.livreur?.user_id;
    const partnerUserId = demande.partenaire?.user_id;
    const productName = demande.nom_produit;
    if (!wasCancelled) await demande.update({ statut: 'annule', motif_refus: 'Annulé par le Dispatch' });
    await refreshDriverAvailability(demande.livreur_id);
    const payload = { ...demande.toJSON(), id: pickupId, statut: wasCancelled ? demande.statut : 'annule' };
    const io = getIO();
    if (io) {
      io.to('dispatch').emit('statut_ramassage_change', payload);
      io.to('admin').emit('statut_ramassage_change', payload);
      if (driverUserId) io.to(`user_${driverUserId}`).emit('statut_ramassage_change', payload);
      if (partnerUserId) io.to(`user_${partnerUserId}`).emit('statut_ramassage_change', payload);
    }
    if (driverUserId) {
      await sendNotification({
        destinataire_id: driverUserId,
        type: 'ramassage_annule',
        titre: 'Ramassage annulé',
        message: `Le ramassage de ${productName} a été annulé par le Dispatch.`,
      });
    }
    if (partnerUserId) {
      await sendNotification({
        destinataire_id: partnerUserId,
        type: 'ramassage_annule',
        titre: 'Ramassage annulé',
        message: `Votre demande de ramassage pour ${productName} a été annulée par le Dispatch et reste visible dans l’historique.`,
      });
    }
    return res.json({ message: wasCancelled ? 'Ce ramassage était déjà annulé et reste dans l’historique.' : 'Ramassage annulé et conservé dans l’historique.' });
  } catch (err) {
    console.error('Erreur supprimerRamassageDispatch:', err);
    return res.status(500).json({ message: 'Erreur lors de la suppression du ramassage.' });
  }
}

// Valider un ramassage de stock effectué
async function validerRamassage(req, res) {
  try {
    const { id } = req.params;
    const demande = await DemandeRamassage.findByPk(id, {
      include: [{ model: Partenaire, as: 'partenaire' }],
    });
    if (!demande) return res.status(404).json({ message: 'Demande de ramassage introuvable.' });
    if (demande.statut === 'ramasse') return res.status(400).json({ message: 'Ramassage déjà validé.' });

    // Chercher si le produit existe déjà chez ce partenaire
    let stockItem = await findMatchingStock({
      Stock,
      partenaireId: demande.partenaire_id,
      nomProduit: demande.nom_produit,
      photoPath: demande.photo_path,
    });

    const qte = Number(demande.quantite);
    const pu = Number(stockItem?.prix_unitaire || 0);

    if (stockItem) {
      const qteAvant = Number(stockItem.quantite_disponible);
      await stockItem.increment({ quantite_disponible: qte, quantite_magasin: qte });
      const incomingPhotos = demande.photo_paths || (demande.photo_path ? [demande.photo_path] : []);
      const allPhotos = [...new Set([...(stockItem.photo_paths || []), ...incomingPhotos])];
      await stockItem.update({ valeur_totale: (qteAvant + qte) * pu, photo_path: stockItem.photo_path || incomingPhotos[0] || null, photo_paths: allPhotos });
      await MouvementStock.create({
        stock_id: stockItem.id,
        partenaire_id: demande.partenaire_id,
        type: 'entree',
        quantite: qte,
        quantite_avant: qteAvant,
        quantite_apres: qteAvant + qte,
        motif: 'Nouveau stock ramassé et entré en magasin Danni Express',
        cree_par: req.user.id,
      });
    } else {
      stockItem = await Stock.create({
        partenaire_id: demande.partenaire_id,
        nom_produit: demande.nom_produit,
        description: demande.nature_stock || 'Stock ramassé',
        quantite_initiale: qte,
        quantite_magasin: qte,
        quantite_disponible: qte,
        quantite_livree: 0,
        prix_unitaire: pu,
        valeur_totale: qte * pu,
        photo_path: demande.photo_path,
        photo_paths: demande.photo_paths || (demande.photo_path ? [demande.photo_path] : []),
        verrouille: false,
      });
      await MouvementStock.create({
        stock_id: stockItem.id,
        partenaire_id: demande.partenaire_id,
        type: 'entree',
        quantite: qte,
        quantite_avant: 0,
        quantite_apres: qte,
        motif: 'Nouveau stock ramassé et entré en magasin Danni Express',
        cree_par: req.user.id,
      });
    }

    await demande.update({ statut: 'ramasse', stock_id: stockItem.id, stock_cree: true, stock_valide_le: new Date() });

    const io = getIO();
    if (io && demande.partenaire?.user_id) {
      io.to(`user_${demande.partenaire.user_id}`).emit('stock_mis_a_jour', stockItem);
      await sendNotification({
        destinataire_id: demande.partenaire.user_id,
        type: 'stock',
        titre: 'Stock ramassé et réceptionné',
        message: `Votre demande de ramassage pour ${demande.nom_produit} (+${qte} unités) a été validée et enregistrée en magasin.`,
      });
    }

    return res.json({ message: 'Ramassage validé et stock crédité avec succès.', stock: stockItem });
  } catch (err) {
    console.error('Erreur validerRamassage:', err);
    return res.status(500).json({ message: 'Erreur lors de la validation du ramassage.' });
  }
}

// Messagerie Dispatch ↔ Partenaire
async function getMessages(req, res) {
  try {
    const { partenaire_id } = req.query;
    const where = {};
    if (partenaire_id) where.partenaire_id = partenaire_id;
    if (partenaire_id && ['dispatch', 'admin'].includes(req.user?.role)) {
      await Message.update({ lu: true }, { where: { partenaire_id, lu: false, expediteur_id: { [Op.ne]: req.user.id } } });
    }

    const messages = await Message.findAll({
      where,
      include: [
        { model: User, as: 'expediteur', attributes: ['id', 'nom', 'role'] },
        { model: Partenaire, as: 'partenaire', include: [{ model: User, as: 'user', attributes: ['id', 'nom'] }] },
      ],
      order: [['created_at', 'ASC']],
    });
    return res.json(messages);
  } catch (err) {
    return res.status(500).json({ message: 'Erreur messages dispatch.' });
  }
}

async function envoyerMessage(req, res) {
  try {
    const { partenaire_id, destinataire_id, contenu, livraison_id } = req.body;
    if (!contenu || !contenu.trim()) {
      return res.status(400).json({ message: 'Le message ne peut pas être vide.' });
    }

    const message = await Message.create({
      expediteur_id: req.user.id,
      destinataire_id: destinataire_id || null,
      partenaire_id: partenaire_id || null,
      livraison_id: livraison_id || null,
      contenu: contenu.trim(),
      lu: false,
    });

    const msgWithSender = await Message.findByPk(message.id, {
      include: [
        { model: User, as: 'expediteur', attributes: ['id', 'nom', 'role'] },
        { model: Partenaire, as: 'partenaire' },
      ],
    });

    const io = getIO();
    if (io) {
      if (destinataire_id) io.to(`user_${destinataire_id}`).emit('nouveau_message', msgWithSender);
      io.to('dispatch').emit('nouveau_message', msgWithSender);
      io.to('admin').emit('nouveau_message', msgWithSender);
    }

    return res.status(201).json(msgWithSender);
  } catch (err) {
    return res.status(500).json({ message: 'Erreur envoi message dispatch.' });
  }
}

// ==========================================
// RETRAITS & REVERSEMENTS DES PARTENAIRES
// ==========================================

async function getRetraitsPartenaires(req, res) {
  try {
    const retraits = await OperationFinanciere.findAll({
      where: { type: 'reversement_partenaire' },
      include: [
        {
          model: Partenaire,
          as: 'partenaire',
          include: [
            {
              model: User,
              as: 'user',
              attributes: ['id', 'nom', 'email', 'statut'],
            },
          ],
        },
      ],
      order: [['created_at', 'DESC']],
    });
    return res.json(retraits);
  } catch (err) {
    console.error('Erreur getRetraitsPartenaires dispatch:', err);
    return res.status(500).json({ message: 'Erreur lors du chargement des demandes de retrait.' });
  }
}

async function validerRetrait(req, res) {
  try {
    const { id } = req.params;
    const { reference_transaction, note } = req.body || {};

    const op = await OperationFinanciere.findOne({
      where: { id, type: 'reversement_partenaire' },
      include: [
        {
          model: Partenaire,
          as: 'partenaire',
          include: [{ model: User, as: 'user', attributes: ['id', 'nom', 'email'] }],
        },
      ],
    });

    if (!op) {
      return res.status(404).json({ message: 'Demande de retrait introuvable.' });
    }
    if (op.statut === 'valide') {
      return res.status(400).json({ message: 'Ce retrait a déjà été validé.' });
    }

    let motifFinal = op.motif || 'Demande de retrait caisse des gains';
    if (reference_transaction && reference_transaction.trim()) {
      motifFinal += ` [Réf Virement: ${reference_transaction.trim()}]`;
    }
    if (note && note.trim()) {
      motifFinal += ` (${note.trim()})`;
    }

    const updateData = {
      statut: 'valide',
      motif: motifFinal,
      date_validation: new Date(),
    };
    if (req.file) {
      updateData.justificatif_path = `/uploads/${req.file.filename}`;
    }

    await op.update(updateData);

    // Notifier le partenaire que son virement a été effectué
    if (op.partenaire?.user_id) {
      await sendNotification({
        destinataire_id: op.partenaire.user_id,
        type: 'finance',
        titre: 'Retrait validé & Virement envoyé 💰',
        message: `Votre demande de retrait de ${Number(op.montant).toLocaleString('fr-FR')} FCFA a été validée par le Dispatch. Le virement a été envoyé vers vos coordonnées de paiement.`,
      });
    }

    const io = getIO();
    if (io) {
      if (op.partenaire?.user_id) {
        io.to(`user_${op.partenaire.user_id}`).emit('finances_partenaire_mises_a_jour');
        io.to(`user_${op.partenaire.user_id}`).emit('retrait_valide', { operation_id: op.id, montant: op.montant });
      }
      io.to('dispatch').emit('retraits_mis_a_jour');
      io.to('admin').emit('retraits_mis_a_jour');
    }

    return res.json({
      message: 'Demande de retrait validée avec succès. Le montant a été soustrait de la caisse des gains du partenaire.',
      operation: op,
    });
  } catch (err) {
    console.error('Erreur validerRetrait dispatch:', err);
    return res.status(500).json({ message: 'Erreur lors de la validation du retrait.' });
  }
}

async function refuserRetrait(req, res) {
  try {
    const { id } = req.params;
    const { motif } = req.body || {};

    const op = await OperationFinanciere.findOne({
      where: { id, type: 'reversement_partenaire' },
      include: [
        {
          model: Partenaire,
          as: 'partenaire',
          include: [{ model: User, as: 'user', attributes: ['id', 'nom', 'email'] }],
        },
      ],
    });

    if (!op) {
      return res.status(404).json({ message: 'Demande de retrait introuvable.' });
    }
    if (op.statut === 'valide') {
      return res.status(400).json({ message: 'Impossible de refuser un retrait déjà validé.' });
    }

    const motifRefus = (motif && motif.trim()) || 'Demande refusée par le Dispatch';

    await op.update({
      statut: 'annule',
      motif_refus: motifRefus,
      refuse_par: req.user.id,
    });

    if (op.partenaire?.user_id) {
      await sendNotification({
        destinataire_id: op.partenaire.user_id,
        type: 'finance',
        titre: 'Demande de retrait refusée ⚠️',
        message: `Votre demande de retrait de ${Number(op.montant).toLocaleString('fr-FR')} FCFA a été refusée par le Dispatch. Motif : ${motifRefus}.`,
      });
    }

    const io = getIO();
    if (io) {
      if (op.partenaire?.user_id) {
        io.to(`user_${op.partenaire.user_id}`).emit('finances_partenaire_mises_a_jour');
      }
      io.to('dispatch').emit('retraits_mis_a_jour');
      io.to('admin').emit('retraits_mis_a_jour');
    }

    return res.json({
      message: 'Demande de retrait refusée. Les fonds sont restitués au solde disponible du partenaire.',
      operation: op,
    });
  } catch (err) {
    console.error('Erreur refuserRetrait dispatch:', err);
    return res.status(500).json({ message: 'Erreur lors du refus du retrait.' });
  }
}

// RETRAITS DES COMMISSIONS LIVREURS
async function getRetraitsCommissionsLivreurs(req, res) {
  try {
    const retraits = await OperationFinanciere.findAll({
      where: { type: 'retrait_commission_livreur' },
      include: [
        {
          model: Livreur,
          as: 'livreur',
          // Le téléphone est stocké dans livreurs.telephone, pas dans users.
          include: [{ model: User, as: 'user', attributes: ['id', 'nom', 'email'] }],
        },
      ],
      order: [['created_at', 'DESC']],
    });
    return res.json(retraits);
  } catch (err) {
    console.error('Erreur getRetraitsCommissionsLivreurs dispatch:', err);
    return res.status(500).json({ message: 'Erreur chargement des retraits de commissions.' });
  }
}

async function validerRetraitCommissionLivreur(req, res) {
  try {
    const { id } = req.params;
    const { reference_transaction, note } = req.body || {};
    const op = await OperationFinanciere.findOne({
      where: { id, type: 'retrait_commission_livreur' },
      include: [{ model: Livreur, as: 'livreur', include: [{ model: User, as: 'user' }] }],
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
        message: `Votre demande de retrait de ${Number(op.montant).toLocaleString('fr-FR')} FCFA a été validée par le Dispatch. Le virement a été envoyé.`,
      }).catch(() => {});
    }

    return res.json({ message: 'Retrait de commissions validé avec succès.', operation: op });
  } catch (err) {
    console.error('Erreur validerRetraitCommissionLivreur dispatch:', err);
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
        message: `Votre demande de retrait de ${Number(op.montant).toLocaleString('fr-FR')} FCFA a été refusée par le Dispatch. Motif : ${motif || 'Non précisé'}. Vos commissions restent disponibles.`,
      }).catch(() => {});
    }

    return res.json({ message: 'Retrait refusé. Le solde de commissions reste intact.', operation: op });
  } catch (err) {
    console.error('Erreur refuserRetraitCommissionLivreur dispatch:', err);
    return res.status(500).json({ message: 'Erreur refus retrait commission.' });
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
      } else if (op.type === 'commission_livreur') {
        typeLabel = `Commission Livreur (${op.sens === 'debit' ? 'Débit' : 'Crédit'})`;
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
  getQueue,
  getStats,
  getTarifs,
  getLivreursDisponibles,
  getConsommationsFlotte,
  enregistrerAppel,
  enregistrerAvis,
  enregistrerHeure,
  modifierFraisLivraison,
  modifierMontantCommande,
  lancerCourse,
  supprimerCourseAncienneNonConfirmee,
  supprimerCommandeDispatch,
  validerResultat,
  getRamassages,
  reactiverRamassageDispatch,
  supprimerRamassageDispatch,
  fixerTarifRamassage,
  assignerRamassage,
  validerRamassage,
  getMessages,
  envoyerMessage,
  getRetraitsPartenaires,
  validerRetrait,
  refuserRetrait,
  getRetraitsCommissionsLivreurs,
  validerRetraitCommissionLivreur,
  refuserRetraitCommissionLivreur,
};
