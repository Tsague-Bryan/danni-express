require('dotenv').config();
const sequelize = require('../config/database');

async function cleanData() {
  try {
    await sequelize.authenticate();
    console.log('Connexion à la base de données établie.');

    // Désactivation temporaire des contraintes de clés étrangères
    await sequelize.query('SET FOREIGN_KEY_CHECKS = 0');

    // Tables opérationnelles à réinitialiser
    const tablesToClean = [
      'commentaires_livraisons',
      'litiges',
      'statuts_historique',
      'operations_financieres',
      'factures',
      'mouvements_stock',
      'livraisons',
      'demandes_ramassage',
      'stocks',
      'messages',
      'notifications'
    ];

    for (const table of tablesToClean) {
      try {
        await sequelize.query(`TRUNCATE TABLE \`${table}\``);
        console.log(`✓ Table vidée : ${table}`);
      } catch (err) {
        // En cas de contrainte empêchant truncate, tenter DELETE FROM
        await sequelize.query(`DELETE FROM \`${table}\``);
        console.log(`✓ Table vidée (via delete) : ${table}`);
      }
    }

    // Réactivation des contraintes de clés étrangères
    await sequelize.query('SET FOREIGN_KEY_CHECKS = 1');

    console.log('\nNettoyage terminé avec succès ! Les données opérationnelles de test ont été supprimées.');
    console.log('Les comptes utilisateurs (Admin, Dispatch, Partenaire, Livreur) sont conservés intacts.');
    process.exit(0);
  } catch (error) {
    console.error('Erreur lors du nettoyage des données :', error);
    process.exit(1);
  }
}

cleanData();
