require('dotenv').config();
const http = require('http');
const app = require('./app');
const { sequelize } = require('./models');
const { initSocket } = require('./config/socket');

const PORT = process.env.PORT || 5000;

const server = http.createServer(app);

// Initialiser Socket.io
initSocket(server);

async function startServer() {
  try {
    await sequelize.authenticate();
    console.log('✅ Connexion à la base de données MySQL réussie.');

    // Synchronisation douce
    await sequelize.sync();
    console.log('✅ Modèles Sequelize synchronisés.');

    // Pièces jointes de la messagerie par course (ajout compatible avec les messages existants).
    const messageColumns = await sequelize.getQueryInterface().describeTable('messages');
    if (!messageColumns.pieces_jointes) {
      await sequelize.getQueryInterface().addColumn('messages', 'pieces_jointes', {
        type: require('sequelize').DataTypes.JSON,
        allowNull: true,
      });
      console.log('✅ Colonne pieces_jointes ajoutée à la messagerie.');
    }
    if (!messageColumns.demande_ramassage_id) {
      await sequelize.getQueryInterface().addColumn('messages', 'demande_ramassage_id', {
        type: require('sequelize').DataTypes.INTEGER,
        allowNull: true,
      });
      console.log('✅ Colonne demande_ramassage_id ajoutée à la messagerie.');
    }
    if (!messageColumns.livreur_conversation_id) {
      await sequelize.getQueryInterface().addColumn('messages', 'livreur_conversation_id', {
        type: require('sequelize').DataTypes.INTEGER,
        allowNull: true,
      });
      console.log('✅ Colonne livreur_conversation_id ajoutée à la messagerie.');
    }

    // Le reçu est ajouté de façon non destructive aux versements de salaire existants.
    const salaireVersementColumns = await sequelize.getQueryInterface().describeTable('versements_salaire');
    if (!salaireVersementColumns.justificatif_path) {
      await sequelize.getQueryInterface().addColumn('versements_salaire', 'justificatif_path', {
        type: require('sequelize').DataTypes.STRING(255),
        allowNull: true,
      });
      console.log('✅ Colonne justificatif_path ajoutée aux versements de salaire.');
    }

    // Ajout non destructif pour les dates de ramassage sur les bases déjà créées.
    const ramassageColumns = await sequelize.getQueryInterface().describeTable('demandes_ramassage');
    if (!ramassageColumns.date_ramassage) {
      await sequelize.getQueryInterface().addColumn('demandes_ramassage', 'date_ramassage', {
        type: require('sequelize').DataTypes.DATEONLY,
        allowNull: true,
      });
      console.log('✅ Colonne date_ramassage ajoutée.');
    }
    const updatedRamassageColumns = await sequelize.getQueryInterface().describeTable('demandes_ramassage');
    if (!updatedRamassageColumns.livreur_id) {
      await sequelize.getQueryInterface().addColumn('demandes_ramassage', 'livreur_id', { type: require('sequelize').DataTypes.INTEGER, allowNull: true });
    }
    if (!updatedRamassageColumns.stock_cree) {
      await sequelize.getQueryInterface().addColumn('demandes_ramassage', 'stock_cree', { type: require('sequelize').DataTypes.BOOLEAN, allowNull: false, defaultValue: false });
    }
    if (!updatedRamassageColumns.motif_refus) {
      await sequelize.getQueryInterface().addColumn('demandes_ramassage', 'motif_refus', { type: require('sequelize').DataTypes.STRING(500), allowNull: true });
    }
    if (!updatedRamassageColumns.photo_paths) {
      await sequelize.getQueryInterface().addColumn('demandes_ramassage', 'photo_paths', { type: require('sequelize').DataTypes.JSON, allowNull: true });
    }
    if (!updatedRamassageColumns.articles) {
      await sequelize.getQueryInterface().addColumn('demandes_ramassage', 'articles', { type: require('sequelize').DataTypes.JSON, allowNull: true });
    }
    const pickupWorkflowColumns = await sequelize.getQueryInterface().describeTable('demandes_ramassage');
    const pickupWorkflowMigrations = {
      stock_id: { type: require('sequelize').DataTypes.INTEGER, allowNull: true },
      frais_ramassage: { type: require('sequelize').DataTypes.DECIMAL(10, 2), allowNull: true },
      reception_confirmee_livreur: { type: require('sequelize').DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
      reception_date_livreur: { type: require('sequelize').DataTypes.DATE, allowNull: true },
      stock_valide_le: { type: require('sequelize').DataTypes.DATE, allowNull: true },
      frais_ramassage_encaisse: { type: require('sequelize').DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
      ramassage_confirme_le: { type: require('sequelize').DataTypes.DATE, allowNull: true },
      transfert_statut: { type: require('sequelize').DataTypes.STRING(50), allowNull: false, defaultValue: 'aucun' },
      transfert_vers_livreur_id: { type: require('sequelize').DataTypes.INTEGER, allowNull: true },
      transfert_depuis_livreur_id: { type: require('sequelize').DataTypes.INTEGER, allowNull: true },
      transfert_motif: { type: require('sequelize').DataTypes.STRING(255), allowNull: true },
      transfert_date: { type: require('sequelize').DataTypes.DATE, allowNull: true },
    };
    for (const [column, definition] of Object.entries(pickupWorkflowMigrations)) {
      if (!pickupWorkflowColumns[column]) {
        await sequelize.getQueryInterface().addColumn('demandes_ramassage', column, definition);
      }
    }
    const stockColumns = await sequelize.getQueryInterface().describeTable('stocks');
    if (!stockColumns.photo_paths) {
      await sequelize.getQueryInterface().addColumn('stocks', 'photo_paths', { type: require('sequelize').DataTypes.JSON, allowNull: true });
    }
    await sequelize.getQueryInterface().changeColumn('demandes_ramassage', 'statut', {
      type: require('sequelize').DataTypes.ENUM('en_attente', 'ramasse', 'annule', 'refusee'),
      allowNull: true,
      defaultValue: 'en_attente',
    });

    // Type d'opération financière étendu
    try {
      await sequelize.getQueryInterface().changeColumn('operations_financieres', 'type', {
        type: require('sequelize').DataTypes.STRING(50),
        allowNull: false,
      });
    } catch (_) {}

    // Colonnes pour livraisons (réception & transferts)
    const livraisonCols = await sequelize.getQueryInterface().describeTable('livraisons');
    if (!livraisonCols.date_souhaitee) {
      await sequelize.getQueryInterface().addColumn('livraisons', 'date_souhaitee', { type: require('sequelize').DataTypes.DATEONLY, allowNull: true });
    }
    if (!livraisonCols.date_attribution) {
      await sequelize.getQueryInterface().addColumn('livraisons', 'date_attribution', { type: require('sequelize').DataTypes.DATE, allowNull: true });
    }
    if (!livraisonCols.articles) {
      await sequelize.getQueryInterface().addColumn('livraisons', 'articles', { type: require('sequelize').DataTypes.JSON, allowNull: true });
    }
    if (!livraisonCols.reception_confirmee_livreur) {
      await sequelize.getQueryInterface().addColumn('livraisons', 'reception_confirmee_livreur', { type: require('sequelize').DataTypes.BOOLEAN, defaultValue: false });
    }
    if (!livraisonCols.reception_date_livreur) {
      await sequelize.getQueryInterface().addColumn('livraisons', 'reception_date_livreur', { type: require('sequelize').DataTypes.DATE, allowNull: true });
    }
    if (!livraisonCols.transfert_statut) {
      await sequelize.getQueryInterface().addColumn('livraisons', 'transfert_statut', { type: require('sequelize').DataTypes.STRING(50), defaultValue: 'aucun' });
    }
    if (!livraisonCols.transfert_vers_livreur_id) {
      await sequelize.getQueryInterface().addColumn('livraisons', 'transfert_vers_livreur_id', { type: require('sequelize').DataTypes.INTEGER, allowNull: true });
    }
    if (!livraisonCols.transfert_depuis_livreur_id) {
      await sequelize.getQueryInterface().addColumn('livraisons', 'transfert_depuis_livreur_id', { type: require('sequelize').DataTypes.INTEGER, allowNull: true });
    }
    if (!livraisonCols.transfert_motif) {
      await sequelize.getQueryInterface().addColumn('livraisons', 'transfert_motif', { type: require('sequelize').DataTypes.STRING(255), allowNull: true });
    }
    if (!livraisonCols.transfert_date) {
      await sequelize.getQueryInterface().addColumn('livraisons', 'transfert_date', { type: require('sequelize').DataTypes.DATE, allowNull: true });
    }

    // Colonnes pour livreurs (salaires & commissions)
    const livreurCols = await sequelize.getQueryInterface().describeTable('livreurs');
    if (!livreurCols.salaire_actif) {
      await sequelize.getQueryInterface().addColumn('livreurs', 'salaire_actif', { type: require('sequelize').DataTypes.BOOLEAN, defaultValue: false });
    }
    if (!livreurCols.commission_active) {
      await sequelize.getQueryInterface().addColumn('livreurs', 'commission_active', { type: require('sequelize').DataTypes.BOOLEAN, defaultValue: true });
    }
    if (!livreurCols.solde_commissions) {
      await sequelize.getQueryInterface().addColumn('livreurs', 'solde_commissions', { type: require('sequelize').DataTypes.DECIMAL(10, 2), defaultValue: 0.0 });
    }

    const { TransfertStockLivreur } = require('./models');
    const operationColumns = await sequelize.getQueryInterface().describeTable('operations_financieres');
    if (!operationColumns.date_validation) {
      await sequelize.getQueryInterface().addColumn('operations_financieres', 'date_validation', { type: require('sequelize').DataTypes.DATE, allowNull: true });
    }
    if (!operationColumns.solde_avant) {
      await sequelize.getQueryInterface().addColumn('operations_financieres', 'solde_avant', { type: require('sequelize').DataTypes.DECIMAL(12, 2), allowNull: true });
    }
    if (!operationColumns.solde_apres) {
      await sequelize.getQueryInterface().addColumn('operations_financieres', 'solde_apres', { type: require('sequelize').DataTypes.DECIMAL(12, 2), allowNull: true });
    }
    if (TransfertStockLivreur && typeof TransfertStockLivreur.sync === 'function') {
      await TransfertStockLivreur.sync();
    }

    const { initCronJobs } = require('./services/cron.service');
    initCronJobs();

    server.listen(PORT, () => {
      console.log(`🚀 Serveur DANNI EXPRESS démarré sur le port ${PORT}`);
      console.log(`📡 URL API: http://localhost:${PORT}/api`);
    });
  } catch (err) {
    console.error('❌ Erreur de démarrage du serveur:', err.message);
  }
}

startServer();
