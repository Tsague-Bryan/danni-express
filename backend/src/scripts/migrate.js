require('dotenv').config();
const sequelize = require('../config/database');

async function addColumnIfMissing(table, name, definition) {
  const columns = await sequelize.getQueryInterface().describeTable(table);
  if (!columns[name]) {
    await sequelize.query(`ALTER TABLE \`${table}\` ADD COLUMN \`${name}\` ${definition}`);
    console.log(`+ ${table}.${name}`);
  }
}

async function migrate() {
  try {
    await sequelize.authenticate();

    // 1. Mise à jour des rôles utilisateurs (intégration du rôle magasinier)
    await sequelize.query("ALTER TABLE `users` MODIFY COLUMN `role` ENUM('admin','dispatch','partenaire','livreur','magasinier') NOT NULL");

    // 2. Mouvements de stock étendus
    await sequelize.query("CREATE TABLE IF NOT EXISTS `mouvements_stock` (`id` INTEGER NOT NULL AUTO_INCREMENT, `stock_id` INTEGER NOT NULL, `partenaire_id` INTEGER NOT NULL, `livraison_id` INTEGER NULL, `type` ENUM('entree','reservation','sortie','retour','ajustement','attribution','transfert') NOT NULL, `quantite` INTEGER NOT NULL, `quantite_avant` INTEGER NOT NULL, `quantite_apres` INTEGER NOT NULL, `motif` VARCHAR(255) NULL, `justificatif_path` VARCHAR(255) NULL, `cree_par` INTEGER NULL, `created_at` DATETIME NOT NULL, `updated_at` DATETIME NOT NULL, PRIMARY KEY (`id`), INDEX `mouvements_stock_stock_id` (`stock_id`), INDEX `mouvements_stock_partenaire_id` (`partenaire_id`))");
    await sequelize.query("ALTER TABLE `mouvements_stock` MODIFY COLUMN `type` ENUM('entree','reservation','sortie','retour','ajustement','attribution','transfert') NOT NULL");

    // 3. Colonne stock magasin central physique
    await addColumnIfMissing('stocks', 'quantite_magasin', 'INTEGER NOT NULL DEFAULT 0');
    // Initialiser les stocks existants si quantite_magasin est à 0
    await sequelize.query("UPDATE `stocks` SET `quantite_magasin` = `quantite_disponible` WHERE `quantite_magasin` = 0 AND `quantite_disponible` > 0");

    // 4. Table des stocks embarqués par livreur (Dotation du magasinier)
    await sequelize.query("CREATE TABLE IF NOT EXISTS `stocks_livreurs` (`id` INTEGER NOT NULL AUTO_INCREMENT, `stock_id` INTEGER NOT NULL, `livreur_id` INTEGER NOT NULL, `quantite` INTEGER NOT NULL DEFAULT 0, `quantite_allouee_cumul` INTEGER NOT NULL DEFAULT 0, `quantite_livree` INTEGER NOT NULL DEFAULT 0, `derniere_attribution` DATETIME NULL, `created_at` DATETIME NOT NULL, `updated_at` DATETIME NOT NULL, PRIMARY KEY (`id`), UNIQUE KEY `uq_stock_livreur` (`stock_id`, `livreur_id`), INDEX `stocks_livreurs_stock_id` (`stock_id`), INDEX `stocks_livreurs_livreur_id` (`livreur_id`))");

    // 5. Opérations financières
    await sequelize.query("CREATE TABLE IF NOT EXISTS `operations_financieres` (`id` INTEGER NOT NULL AUTO_INCREMENT, `partenaire_id` INTEGER NULL, `livreur_id` INTEGER NULL, `livraison_id` INTEGER NULL, `type` VARCHAR(50) NOT NULL, `sens` ENUM('credit','debit') NOT NULL, `montant` DECIMAL(12,2) NOT NULL, `statut` ENUM('valide','en_attente','annule') NOT NULL DEFAULT 'valide', `motif` VARCHAR(255) NULL, `justificatif_path` VARCHAR(255) NULL, `cree_par` INTEGER NULL, `created_at` DATETIME NOT NULL, `updated_at` DATETIME NOT NULL, PRIMARY KEY (`id`), INDEX `operations_financieres_livreur_id` (`livreur_id`), INDEX `operations_financieres_partenaire_id` (`partenaire_id`), INDEX `operations_financieres_livraison_id` (`livraison_id`))");
    // Le modèle accepte plusieurs types d'opérations ajoutés au fil du temps; un ENUM obsolète bloque les retraits.
    await sequelize.query("ALTER TABLE `operations_financieres` MODIFY COLUMN `type` VARCHAR(50) NOT NULL");
    await addColumnIfMissing('operations_financieres', 'date_validation', 'DATETIME NULL');
    await addColumnIfMissing('operations_financieres', 'solde_avant', 'DECIMAL(12,2) NULL');
    await addColumnIfMissing('operations_financieres', 'solde_apres', 'DECIMAL(12,2) NULL');
    await addColumnIfMissing('operations_financieres', 'motif_refus', 'VARCHAR(255) NULL');
    await addColumnIfMissing('operations_financieres', 'refuse_par', 'INTEGER NULL');

    // 6. Livraisons & Validation sortie magasin par le magasinier
    await sequelize.query("ALTER TABLE `livraisons` MODIFY COLUMN `statut` ENUM('en_attente','attribuee','en_cours','livre','annulee','litige','retourne','echec') NOT NULL DEFAULT 'en_attente'");
    await sequelize.query("ALTER TABLE `livraisons` MODIFY COLUMN `type_livraison` ENUM('express','standard','ramassage','expedition') NOT NULL DEFAULT 'express'");

    await addColumnIfMissing('livraisons', 'description_colis', 'TEXT NULL');
    await addColumnIfMissing('livraisons', 'nom_destinataire', 'VARCHAR(150) NULL');
    await addColumnIfMissing('livraisons', 'telephone_destinataire', 'VARCHAR(50) NULL');
    await addColumnIfMissing('livraisons', 'ville_destination', 'VARCHAR(100) NULL');
    await addColumnIfMissing('livraisons', 'adresse_livraison', 'VARCHAR(255) NULL');
    await addColumnIfMissing('livraisons', 'creneau_livraison', 'VARCHAR(100) NULL');
    await addColumnIfMissing('livraisons', 'client_joignable', 'TINYINT(1) NULL');
    await addColumnIfMissing('livraisons', 'commande_confirmee', 'TINYINT(1) NOT NULL DEFAULT 0');
    await addColumnIfMissing('livraisons', 'avis_dispatch', "ENUM('en_attente','valide','annule') NOT NULL DEFAULT 'en_attente'");
    await addColumnIfMissing('livraisons', 'heure_souhaitee', 'VARCHAR(50) NULL');
    await addColumnIfMissing('livraisons', 'date_attribution', 'DATETIME NULL');
    await addColumnIfMissing('livraisons', 'produit_couleur', 'VARCHAR(100) NULL');
    await addColumnIfMissing('livraisons', 'photo_colis', 'VARCHAR(255) NULL');
    await addColumnIfMissing('livraisons', 'nom_expediteur', 'VARCHAR(150) NULL');
    await addColumnIfMissing('livraisons', 'telephone_expediteur', 'VARCHAR(50) NULL');
    await addColumnIfMissing('livraisons', 'valeur_colis', 'DECIMAL(12,2) NULL');
    await addColumnIfMissing('livraisons', 'type_colis', 'VARCHAR(100) NULL');
    await addColumnIfMissing('livraisons', 'montant', 'DECIMAL(10,2) NOT NULL DEFAULT 0.00');
    await addColumnIfMissing('livraisons', 'frais_livraison', 'DECIMAL(10,2) NOT NULL DEFAULT 0.00');
    await addColumnIfMissing('livraisons', 'frais_expedition', 'DECIMAL(10,2) NOT NULL DEFAULT 0.00');
    await addColumnIfMissing('livraisons', 'motif_refus', 'VARCHAR(255) NULL');
    await addColumnIfMissing('livraisons', 'heure_appel', 'DATETIME NULL');

    // Nouveaux champs sortie magasin
    await addColumnIfMissing('livraisons', 'sortie_magasin_validee', 'TINYINT(1) NOT NULL DEFAULT 0');
    await addColumnIfMissing('livraisons', 'sortie_magasin_date', 'DATETIME NULL');
    await addColumnIfMissing('livraisons', 'sortie_magasin_par', 'INTEGER NULL');

    // Factures & Notifications
    await addColumnIfMissing('factures', 'montant_total', 'DECIMAL(10,2) NOT NULL DEFAULT 0.00');
    await addColumnIfMissing('factures', 'statut_paiement', "ENUM('en_attente', 'paye', 'annule') NOT NULL DEFAULT 'en_attente'");
    await addColumnIfMissing('factures', 'date_emission', 'DATETIME NULL');
    await addColumnIfMissing('factures', 'updated_at', 'DATETIME NULL');

    await addColumnIfMissing('notifications', 'urgent', 'TINYINT(1) NOT NULL DEFAULT 0');
    await addColumnIfMissing('notifications', 'updated_at', 'DATETIME NULL');

    // Demandes de ramassage
    await sequelize.query("CREATE TABLE IF NOT EXISTS `demandes_ramassage` (`id` INTEGER NOT NULL AUTO_INCREMENT, `partenaire_id` INTEGER NOT NULL, `nom_produit` VARCHAR(200) NOT NULL, `telephone` VARCHAR(50) NOT NULL, `ville` VARCHAR(100) NOT NULL, `quantite` INTEGER NOT NULL, `nature_stock` VARCHAR(150) NULL, `prix_unitaire` DECIMAL(10,2) NOT NULL DEFAULT 0.0, `date_ramassage` DATE NULL, `heure_ramassage` VARCHAR(50) NULL, `photo_path` VARCHAR(255) NULL, `statut` ENUM('en_attente','ramasse','annule') NOT NULL DEFAULT 'en_attente', `created_at` DATETIME NOT NULL, `updated_at` DATETIME NOT NULL, PRIMARY KEY (`id`), INDEX `demandes_ramassage_partenaire_id` (`partenaire_id`))");
    await addColumnIfMissing('demandes_ramassage', 'date_ramassage', 'DATE NULL');
    await addColumnIfMissing('demandes_ramassage', 'livreur_id', 'INTEGER NULL');
    await addColumnIfMissing('demandes_ramassage', 'photo_paths', 'JSON NULL');
    await addColumnIfMissing('demandes_ramassage', 'articles', 'JSON NULL');
    await addColumnIfMissing('stocks', 'photo_paths', 'JSON NULL');
    await addColumnIfMissing('demandes_ramassage', 'stock_cree', 'TINYINT(1) NOT NULL DEFAULT 0');
    await addColumnIfMissing('demandes_ramassage', 'stock_valide_le', 'DATETIME NULL');

    // Messages & Push
    await sequelize.query("CREATE TABLE IF NOT EXISTS `messages` (`id` INTEGER NOT NULL AUTO_INCREMENT, `expediteur_id` INTEGER NOT NULL, `destinataire_id` INTEGER NULL, `partenaire_id` INTEGER NULL, `livraison_id` INTEGER NULL, `contenu` TEXT NOT NULL, `lu` TINYINT(1) NOT NULL DEFAULT 0, `created_at` DATETIME NOT NULL, `updated_at` DATETIME NOT NULL, PRIMARY KEY (`id`), INDEX `messages_partenaire_id` (`partenaire_id`), INDEX `messages_expediteur_id` (`expediteur_id`))");
    await sequelize.query("CREATE TABLE IF NOT EXISTS `push_subscriptions` (`id` INTEGER NOT NULL AUTO_INCREMENT, `user_id` INTEGER NOT NULL, `endpoint` TEXT NOT NULL, `p256dh` VARCHAR(255) NULL, `auth` VARCHAR(255) NULL, `created_at` DATETIME NOT NULL, `updated_at` DATETIME NOT NULL, PRIMARY KEY (`id`), INDEX `push_subscriptions_user_id` (`user_id`))");

    // Extensions Chauffeur
    await addColumnIfMissing('livreurs', 'salaire_fixe', 'DECIMAL(10,2) NOT NULL DEFAULT 75000.00');
    await addColumnIfMissing('livreurs', 'commission_fixe', 'DECIMAL(10,2) NOT NULL DEFAULT 500.00');
    await addColumnIfMissing('livreurs', 'moto_matricule', "VARCHAR(100) NOT NULL DEFAULT 'Moto #04'");
    await addColumnIfMissing('livreurs', 'batterie_pct', 'INTEGER NOT NULL DEFAULT 92');
    await addColumnIfMissing('livreurs', 'zone_affectee', "VARCHAR(150) NOT NULL DEFAULT 'Zone Douala Nord'");

    await addColumnIfMissing('mouvements_stock', 'livreur_id', 'INTEGER NULL');

    await sequelize.query("CREATE TABLE IF NOT EXISTS `consommations_moto` (`id` INTEGER NOT NULL AUTO_INCREMENT, `livreur_id` INTEGER NOT NULL, `date` DATE NOT NULL, `heure` VARCHAR(20) NULL, `kilometrage_depart` DECIMAL(10,2) NULL, `kilometrage_arrivee` DECIMAL(10,2) NULL, `batterie_depart` INTEGER NULL, `batterie_arrivee` INTEGER NULL, `recharge_effectuee` TINYINT(1) NOT NULL DEFAULT 0, `recharge_montant` DECIMAL(10,2) NOT NULL DEFAULT 0.00, `recharge_kwh` DECIMAL(10,2) NULL, `notes` TEXT NULL, `created_at` DATETIME NOT NULL, `updated_at` DATETIME NOT NULL, PRIMARY KEY (`id`), INDEX `consommations_moto_livreur_id` (`livreur_id`))");

    await sequelize.query("CREATE TABLE IF NOT EXISTS `versements_salaire` (`id` INTEGER NOT NULL AUTO_INCREMENT, `livreur_id` INTEGER NOT NULL, `montant` DECIMAL(10,2) NOT NULL, `date_versement` DATETIME NOT NULL, `periode` VARCHAR(50) NULL, `statut` ENUM('paye','en_attente','annule') NOT NULL DEFAULT 'paye', `mode_paiement` VARCHAR(50) NOT NULL DEFAULT 'Virement / Mobile Money', `reference_paiement` VARCHAR(100) NULL, `cree_par` INTEGER NULL, `created_at` DATETIME NOT NULL, `updated_at` DATETIME NOT NULL, PRIMARY KEY (`id`), INDEX `versements_salaire_livreur_id` (`livreur_id`))");
    await addColumnIfMissing('versements_salaire', 'justificatif_path', 'VARCHAR(255) NULL');

    await sequelize.query("CREATE TABLE IF NOT EXISTS `commissions_chauffeur` (`id` INTEGER NOT NULL AUTO_INCREMENT, `livreur_id` INTEGER NOT NULL, `livraison_id` INTEGER NULL, `type_calcul` ENUM('fixe','pourcentage','par_course') NOT NULL DEFAULT 'fixe', `montant` DECIMAL(10,2) NOT NULL, `base_calcul` DECIMAL(10,2) NULL, `taux` DECIMAL(5,2) NULL, `statut` ENUM('valide','en_attente','paye') NOT NULL DEFAULT 'valide', `date` DATETIME NOT NULL, `notes` VARCHAR(255) NULL, `created_at` DATETIME NOT NULL, `updated_at` DATETIME NOT NULL, PRIMARY KEY (`id`), INDEX `commissions_chauffeur_livreur_id` (`livreur_id`))");

    console.log('✅ Migration magasinier, stocks livreurs et tables etendues terminee avec succes.');
  } catch (error) {
    console.error('❌ Echec migration:', error.message);
    process.exitCode = 1;
  } finally {
    await sequelize.close();
  }
}

migrate();
