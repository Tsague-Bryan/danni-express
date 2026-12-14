const { Op } = require('sequelize');
const {
  sequelize,
  User,
  Partenaire,
  Livreur,
  Stock,
  StockLivreur,
  AttributionStock,
  MouvementStock,
  Livraison,
  DemandeRamassage,
  Notification,
  StatutHistorique,
  TransfertStockLivreur,
} = require('../models');
const { sendNotification } = require('../services/notification.service');
const { getIO } = require('../config/socket');
const { findMatchingStock } = require('../utils/stockImageMatch');

async function getActivePartnerIds() {
  const partners = await Partenaire.findAll({
    attributes: ['id'],
    include: [{
      model: User,
      as: 'user',
      attributes: [],
      where: { statut: 'actif' },
      required: true,
    }],
  });
  return partners.map((partner) => partner.id);
}

// 1. Statistiques KPI du tableau de bord Magasinier
async function getDashboardKpis(req, res) {
  try {
    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);
    const activePartnerIds = await getActivePartnerIds();
    const activeStockScope = { partenaire_id: { [Op.in]: activePartnerIds } };

    const [
      totalProduits,
      stocksList,
      stocksLivreursList,
      entreesEnAttente,
      sortiesDuJour,
    ] = await Promise.all([
      Stock.count({ where: activeStockScope }),
      Stock.findAll({
        where: activeStockScope,
        attributes: ['id', 'nom_produit', 'quantite_magasin', 'quantite_disponible', 'quantite_livree', 'prix_unitaire'],
      }),
      StockLivreur.findAll({
        attributes: ['quantite'],
        include: [{ model: Stock, as: 'stock', attributes: [], where: activeStockScope, required: true }],
      }),
      DemandeRamassage.count({
        where: {
          [Op.or]: [
            { statut: 'en_attente' },
            { statut: 'ramasse', stock_cree: false },
          ],
        },
        include: [{
          model: Partenaire,
          as: 'partenaire',
          required: true,
          include: [{ model: User, as: 'user', attributes: [], where: { statut: 'actif' }, required: true }],
        }],
      }),
      MouvementStock.count({
        where: {
          type: 'sortie',
          created_at: { [Op.gte]: todayStart },
        },
      }),
    ]);

    const articlesMagasin = stocksList.reduce((acc, s) => acc + Number(s.quantite_magasin || 0), 0);
    const articlesLivreurs = stocksLivreursList.reduce((acc, sl) => acc + Number(sl.quantite || 0), 0);
    const articlesTotalDisponibles = articlesMagasin + articlesLivreurs;
    const valeurTotaleStock = stocksList.reduce(
      (acc, s) => acc + Number(s.quantite_disponible || 0) * Number(s.prix_unitaire || 0),
      0
    );

    // Alertes stock bas (en magasin <= 5 ou total <= 10)
    const alertesStockBas = stocksList
      .filter((s) => Number(s.quantite_magasin) <= 5 || Number(s.quantite_disponible) <= 10)
      .map((s) => ({
        id: s.id,
        nom_produit: s.nom_produit,
        quantite_magasin: Number(s.quantite_magasin),
        quantite_disponible: Number(s.quantite_disponible),
      }));

    return res.json({
      total_produits: totalProduits,
      articles_magasin: articlesMagasin,
      articles_livreurs: articlesLivreurs,
      articles_total_disponibles: articlesTotalDisponibles,
      valeur_totale_stock: valeurTotaleStock,
      entrees_en_attente: entreesEnAttente,
      sorties_du_jour: sortiesDuJour,
      alertes_stock_bas: alertesStockBas,
    });
  } catch (err) {
    console.error('Erreur getDashboardKpis magasinier:', err);
    return res.status(500).json({ message: 'Erreur lors du calcul des KPI du magasin.' });
  }
}

// 2. Inventaire complet des produits (Magasin vs Livreurs vs Total partenaire)
async function getInventaire(req, res) {
  try {
    const { search, partenaire_id } = req.query;
    const activePartnerIds = await getActivePartnerIds();
    const where = { partenaire_id: { [Op.in]: activePartnerIds } };

    if (search) {
      where[Op.or] = [
        { nom_produit: { [Op.like]: `%${search}%` } },
        { description: { [Op.like]: `%${search}%` } },
      ];
    }
    if (partenaire_id) {
      where.partenaire_id = partenaire_id;
    }

    const stocks = await Stock.findAll({
      where,
      include: [
        {
          model: Partenaire,
          as: 'partenaire',
          required: true,
          include: [{ model: User, as: 'user', attributes: ['id', 'nom', 'email', 'statut'], where: { statut: 'actif' }, required: true }],
        },
        {
          model: StockLivreur,
          as: 'allocationsLivreurs',
          include: [
            {
              model: Livreur,
              as: 'livreur',
              include: [{ model: User, as: 'user', attributes: ['id', 'nom', 'email'] }],
            },
          ],
        },
      ],
      order: [['created_at', 'DESC']],
    });

    const formatted = stocks.map((s) => {
      const data = s.toJSON();
      const allocations = (data.allocationsLivreurs || [])
        .filter((al) => Number(al.quantite) > 0)
        .map((al) => ({
          id: al.id,
          livreur_id: al.livreur_id,
          livreur_nom: al.livreur?.user?.nom || `Chauffeur #${al.livreur_id}`,
          moto_matricule: al.livreur?.moto_matricule || 'N/A',
          zone_affectee: al.livreur?.zone_affectee || 'Zone standard',
          quantite: Number(al.quantite),
          quantite_livree: Number(al.quantite_livree || 0),
          derniere_attribution: al.derniere_attribution,
        }));

      const totalLivreurs = allocations.reduce((sum, a) => sum + a.quantite, 0);

      return {
        ...data,
        quantite_magasin: Number(data.quantite_magasin || 0),
        quantite_livreurs: totalLivreurs,
        quantite_disponible: Number(data.quantite_disponible || 0),
        quantite_livree: Number(data.quantite_livree || 0),
        prix_unitaire: Number(data.prix_unitaire || 0),
        valeur_totale: Number(data.valeur_totale || 0),
        allocations,
      };
    });

    return res.json(formatted);
  } catch (err) {
    console.error('Erreur getInventaire magasinier:', err);
    return res.status(500).json({ message: 'Erreur lors du chargement de l’inventaire.' });
  }
}

