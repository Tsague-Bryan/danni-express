const { Op } = require('sequelize');
const {
  Partenaire,
  Stock,
  MouvementStock,
  OperationFinanciere,
  Livraison,
  Notification,
  Facture,
  CommentaireLivraison,
  Litige,
  StatutHistorique,
  DemandeRamassage,
  Message,
  PushSubscription,
  Livreur,
  StockLivreur,
  User,
  sequelize,
  Parametre,
} = require('../models');
const { generateReference } = require('../utils/generateReference');
const { generateInvoicePDF } = require('../services/pdf.service');
const { sendNotification, sendNotificationToRole } = require('../services/notification.service');
const { getIO } = require('../config/socket');
const { getCurrentArticlePhotos } = require('../utils/currentArticlePhotos');

// Évite de réutiliser une référence existante quand des courses ont été supprimées.
async function nextAvailableReference(prefix, startCounter, transaction) {
  let counter = Math.max(1, Number(startCounter) || 1);
  for (let attempt = 0; attempt < 500; attempt += 1, counter += 1) {
    const reference = generateReference(prefix, counter);
    const exists = await Livraison.count({
      where: { [Op.or]: [{ reference }, { numero_suivi: reference }] },
      ...(transaction ? { transaction } : {}),
    });
    if (!exists) return reference;
  }
  throw new Error(`Impossible de générer une référence ${prefix} disponible.`);
}

async function resolvePartenaireId(req) {
  if (req.user?.partenaire?.id) return req.user.partenaire.id;
  if (req.user?.partenaire_id) return req.user.partenaire_id;
  if (req.user?.id) {
    const part = await Partenaire.findOne({ where: { user_id: req.user.id } });
    if (part) return part.id;
  }
  return null;
}

async function getTarifQuartierPartenaire(partenaireId, adresse) {
  const normalize = (value) => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLocaleLowerCase('fr');
  const [placesRow, promotionsRow] = await Promise.all([
    Parametre.findOne({ where: { cle: 'lieux_livraison' } }),
    Parametre.findOne({ where: { cle: 'promotions_livraison' } }),
  ]);
  const places = placesRow?.valeur ? JSON.parse(placesRow.valeur) : [];
  const promotions = promotionsRow?.valeur ? JSON.parse(promotionsRow.valeur) : [];
  const normalizedAddress = normalize(adresse);
  if (!normalizedAddress) return 0;

  const match = (Array.isArray(places) ? places : []).flatMap((district) => (Array.isArray(district.quartiers) ? district.quartiers : []).map((quartier) => ({ district, quartier })))
    .find(({ quartier }) => {
      const name = normalize(typeof quartier === 'string' ? quartier : quartier?.nom);
      return name && (normalizedAddress === name || normalizedAddress.startsWith(`${name} `) || normalizedAddress.startsWith(`${name},`) || normalizedAddress.startsWith(`${name} ·`));
    });
  if (!match) return 0;

  const now = new Date(new Date().toLocaleString('en-US', { timeZone: 'Africa/Lagos' }));
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const promotion = (Array.isArray(promotions) ? promotions : []).find((item) => Number(item.partenaire_id) === Number(partenaireId) && item.actif && item.date_debut <= today && item.date_fin >= today);
  const tarifPromo = promotion?.tarifs?.find((tarif) => normalize(tarif.arrondissement) === normalize(match.district.nom));
  return tarifPromo ? Number(tarifPromo.prix) : Number(match.district.prix_livraison || 0);
}

async function getLieuxLivraison(req, res) {
  try {
    const partenaireId = await resolvePartenaireId(req);
    const [row, promotionsRow] = await Promise.all([
      Parametre.findOne({ where: { cle: 'lieux_livraison' } }),
      Parametre.findOne({ where: { cle: 'promotions_livraison' } }),
    ]);
    let lieux = row?.valeur ? JSON.parse(row.valeur) : [1, 2, 3, 4, 5].map((n) => ({ nom: `Arrondissement Douala ${n}${n === 1 ? 'er' : 'e'}`, prix_livraison: 1500, quartiers: [] }));
    if (!Array.isArray(lieux)) lieux = [];
    const promotions = promotionsRow?.valeur ? JSON.parse(promotionsRow.valeur) : [];
    const lagosNow = new Date(new Date().toLocaleString('en-US', { timeZone: 'Africa/Lagos' }));
    const today = `${lagosNow.getFullYear()}-${String(lagosNow.getMonth() + 1).padStart(2, '0')}-${String(lagosNow.getDate()).padStart(2, '0')}`;
    const promotion = (Array.isArray(promotions) ? promotions : []).find((item) => Number(item.partenaire_id) === Number(partenaireId) && item.actif && item.date_debut <= today && item.date_fin >= today);
    const normalize = (value) => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLocaleLowerCase('fr');
    const result = lieux.flatMap((arrondissement) => (Array.isArray(arrondissement.quartiers) ? arrondissement.quartiers : []).map((quartier) => {
      const nom = typeof quartier === 'string' ? quartier : quartier?.nom;
      const promoTarif = promotion?.tarifs?.find((tarif) => normalize(tarif.arrondissement) === normalize(arrondissement.nom));
      return {
        nom: String(nom || '').trim(),
        arrondissement: arrondissement.nom,
        prix_livraison: promoTarif ? Number(promoTarif.prix) : Number(arrondissement.prix_livraison || 0),
        prix_normal: Number(arrondissement.prix_livraison || 0),
        promotionnel: Boolean(promoTarif),
      };
    })).filter((lieu) => {
      const name = normalize(lieu.nom);
      // Écarte les lignes d’arrondissement qui auraient été enregistrées par erreur comme quartier.
      return name && !/^arrondissement\b/.test(name) && name !== normalize(lieu.arrondissement);
    });
    const seen = new Set();
    return res.json(result.filter((lieu) => {
      const key = normalize(lieu.nom);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    }));
  } catch (err) {
    console.error('Erreur chargement lieux livraison:', err);
    return res.status(500).json({ message: 'Impossible de charger les quartiers disponibles.' });
  }
}


// Calcul des finances côté serveur — Filtrage par période (dateDebut, dateFin) et jour personnalisé
async function getFinances(req, res) {
  try {
    const partenaireId = await resolvePartenaireId(req);
    if (!partenaireId) return res.status(404).json({ message: 'Profil partenaire introuvable.' });

    // Filtrage par période optionnel
    const whereClause = { partenaire_id: partenaireId };
    const { dateDebut, dateFin } = req.query;
    if (dateDebut && dateFin) {
      whereClause.created_at = { [Op.between]: [new Date(`${dateDebut}T00:00:00`), new Date(`${dateFin}T23:59:59.999`)] };
    } else if (dateDebut) {
      whereClause.created_at = { [Op.gte]: new Date(`${dateDebut}T00:00:00`) };
    } else if (dateFin) {
      whereClause.created_at = { [Op.lte]: new Date(`${dateFin}T23:59:59.999`) };
    }

    const operations = await OperationFinanciere.findAll({
      where: whereClause,
      include: [{ model: Livraison, as: 'livraison', attributes: ['id', 'numero_suivi', 'reference', 'produit_nom', 'heure_fin', 'created_at'] }],
      order: [['created_at', 'DESC']],
    });

    // Calculs cumulatifs globaux (toutes opérations, sans filtre date) pour les soldes
    const allOperations = (dateDebut || dateFin)
      ? await OperationFinanciere.findAll({ where: { partenaire_id: partenaireId } })
      : operations;

    const codCollecteGlobal = allOperations
      .filter((o) => ['cod_collecte', 'versement_recouvrement'].includes(o.type) && o.statut === 'valide' && o.sens === 'credit')
      .reduce((sum, o) => sum + Number(o.montant), 0);
    const fraisExpeditionGlobal = allOperations
      .filter((o) => o.type === 'frais_expedition' && o.statut === 'valide' && o.sens === 'debit')
      .reduce((sum, o) => sum + Number(o.montant), 0);
    const caisseRecouvrementGlobal = codCollecteGlobal - fraisExpeditionGlobal;
    const fraisLivraisonGlobal = allOperations
      .filter((o) => o.type === 'frais_livraison' && o.statut === 'valide')
      .reduce((sum, o) => sum + Number(o.montant), 0);
    const reversementsValidesGlobal = allOperations
      .filter((o) => o.type === 'reversement_partenaire' && o.statut === 'valide')
      .reduce((sum, o) => sum + Number(o.montant), 0);
    const ajustementsGainsGlobal = allOperations
      .filter((o) => o.type === 'ajustement_partenaire' && o.statut === 'valide')
      .reduce((sum, o) => sum + (o.sens === 'credit' ? 1 : -1) * Number(o.montant), 0);
    const reversementsEnAttenteGlobal = allOperations
      .filter((o) => o.type === 'reversement_partenaire' && o.statut === 'en_attente')
      .reduce((sum, o) => sum + Number(o.montant), 0);
    const caisseGains = caisseRecouvrementGlobal - fraisLivraisonGlobal - reversementsValidesGlobal + ajustementsGainsGlobal;

    // Réinitialisation journalière pour recouvrement et frais de transport (Amélioration 3.5)
    // Si aucun filtre de date explicite n'est envoyé, les caisses de recouvrement et de transport
    // s'initialisent chaque jour à 0h00 (reflètent uniquement les opérations d'aujourd'hui).
    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);

    let opsJourOuPeriode = operations;
    if (!dateDebut && !dateFin) {
      opsJourOuPeriode = opsJourOuPeriode.filter((o) => new Date(o.created_at) >= todayStart);
    }

    const codCollectePeriode = opsJourOuPeriode
      .filter((o) => ['cod_collecte', 'versement_recouvrement'].includes(o.type) && o.statut === 'valide' && o.sens === 'credit')
      .reduce((sum, o) => sum + Number(o.montant), 0);
    const fraisExpeditionPeriode = opsJourOuPeriode
      .filter((o) => o.type === 'frais_expedition' && o.statut === 'valide' && o.sens === 'debit')
      .reduce((sum, o) => sum + Number(o.montant), 0);
    const recouvrementPeriode = codCollectePeriode - fraisExpeditionPeriode;
    const fraisLivraisonPeriode = opsJourOuPeriode
      .filter((o) => o.type === 'frais_livraison' && o.statut === 'valide')
      .reduce((sum, o) => sum + Number(o.montant), 0);

    const retraitsEtDebitsPeriode = opsJourOuPeriode
      .filter((o) => (
        o.type === 'reversement_partenaire' && ['valide', 'en_attente'].includes(o.statut)
      ) || (
        o.type === 'ajustement_partenaire' && o.sens === 'debit' && o.statut === 'valide'
      ))
      .reduce((sum, o) => sum + Number(o.montant), 0);
    const ajustementsPeriode = opsJourOuPeriode
      .filter((o) => o.type === 'ajustement_partenaire' && o.statut === 'valide')
      .reduce((sum, o) => sum + (o.sens === 'credit' ? 1 : -1) * Number(o.montant), 0);
    const retraitsPeriode = opsJourOuPeriode
      .filter((o) => o.type === 'reversement_partenaire' && ['valide', 'en_attente'].includes(o.statut))
      .reduce((sum, o) => sum + Number(o.montant), 0);
    const gainsPeriode = recouvrementPeriode - fraisLivraisonPeriode - retraitsPeriode + ajustementsPeriode;

    const soldeNetDisponible = caisseGains - reversementsEnAttenteGlobal;
    return res.json({
      caisse_recouvrement: recouvrementPeriode,
      caisse_frais_transport: fraisLivraisonPeriode,
      caisse_gains_jour: gainsPeriode,
      retraits_et_debits_jour: retraitsEtDebitsPeriode,
      caisse_gains: soldeNetDisponible, // Les retraits en attente sont immédiatement déduits du solde affiché
      caisse_gains_brut: caisseGains,
      caisse_recouvrement_cumul: caisseRecouvrementGlobal,
      caisse_frais_transport_cumul: fraisLivraisonGlobal,
      cod_collecte: codCollecteGlobal,
      frais_expedition: fraisExpeditionGlobal,
      frais_livraison: fraisLivraisonGlobal,
      reversements_valides: reversementsValidesGlobal,
      reversements_en_attente: reversementsEnAttenteGlobal,
      solde_disponible_retrait: soldeNetDisponible,
      operations,
    });
  } catch (err) {
    console.error('Erreur getFinances:', err);
    return res.status(500).json({ message: 'Erreur lors du chargement des finances partenaire.' });
  }
}

