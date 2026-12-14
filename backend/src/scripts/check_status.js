require('dotenv').config();
const { sequelize, User, Partenaire, Livreur, Commande, Produit, MouvementStock, OperationCaisse } = require('../models');

async function check() {
  try {
    await sequelize.authenticate();
    console.log('CONNEXION_BDD: OK');

    const users = await User.findAll({ attributes: ['id', 'nom', 'email', 'role', 'statut'] });
    console.log('UTILISATEURS_ACTIFS:');
    users.forEach(u => {
      console.log(` - [${u.role.toUpperCase()}] ${u.nom} (${u.email}) - Statut: ${u.statut}`);
    });

    const nbCommandes = await Commande.count();
    const nbProduits = await Produit.count();
    const nbMouvements = await MouvementStock.count();
    const nbOperations = await OperationCaisse.count();

    console.log('\nETAT_DES_DONNEES:');
    console.log(` - Commandes en base: ${nbCommandes}`);
    console.log(` - Produits / Stock: ${nbProduits}`);
    console.log(` - Mouvements stock: ${nbMouvements}`);
    console.log(` - Operations de caisse: ${nbOperations}`);
    console.log('\nBASE_PROPRE_POUR_PRODUCTION: ' + (nbCommandes === 0 && nbProduits === 0 ? 'OUI' : 'NON'));
  } catch (err) {
    console.error('Erreur:', err.message);
  } finally {
    await sequelize.close();
  }
}

check();