async function updateStockPhoto(req, res) {
  try {
    if (!req.file) return res.status(400).json({ message: 'Sélectionnez une image JPEG ou PNG.' });
    const stock = await Stock.findByPk(req.params.id);
    if (!stock) return res.status(404).json({ message: 'Produit introuvable dans l’inventaire.' });
    stock.photo_path = `/uploads/${req.file.filename}`;
    await stock.save();
    const io = getIO();
    if (io) {
      io.to('admin').emit('stock_mis_a_jour', { stock_id: stock.id, photo_path: stock.photo_path });
      io.to('dispatch').emit('stock_mis_a_jour', { stock_id: stock.id, photo_path: stock.photo_path });
      io.to('partenaires').emit('stock_mis_a_jour', { stock_id: stock.id, photo_path: stock.photo_path });
    }
    return res.json({ message: 'Photo du produit mise à jour.', stock });
  } catch (err) {
    console.error('Erreur updateStockPhoto:', err);
    return res.status(500).json({ message: 'Impossible de mettre à jour la photo.' });
  }
}

async function deleteStock(req, res) {
  try {
    const stockId = Number(req.params.id);
    const result = await sequelize.transaction(async (transaction) => {
      const stock = await Stock.findByPk(stockId, { transaction, lock: transaction.LOCK.UPDATE });
      if (!stock) return { status: 404, message: 'Produit introuvable dans l’inventaire.' };

      const [livraisons, allocationsActives, attributionsEnAttente, transfertsEnAttente] = await Promise.all([
        Livraison.count({ where: { stock_id: stock.id }, transaction }),
        StockLivreur.count({ where: { stock_id: stock.id, quantite: { [Op.gt]: 0 } }, transaction }),
        AttributionStock.count({ where: { stock_id: stock.id, statut: 'en_attente' }, transaction }),
        TransfertStockLivreur.count({ where: { stock_id: stock.id, statut: 'en_attente' }, transaction }),
      ]);
      if (livraisons || allocationsActives || attributionsEnAttente || transfertsEnAttente) {
        return {
          status: 409,
          message: 'Suppression impossible : ce produit est lié à une livraison, un stock encore détenu par un livreur ou une opération en attente.',
        };
      }

      // Les anciennes traces sont propres à cette fiche et peuvent être supprimées avec elle.
      await DemandeRamassage.update({ stock_id: null }, { where: { stock_id: stock.id }, transaction });
      await MouvementStock.destroy({ where: { stock_id: stock.id }, transaction });
      await AttributionStock.destroy({ where: { stock_id: stock.id }, transaction });
      await StockLivreur.destroy({ where: { stock_id: stock.id }, transaction });
      await TransfertStockLivreur.destroy({ where: { stock_id: stock.id }, transaction });
      await stock.destroy({ transaction });
      return { status: 200, message: 'Produit supprimé de l’inventaire.' };
    });
    if (result.status !== 200) return res.status(result.status).json({ message: result.message });

    const io = getIO();
    if (io) {
      const payload = { stock_id: stockId, supprime: true };
      ['admin', 'dispatch', 'partenaires', 'magasinier'].forEach((room) => io.to(room).emit('stock_mis_a_jour', payload));
    }
    return res.json({ message: result.message });
  } catch (err) {
    console.error('Erreur deleteStock:', err);
    return res.status(500).json({ message: 'Impossible de supprimer ce produit.' });
  }
}

async function updateStock(req, res) {
  try {
    const stock = await Stock.findByPk(req.params.id);
    if (!stock) return res.status(404).json({ message: 'Produit introuvable dans l’inventaire.' });

    const { nom_produit, description, prix_unitaire, quantite_magasin } = req.body;
    if (!String(nom_produit || '').trim()) {
      return res.status(400).json({ message: 'Le nom du produit est obligatoire.' });
    }
    const prix = Number(prix_unitaire ?? stock.prix_unitaire ?? 0);
    if (!Number.isFinite(prix) || prix < 0) {
      return res.status(400).json({ message: 'Le prix unitaire doit être un montant positif ou nul.' });
    }
    const quantiteAvant = Number(stock.quantite_magasin || 0);
    const quantiteApres = Number(quantite_magasin ?? quantiteAvant);
    if (!Number.isInteger(quantiteApres) || quantiteApres < 0) {
      return res.status(400).json({ message: 'La quantité en magasin doit être un nombre entier positif ou nul.' });
    }
    const ecartQuantite = quantiteApres - quantiteAvant;

    await sequelize.transaction(async (transaction) => {
      stock.nom_produit = String(nom_produit).trim();
      stock.description = String(description || '').trim() || null;
      stock.prix_unitaire = prix;
      if (ecartQuantite !== 0) {
        stock.quantite_magasin = quantiteApres;
        stock.quantite_disponible = Math.max(0, Number(stock.quantite_disponible || 0) + ecartQuantite);
      }
      if (req.file) {
        stock.photo_path = `/uploads/${req.file.filename}`;
        stock.photo_paths = [...new Set([...(Array.isArray(stock.photo_paths) ? stock.photo_paths : []), stock.photo_path])];
      }
      await stock.save({ transaction });
      if (ecartQuantite !== 0) {
        await MouvementStock.create({
          stock_id: stock.id,
          partenaire_id: stock.partenaire_id,
          type: 'ajustement',
          quantite: Math.abs(ecartQuantite),
          quantite_avant: quantiteAvant,
          quantite_apres: quantiteApres,
          motif: `[Modification quantité magasin ${ecartQuantite > 0 ? '+' : ''}${ecartQuantite}] via inventaire`,
          cree_par: req.user.id,
        }, { transaction });
      }
    });

    const io = getIO();
    if (io) {
      const payload = { stock_id: stock.id, nom_produit: stock.nom_produit, description: stock.description, prix_unitaire: Number(stock.prix_unitaire), photo_path: stock.photo_path };
      io.to('admin').emit('stock_mis_a_jour', payload);
      io.to('dispatch').emit('stock_mis_a_jour', payload);
      io.to('partenaires').emit('stock_mis_a_jour', payload);
      io.to('magasinier').emit('stock_mis_a_jour', payload);
    }
    return res.json({ message: 'Produit mis à jour.', stock });
  } catch (err) {
    console.error('Erreur updateStock:', err);
    return res.status(500).json({ message: 'Impossible de modifier ce produit.' });
  }
}