// KPI Dashboard Accueil
async function getDashboardStats(req, res) {
  try {
    const partenaireId = await resolvePartenaireId(req);
    if (!partenaireId) return res.status(404).json({ message: 'Profil partenaire introuvable.' });

    const totalStockCount = await Stock.count({ where: { partenaire_id: partenaireId } });
    const livraisonsEnCours = await Livraison.count({
      where: { partenaire_id: partenaireId, statut: { [Op.in]: ['en_attente', 'attribuee', 'en_cours'] } },
    });
    const livraisonsEffectuees = await Livraison.count({
      where: { partenaire_id: partenaireId, statut: 'livre' },
    });

    const operations = await OperationFinanciere.findAll({
      where: { partenaire_id: partenaireId },
    });

    // Calculs globaux
    const codCollecteGlobal = operations
      .filter((o) => ['cod_collecte', 'versement_recouvrement'].includes(o.type) && o.statut === 'valide' && o.sens === 'credit')
      .reduce((sum, o) => sum + Number(o.montant), 0);

    const fraisExpeditionGlobal = operations
      .filter((o) => o.type === 'frais_expedition' && o.statut === 'valide' && o.sens === 'debit')
      .reduce((sum, o) => sum + Number(o.montant), 0);

    const caisseRecouvrementCumul = codCollecteGlobal - fraisExpeditionGlobal;

    const fraisLivraisonCumul = operations
      .filter((o) => o.type === 'frais_livraison' && o.statut === 'valide')
      .reduce((sum, o) => sum + Number(o.montant), 0);

    const reversementsValides = operations
      .filter((o) => o.type === 'reversement_partenaire' && o.statut === 'valide')
      .reduce((sum, o) => sum + Number(o.montant), 0);

    const ajustementsGains = operations
      .filter((o) => o.type === 'ajustement_partenaire' && o.statut === 'valide')
      .reduce((sum, o) => sum + (o.sens === 'credit' ? 1 : -1) * Number(o.montant), 0);

    const reversementsEnAttente = operations
      .filter((o) => o.type === 'reversement_partenaire' && o.statut === 'en_attente')
      .reduce((sum, o) => sum + Number(o.montant), 0);
    const caisseGainsBrut = caisseRecouvrementCumul - fraisLivraisonCumul - reversementsValides + ajustementsGains;
    const caisseGains = caisseGainsBrut - reversementsEnAttente;

    // Réinitialisation journalière (Amélioration 3.5) : Recouvrement et Frais Transport du jour
    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);
    const opsJour = operations.filter((o) => o.statut === 'valide' && new Date(o.created_at) >= todayStart);

    const codCollecteJour = opsJour
      .filter((o) => ['cod_collecte', 'versement_recouvrement'].includes(o.type) && o.sens === 'credit')
      .reduce((sum, o) => sum + Number(o.montant), 0);
    const fraisExpeditionJour = opsJour
      .filter((o) => o.type === 'frais_expedition' && o.sens === 'debit')
      .reduce((sum, o) => sum + Number(o.montant), 0);
    const caisseRecouvrementJour = codCollecteJour - fraisExpeditionJour;
    const caisseFraisTransportJour = opsJour
      .filter((o) => o.type === 'frais_livraison')
      .reduce((sum, o) => sum + Number(o.montant), 0);

    return res.json({
      stock_total: totalStockCount,
      livraisons_en_cours: livraisonsEnCours,
      livraisons_terminees: livraisonsEffectuees,
      caisse_recouvrement: caisseRecouvrementJour,
      caisse_frais_transport: caisseFraisTransportJour,
      caisse_gains: caisseGains,
      caisse_gains_brut: caisseGainsBrut,
      reversements_en_attente: reversementsEnAttente,
      caisse_recouvrement_cumul: caisseRecouvrementCumul,
      caisse_frais_transport_cumul: fraisLivraisonCumul,
    });
  } catch (err) {
    console.error('Erreur getDashboardStats:', err);
    return res.status(500).json({ message: 'Erreur lors de la récupération des stats partenaire.' });
  }
}

// Demande de retrait depuis la caisse des gains
async function demanderRetrait(req, res) {
  try {
    const partenaireId = await resolvePartenaireId(req);
    if (!partenaireId) return res.status(404).json({ message: 'Profil partenaire introuvable.' });
    const { montant, motif, beneficiaire, telephone_retrait } = req.body;
    const montantNum = parseFloat(montant);

    if (!montantNum || montantNum <= 0) {
      return res.status(400).json({ message: 'Le montant du retrait doit être supérieur à zéro.' });
    }

    // Vérifier le solde disponible
    const operations = await OperationFinanciere.findAll({ where: { partenaire_id: partenaireId } });
    const codCollecte = operations
      .filter((o) => ['cod_collecte', 'versement_recouvrement'].includes(o.type) && o.statut === 'valide' && o.sens === 'credit')
      .reduce((sum, o) => sum + Number(o.montant), 0);
    const fraisExpedition = operations
      .filter((o) => o.type === 'frais_expedition' && o.statut === 'valide' && o.sens === 'debit')
      .reduce((sum, o) => sum + Number(o.montant), 0);
    const caisseRecouvrement = codCollecte - fraisExpedition;
    const fraisLivraison = operations
      .filter((o) => o.type === 'frais_livraison' && o.statut === 'valide')
      .reduce((sum, o) => sum + Number(o.montant), 0);
    const reversementsTotal = operations
      .filter((o) => o.type === 'reversement_partenaire' && o.statut !== 'annule')
      .reduce((sum, o) => sum + Number(o.montant), 0);

    const ajustementsGains = operations
      .filter((o) => o.type === 'ajustement_partenaire' && o.statut === 'valide')
      .reduce((sum, o) => sum + (o.sens === 'credit' ? 1 : -1) * Number(o.montant), 0);

    const soldeDisponible = caisseRecouvrement - fraisLivraison - reversementsTotal + ajustementsGains;

    if (montantNum > soldeDisponible) {
      return res.status(400).json({
        message: `Solde insuffisant dans la caisse des gains (disponible: ${soldeDisponible.toLocaleString('fr-FR')} FCFA).`,
      });
    }

    const op = await OperationFinanciere.create({
      partenaire_id: partenaireId,
      type: 'reversement_partenaire',
      sens: 'debit',
      montant: montantNum,
      statut: 'en_attente',
      motif: [
        beneficiaire ? `Bénéficiaire: ${beneficiaire}` : null,
        telephone_retrait ? `Tél: ${telephone_retrait}` : null,
        motif || null,
      ].filter(Boolean).join(' | ') || 'Demande de retrait caisse des gains',
      solde_avant: soldeDisponible,
      solde_apres: soldeDisponible - montantNum,
      cree_par: req.user.id,
    });

    const nomPartenaire = req.user.nom || 'Partenaire';

    // Notifier tous les membres du Dispatch et l'Administration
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
          titre: 'Demande de retrait partenaire',
          message: `${nomPartenaire} sollicite un virement de ${montantNum.toLocaleString('fr-FR')} FCFA. Coordonnées : ${motif || 'Non précisé'}.`,
          urgent: true,
        });
      }
    } catch (notifErr) {
      console.error('Erreur notification staff retrait:', notifErr);
    }

    const io = getIO();
    if (io) {
      const payload = {
        operation_id: op.id,
        montant: montantNum,
        motif: op.motif,
        partenaire_id: partenaireId,
        partenaire_nom: nomPartenaire,
        created_at: op.created_at,
        operation: op,
      };
      io.to('dispatch').emit('nouvelle_demande_retrait', payload);
      io.to('dispatch').emit('retraits_mis_a_jour');
      io.to('admin').emit('nouvelle_demande_retrait', payload);
      io.to('admin').emit('retraits_mis_a_jour');
      io.to(`user_${req.user.id}`).emit('finances_partenaire_mises_a_jour');
    }

    return res.status(201).json({
      message: 'Demande de retrait enregistrée et transmise au Dispatch.',
      operation: op,
    });
  } catch (err) {
    console.error('Erreur demanderRetrait:', err);
    return res.status(500).json({ message: 'Erreur lors de la demande de retrait.' });
  }
}

