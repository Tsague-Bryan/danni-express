const sequelize = require('../config/database');
const {
  User,
  Partenaire,
  Livreur,
  Stock,
  MouvementStock,
  Livraison,
  OperationFinanciere,
  Facture,
  Notification,
  StatutHistorique,
  DemandeRamassage,
} = require('../models');

async function seedPartnerData() {
  try {
    await sequelize.authenticate();
    console.log('Connecté à MySQL pour insérer les données réelles...');

    // Trouver le partenaire Tsagson Black
    let partenaire = await Partenaire.findOne({ where: { user_id: 2 } });
    if (!partenaire) {
      partenaire = await Partenaire.create({
        user_id: 2,
        raison_sociale: 'Tsagson',
        telephone: '693542013',
        ville: 'Douala',
      });
    }

    // Trouver ou créer le livreur Paul M. (associé au livreur existant ou Bernard Jean)
    let livreur = await Livreur.findOne({ where: { user_id: 3 } });

    // 1. Initialiser les Stocks réels
    const existingStocks = await Stock.count({ where: { partenaire_id: partenaire.id } });
    let stock1, stock2, stock3;
    if (existingStocks === 0) {
      stock1 = await Stock.create({
        partenaire_id: partenaire.id,
        nom_produit: 'Robe Cocktail Soie',
        description: 'Robe soirée haute couture en soie',
        quantite_initiale: 46,
        quantite_disponible: 34,
        quantite_livree: 12,
        prix_unitaire: 2500,
        valeur_totale: 34 * 2500,
        verrouille: false,
      });

      await MouvementStock.create({
        stock_id: stock1.id,
        partenaire_id: partenaire.id,
        type: 'entree',
        quantite: 46,
        quantite_avant: 0,
        quantite_apres: 46,
        motif: 'Stock ramassé et réceptionné',
        created_at: new Date(Date.now() - 3 * 86400000),
      });

      await MouvementStock.create({
        stock_id: stock1.id,
        partenaire_id: partenaire.id,
        type: 'sortie',
        quantite: 12,
        quantite_avant: 46,
        quantite_apres: 34,
        motif: 'Livraisons clients effectuées',
        created_at: new Date(Date.now() - 86400000),
      });

      stock2 = await Stock.create({
        partenaire_id: partenaire.id,
        nom_produit: 'Chaussures de sport',
        description: 'Sneakers sport taille 42-45',
        quantite_initiale: 77,
        quantite_disponible: 58,
        quantite_livree: 19,
        prix_unitaire: 2000,
        valeur_totale: 58 * 2000,
        verrouille: false,
      });

      await MouvementStock.create({
        stock_id: stock2.id,
        partenaire_id: partenaire.id,
        type: 'entree',
        quantite: 77,
        quantite_avant: 0,
        quantite_apres: 77,
        motif: 'Stock ramassé et réceptionné',
        created_at: new Date(Date.now() - 4 * 86400000),
      });

      await MouvementStock.create({
        stock_id: stock2.id,
        partenaire_id: partenaire.id,
        type: 'sortie',
        quantite: 19,
        quantite_avant: 77,
        quantite_apres: 58,
        motif: 'Livraisons clients effectuées',
        created_at: new Date(Date.now() - 86400000),
      });

      stock3 = await Stock.create({
        partenaire_id: partenaire.id,
        nom_produit: 'Sac à main en cuir',
        description: 'Sac à main cuir véritable bordeaux',
        quantite_initiale: 29,
        quantite_disponible: 22,
        quantite_livree: 7,
        prix_unitaire: 1500,
        valeur_totale: 22 * 1500,
        verrouille: false,
      });

      await MouvementStock.create({
        stock_id: stock3.id,
        partenaire_id: partenaire.id,
        type: 'entree',
        quantite: 29,
        quantite_avant: 0,
        quantite_apres: 29,
        motif: 'Stock ramassé et réceptionné',
        created_at: new Date(Date.now() - 5 * 86400000),
      });

      await MouvementStock.create({
        stock_id: stock3.id,
        partenaire_id: partenaire.id,
        type: 'sortie',
        quantite: 7,
        quantite_avant: 29,
        quantite_apres: 22,
        motif: 'Livraisons clients effectuées',
        created_at: new Date(Date.now() - 86400000),
      });

      console.log('Stocks et mouvements créés.');
    }

    // 2. Initialiser les Livraisons réelles du suivi en direct
    const existingLivraisons = await Livraison.count({ where: { partenaire_id: partenaire.id } });
    if (existingLivraisons === 0) {
      // Commande #1042 (En cours)
      const l1 = await Livraison.create({
        reference: 'LIV-1042',
        numero_suivi: '1042',
        source: 'partenaire',
        type_livraison: 'express',
        partenaire_id: partenaire.id,
        stock_id: stock1?.id || null,
        livreur_id: livreur?.id || null,
        produit_nom: 'Robe Cocktail Soie',
        produit_couleur: 'Taille M, Noir',
        nom_destinataire: 'Pauline Eyenga',
        telephone_destinataire: '699123456',
        ville_destination: 'Douala',
        adresse_livraison: 'Makepe BM',
        creneau_livraison: '14:30',
        heure_souhaitee: '14:30',
        client_joignable: true,
        commande_confirmee: true,
        avis_dispatch: 'valide',
        quantite: 1,
        montant: 28500,
        frais_livraison: 2500,
        statut: 'en_cours',
        heure_debut: new Date(),
      });

      // Commande #1041 (Livrée)
      const l2 = await Livraison.create({
        reference: 'LIV-1041',
        numero_suivi: '1041',
        source: 'partenaire',
        type_livraison: 'express',
        partenaire_id: partenaire.id,
        stock_id: stock2?.id || null,
        livreur_id: livreur?.id || null,
        produit_nom: 'Chaussures de sport',
        produit_couleur: 'Noir 43',
        nom_destinataire: 'Armand Mbarga',
        telephone_destinataire: '691234567',
        ville_destination: 'Douala',
        adresse_livraison: 'Bonapriso',
        creneau_livraison: '13:00',
        heure_souhaitee: '13:00',
        client_joignable: true,
        commande_confirmee: true,
        avis_dispatch: 'valide',
        quantite: 1,
        montant: 45000,
        frais_livraison: 2000,
        statut: 'livre',
        heure_debut: new Date(Date.now() - 3600000),
        heure_fin: new Date(),
      });

      await OperationFinanciere.create({
        partenaire_id: partenaire.id,
        livreur_id: livreur?.id,
        livraison_id: l2.id,
        type: 'cod_collecte',
        sens: 'credit',
        montant: 45000,
        statut: 'valide',
        motif: 'Recouvrement COD pour commande #1041',
      });

      await OperationFinanciere.create({
        partenaire_id: partenaire.id,
        livreur_id: livreur?.id,
        livraison_id: l2.id,
        type: 'frais_livraison',
        sens: 'credit',
        montant: 2000,
        statut: 'valide',
        motif: 'Frais de livraison pour commande #1041',
      });

      // Commande #1040 (Injoignable / Échoué)
      const l3 = await Livraison.create({
        reference: 'LIV-1040',
        numero_suivi: '1040',
        source: 'partenaire',
        type_livraison: 'express',
        partenaire_id: partenaire.id,
        nom_destinataire: 'Jean Talla',
        telephone_destinataire: '693333333',
        ville_destination: 'Douala',
        adresse_livraison: 'Bepanda OMNISPORT',
        creneau_livraison: '16:00',
        heure_souhaitee: '16:00',
        client_joignable: false,
        commande_confirmee: false,
        avis_dispatch: 'annule',
        quantite: 1,
        montant: 15000,
        frais_livraison: 2000,
        statut: 'echec',
        motif_refus: 'Client injoignable après 3 tentatives de contact',
      });

      // Commande #1039 (Livrée)
      const l4 = await Livraison.create({
        reference: 'LIV-1039',
        numero_suivi: '1039',
        source: 'partenaire',
        type_livraison: 'expedition',
        partenaire_id: partenaire.id,
        nom_destinataire: 'Samuel Eto’o',
        telephone_destinataire: '694444444',
        ville_destination: 'Yaoundé',
        adresse_livraison: 'Omnisports',
        creneau_livraison: '12:00',
        heure_souhaitee: '12:00',
        client_joignable: true,
        commande_confirmee: true,
        avis_dispatch: 'valide',
        quantite: 2,
        montant: 82000,
        frais_livraison: 3500,
        statut: 'livre',
      });

      await OperationFinanciere.create({
        partenaire_id: partenaire.id,
        livreur_id: livreur?.id,
        livraison_id: l4.id,
        type: 'cod_collecte',
        sens: 'credit',
        montant: 82000,
        statut: 'valide',
        motif: 'Recouvrement COD pour commande #1039',
      });

      await OperationFinanciere.create({
        partenaire_id: partenaire.id,
        livreur_id: livreur?.id,
        livraison_id: l4.id,
        type: 'frais_livraison',
        sens: 'credit',
        montant: 3500,
        statut: 'valide',
        motif: 'Frais de transport pour commande #1039',
      });

      // Commande #1038 (Livrée)
      const l5 = await Livraison.create({
        reference: 'LIV-1038',
        numero_suivi: '1038',
        source: 'partenaire',
        type_livraison: 'express',
        partenaire_id: partenaire.id,
        nom_destinataire: 'Marie Ngono',
        telephone_destinataire: '695555555',
        ville_destination: 'Douala',
        adresse_livraison: 'Kotto Chefferie',
        creneau_livraison: '11:30',
        heure_souhaitee: '11:30',
        client_joignable: true,
        commande_confirmee: true,
        avis_dispatch: 'valide',
        quantite: 1,
        montant: 19500,
        frais_livraison: 2000,
        statut: 'livre',
      });

      await OperationFinanciere.create({
        partenaire_id: partenaire.id,
        livreur_id: livreur?.id,
        livraison_id: l5.id,
        type: 'cod_collecte',
        sens: 'credit',
        montant: 19500,
        statut: 'valide',
        motif: 'Recouvrement COD pour commande #1038',
      });

      await OperationFinanciere.create({
        partenaire_id: partenaire.id,
        livreur_id: livreur?.id,
        livraison_id: l5.id,
        type: 'frais_livraison',
        sens: 'credit',
        montant: 2000,
        statut: 'valide',
        motif: 'Frais de livraison pour commande #1038',
      });

      console.log('5 commandes réelles créées dans le tableau.');
    }

    // 3. Créer 2 demandes de ramassage de stock
    const existingRamassages = await DemandeRamassage.count({ where: { partenaire_id: partenaire.id } });
    if (existingRamassages === 0) {
      await DemandeRamassage.create({
        partenaire_id: partenaire.id,
        nom_produit: 'Chemises Homme Coton',
        telephone: '693542013',
        ville: 'Douala',
        quantite: 30,
        nature_stock: 'Vêtements prêt-à-porter',
        prix_unitaire: 4500,
        heure_ramassage: '11:00',
        statut: 'en_attente',
      });

      await DemandeRamassage.create({
        partenaire_id: partenaire.id,
        nom_produit: 'Montres Quartz Luxe',
        telephone: '693542013',
        ville: 'Douala',
        quantite: 15,
        nature_stock: 'Accessoires & Bijouterie',
        prix_unitaire: 12000,
        heure_ramassage: '14:30',
        statut: 'en_attente',
      });

      console.log('Demandes de ramassage initialisées.');
    }

    console.log('Seed partenaire terminé avec succès !');
    process.exit(0);
  } catch (err) {
    console.error('Erreur seedPartnerData:', err);
    process.exit(1);
  }
}

seedPartnerData();