// 3. Action : Attribuer une quantité de stock à un livreur (Magasin -> Livreur)
async function attribuerStockLivreur(req, res) {
  try {
    const { stock_id, livreur_id, quantite, motif } = req.body;
    const qte = parseInt(quantite, 10);

    if (!stock_id || !livreur_id || isNaN(qte) || qte <= 0) {
      return res.status(400).json({ message: 'Veuillez préciser le produit, le livreur et une quantité strictement positive.' });
    }

    const stock = await Stock.findByPk(stock_id, {
      include: [{ model: Partenaire, as: 'partenaire' }],
    });
    if (!stock) return res.status(404).json({ message: 'Produit introuvable.' });

    if (Number(stock.quantite_magasin) < qte) {
      return res.status(400).json({
        message: `Quantité insuffisante en magasin physique (${stock.quantite_magasin} unités disponibles sur les étagères).`,
      });
    }

    const livreur = await Livreur.findByPk(livreur_id, {
      include: [{ model: User, as: 'user', attributes: ['id', 'nom', 'email'] }],
    });
    if (!livreur) return res.status(404).json({ message: 'Livreur introuvable.' });

    let attribution;

    await sequelize.transaction(async (t) => {
      // 1. Décrémenter le stock physique du magasin central (sortie physique du magasin vers le livreur)
      await stock.decrement('quantite_magasin', { by: qte, transaction: t });

      // 2. Créer l'enregistrement AttributionStock en attente de confirmation par le livreur
      attribution = await AttributionStock.create(
        {
          stock_id: stock.id,
          livreur_id: livreur.id,
          quantite: qte,
          statut: 'en_attente',
          motif: motif || `Dotation stock (${qte}x ${stock.nom_produit}) remise au livreur`,
          cree_par: req.user.id,
          date_attribution: new Date(),
        },
        { transaction: t }
      );

    });

    // 4. Notifications WebSockets temps réel
    const io = getIO();
    if (io) {
      if (livreur.user_id) {
        io.to(`user_${livreur.user_id}`).emit('nouvelle_attribution_stock', {
          attribution_id: attribution.id,
          stock_id: stock.id,
          produit_nom: stock.nom_produit,
          quantite: qte,
        });
        io.to(`user_${livreur.user_id}`).emit('stock_mis_a_jour');
      }
      io.to('magasinier').emit('stock_mis_a_jour');
      io.to('admin').emit('stock_mis_a_jour');
      io.to('dispatch').emit('stock_mis_a_jour');
    }

    if (livreur.user_id) {
      await sendNotification({
        destinataire_id: livreur.user_id,
        type: 'stock',
        titre: 'Dotation de stock à confirmer',
        message: `${qte}x ${stock.nom_produit} vous ont été attribués. Confirmez l'entrée dans votre stock embarqué.`,
        urgent: true,
      });
    }

    return res.json({
      message: `Dotation de ${qte}x ${stock.nom_produit} attribuée à ${livreur.user?.nom || 'Livreur'}. En attente de sa confirmation.`,
      produit: stock.nom_produit,
      quantite_attribuee: qte,
      statut: 'en_attente_confirmation_livreur',
      nouveau_stock_magasin: Number(stock.quantite_magasin) - qte,
    });
  } catch (err) {
    console.error('Erreur attribuerStockLivreur:', err);
    return res.status(500).json({ message: 'Erreur lors de l’attribution du stock au livreur.' });
  }
}

// 4. Action : Retour de stock livreur vers le magasin central (Livreur -> Magasin)
async function retourStockLivreur(req, res) {
  try {
    const { stock_id, livreur_id, quantite, motif } = req.body;
    const qte = parseInt(quantite, 10);

    if (!stock_id || !livreur_id || isNaN(qte) || qte <= 0) {
      return res.status(400).json({ message: 'Paramètres invalides pour le retour de stock.' });
    }

    const stock = await Stock.findByPk(stock_id);
    if (!stock) return res.status(404).json({ message: 'Produit introuvable.' });

    const stockLivreur = await StockLivreur.findOne({
      where: { stock_id, livreur_id },
      include: [
        {
          model: Livreur,
          as: 'livreur',
          include: [{ model: User, as: 'user', attributes: ['id', 'nom'] }],
        },
      ],
    });

    if (!stockLivreur || Number(stockLivreur.quantite) < qte) {
      return res.status(400).json({
        message: `Le chauffeur ne possède que ${stockLivreur ? stockLivreur.quantite : 0} unité(s) de ce produit.`,
      });
    }

    let nouveauSoldeLivreur = 0;

    await sequelize.transaction(async (t) => {
      const qteAvant = Number(stockLivreur.quantite);
      nouveauSoldeLivreur = qteAvant - qte;

      // 1. Décrémenter le stock du chauffeur
      await stockLivreur.decrement('quantite', { by: qte, transaction: t });

      // 2. Réintégrer le stock physique dans le magasin
      await stock.increment('quantite_magasin', { by: qte, transaction: t });

      // 3. Tracer le mouvement
      await MouvementStock.create(
        {
          stock_id: stock.id,
          partenaire_id: stock.partenaire_id,
          livreur_id,
          type: 'retour',
          quantite: qte,
          quantite_avant: qteAvant,
          quantite_apres: nouveauSoldeLivreur,
          motif: motif || `Retour de stock (${qte}x ${stock.nom_produit}) au magasin central`,
          cree_par: req.user.id,
        },
        { transaction: t }
      );
    });

    const io = getIO();
    if (io) {
      if (stockLivreur.livreur?.user_id) {
        io.to(`user_${stockLivreur.livreur.user_id}`).emit('stock_mis_a_jour');
      }
      io.to('magasinier').emit('stock_mis_a_jour');
      io.to('admin').emit('stock_mis_a_jour');
    }

    return res.json({
      message: `Retour de stock de ${qte} unité(s) validé et réintégré au magasin.`,
      nouveau_stock_livreur: nouveauSoldeLivreur,
    });
  } catch (err) {
    console.error('Erreur retourStockLivreur:', err);
    return res.status(500).json({ message: 'Erreur lors du retour de stock.' });
  }
}

// 5. Matrice complète des dotations de tous les livreurs
async function getDotationsLivreurs(req, res) {
  try {
    const livreurs = await Livreur.findAll({
      include: [
        { model: User, as: 'user', attributes: ['id', 'nom', 'email', 'statut'] },
        {
          model: StockLivreur,
          as: 'stocksEmbarques',
          include: [{ model: Stock, as: 'stock' }],
        },
        {
          model: AttributionStock,
          as: 'attributionsStock',
          where: { statut: 'en_attente' },
          required: false,
          include: [{ model: Stock, as: 'stock' }],
        },
      ],
      order: [['user_id', 'ASC']],
    });

    const formatted = livreurs.map((l) => {
      const data = l.toJSON();
      const stocksActifs = (data.stocksEmbarques || [])
        .filter((se) => Number(se.quantite) > 0)
        .map((se) => ({
          stock_id: se.stock_id,
          produit_nom: se.stock?.nom_produit || `Produit #${se.stock_id}`,
          photo_path: se.stock?.photo_path || null,
          quantite: Number(se.quantite),
          quantite_allouee_cumul: Number(se.quantite_allouee_cumul),
          quantite_livree: Number(se.quantite_livree),
          derniere_attribution: se.derniere_attribution,
        }));

      const attributionsEnAttente = (data.attributionsStock || []).map((a) => ({
        id: a.id,
        stock_id: a.stock_id,
        produit_nom: a.stock?.nom_produit || `Produit #${a.stock_id}`,
        quantite: Number(a.quantite),
        date: a.date_attribution,
      }));

      const totalUnitesEmbarquees = stocksActifs.reduce((sum, s) => sum + s.quantite, 0);

      return {
        id: data.id,
        user_id: data.user_id,
        nom: data.user?.nom || `Livreur #${data.id}`,
        telephone: data.telephone,
        moto_matricule: data.moto_matricule || 'Moto #04',
        batterie_pct: data.batterie_pct ?? 90,
        zone_affectee: data.zone_affectee || 'Zone standard',
        disponible: data.disponible,
        total_unites: totalUnitesEmbarquees,
        stocks: stocksActifs,
        attributions_en_attente: attributionsEnAttente,
      };
    }).filter((livreur) => livreur.stocks.length > 0);

    return res.json(formatted);
  } catch (err) {
    console.error('Erreur getDotationsLivreurs:', err);
    return res.status(500).json({ message: 'Erreur lors du chargement des dotations livreurs.' });
  }
}