// Liste des stocks du partenaire avec Entrées, Sorties, Reste et mouvements
async function getStocks(req, res) {
  try {
    const partenaireId = await resolvePartenaireId(req);
    if (!partenaireId) return res.status(404).json({ message: 'Profil partenaire introuvable.' });
    const { search } = req.query || {};

    const where = { partenaire_id: partenaireId };
    if (search) {
      where.nom_produit = { [Op.like]: `%${search}%` };
    }

    const stocks = await Stock.findAll({
      where,
      include: [
        {
          model: MouvementStock,
          as: 'mouvements',
          order: [['created_at', 'DESC']],
        },
      ],
      order: [['updated_at', 'DESC'], ['created_at', 'DESC']],
    });

    // Les courses du jour restent visibles comme sorties prévisionnelles, sans
    // diminuer le stock réel avant confirmation de livraison.
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);
    const activeDeliveries = await Livraison.findAll({
      where: {
        partenaire_id: partenaireId,
        statut: { [Op.in]: ['en_attente', 'attribuee', 'en_cours'] },
        created_at: { [Op.gte]: startOfToday },
      },
      attributes: ['stock_id', 'quantite', 'articles'],
    });
    const quantitesEnCours = new Map();
    for (const livraison of activeDeliveries) {
      let articles = livraison.articles;
      if (typeof articles === 'string') { try { articles = JSON.parse(articles); } catch (_) { articles = []; } }
      if (Array.isArray(articles) && articles.length) {
        for (const article of articles) {
          const stockId = Number(article.stock_id);
          const quantity = Number(article.quantite || 0);
          if (stockId && quantity > 0) quantitesEnCours.set(stockId, (quantitesEnCours.get(stockId) || 0) + quantity);
        }
      } else if (livraison.stock_id) {
        const stockId = Number(livraison.stock_id);
        quantitesEnCours.set(stockId, (quantitesEnCours.get(stockId) || 0) + Number(livraison.quantite || 1));
      }
    }

    const formatted = stocks.map((s) => {
      const data = s.toJSON();
      const mvts = data.mouvements || [];

      // Pour le partenaire, ne compter que les vraies entrées (dépôts/ramassages) et sorties de livraison
      // L'organisation interne de dotation aux chauffeurs reste masquée
      const entreesList = mvts.filter((m) => m.type === 'entree' && !m.livreur_id);
      const sortiesList = mvts.filter((m) => m.type === 'sortie' && m.livraison_id);

      const totalEntrees = entreesList.reduce((acc, m) => acc + Number(m.quantite), 0) || Number(data.quantite_initiale || 0);
      const totalSorties = Number(data.quantite_livree || 0);

      const derniereEntree = entreesList.length > 0 ? entreesList[0].created_at : data.created_at;
      const derniereSortie = sortiesList.length > 0 ? sortiesList[0].created_at : null;

      const reste = Math.max(0, Number(data.quantite_disponible));
      // Filtrer les mouvements visibles par le partenaire (exclure les dotations internes livreurs)
      const mouvementsPartenaire = mvts.filter((m) => m.type === 'entree' || (m.type === 'sortie' && m.livraison_id));

      return {
        ...data,
        mouvements: mouvementsPartenaire,
        entrees_total: totalEntrees,
        sorties_total: totalSorties,
        reste,
        quantite_en_cours_jour: quantitesEnCours.get(Number(data.id)) || 0,
        derniere_entree_date: derniereEntree,
        derniere_sortie_date: derniereSortie,
      };
    });

    return res.json({ stocks: formatted, total: formatted.length });
  } catch (err) {
    console.error('Erreur getStocks:', err);
    return res.status(500).json({ message: 'Erreur lors de la récupération du stock.' });
  }
}

// Mise à jour du prix d'un produit par le partenaire
async function updateStockPrix(req, res) {
  try {
    const { id } = req.params;
    const { prix_unitaire } = req.body;
    const partenaireId = await resolvePartenaireId(req);
    if (!partenaireId) return res.status(404).json({ message: 'Profil partenaire introuvable.' });

    const nouveauPrix = parseFloat(prix_unitaire);
    if (isNaN(nouveauPrix) || nouveauPrix < 0) {
      return res.status(400).json({ message: 'Le prix doit être un nombre positif.' });
    }

    const stock = await Stock.findOne({ where: { id, partenaire_id: partenaireId } });
    if (!stock) {
      return res.status(404).json({ message: 'Produit introuvable.' });
    }

    await stock.update({
      prix_unitaire: nouveauPrix,
      valeur_totale: Number(stock.quantite_disponible) * nouveauPrix,
    });

    return res.json({ message: 'Prix du produit mis à jour avec succès.', stock });
  } catch (err) {
    console.error('Erreur updateStockPrix:', err);
    return res.status(500).json({ message: 'Erreur lors de la mise à jour du prix.' });
  }
}

// Création d'une demande de ramassage de stock ("Nouveau stock")
async function createDemandeRamassage(req, res) {
  try {
    const partenaireId = await resolvePartenaireId(req);
    if (!partenaireId) return res.status(404).json({ message: 'Profil partenaire introuvable.' });
    const { telephone, ville, date_ramassage, heure_ramassage, stock_id } = req.body;
    let articles = [];
    if (req.body.articles) {
      try { articles = JSON.parse(req.body.articles); } catch (_) { return res.status(400).json({ message: 'La liste des produits à ramasser est invalide.' }); }
    }
    if (!Array.isArray(articles) || !articles.length) articles = [{ nom_produit: req.body.nom_produit, quantite: req.body.quantite, nature_stock: req.body.nature_stock, photo_index: 0 }];
    const files = req.files || (req.file ? [req.file] : []);
    const parsedArticles = articles.map((item) => ({
      nom_produit: String(item.nom_produit || '').trim(),
      quantite: parseInt(item.quantite, 10),
      nature_stock: String(item.nature_stock || '').trim() || null,
      photo_path: Number.isInteger(Number(item.photo_index)) && item.photo_index !== null ? (files[Number(item.photo_index)] ? `/uploads/${files[Number(item.photo_index)].filename}` : null) : null,
    }));
    if (!telephone || !ville || parsedArticles.some((item) => !item.nom_produit || item.nom_produit.length > 200 || !Number.isInteger(item.quantite) || item.quantite <= 0)) {
      return res.status(400).json({ message: 'Veuillez renseigner tous les champs obligatoires.' });
    }
    if (stock_id && parsedArticles.length > 1) return res.status(400).json({ message: 'Un réapprovisionnement de stock concerne un seul produit.' });
    if (date_ramassage && (!/^\d{4}-\d{2}-\d{2}$/.test(date_ramassage) || Number.isNaN(Date.parse(`${date_ramassage}T00:00:00`)))) {
      return res.status(400).json({ message: 'Veuillez saisir une quantité et une date de ramassage valides.' });
    }

    const photoPaths = parsedArticles.map((article) => article.photo_path).filter(Boolean);
    const photo_path = photoPaths[0] || null;
    let stockCible = null;
    if (stock_id) {
      stockCible = await Stock.findOne({ where: { id: stock_id, partenaire_id: partenaireId } });
      if (!stockCible) return res.status(404).json({ message: 'Le produit à réapprovisionner est introuvable dans votre inventaire.' });
    }

    const demande = await DemandeRamassage.create({
      partenaire_id: partenaireId,
      stock_id: stockCible?.id || null,
      nom_produit: stockCible?.nom_produit || parsedArticles.map((article) => article.nom_produit).join(', ').slice(0, 200),
      telephone,
      ville,
      quantite: parsedArticles.reduce((sum, article) => sum + article.quantite, 0),
      nature_stock: stockCible?.description || parsedArticles.map((article) => article.nature_stock).filter(Boolean).join(', ').slice(0, 150) || null,
      prix_unitaire: 0,
      date_ramassage: date_ramassage || null,
      heure_ramassage: heure_ramassage || null,
      photo_path,
      photo_paths: photoPaths,
      articles: parsedArticles,
      statut: 'en_attente',
    });

    const io = getIO();
    if (io) {
      io.to('admin').emit('nouvelle_demande_ramassage', demande);
      io.to('dispatch').emit('nouvelle_demande_ramassage', demande);
      const partenaire = await Partenaire.findByPk(partenaireId);
      if (partenaire?.user_id) io.to(`user_${partenaire.user_id}`).emit('statut_ramassage_change', demande);
    }
    await sendNotificationToRole({
      role: 'dispatch',
      type: 'nouvelle_demande_ramassage',
      titre: 'Nouvelle demande de ramassage',
      message: `${parsedArticles.map((article) => `${article.nom_produit} (${article.quantite})`).join(', ')} à ramasser à ${ville}.`,
    });

    return res.status(201).json({ message: 'Demande de ramassage enregistrée avec succès.', demande });
  } catch (err) {
    console.error('Erreur createDemandeRamassage:', err);
    return res.status(500).json({ message: 'Erreur lors de la création de la demande de ramassage.' });
  }
}

// Récupérer les demandes de ramassage du partenaire
async function getDemandesRamassage(req, res) {
  try {
    const partenaireId = await resolvePartenaireId(req);
    if (!partenaireId) return res.status(404).json({ message: 'Profil partenaire introuvable.' });
    const demandes = await DemandeRamassage.findAll({
      where: { partenaire_id: partenaireId },
      include: [{ model: Livreur, as: 'livreur', include: [{ model: User, as: 'user', attributes: ['id', 'nom'] }] }],
      order: [['created_at', 'DESC']],
    });
    return res.json(demandes);
  } catch (err) {
    return res.status(500).json({ message: 'Erreur lors du chargement des demandes de ramassage.' });
  }
}

async function supprimerRamassageTermine(req, res) {
  try {
    const partenaireId = await resolvePartenaireId(req);
    if (!partenaireId) return res.status(404).json({ message: 'Profil partenaire introuvable.' });
    const demande = await DemandeRamassage.findOne({
      where: { id: req.params.id, partenaire_id: partenaireId },
      include: [{ model: Livreur, as: 'livreur', include: [{ model: User, as: 'user', attributes: ['id', 'nom'] }] }],
    });
    if (!demande) return res.status(404).json({ message: 'Demande de ramassage introuvable.' });
    if (demande.statut !== 'ramasse' || demande.stock_cree) {
      return res.status(409).json({ message: 'La suppression est possible après le ramassage et avant la réception par le magasin.' });
    }
    const payload = { demande_id: demande.id, partenaire_id: partenaireId, livreur_id: demande.livreur_id, supprime: true };
    const driverUserId = demande.livreur?.user_id;
    await demande.destroy();
    const io = getIO();
    if (io) {
      io.to('dispatch').emit('statut_ramassage_change', payload);
      io.to('admin').emit('statut_ramassage_change', payload);
      io.to('magasinier').emit('statut_ramassage_change', payload);
      if (driverUserId) io.to(`user_${driverUserId}`).emit('statut_ramassage_change', payload);
    }
    return res.json({ message: 'Demande de ramassage supprimée avant sa réception en magasin.' });
  } catch (err) {
    console.error('Erreur supprimerRamassageTermine:', err);
    return res.status(500).json({ message: 'Erreur lors de la suppression du ramassage.' });
  }
}

// Création d'un stock direct
async function createStock(req, res) {
  try {
    const partenaireId = await resolvePartenaireId(req);
    if (!partenaireId) return res.status(404).json({ message: 'Profil partenaire introuvable.' });
    const { nom_produit, description, quantite_initiale, prix_unitaire } = req.body;

    const photo_path = req.file ? `/uploads/${req.file.filename}` : null;
    const qte = parseInt(quantite_initiale || 0, 10);
    const pu = parseFloat(prix_unitaire || 0);

    const stock = await Stock.create({
      partenaire_id: partenaireId,
      nom_produit,
      description,
      quantite_initiale: qte,
      quantite_disponible: qte,
      quantite_livree: 0,
      prix_unitaire: pu,
      valeur_totale: qte * pu,
      verrouille: false,
      photo_path,
    });

    await MouvementStock.create({
      stock_id: stock.id,
      partenaire_id: partenaireId,
      type: 'entree',
      quantite: qte,
      quantite_avant: 0,
      quantite_apres: qte,
      motif: 'Création du stock partenaire',
      cree_par: req.user.id,
    });

    return res.status(201).json({ message: 'Produit ajouté au stock.', stock });
  } catch (err) {
    return res.status(500).json({ message: 'Erreur lors de la création du produit.', error: err.message });
  }
}

async function validerStock(req, res) {
  try {
    const { id } = req.params;
    const partenaireId = await resolvePartenaireId(req);
    if (!partenaireId) return res.status(404).json({ message: 'Profil partenaire introuvable.' });

    const stock = await Stock.findOne({ where: { id, partenaire_id: partenaireId } });
    if (!stock) return res.status(404).json({ message: 'Produit introuvable.' });
    if (stock.verrouille) return res.status(400).json({ message: 'Le stock est déjà verrouillé.' });

    await stock.update({ verrouille: true });
    return res.json({ message: 'Stock verrouillé définitivement.', stock });
  } catch (err) {
    return res.status(500).json({ message: 'Erreur lors du verrouillage du stock.' });
  }
}

async function getMouvementsStock(req, res) {
  try {
    const { id } = req.params;
    const partenaireId = await resolvePartenaireId(req);
    if (!partenaireId) return res.status(404).json({ message: 'Profil partenaire introuvable.' });
    const stock = await Stock.findOne({ where: { id, partenaire_id: partenaireId } });
    if (!stock) return res.status(404).json({ message: 'Produit introuvable.' });

    const mouvements = await MouvementStock.findAll({
      where: { stock_id: stock.id },
      include: [{ model: Livraison, as: 'livraison', attributes: ['id', 'reference', 'statut'] }],
      order: [['created_at', 'DESC']],
    });
    return res.json(mouvements);
  } catch (err) {
    return res.status(500).json({ message: 'Erreur lors du chargement des mouvements de stock.' });
  }
}

// Liste des livraisons pour le suivi en direct et Mes Commandes
async function getLivraisons(req, res) {
  try {
    const partenaireId = await resolvePartenaireId(req);
    if (!partenaireId) return res.status(404).json({ message: 'Profil partenaire introuvable.' });
    const { statut } = req.query || {};

    const where = { partenaire_id: partenaireId };
    if (statut) where.statut = statut;

    const livraisons = await Livraison.findAll({
      where,
      include: [
        { model: Stock, as: 'stock' },
        {
          model: Livreur,
          as: 'livreur',
          attributes: ['id', 'telephone', 'moto_matricule', 'type_vehicule', 'zone_affectee'],
          include: [{ model: User, as: 'user', attributes: ['id', 'nom', 'email'] }],
        },
        { model: Facture, as: 'facture' },
      ],
      order: [['created_at', 'DESC']],
    });

    const articlePhotos = await getCurrentArticlePhotos(livraisons, Stock);

    const formatted = livraisons.map((l) => {
      const data = l.toJSON();
      data.articles = articlePhotos.get(l.id) || [];
      data.numero_suivi = data.numero_suivi || data.reference;
      data.montant_cod = Number(data.montant || 0);
      data.tarif_livraison = Number(data.frais_livraison || 0);
      data.photo_produit = data.stock?.photo_path || data.photo_colis || null;
      return data;
    });

    return res.json(formatted);
  } catch (err) {
    console.error('Erreur getLivraisons:', err);
    return res.status(500).json({ message: 'Erreur lors de la récupération des livraisons.' });
  }
}