// 6. Entrées en attente de confirmation (Ramassages & Réceptions)
async function getEntreesEnAttente(req, res) {
  try {
    const ramassages = await DemandeRamassage.findAll({
      where: { statut: 'ramasse', stock_cree: false },
      include: [
        {
          model: Partenaire,
          as: 'partenaire',
          required: true,
          include: [{ model: User, as: 'user', attributes: ['id', 'nom'], where: { statut: 'actif' }, required: true }],
        },
      ],
      order: [['created_at', 'DESC']],
    });

    return res.json(ramassages);
  } catch (err) {
    console.error('Erreur getEntreesEnAttente:', err);
    return res.status(500).json({ message: 'Erreur lors du chargement des entrées en attente.' });
  }
}

// Refuser la réception physique signalée après le ramassage, sans créer de stock partenaire.
async function refuserEntreeStock(req, res) {
  try {
    const { demande_id, motif } = req.body;
    const raison = String(motif || '').trim();
    if (!demande_id || !raison) return res.status(400).json({ message: 'La demande et le motif du refus sont obligatoires.' });

    const demande = await DemandeRamassage.findByPk(demande_id, {
      include: [{ model: Partenaire, as: 'partenaire' }],
    });
    if (!demande) return res.status(404).json({ message: 'Demande de ramassage introuvable.' });
    if (demande.statut !== 'ramasse' || demande.stock_cree) {
      return res.status(409).json({ message: 'Cette demande ne peut plus être refusée : elle n’est pas en attente de contrôle magasin.' });
    }

    await demande.update({ statut: 'refusee', motif_refus: raison, stock_cree: false });
    const userId = demande.partenaire?.user_id;
    if (userId) {
      await Notification.create({
        destinataire_id: userId,
        type: 'stock',
        titre: 'Réception de ramassage refusée',
        message: `La réception de « ${demande.nom_produit} » (${demande.quantite} unité(s)) a été refusée par le magasinier : ${raison}. Aucun article n’a été ajouté à votre stock.`,
        urgent: true,
      });
    }

    const io = getIO();
    const payload = { demande_id: demande.id, partenaire_id: demande.partenaire_id, statut: 'refusee', motif_refus: raison };
    if (io) {
      io.to('magasinier').emit('statut_ramassage_change', payload);
      io.to('admin').emit('statut_ramassage_change', payload);
      io.to('dispatch').emit('statut_ramassage_change', payload);
      if (userId) io.to(`user_${userId}`).emit('statut_ramassage_change', payload);
    }
    return res.json({ message: 'Réception refusée. Aucun stock partenaire n’a été créé.', demande });
  } catch (err) {
    console.error('Erreur refuserEntreeStock:', err);
    return res.status(500).json({ message: 'Erreur lors du refus de réception.' });
  }
}