// Créer une commande client (Formulaire Créer une commande)
async function createLivraison(req, res) {
  try {
    const partenaireId = await resolvePartenaireId(req);
    if (!partenaireId) return res.status(404).json({ message: 'Profil partenaire introuvable.' });
    const { nom_destinataire, telephone_destinataire, adresse_livraison, ville_destination, produit_nom, produit_couleur, quantite, montant, stock_id, mode_livraison, heure_souhaitee, date_souhaitee } = req.body;
    const directPickup = mode_livraison === 'ramassage_direct';
    let articles = [];
    if (req.body.articles) {
      try { articles = JSON.parse(req.body.articles); } catch (_) { return res.status(400).json({ message: 'La liste des articles est invalide.' }); }
    }
    if (!Array.isArray(articles) || !articles.length) articles = [{ stock_id, produit_nom, produit_couleur, quantite, montant }];
    if (!telephone_destinataire || (!stock_id && !directPickup && !articles.some((item) => item.stock_id))) return res.status(400).json({ message: 'Le téléphone du client et au moins un article sont obligatoires.' });

    const cleanPhone = String(telephone_destinataire || '').replace(/\D/g, '');
    if (cleanPhone.length !== 9) {
      return res.status(400).json({ message: 'Le numéro de téléphone du client doit comporter exactement 9 chiffres sans lettres.' });
    }

    const parsedArticles = articles.map((item) => ({
      stock_id: String(item.stock_id || '').trim(),
      produit_nom: String(item.produit_nom || '').trim(),
      produit_couleur: String(item.produit_couleur || '').trim(),
      quantite: parseInt(item.quantite || 1, 10),
      montant: Number(item.montant ?? montant ?? 0),
    }));
    if (parsedArticles.some((item) => (!item.stock_id && !directPickup) || (!item.stock_id && !item.produit_nom) || !Number.isInteger(item.quantite) || item.quantite <= 0 || !Number.isFinite(item.montant) || item.montant < 0)) {
      return res.status(400).json({ message: 'Chaque article doit avoir un produit, une quantité et un montant valides.' });
    }
    const fraisLivraisonInitial = await getTarifQuartierPartenaire(partenaireId, adresse_livraison);
    let delivery;
    await sequelize.transaction(async (t) => {
      const partenaire = await Partenaire.findByPk(partenaireId, { transaction: t });
      const initialCount = await Livraison.count({ transaction: t });
      const deliveryArticles = [];
      for (const item of parsedArticles) {
        let stockItem = null;
        if (item.stock_id) {
          stockItem = await Stock.findOne({ where: { id: item.stock_id, partenaire_id: partenaireId }, transaction: t, lock: t.LOCK.UPDATE });
          if (!stockItem) throw Object.assign(new Error('Un des produits sélectionnés est introuvable dans votre stock.'), { status: 404 });
          if (Number(stockItem.quantite_disponible) < item.quantite) throw Object.assign(new Error(`Stock insuffisant pour ${stockItem.nom_produit}.`), { status: 409 });
          // Le stock réel ne bouge qu'après confirmation de la livraison.
        }
        const itemName = stockItem?.nom_produit || item.produit_nom || 'Colis à ramasser';
        deliveryArticles.push({
          stock_id: stockItem?.id || null,
          produit_nom: itemName,
          produit_couleur: item.produit_couleur || null,
          quantite: item.quantite,
          montant: item.montant,
          photo_path: stockItem?.photo_path || null,
        });
      }
      const reference = await nextAvailableReference('LIV', initialCount + 1, t);
      const primaryArticle = deliveryArticles[0];
      const itemNames = deliveryArticles.map((item) => item.produit_nom);
      const totalQuantity = deliveryArticles.reduce((sum, item) => sum + item.quantite, 0);
      const totalAmount = deliveryArticles.reduce((sum, item) => sum + item.montant, 0);
      delivery = await Livraison.create({
        reference, numero_suivi: reference, source: 'partenaire', type_livraison: directPickup ? 'ramassage' : 'express', partenaire_id: partenaireId, stock_id: primaryArticle?.stock_id || null,
        produit_nom: itemNames.join(', ').slice(0, 200), produit_couleur: primaryArticle?.produit_couleur || null, articles: deliveryArticles,
        nom_expediteur: partenaire?.dataValues?.raison_sociale || partenaire?._previousDataValues?.raison_sociale || 'Partenaire', telephone_expediteur: partenaire?.telephone || null, photo_colis: req.file ? '/uploads/' + req.file.filename : primaryArticle?.photo_path || null,
        adresse_collecte: partenaire?.dataValues?.adresse || '',
        ville_collecte: partenaire?.dataValues?.ville || 'Douala',
        description_colis: deliveryArticles.map((item) => `${item.produit_nom} (x${item.quantite})${item.produit_couleur ? ` - ${item.produit_couleur}` : ''}`).join(', '), nom_destinataire, telephone_destinataire: cleanPhone,
        ville_destination: ville_destination || 'Douala', adresse_livraison, heure_souhaitee: heure_souhaitee || null, date_souhaitee: date_souhaitee || null, quantite: totalQuantity, montant: totalAmount, frais_livraison: fraisLivraisonInitial,
        client_joignable: null, avis_dispatch: 'en_attente', statut: 'en_attente',
      }, { transaction: t });
      await StatutHistorique.create({ livraison_id: delivery.id, statut_avant: null, statut_apres: 'en_attente', cree_par: req.user.id, commentaire: 'Commande créée par le partenaire à partir de son stock.' }, { transaction: t });
    });
    const io = getIO();
    if (io && delivery) { const payload = { livraison_id: delivery.id, reference: delivery.reference, livraison: delivery }; io.to('admin').emit('nouvelle_livraison_disponible', payload); io.to('dispatch').emit('nouvelle_livraison_disponible', payload); io.to('user_' + req.user.id).emit('livraison_creee', payload); }
    await sendNotificationToRole({
      role: 'dispatch',
      type: 'nouvelle_livraison_disponible',
      titre: 'Nouvelle commande à traiter',
      message: `La commande ${delivery.reference} (${parsedArticles.length} article(s)) vient d’être créée et attend une affectation.`,
      livraison_id: delivery.id,
    });
    return res.status(201).json({ message: `Commande créée avec ${parsedArticles.length} article(s) et envoyée au dispatch.`, livraison: delivery, livraisons: [delivery] });
  } catch (err) {
    console.error('Erreur createLivraison:', err);
    return res.status(err.status || 500).json({ message: err.status ? err.message : 'Erreur lors de la création de la commande.' });
  }
}

async function createExpedition(req, res) {
  try {
    const partenaireId = await resolvePartenaireId(req);
    if (!partenaireId) return res.status(404).json({ message: 'Profil partenaire introuvable.' });
    const {
      nom_expediteur,
      telephone_expediteur,
      nom_destinataire,
      telephone_destinataire,
      ville,
      type_colis,
      valeur,
      stock_id,
      date_souhaitee,
      heure_souhaitee,
    } = req.body;

    let articles = [];
    if (req.body.articles) {
      try { articles = JSON.parse(req.body.articles); } catch (_) {}
    }

    const cleanDestPhone = String(telephone_destinataire || '').replace(/\D/g, '');
    if (cleanDestPhone.length !== 9) {
      return res.status(400).json({ message: 'Le numéro de téléphone du destinataire doit comporter exactement 9 chiffres sans lettres.' });
    }
    const cleanExpPhone = telephone_expediteur ? String(telephone_expediteur).replace(/\D/g, '') : '';
    if (!cleanExpPhone) {
      return res.status(400).json({ message: 'Le téléphone de l’expéditeur est obligatoire.' });
    }
    if (cleanExpPhone && cleanExpPhone.length !== 9) {
      return res.status(400).json({ message: 'Le numéro de téléphone de l\'expéditeur doit comporter exactement 9 chiffres sans lettres.' });
    }

    let primaryStockItem = null;
    let computedTypeColis = type_colis || '';
    let computedValeur = parseFloat(valeur || 0);
    let computedQuantite = 1;
    let parsedArticles = [];

    if (Array.isArray(articles) && articles.length > 0) {
      parsedArticles = await Promise.all(articles.map(async (item) => {
        const stockId = String(item.stock_id || '').trim();
        const stock = stockId ? await Stock.findOne({ where: { id: stockId, partenaire_id: partenaireId } }) : null;
        return {
          stock_id: stockId || null,
          produit_nom: String(stock?.nom_produit || item.produit_nom || '').trim(),
          type_colis: String(item.type_colis || item.produit_couleur || '').trim(),
          quantite: parseInt(item.quantite || 1, 10),
          valeur: Number(item.valeur ?? item.montant ?? 0),
          photo_path: stock?.photo_path || null,
        };
      }));

      computedValeur = parsedArticles.reduce((sum, a) => sum + (Number.isFinite(a.valeur) ? a.valeur : 0), 0);
      computedQuantite = parsedArticles.reduce((sum, a) => sum + (Number.isInteger(a.quantite) ? a.quantite : 1), 0);
      computedTypeColis = parsedArticles
        .map((a) => `${a.produit_nom || 'Article'} (x${a.quantite})`)
        .join(', ');

      // Vérifier les articles sélectionnés. La quantité réelle ne diminue
      // qu'à la confirmation de livraison.
      for (const item of parsedArticles) {
        if (item.stock_id) {
          const s = await Stock.findOne({ where: { id: item.stock_id, partenaire_id: partenaireId } });
          if (s) {
            if (!primaryStockItem) primaryStockItem = s;
            if (Number(s.quantite_disponible) < item.quantite) throw Object.assign(new Error(`Stock insuffisant pour ${s.nom_produit}.`), { status: 409 });
          }
        }
      }
    } else if (stock_id) {
      primaryStockItem = await Stock.findOne({ where: { id: stock_id, partenaire_id: partenaireId } });
      if (primaryStockItem && !computedTypeColis) {
        computedTypeColis = primaryStockItem.nom_produit;
      }
    }

    if (!nom_destinataire || !telephone_destinataire || !ville || (!computedTypeColis && !primaryStockItem)) {
      return res.status(400).json({ message: 'Veuillez renseigner tous les champs obligatoires de l’expédition.' });
    }

    const photo_colis = req.file ? `/uploads/${req.file.filename}` : (primaryStockItem?.photo_path || null);
    const totalExpCount = await Livraison.count();
    const reference = await nextAvailableReference('EXP', totalExpCount + 1);
    const expedition = await Livraison.create({
      reference,
      numero_suivi: reference,
      source: 'partenaire',
      type_livraison: 'expedition',
      partenaire_id: partenaireId,
      stock_id: primaryStockItem?.id || null,
      nom_expediteur: nom_expediteur || req.user.nom,
      telephone_expediteur: telephone_expediteur || req.user.partenaire?.telephone || '',
      nom_destinataire,
      telephone_destinataire: cleanDestPhone,
      ville_destination: ville,
      date_souhaitee: date_souhaitee || null,
      heure_souhaitee: heure_souhaitee || null,
      adresse_livraison: ville,
      produit_nom: computedTypeColis || 'Colis fret',
      articles: parsedArticles,
      description_colis: `Expédition: ${computedTypeColis}`,
      quantite: computedQuantite,
      photo_colis,
      type_colis: computedTypeColis,
      valeur_colis: computedValeur,
      montant: computedValeur,
      frais_livraison: 0,
      client_joignable: null,
      avis_dispatch: 'en_attente',
      statut: 'en_attente',
    });

    await StatutHistorique.create({
      livraison_id: expedition.id,
      statut_avant: null,
      statut_apres: 'en_attente',
      cree_par: req.user.id,
      commentaire: 'Expédition fret créée par le partenaire.',
    });

    const io = getIO();
    if (io) {
      const payload = { livraison_id: expedition.id, reference: expedition.reference, livraison: expedition };
      io.to('admin').emit('nouvelle_livraison_disponible', payload);
      io.to('dispatch').emit('nouvelle_livraison_disponible', payload);
      io.to(`user_${req.user.id}`).emit('livraison_creee', payload);
    }
    await sendNotificationToRole({
      role: 'dispatch',
      type: 'nouvelle_livraison_disponible',
      titre: 'Nouvelle expédition à traiter',
      message: `L’expédition ${expedition.reference} vient d’être créée et attend une affectation.`,
      livraison_id: expedition.id,
    });

    return res.status(201).json({ message: 'Expédition enregistrée avec succès.', expedition });
  } catch (err) {
    console.error('Erreur createExpedition:', err);
    return res.status(500).json({ message: 'Erreur lors de la création de l’expédition.' });
  }
}

// Modifier une commande (même en cours, jusqu'à ce qu'elle soit livrée)
async function modifierLivraison(req, res) {
  try {
    const { id } = req.params;
    const partenaireId = await resolvePartenaireId(req);
    if (!partenaireId) return res.status(404).json({ message: 'Profil partenaire introuvable.' });

    const livraison = await Livraison.findOne({
      where: { id, partenaire_id: partenaireId },
      include: [
        {
          model: Livreur,
          as: 'livreur',
          include: [{ model: User, as: 'user', attributes: ['id', 'nom', 'email'] }],
        },
      ],
    });

    if (!livraison) return res.status(404).json({ message: 'Commande introuvable.' });

    if (livraison.statut === 'livre') {
      return res.status(400).json({ message: 'Impossible de modifier une commande déjà livrée.' });
    }
    if (livraison.statut === 'annulee') {
      return res.status(400).json({ message: 'Impossible de modifier une commande annulée.' });
    }

    const {
      montant,
      nom_destinataire,
      telephone_destinataire,
      adresse_livraison,
      ville_destination,
      heure_souhaitee,
      produit_couleur,
      description_colis,
      articles: articlesRequest,
      quantite: quantiteRequest,
    } = req.body;

    const updates = {};
    const ancienMontant = livraison.montant;
    const ancienneQuantite = Number(livraison.quantite || 0);
    let montantChange = false;
    let quantiteChange = false;
    let nouvelleQuantite = ancienneQuantite;
    let editedArticles = null;

    if (montant !== undefined && montant !== null && montant !== '') {
      const mnt = Number(montant);
      if (isNaN(mnt) || mnt < 0) return res.status(400).json({ message: 'Montant attendu invalide.' });
      if (mnt !== Number(livraison.montant)) {
        updates.montant = mnt;
        montantChange = true;
      }
    }

    let originalArticles = livraison.articles;
    if (typeof originalArticles === 'string') { try { originalArticles = JSON.parse(originalArticles); } catch (_) { originalArticles = []; } }
    if (!Array.isArray(originalArticles)) originalArticles = [];
    if (articlesRequest !== undefined || quantiteRequest !== undefined) {
      if (Array.isArray(articlesRequest)) {
        if (originalArticles.length === 0 && articlesRequest.length === 1) {
          originalArticles = [{ stock_id: livraison.stock_id || null, produit_nom: livraison.produit_nom || 'Produit', produit_couleur: livraison.produit_couleur || null, quantite: ancienneQuantite || 1 }];
        }
        if (articlesRequest.length !== originalArticles.length) {
          return res.status(400).json({ message: 'La liste des produits de la commande ne peut pas être modifiée ici.' });
        }
        editedArticles = originalArticles.map((article, index) => {
          const quantity = Number(articlesRequest[index]?.quantite);
          if (!Number.isInteger(quantity) || quantity < 1) throw Object.assign(new Error('Chaque quantité doit être un nombre entier supérieur ou égal à 1.'), { status: 400 });
          return { ...article, quantite: quantity };
        });
      } else {
        const quantity = Number(quantiteRequest);
        if (!Number.isInteger(quantity) || quantity < 1 || originalArticles.length > 1) {
          return res.status(400).json({ message: 'Saisissez une quantité entière valide pour chaque produit.' });
        }
        editedArticles = originalArticles.length
          ? [{ ...originalArticles[0], quantite: quantity }]
          : [{ stock_id: livraison.stock_id || null, produit_nom: livraison.produit_nom || 'Produit', produit_couleur: livraison.produit_couleur || null, quantite: quantity }];
      }
      nouvelleQuantite = editedArticles.reduce((sum, article) => sum + Number(article.quantite || 0), 0);
      quantiteChange = nouvelleQuantite !== ancienneQuantite || JSON.stringify(editedArticles) !== JSON.stringify(originalArticles);
      if (quantiteChange) {
        updates.quantite = nouvelleQuantite;
        updates.articles = editedArticles;
      }
    }

    if (nom_destinataire) updates.nom_destinataire = String(nom_destinataire).trim();
    if (telephone_destinataire) updates.telephone_destinataire = String(telephone_destinataire).trim();
    if (adresse_livraison) updates.adresse_livraison = String(adresse_livraison).trim();
    if (ville_destination) updates.ville_destination = String(ville_destination).trim();
    if (heure_souhaitee !== undefined) updates.heure_souhaitee = heure_souhaitee;
    if (produit_couleur !== undefined) updates.produit_couleur = produit_couleur;
    if (description_colis !== undefined) updates.description_colis = description_colis;
    else if (quantiteChange) updates.description_colis = editedArticles.map((article) => `${article.produit_nom || article.nom_produit || 'Produit'} (x${article.quantite})${article.produit_couleur ? ` - ${article.produit_couleur}` : ''}`).join(', ');

    const transaction = await sequelize.transaction();
    try {
      if (quantiteChange) {
        const quantityByStock = (items) => items.reduce((map, article) => {
          const stockId = Number(article.stock_id);
          if (stockId) map.set(stockId, (map.get(stockId) || 0) + Number(article.quantite || 0));
          return map;
        }, new Map());
        const oldByStock = quantityByStock(originalArticles);
        const newByStock = quantityByStock(editedArticles);
        const stockIds = new Set([...oldByStock.keys(), ...newByStock.keys()]);
        for (const stockId of stockIds) {
          const delta = (newByStock.get(stockId) || 0) - (oldByStock.get(stockId) || 0);
          if (!delta) continue;
          if (livraison.livreur_id) {
            if (delta > 0) {
              const allocation = await StockLivreur.findOne({ where: { stock_id: stockId, livreur_id: livraison.livreur_id }, transaction, lock: transaction.LOCK.UPDATE });
              if (!allocation || Number(allocation.quantite || 0) < (newByStock.get(stockId) || 0)) {
                throw Object.assign(new Error('Le livreur ne dispose pas du stock nécessaire pour augmenter cette quantité.'), { status: 409 });
              }
            }
          } else {
            const stock = await Stock.findOne({ where: { id: stockId, partenaire_id: partenaireId }, transaction, lock: transaction.LOCK.UPDATE });
            if (!stock) throw Object.assign(new Error('Un produit de cette commande est introuvable dans votre stock.'), { status: 404 });
            if (delta > 0 && Number(stock.quantite_disponible || 0) < (newByStock.get(stockId) || 0)) {
              throw Object.assign(new Error(`Stock insuffisant pour augmenter la quantité de ${stock.nom_produit}.`), { status: 409 });
            }
          }
        }
      }
      await livraison.update(updates, { transaction });

      if (montantChange) {
        const facture = await Facture.findOne({ where: { livraison_id: livraison.id }, transaction, lock: transaction.LOCK.UPDATE });
        if (facture) await facture.update({ montant_total: Number(updates.montant) + Number(livraison.frais_livraison || 0) }, { transaction });
      }

      const changes = [];
      if (montantChange) changes.push(`prix ${ancienMontant} → ${updates.montant} FCFA`);
      if (quantiteChange) changes.push(`quantité totale ${ancienneQuantite} → ${nouvelleQuantite}`);
      await StatutHistorique.create({
        livraison_id: livraison.id,
        statut_avant: livraison.statut,
        statut_apres: livraison.statut,
        cree_par: req.user.id,
        commentaire: changes.length ? `Commande modifiée par le partenaire : ${changes.join(' ; ')}.` : 'Informations de livraison modifiées par le partenaire',
      }, { transaction });
      await transaction.commit();
    } catch (error) {
      if (!transaction.finished) await transaction.rollback();
      throw error;
    }

    const io = getIO();
    if (io) {
      const updatedData = livraison.toJSON();
      updatedData.numero_suivi = updatedData.numero_suivi || updatedData.reference;
      updatedData.montant_recuperer = Number(updatedData.montant || 0);

      if (livraison.livreur?.user_id) {
        io.to(`user_${livraison.livreur.user_id}`).emit('commande_modifiee', updatedData);
        io.to(`user_${livraison.livreur.user_id}`).emit('livraisons_mises_a_jour');
      }
      io.to('admin').emit('livraison_mise_a_jour', updatedData);
      io.to('dispatch').emit('livraison_mise_a_jour', updatedData);
      io.to(`user_${req.user.id}`).emit('livraison_mise_a_jour', updatedData);
    }

    if (livraison.livreur?.user_id && (montantChange || quantiteChange)) {
      await sendNotification({
        destinataire_id: livraison.livreur.user_id,
        type: 'livraison',
        titre: 'Commande mise à jour par le partenaire',
        message: `La commande #${livraison.reference} a été mise à jour.${montantChange ? ` Nouveau montant à recouvrer : ${Number(updates.montant).toLocaleString('fr-FR')} FCFA.` : ''}${quantiteChange ? ` Nouvelle quantité : ${nouvelleQuantite} unité(s).` : ''}`,
        livraison_id: livraison.id,
      });
    }

    return res.json({
      message: 'Commande modifiée avec succès.',
      livraison,
    });
  } catch (err) {
    console.error('Erreur modifierLivraison:', err);
    return res.status(err.status || 500).json({ message: err.status ? err.message : 'Erreur lors de la modification de la commande.' });
  }
}