// 7. Confirmer une entrée en stock (Magasinier valide le produit physiquement arrivé)
async function confirmerEntreeStock(req, res) {
  try {
    const { demande_id, nom_produit, partenaire_id, quantite_recue, prix_unitaire, description, photo_path, notes } = req.body;
    let demande = null;
    let qte = parseInt(quantite_recue, 10);

    if (demande_id) {
      demande = await DemandeRamassage.findByPk(demande_id, {
        include: [{ model: Partenaire, as: 'partenaire' }],
      });
      if (!demande) return res.status(404).json({ message: 'Demande de ramassage introuvable.' });
      if (demande.statut !== 'ramasse' || demande.stock_cree) return res.status(409).json({ message: 'Le livreur doit confirmer le ramassage avant la réception magasin.' });
      let demandeArticles = demande.articles;
      if (typeof demandeArticles === 'string') {
        try { demandeArticles = JSON.parse(demandeArticles); } catch (_) { demandeArticles = []; }
      }
      if (Array.isArray(demandeArticles) && demandeArticles.length > 1) {
        const receivedStocks = [];
        await sequelize.transaction(async (t) => {
          for (const article of demandeArticles) {
            const articleName = String(article.nom_produit || '').trim();
            const articleQty = Number(article.quantite);
            if (!articleName || !Number.isInteger(articleQty) || articleQty <= 0) throw Object.assign(new Error('Un produit ou une quantité de la demande est invalide.'), { status: 400 });
            const photos = article.photo_path ? [article.photo_path] : [];
            let itemStock = await findMatchingStock({ Stock, partenaireId: demande.partenaire_id, nomProduit: articleName, photoPath: article.photo_path, transaction: t });
            if (itemStock) {
              const before = Number(itemStock.quantite_magasin || 0);
              await itemStock.increment({ quantite_magasin: articleQty, quantite_disponible: articleQty }, { transaction: t });
              let currentPhotos = itemStock.photo_paths || [];
              if (typeof currentPhotos === 'string') {
                try { currentPhotos = JSON.parse(currentPhotos); } catch (_) { currentPhotos = []; }
              }
              const mergedPhotos = [...new Set([...(Array.isArray(currentPhotos) ? currentPhotos : []), ...photos])];
              await itemStock.update({ photo_path: itemStock.photo_path || article.photo_path || null, photo_paths: mergedPhotos }, { transaction: t });
              await MouvementStock.create({ stock_id: itemStock.id, partenaire_id: demande.partenaire_id, livreur_id: demande.livreur_id || null, type: 'entree', quantite: articleQty, quantite_avant: before, quantite_apres: before + articleQty, motif: `Réception magasin du ramassage #${demande.id}`, cree_par: req.user.id }, { transaction: t });
            } else {
              itemStock = await Stock.create({ partenaire_id: demande.partenaire_id, nom_produit: articleName, description: article.nature_stock || 'Stock réceptionné en magasin', quantite_initiale: articleQty, quantite_magasin: articleQty, quantite_disponible: articleQty, quantite_livree: 0, prix_unitaire: 0, valeur_totale: 0, photo_path: article.photo_path || null, photo_paths: photos, verrouille: false }, { transaction: t });
              await MouvementStock.create({ stock_id: itemStock.id, partenaire_id: demande.partenaire_id, livreur_id: demande.livreur_id || null, type: 'entree', quantite: articleQty, quantite_avant: 0, quantite_apres: articleQty, motif: `Réception magasin du ramassage #${demande.id}`, cree_par: req.user.id }, { transaction: t });
            }
            receivedStocks.push(itemStock);
          }
          await demande.update({ stock_cree: true, stock_valide_le: new Date() }, { transaction: t });
          if (demande.partenaire?.user_id) await Notification.create({ destinataire_id: demande.partenaire.user_id, type: 'stock', titre: 'Ramassage ajouté au stock', message: `${receivedStocks.length} produit(s) de votre ramassage ont été réceptionnés et ajoutés à votre stock.`, urgent: false }, { transaction: t });
        });
        const io = getIO();
        if (io) {
          io.to('magasinier').emit('stock_mis_a_jour');
          io.to('admin').emit('stock_mis_a_jour');
          io.to('dispatch').emit('stock_mis_a_jour');
          if (demande.partenaire?.user_id) io.to(`user_${demande.partenaire.user_id}`).emit('stock_mis_a_jour');
        }
        return res.status(201).json({ message: `${receivedStocks.length} produits ont été ajoutés au stock.`, stocks: receivedStocks });
      }
      if (isNaN(qte) || qte <= 0) {
        qte = Number(demande.quantite);
      }
    }

    if (isNaN(qte) || qte <= 0) {
      return res.status(400).json({ message: 'La quantité reçue doit être strictement positive.' });
    }

    const targetPartenaireId = demande ? demande.partenaire_id : partenaire_id;
    const targetNomProduit = demande ? demande.nom_produit : nom_produit;
    const targetPu = demande ? Number(demande.prix_unitaire || 0) : Number(prix_unitaire || 0);

    if (!targetPartenaireId || !targetNomProduit) {
      return res.status(400).json({ message: 'Partenaire et nom du produit obligatoires.' });
    }

    let stockItem = null;
    if (demande?.stock_id) {
      stockItem = await Stock.findOne({ where: { id: demande.stock_id, partenaire_id: targetPartenaireId } });
      if (!stockItem) return res.status(409).json({ message: 'Le stock lié à ce réapprovisionnement n’existe plus. Aucun nouveau stock n’a été créé.' });
    }

    await sequelize.transaction(async (t) => {
      // 1. Chercher si le produit existe déjà chez ce partenaire
      if (demande?.stock_id) {
        stockItem = await Stock.findByPk(demande.stock_id, { transaction: t, lock: t.LOCK.UPDATE });
      } else {
        stockItem = await findMatchingStock({
          Stock,
          partenaireId: targetPartenaireId,
          nomProduit: targetNomProduit,
          photoPath: demande?.photo_path || photo_path,
          transaction: t,
        });
      }
      if (demande?.stock_id && !stockItem) {
        throw Object.assign(new Error('Le stock lié à ce réapprovisionnement n’existe plus.'), { status: 409 });
      }

      if (stockItem) {
        const qteAvantMagasin = Number(stockItem.quantite_magasin || 0);
        const qteAvantDispo = Number(stockItem.quantite_disponible || 0);

        await stockItem.increment(
          {
            quantite_magasin: qte,
            quantite_disponible: qte,
          },
          { transaction: t }
        );

        if (targetPu > 0) {
          await stockItem.update(
            {
              prix_unitaire: targetPu,
              valeur_totale: (qteAvantDispo + qte) * targetPu,
              photo_path: stockItem.photo_path || demande?.photo_path || null,
              photo_paths: [...new Set([...(stockItem.photo_paths || []), ...(demande?.photo_paths || (demande?.photo_path ? [demande.photo_path] : []))])],
            },
            { transaction: t }
          );
        } else if (demande?.photo_path || demande?.photo_paths?.length) {
          await stockItem.update({
            photo_path: stockItem.photo_path || demande.photo_path || null,
            photo_paths: [...new Set([...(stockItem.photo_paths || []), ...(demande.photo_paths || (demande.photo_path ? [demande.photo_path] : []))])],
          }, { transaction: t });
        }

        await MouvementStock.create(
          {
            stock_id: stockItem.id,
            partenaire_id: targetPartenaireId,
            livreur_id: demande?.livreur_id || null,
            type: 'entree',
            quantite: qte,
            quantite_avant: qteAvantMagasin,
            quantite_apres: qteAvantMagasin + qte,
            motif: notes || `Entrée en stock magasin confirmée par le magasinier`,
            cree_par: req.user.id,
          },
          { transaction: t }
        );
      } else {
        stockItem = await Stock.create(
          {
            partenaire_id: targetPartenaireId,
            nom_produit: targetNomProduit,
            description: description || demande?.nature_stock || 'Stock réceptionné en magasin',
            quantite_initiale: qte,
            quantite_magasin: qte,
            quantite_disponible: qte,
            quantite_livree: 0,
            prix_unitaire: targetPu,
            valeur_totale: qte * targetPu,
            photo_path: photo_path || demande?.photo_path || null,
            photo_paths: demande?.photo_paths || (demande?.photo_path ? [demande.photo_path] : []),
            verrouille: false,
          },
          { transaction: t }
        );

        await MouvementStock.create(
          {
            stock_id: stockItem.id,
            partenaire_id: targetPartenaireId,
            livreur_id: demande?.livreur_id || null,
            type: 'entree',
            quantite: qte,
            quantite_avant: 0,
            quantite_apres: qte,
            motif: notes || `Réception initiale en magasin confirmée par le magasinier`,
            cree_par: req.user.id,
          },
          { transaction: t }
        );
      }

      // Si rattaché à une demande de ramassage, la valider
      if (demande) {
        await demande.update({ statut: 'ramasse', stock_id: stockItem.id, stock_cree: true, stock_valide_le: new Date() }, { transaction: t });
      }

      // Notifier le partenaire
      const part = await Partenaire.findByPk(targetPartenaireId, { transaction: t });
      if (part?.user_id) {
        await Notification.create(
          {
            destinataire_id: part.user_id,
            type: 'stock',
            titre: 'Entrée en stock confirmée',
            message: `Votre stock de ${qte} unité(s) de "${targetNomProduit}" a été validé et intégré au magasin Danni Express.`,
            urgent: false,
          },
          { transaction: t }
        );
      }
    });

    const io = getIO();
    if (io) {
      io.to('magasinier').emit('stock_mis_a_jour');
      io.to('admin').emit('stock_mis_a_jour');
      io.to('dispatch').emit('stock_mis_a_jour');
      const part = await Partenaire.findByPk(targetPartenaireId);
      if (part?.user_id) {
        io.to(`user_${part.user_id}`).emit('stock_mis_a_jour');
      }
    }

    return res.status(201).json({
      message: 'Entrée en stock confirmée avec succès et stock magasin mis à jour.',
      stock: stockItem,
    });
  } catch (err) {
    console.error('Erreur confirmerEntreeStock:', err);
    if (err.status === 409) return res.status(409).json({ message: err.message });
    return res.status(500).json({ message: 'Erreur lors de la confirmation d’entrée en stock.' });
  }
}