// Annuler une livraison
async function annulerLivraison(req, res) {
  const transaction = await sequelize.transaction();
  try {
    const { id } = req.params;
    const partenaireId = await resolvePartenaireId(req);
    if (!partenaireId) { await transaction.rollback(); return res.status(404).json({ message: 'Profil partenaire introuvable.' }); }

    const delivery = await Livraison.findOne({ where: { id, partenaire_id: partenaireId }, transaction, lock: transaction.LOCK.UPDATE });
    if (!delivery) { await transaction.rollback(); return res.status(404).json({ message: 'Livraison introuvable.' }); }
    if (delivery.statut !== 'en_attente' || delivery.livreur_id) {
      await transaction.rollback();
      return res.status(400).json({ message: 'Annulation impossible : la commande a déjà été attribuée ou prise en charge.' });
    }

    await delivery.update({ statut: 'annulee' }, { transaction });
    await transaction.commit();

    const io = getIO();
    const payload = { livraison_id: delivery.id, nouveau_statut: 'annulee', partenaire_id: partenaireId };
    if (io) {
      io.to('admin').emit('statut_livraison_change', payload);
      io.to('dispatch').emit('statut_livraison_change', payload);
      io.to(`user_${req.user.id}`).emit('statut_livraison_change', payload);
      io.to(`user_${req.user.id}`).emit('stock_mis_a_jour');
    }
    void sendNotificationToRole({ role: 'dispatch', type: 'commande_annulee_partenaire', titre: 'Commande annulée par un partenaire', message: `Le partenaire a annulé la commande ${delivery.numero_suivi || delivery.reference}.`, livraison_id: delivery.id });
    return res.json({ message: 'Commande annulée et stock remis à disposition.', livraison: delivery });
  } catch (err) {
    if (!transaction.finished) await transaction.rollback();
    console.error('Erreur annulerLivraison:', err);
    return res.status(500).json({ message: 'Erreur lors de l’annulation.' });
  }
}

// Suppression définitive depuis la corbeille, réservée aux commandes annulées du partenaire.
async function supprimerLivraisonAnnulee(req, res) {
  try {
    const partenaireId = await resolvePartenaireId(req);
    if (!partenaireId) return res.status(404).json({ message: 'Profil partenaire introuvable.' });

    const livraison = await Livraison.findOne({
      where: { id: req.params.id, partenaire_id: partenaireId },
    });
    if (!livraison) return res.status(404).json({ message: 'Commande introuvable.' });
    if (livraison.statut !== 'annulee') {
      return res.status(400).json({ message: 'Seules les commandes annulées peuvent être supprimées.' });
    }

    await livraison.destroy();
    const io = getIO();
    if (io) {
      const payload = { livraison_id: livraison.id, partenaire_id: partenaireId };
      io.to('admin').emit('livraison_supprimee', payload);
      io.to('dispatch').emit('livraison_supprimee', payload);
    }
    return res.json({ message: 'Commande annulée supprimée de la corbeille.' });
  } catch (err) {
    console.error('Erreur suppression commande annulée:', err);
    return res.status(500).json({ message: 'Erreur lors de la suppression de la commande annulée.' });
  }
}

// Noter / évaluer une livraison
async function commenterLivraison(req, res) {
  try {
    const { id } = req.params;
    const partenaireId = await resolvePartenaireId(req);
    if (!partenaireId) return res.status(404).json({ message: 'Profil partenaire introuvable.' });
    const { note, etat_colis, commentaire, litige } = req.body;

    const delivery = await Livraison.findOne({ where: { id, partenaire_id: partenaireId } });
    if (!delivery || delivery.statut !== 'livre') {
      return res.status(400).json({ message: 'Commentaire réservé aux livraisons effectuées.' });
    }

    const commentRecord = await CommentaireLivraison.create({
      livraison_id: delivery.id,
      partenaire_id: partenaireId,
      note: parseInt(note || 5, 10),
      etat_colis: etat_colis || 'bon',
      commentaire,
      litige: litige || etat_colis !== 'bon',
    });

    return res.status(201).json({ message: 'Évaluation enregistrée.', commentaire: commentRecord });
  } catch (err) {
    return res.status(500).json({ message: 'Erreur enregistrement évaluation.' });
  }
}

// Notifications
async function getNotifications(req, res) {
  try {
    const notifications = await Notification.findAll({
      where: { destinataire_id: req.user.id },
      order: [['created_at', 'DESC']],
    });
    return res.json(notifications);
  } catch (err) {
    return res.status(500).json({ message: 'Erreur chargement notifications.' });
  }
}

async function marquerNotificationLue(req, res) {
  try {
    const { id } = req.params;
    const notification = await Notification.findOne({ where: { id, destinataire_id: req.user.id } });
    if (!notification) return res.status(404).json({ message: 'Notification non trouvée.' });

    await notification.update({ lu: true, lu_le: new Date() });
    return res.json({ message: 'Notification marquée comme lue.' });
  } catch (err) {
    return res.status(500).json({ message: 'Erreur mise à jour notification.' });
  }
}

async function marquerToutesNotificationsLues(req, res) {
  try {
    await Notification.update({ lu: true, lu_le: new Date() }, { where: { destinataire_id: req.user.id, lu: false } });
    return res.json({ message: 'Toutes les notifications marquées comme lues.' });
  } catch (err) {
    return res.status(500).json({ message: 'Erreur mise à jour.' });
  }
}

async function supprimerNotification(req, res) {
  try {
    const { id } = req.params;
    await Notification.destroy({ where: { id, destinataire_id: req.user.id } });
    return res.json({ message: 'Notification supprimée.' });
  } catch (err) {
    return res.status(500).json({ message: 'Erreur suppression notification.' });
  }
}

async function supprimerToutesNotifications(req, res) {
  try {
    await Notification.destroy({ where: { destinataire_id: req.user.id } });
    return res.json({ message: 'Toutes les notifications ont été supprimées.' });
  } catch (err) {
    return res.status(500).json({ message: 'Erreur suppression.' });
  }
}

async function validerAlerte(req, res) {
  try {
    const { id } = req.params;
    const notif = await Notification.findOne({ where: { id, destinataire_id: req.user.id } });
    if (!notif) return res.status(404).json({ message: 'Alerte introuvable.' });
    await notif.update({ lu: true, lu_le: new Date(), urgent: false });
    return res.json({ message: 'Alerte validée.' });
  } catch (err) {
    return res.status(500).json({ message: 'Erreur validation alerte.' });
  }
}

// Messagerie temps réel Partenaire ↔ Dispatch
async function getMessages(req, res) {
  try {
    const partenaireId = await resolvePartenaireId(req);
    if (!partenaireId) return res.status(404).json({ message: 'Profil partenaire introuvable.' });
    if (String(req.query.marquer_lu) === '1') {
      const incomingMessages = await Message.findAll({
        where: { partenaire_id: partenaireId, expediteur_id: { [Op.ne]: req.user.id }, lu: false },
        include: [{ model: User, as: 'expediteur', attributes: ['id', 'role'] }],
        attributes: ['id'],
      });
      const dispatchMessageIds = incomingMessages
        .filter((message) => ['dispatch', 'admin'].includes(message.expediteur?.role))
        .map((message) => message.id);
      if (dispatchMessageIds.length) {
        await Message.update({ lu: true }, { where: { id: { [Op.in]: dispatchMessageIds }, partenaire_id: partenaireId } });
      }
    }
    const messages = await Message.findAll({
      where: {
        [Op.or]: [
          { partenaire_id: partenaireId },
          { expediteur_id: req.user.id },
          { destinataire_id: req.user.id },
        ],
      },
      include: [{ model: User, as: 'expediteur', attributes: ['id', 'nom', 'role'] }],
      order: [['created_at', 'ASC']],
    });
    return res.json(messages);
  } catch (err) {
    console.error('Erreur getMessages:', err);
    return res.status(500).json({ message: 'Erreur chargement messagerie.' });
  }
}

async function envoyerMessage(req, res) {
  try {
    const partenaireId = await resolvePartenaireId(req);
    if (!partenaireId) return res.status(404).json({ message: 'Profil partenaire introuvable.' });
    const { contenu, livraison_id } = req.body;

    if (!contenu || !contenu.trim()) {
      return res.status(400).json({ message: 'Le message ne peut pas être vide.' });
    }

    const message = await Message.create({
      expediteur_id: req.user.id,
      destinataire_id: null, // Envoyé au Hub Dispatch
      partenaire_id: partenaireId,
      livraison_id: livraison_id || null,
      contenu: contenu.trim(),
      lu: false,
    });

    const msgWithSender = await Message.findByPk(message.id, {
      include: [{ model: User, as: 'expediteur', attributes: ['id', 'nom', 'role'] }],
    });

    const io = getIO();
    if (io) {
      io.to('dispatch').emit('nouveau_message', msgWithSender);
      io.to('admin').emit('nouveau_message', msgWithSender);
      io.to(`user_${req.user.id}`).emit('nouveau_message', msgWithSender);
    }

    await sendNotificationToRole({
      role: 'dispatch',
      type: 'message',
      titre: `Nouveau message de ${req.user.nom}`,
      message: contenu.trim().length > 140 ? `${contenu.trim().slice(0, 137)}…` : contenu.trim(),
    });

    return res.status(201).json(msgWithSender);
  } catch (err) {
    console.error('Erreur envoyerMessage:', err);
    return res.status(500).json({ message: 'Erreur lors de l’envoi du message.' });
  }
}