// 8. Création directe d'une entrée de stock (sans ramassage préalable)
async function creerEntreeDirecte(req, res) {
  try {
    const { partenaire_id, nom_produit, description, quantite, prix_unitaire, notes } = req.body;
    const qte = parseInt(quantite, 10);
    const pu = parseFloat(prix_unitaire || 0);

    if (!partenaire_id || !nom_produit || isNaN(qte) || qte <= 0) {
      return res.status(400).json({ message: 'Veuillez renseigner le partenaire, le nom du produit et une quantité positive.' });
    }

    const photo_path = req.file ? `/uploads/${req.file.filename}` : null;

    let stock = await Stock.findOne({
      where: { partenaire_id, nom_produit },
    });

    await sequelize.transaction(async (t) => {
      if (stock) {
        const qteAvantMagasin = Number(stock.quantite_magasin || 0);
        await stock.increment(
          {
            quantite_magasin: qte,
            quantite_disponible: qte,
          },
          { transaction: t }
        );

        if (photo_path) await stock.update({ photo_path }, { transaction: t });

        await MouvementStock.create(
          {
            stock_id: stock.id,
            partenaire_id,
            type: 'entree',
            quantite: qte,
            quantite_avant: qteAvantMagasin,
            quantite_apres: qteAvantMagasin + qte,
            motif: notes || `Dépôt direct au magasin Danni Express`,
            cree_par: req.user.id,
          },
          { transaction: t }
        );
      } else {
        stock = await Stock.create(
          {
            partenaire_id,
            nom_produit,
            description: description || 'Dépôt direct magasin',
            quantite_initiale: qte,
            quantite_magasin: qte,
            quantite_disponible: qte,
            quantite_livree: 0,
            prix_unitaire: pu,
            valeur_totale: qte * pu,
            photo_path,
            verrouille: false,
          },
          { transaction: t }
        );

        await MouvementStock.create(
          {
            stock_id: stock.id,
            partenaire_id,
            type: 'entree',
            quantite: qte,
            quantite_avant: 0,
            quantite_apres: qte,
            motif: notes || `Entrée directe initiale au magasin`,
            cree_par: req.user.id,
          },
          { transaction: t }
        );
      }

      // Notifier le partenaire
      const part = await Partenaire.findByPk(partenaire_id, { transaction: t });
      if (part?.user_id) {
        await Notification.create(
          {
            destinataire_id: part.user_id,
            type: 'stock',
            titre: 'Nouveau stock réceptionné',
            message: `Votre dépôt de ${qte}x "${nom_produit}" a été validé au magasin.`,
            urgent: false,
          },
          { transaction: t }
        );
      }
    });

    const io = getIO();
    if (io) {
      io.to('magasinier').emit('stock_mis_a_jour');
      io.to('admin').emit('stock_mis_a_jour');
    }

    return res.status(201).json({ message: 'Produit réceptionné et ajouté au stock magasin.', stock });
  } catch (err) {
    console.error('Erreur creerEntreeDirecte:', err);
    return res.status(500).json({ message: 'Erreur lors de l’entrée directe en stock.' });
  }
}

// 9. Liste des commandes nécessitant une sortie magasin
async function getSortiesMagasin(req, res) {
  try {
    const livraisons = await Livraison.findAll({
      where: {
        statut: { [Op.in]: ['en_attente', 'attribuee', 'en_cours'] },
        stock_id: { [Op.ne]: null },
      },
      include: [
        { model: Stock, as: 'stock' },
        { model: Partenaire, as: 'partenaire', include: [{ model: User, as: 'user', attributes: ['id', 'nom'] }] },
        { model: Livreur, as: 'livreur', include: [{ model: User, as: 'user', attributes: ['id', 'nom'] }] },
      ],
      order: [['created_at', 'DESC']],
      limit: 100,
    });

    return res.json(livraisons);
  } catch (err) {
    console.error('Erreur getSortiesMagasin:', err);
    return res.status(500).json({ message: 'Erreur lors du chargement des sorties magasin.' });
  }
}

// 10. Valider une sortie physique du magasin pour une commande
async function validerSortieMagasin(req, res) {
  try {
    const { id } = req.params;
    const { motif } = req.body;

    const livraison = await Livraison.findByPk(id, {
      include: [{ model: Stock, as: 'stock' }, { model: Livreur, as: 'livreur' }],
    });

    if (!livraison) return res.status(404).json({ message: 'Commande introuvable.' });
    if (livraison.sortie_magasin_validee) {
      return res.status(400).json({ message: 'La sortie magasin pour cette commande a déjà été validée.' });
    }

    if (!livraison.stock_id || !livraison.stock) {
      return res.status(400).json({ message: 'Cette livraison n’est pas rattachée à un stock répertorié.' });
    }

    const qteSortie = Number(livraison.quantite || 1);
    const stock = livraison.stock;

    if (Number(stock.quantite_magasin) < qteSortie) {
      return res.status(400).json({
        message: `Quantité insuffisante en magasin (${stock.quantite_magasin} disponibles pour ${qteSortie} demandées).`,
      });
    }

    await sequelize.transaction(async (t) => {
      // 1. Décrémenter le stock physique du magasin
      await stock.decrement('quantite_magasin', { by: qteSortie, transaction: t });

      // 2. Marquer la sortie validée sur la commande
      await livraison.update(
        {
          sortie_magasin_validee: true,
          sortie_magasin_date: new Date(),
          sortie_magasin_par: req.user.id,
        },
        { transaction: t }
      );

      // 3. Tracer le mouvement
      await MouvementStock.create(
        {
          stock_id: stock.id,
          partenaire_id: livraison.partenaire_id,
          livreur_id: livraison.livreur_id,
          livraison_id: livraison.id,
          type: 'sortie',
          quantite: qteSortie,
          quantite_avant: Number(stock.quantite_magasin),
          quantite_apres: Number(stock.quantite_magasin) - qteSortie,
          motif: motif || `Sortie physique magasin validée pour course #${livraison.numero_suivi || livraison.reference}`,
          cree_par: req.user.id,
        },
        { transaction: t }
      );

      // 4. Historique de statut
      await StatutHistorique.create(
        {
          livraison_id: livraison.id,
          statut_avant: livraison.statut,
          statut_apres: livraison.statut,
          cree_par: req.user.id,
          commentaire: `Colis retiré du magasin par le magasinier pour livraison.`,
        },
        { transaction: t }
      );
    });

    const io = getIO();
    if (io) {
      io.to('magasinier').emit('stock_mis_a_jour');
      io.to('dispatch').emit('statut_livraison_change', { livraison_id: livraison.id });
      if (livraison.livreur?.user_id) {
        io.to(`user_${livraison.livreur.user_id}`).emit('colis_pret', { livraison_id: livraison.id });
      }
    }

    return res.json({ message: 'Sortie physique validée avec succès.', livraison });
  } catch (err) {
    console.error('Erreur validerSortieMagasin:', err);
    return res.status(500).json({ message: 'Erreur lors de la validation de la sortie magasin.' });
  }
}

// 11. Ajustement d'inventaire (perte, casse, inventaire périodique)
async function ajusterStock(req, res) {
  try {
    const { stock_id, type_ajustement, quantite, motif, cible = 'magasin', livreur_id } = req.body;
    const qte = parseInt(quantite, 10);

    if (!stock_id || !type_ajustement || isNaN(qte) || qte <= 0 || !motif) {
      return res.status(400).json({ message: 'Stock, type d’ajustement, quantité et motif explicatif obligatoires.' });
    }

    const stock = await Stock.findByPk(stock_id);
    if (!stock) return res.status(404).json({ message: 'Produit introuvable.' });

    if (cible === 'livreur') {
      if (!livreur_id) return res.status(400).json({ message: 'Sélectionnez le livreur concerné.' });
      const allocation = await StockLivreur.findOne({ where: { stock_id: stock.id, livreur_id } });
      if (!allocation) return res.status(404).json({ message: 'Aucun stock de ce produit n’est attribué à ce livreur.' });
      const before = Number(allocation.quantite || 0);
      const after = before + (type_ajustement === 'negatif' ? -qte : qte);
      if (after < 0) return res.status(400).json({ message: `Le livreur ne possède que ${before} unité(s) de ce produit.` });
      await sequelize.transaction(async (t) => {
        await allocation.update({ quantite: after }, { transaction: t });
        await MouvementStock.create({
          stock_id: stock.id, partenaire_id: stock.partenaire_id, livreur_id,
          type: 'ajustement', quantite: qte, quantite_avant: before, quantite_apres: after,
          motif: `[Ajustement livreur ${type_ajustement === 'negatif' ? '-' : '+'}${qte}] : ${motif}`,
          cree_par: req.user.id,
        }, { transaction: t });
      });
      const livreur = await Livreur.findByPk(livreur_id, { include: [{ model: User, as: 'user', attributes: ['id'] }] });
      if (livreur?.user?.id) {
        await sendNotification({ destinataire_id: livreur.user.id, type: 'stock', titre: 'Ajustement de stock', message: `${qte} unité(s) de ${stock.nom_produit} ${type_ajustement === 'negatif' ? 'ont été retirées de' : 'ont été ajoutées à'} votre stock. Motif : ${motif}`, urgent: true });
      }
      const io = getIO();
      if (io) {
        io.to('magasinier').emit('stock_mis_a_jour'); io.to('admin').emit('stock_mis_a_jour'); io.to('dispatch').emit('stock_mis_a_jour');
        if (livreur?.user?.id) io.to(`user_${livreur.user.id}`).emit('stock_mis_a_jour');
      }
      return res.json({ message: 'Ajustement du stock livreur enregistré avec traçabilité.', stock: allocation, quantite_avant: before, quantite_apres: after });
    }

    if (!['magasin', 'partenaire'].includes(cible)) return res.status(400).json({ message: 'Cible d’ajustement invalide.' });

    const qteAvantMagasin = Number(stock.quantite_magasin || 0);
    const qteAvantDispo = Number(stock.quantite_disponible || 0);

    if (cible === 'partenaire') {
      const after = qteAvantDispo + (type_ajustement === 'negatif' ? -qte : qte);
      if (after < 0) return res.status(400).json({ message: `Le stock disponible du partenaire est de ${qteAvantDispo} unité(s).` });
      await sequelize.transaction(async (t) => {
        await stock.update({ quantite_disponible: after, valeur_totale: after * Number(stock.prix_unitaire || 0) }, { transaction: t });
        await MouvementStock.create({ stock_id: stock.id, partenaire_id: stock.partenaire_id, type: 'ajustement', quantite: qte, quantite_avant: qteAvantDispo, quantite_apres: after, motif: `[Ajustement stock partenaire ${type_ajustement === 'negatif' ? '-' : '+'}${qte}] : ${motif}`, cree_par: req.user.id }, { transaction: t });
      });
      const partner = await Partenaire.findByPk(stock.partenaire_id, { include: [{ model: User, as: 'user', attributes: ['id'] }] });
      if (partner?.user?.id) await sendNotification({ destinataire_id: partner.user.id, type: 'stock', titre: 'Ajustement de stock', message: `${qte} unité(s) de ${stock.nom_produit} ${type_ajustement === 'negatif' ? 'ont été retirées de' : 'ont été ajoutées à'} votre stock. Motif : ${motif}`, urgent: true });
      const io = getIO();
      if (io) { io.to('magasinier').emit('stock_mis_a_jour'); io.to('admin').emit('stock_mis_a_jour'); io.to('dispatch').emit('stock_mis_a_jour'); if (partner?.user?.id) io.to(`user_${partner.user.id}`).emit('stock_mis_a_jour'); }
      return res.json({ message: 'Ajustement du stock partenaire enregistré avec traçabilité.', stock, quantite_avant: qteAvantDispo, quantite_apres: after });
    }

    let qteApresMagasin = qteAvantMagasin;
    let qteApresDispo = qteAvantDispo;

    if (type_ajustement === 'negatif') {
      if (qteAvantMagasin < qte) {
        return res.status(400).json({ message: 'Impossible de déduire plus que le stock présent en magasin.' });
      }
      qteApresMagasin = qteAvantMagasin - qte;
      qteApresDispo = Math.max(0, qteAvantDispo - qte);
    } else {
      qteApresMagasin = qteAvantMagasin + qte;
      qteApresDispo = qteAvantDispo + qte;
    }

    await sequelize.transaction(async (t) => {
      await stock.update(
        {
          quantite_magasin: qteApresMagasin,
          quantite_disponible: qteApresDispo,
          valeur_totale: qteApresDispo * Number(stock.prix_unitaire || 0),
        },
        { transaction: t }
      );

      await MouvementStock.create(
        {
          stock_id: stock.id,
          partenaire_id: stock.partenaire_id,
          type: 'ajustement',
          quantite: qte,
          quantite_avant: qteAvantMagasin,
          quantite_apres: qteApresMagasin,
          motif: `[Ajustement ${type_ajustement === 'negatif' ? '-' : '+'}${qte}] : ${motif}`,
          cree_par: req.user.id,
        },
        { transaction: t }
      );
    });

    const io = getIO();
    if (io) {
      io.to('magasinier').emit('stock_mis_a_jour');
      io.to('admin').emit('stock_mis_a_jour');
    }

    return res.json({ message: 'Ajustement d’inventaire appliqué avec succès.', stock });
  } catch (err) {
    console.error('Erreur ajusterStock:', err);
    return res.status(500).json({ message: 'Erreur lors de l’ajustement du stock.' });
  }
}