// Web Push Subscription
async function enregistrerPushSubscription(req, res) {
  try {
    const { endpoint, keys } = req.body;
    if (!endpoint) return res.status(400).json({ message: 'Endpoint requis.' });

    await PushSubscription.findOrCreate({
      where: { user_id: req.user.id, endpoint },
      defaults: {
        user_id: req.user.id,
        endpoint,
        p256dh: keys?.p256dh || null,
        auth: keys?.auth || null,
      },
    });

    return res.json({ message: 'Souscription Push enregistrée avec succès.' });
  } catch (err) {
    console.error('Erreur enregistrerPushSubscription:', err);
    return res.status(500).json({ message: 'Erreur enregistrement Web Push.' });
  }
}

// Factures
async function getFactures(req, res) {
  try {
    const partenaireId = await resolvePartenaireId(req);
    if (!partenaireId) return res.status(404).json({ message: 'Profil partenaire introuvable.' });
    const factures = await Facture.findAll({
      where: { partenaire_id: partenaireId },
      include: [{ model: Livraison, as: 'livraison' }],
      order: [['created_at', 'DESC']],
    });
    return res.json(factures);
  } catch (err) {
    return res.status(500).json({ message: 'Erreur factures.' });
  }
}

async function downloadFacturePDF(req, res) {
  try {
    const { id } = req.params;
    const partenaireId = await resolvePartenaireId(req);
    if (!partenaireId) return res.status(404).json({ message: 'Profil partenaire introuvable.' });

    const facture = await Facture.findOne({
      where: { id, partenaire_id: partenaireId },
      include: [{ model: Livraison, as: 'livraison' }],
    });

    if (!facture) return res.status(404).json({ message: 'Facture non trouvée.' });
    return generateInvoicePDF(facture, facture.livraison, req.user.partenaire, res);
  } catch (err) {
    return res.status(500).json({ message: 'Erreur génération PDF facture.' });
  }
}

async function updateProfil(req, res) {
  try {
    const partenaireId = await resolvePartenaireId(req);
    if (!partenaireId) return res.status(404).json({ message: 'Profil partenaire introuvable.' });

    const partenaire = await Partenaire.findByPk(partenaireId);
    if (!partenaire) return res.status(404).json({ message: 'Partenaire non trouvé.' });

    const { raison_sociale, telephone, adresse, ville, type_activite, description_activite, nom } = req.body;

    if (raison_sociale) partenaire.raison_sociale = raison_sociale.trim();
    if (telephone) partenaire.telephone = telephone.trim();
    if (adresse) partenaire.adresse = adresse.trim();
    if (ville) partenaire.ville = ville.trim();
    if (type_activite) partenaire.type_activite = type_activite.trim();
    if (description_activite) partenaire.description_activite = description_activite.trim();
    await partenaire.save();

    if (nom && req.user?.id) {
      await User.update({ nom: nom.trim() }, { where: { id: req.user.id } });
    }

    return res.json({ message: 'Profil mis à jour avec succès.', partenaire });
  } catch (err) {
    console.error('Erreur updateProfil:', err);
    return res.status(500).json({ message: 'Erreur lors de la mise à jour du profil.' });
  }
}

async function updatePassword(req, res) {
  try {
    const { ancien_mot_de_passe, nouveau_mot_de_passe } = req.body;
    if (!ancien_mot_de_passe || !nouveau_mot_de_passe) {
      return res.status(400).json({ message: 'Veuillez fournir l’ancien et le nouveau mot de passe.' });
    }

    const user = await User.findByPk(req.user.id);
    if (!user) return res.status(404).json({ message: 'Utilisateur introuvable.' });

    const isValid = await user.comparePassword(ancien_mot_de_passe);
    if (!isValid) {
      return res.status(400).json({ message: 'L’ancien mot de passe est incorrect.' });
    }

    user.mot_de_passe = nouveau_mot_de_passe.trim();
    await user.save();

    return res.json({ message: 'Mot de passe modifié avec succès.' });
  } catch (err) {
    console.error('Erreur updatePassword:', err);
    return res.status(500).json({ message: 'Erreur lors du changement de mot de passe.' });
  }
}

// Relevé de compte structuré du partenaire (courses, ramassages, transactions, mouvements stock)
async function getReleveCompte(req, res) {
  try {
    const partenaireId = await resolvePartenaireId(req);
    if (!partenaireId) return res.status(404).json({ message: 'Profil partenaire introuvable.' });

    const { dateDebut, dateFin } = req.query;
    const dateFilter = {};
    if (dateDebut && dateFin) {
      dateFilter.created_at = { [Op.between]: [new Date(`${dateDebut}T00:00:00`), new Date(`${dateFin}T23:59:59.999`)] };
    } else if (dateDebut) {
      dateFilter.created_at = { [Op.gte]: new Date(`${dateDebut}T00:00:00`) };
    } else if (dateFin) {
      dateFilter.created_at = { [Op.lte]: new Date(`${dateFin}T23:59:59.999`) };
    }

    const [courses, ramassages, transactions, mouvementsStock] = await Promise.all([
      // 1. Courses (livraisons) avec produits et heures de livraison
      Livraison.findAll({
        where: { partenaire_id: partenaireId, ...dateFilter },
        include: [
          { model: require('../models/Stock'), as: 'stock', attributes: ['id', 'nom_produit', 'photo_path'] },
          { model: Livreur, as: 'livreur', include: [{ model: User, as: 'user', attributes: ['id', 'nom'] }] },
        ],
        attributes: ['id', 'reference', 'numero_suivi', 'produit_nom', 'nom_destinataire', 'adresse_livraison',
          'zone_livraison', 'statut', 'montant', 'frais_livraison', 'heure_souhaitee', 'heure_fin',
          'created_at', 'date_souhaitee'],
        order: [['created_at', 'DESC']],
      }),
      // 2. Ramassages
      DemandeRamassage.findAll({
        where: { partenaire_id: partenaireId, ...dateFilter },
        include: [
          { model: Livreur, as: 'livreur', include: [{ model: User, as: 'user', attributes: ['id', 'nom'] }] },
        ],
        order: [['created_at', 'DESC']],
      }),
      // 3. Toutes les transactions financières
      OperationFinanciere.findAll({
        where: { partenaire_id: partenaireId, ...dateFilter },
        include: [{ model: Livraison, as: 'livraison', attributes: ['id', 'numero_suivi', 'reference', 'produit_nom'] }],
        order: [['created_at', 'DESC']],
      }),
      // 4. Mouvements de stock
      MouvementStock.findAll({
        where: { partenaire_id: partenaireId, ...dateFilter },
        include: [
          { model: require('../models/Stock'), as: 'stock', attributes: ['id', 'nom_produit'] },
          { model: Livreur, as: 'livreur', include: [{ model: User, as: 'user', attributes: ['id', 'nom'] }] },
        ],
        order: [['created_at', 'DESC']],
      }),
    ]);

    return res.json({ courses, ramassages, transactions, mouvements_stock: mouvementsStock });
  } catch (err) {
    console.error('Erreur getReleveCompte partenaire:', err);
    return res.status(500).json({ message: 'Erreur lors du chargement du relevé de compte.' });
  }
}

// Numéros de téléphone précédemment utilisés pour les retraits
async function getNumerosRetrait(req, res) {
  try {
    const partenaireId = await resolvePartenaireId(req);
    if (!partenaireId) return res.status(404).json({ message: 'Profil partenaire introuvable.' });

    const retraits = await OperationFinanciere.findAll({
      where: { partenaire_id: partenaireId, type: 'reversement_partenaire' },
      attributes: ['motif'],
      order: [['created_at', 'DESC']],
    });

    // Extraire les numéros de téléphone depuis le champ motif (format "Bénéficiaire: X | Tél: Y | ...")
    const numeros = new Set();
    const beneficiaires = [];
    for (const r of retraits) {
      const motif = r.motif || '';
      const telMatch = motif.match(/T[eé]l\s*:\s*([0-9+ ]+)/i);
      const benMatch = motif.match(/B[eé]n[eé]ficiaire\s*:\s*([^|]+)/i);
      if (telMatch) {
        const tel = telMatch[1].trim();
        if (!numeros.has(tel)) {
          numeros.add(tel);
          beneficiaires.push({ telephone: tel, beneficiaire: benMatch ? benMatch[1].trim() : '' });
        }
      }
    }

    return res.json(beneficiaires);
  } catch (err) {
    console.error('Erreur getNumerosRetrait:', err);
    return res.status(500).json({ message: 'Erreur lors de la récupération des numéros.' });
  }
}

module.exports = {
  getLieuxLivraison,
  updateProfil,
  updatePassword,
  getDashboardStats,
  getFinances,
  demanderRetrait,
  getReleveCompte,
  getNumerosRetrait,
  getStocks,
  createStock,
  updateStockPrix,
  validerStock,
  getMouvementsStock,
  createDemandeRamassage,
  getDemandesRamassage,
  supprimerRamassageTermine,
  getLivraisons,
  createLivraison,
  modifierLivraison,
  createExpedition,
  annulerLivraison,
  supprimerLivraisonAnnulee,
  commenterLivraison,
  getNotifications,
  marquerNotificationLue,
  marquerToutesNotificationsLues,
  supprimerNotification,
  supprimerToutesNotifications,
  validerAlerte,
  getMessages,
  envoyerMessage,
  enregistrerPushSubscription,
  getFactures,
  downloadFacturePDF,
};