// 12. Journal complet des mouvements de stock
async function getMouvementsStock(req, res) {
  try {
    const { type, partenaire_id, livreur_id, dateDebut, dateFin, limit = 100 } = req.query;
    const where = {};

    if (type) where.type = type;
    if (partenaire_id) where.partenaire_id = partenaire_id;
    if (livreur_id) where.livreur_id = livreur_id;

    // Filtre par période
    if (dateDebut && dateFin) {
      where.created_at = { [Op.between]: [new Date(`${dateDebut}T00:00:00`), new Date(`${dateFin}T23:59:59.999`)] };
    } else if (dateDebut) {
      where.created_at = { [Op.gte]: new Date(`${dateDebut}T00:00:00`) };
    } else if (dateFin) {
      where.created_at = { [Op.lte]: new Date(`${dateFin}T23:59:59.999`) };
    }

    const mouvements = await MouvementStock.findAll({
      where,
      include: [
        { model: Stock, as: 'stock' },
        { model: Partenaire, as: 'partenaire', include: [{ model: User, as: 'user', attributes: ['id', 'nom'] }] },
        { model: Livreur, as: 'livreur', include: [{ model: User, as: 'user', attributes: ['id', 'nom'] }] },
        { model: Livraison, as: 'livraison', attributes: ['id', 'reference', 'numero_suivi', 'nom_destinataire'], include: [{ model: Livreur, as: 'livreur', include: [{ model: User, as: 'user', attributes: ['id', 'nom'] }] }] },
      ],
      order: [['created_at', 'DESC']],
      limit: Math.min(500, Math.max(1, parseInt(limit, 10) || 100)),
    });
    const ramassageIds = [...new Set(mouvements.map((mouvement) => {
      const match = String(mouvement.motif || '').match(/ramassage\s+#(\d+)/i);
      return match ? Number(match[1]) : null;
    }).filter(Boolean))];
    const demandes = ramassageIds.length ? await DemandeRamassage.findAll({ where: { id: { [Op.in]: ramassageIds } }, attributes: ['id', 'livreur_id'] }) : [];
    const livreurIds = [...new Set(demandes.map((demande) => Number(demande.livreur_id)).filter(Boolean))];
    const livreurs = livreurIds.length ? await Livreur.findAll({ where: { id: { [Op.in]: livreurIds } }, include: [{ model: User, as: 'user', attributes: ['id', 'nom'] }] }) : [];
    const demandesParId = new Map(demandes.map((demande) => [Number(demande.id), Number(demande.livreur_id)]));
    const livreursParId = new Map(livreurs.map((livreur) => [Number(livreur.id), livreur]));
    return res.json(mouvements.map((mouvement) => {
      const data = mouvement.toJSON();
      if (!data.livreur) {
        const match = String(data.motif || '').match(/ramassage\s+#(\d+)/i);
        const livreurId = match ? demandesParId.get(Number(match[1])) : null;
        const livreur = livreurId ? livreursParId.get(livreurId) : null;
        if (livreur) data.livreur = { id: livreur.id, user: { id: livreur.user?.id, nom: livreur.user?.nom } };
      }
      return data;
    }));
  } catch (err) {
    console.error('Erreur getMouvementsStock:', err);
    return res.status(500).json({ message: 'Erreur lors du chargement des mouvements.' });
  }
}

async function getRapportCoursesHub(req, res) {
  try {
    const date = String(req.query.date || new Date().toISOString().slice(0, 10));
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return res.status(400).json({ message: 'Date invalide.' });
    const start = new Date(`${date}T00:00:00`); const end = new Date(`${date}T23:59:59.999`);
    const [courses, ramassages] = await Promise.all([Livraison.findAll({
      where: { created_at: { [Op.between]: [start, end] } },
      include: [
        { model: Partenaire, as: 'partenaire', include: [{ model: User, as: 'user', attributes: ['id', 'nom'] }] },
        { model: Livreur, as: 'livreur', include: [{ model: User, as: 'user', attributes: ['id', 'nom'] }] },
        { model: Stock, as: 'stock', attributes: ['id', 'nom_produit', 'photo_path'] },
      ],
      order: [['created_at', 'ASC']],
    }), DemandeRamassage.findAll({
      where: { created_at: { [Op.between]: [start, end] } },
      include: [
        { model: Partenaire, as: 'partenaire', include: [{ model: User, as: 'user', attributes: ['id', 'nom'] }] },
        { model: Livreur, as: 'livreur', include: [{ model: User, as: 'user', attributes: ['id', 'nom'] }] },
      ],
      order: [['created_at', 'ASC']],
    })]);
    return res.json({ courses, ramassages });
  } catch (err) {
    console.error('Erreur rapport journalier Hub:', err);
    return res.status(500).json({ message: 'Impossible de charger le rapport journalier.' });
  }
}

// 13. Liste des livreurs disponibles pour affectation
async function getLivreurs(req, res) {
  try {
    const livreurs = await Livreur.findAll({
      include: [{
        model: User,
        as: 'user',
        attributes: ['id', 'nom', 'email', 'statut'],
        where: { statut: 'actif' },
        required: true,
      }],
      order: [['user_id', 'ASC']],
    });
    return res.json(livreurs);
  } catch (err) {
    return res.status(500).json({ message: 'Erreur chargement livreurs.' });
  }
}

// 14. Liste des partenaires actifs
async function getPartenaires(req, res) {
  try {
    const partenaires = await Partenaire.findAll({
      include: [{ model: User, as: 'user', attributes: ['id', 'nom', 'email', 'statut'], where: { statut: 'actif' }, required: true }],
      order: [['raison_sociale', 'ASC']],
    });
    return res.json(partenaires);
  } catch (err) {
    return res.status(500).json({ message: 'Erreur chargement partenaires.' });
  }
}

module.exports = {
  getDashboardKpis,
  getInventaire,
  deleteStock,
  updateStock,
  updateStockPhoto,
  attribuerStockLivreur,
  retourStockLivreur,
  getDotationsLivreurs,
  getEntreesEnAttente,
  refuserEntreeStock,
  confirmerEntreeStock,
  creerEntreeDirecte,
  getSortiesMagasin,
  validerSortieMagasin,
  ajusterStock,
  getMouvementsStock,
  getRapportCoursesHub,
  getLivreurs,
  getPartenaires,
};
