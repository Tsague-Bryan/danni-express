require('dotenv').config();
const { User, Partenaire, Livreur, sequelize } = require('../models');

async function seedSystemAccounts() {
  try {
    await sequelize.authenticate();
    console.log('Connexion BDD réussie.');

    await sequelize.sync();

    // 1. Super Admin
    const adminEmail = process.env.ADMIN_EMAIL || 'admin@danniexpress.cm';
    const adminPassword = process.env.ADMIN_PASSWORD || 'AdminDanni2024!';
    let admin = await User.findOne({ where: { email: adminEmail } });
    if (!admin) {
      admin = await User.create({
        nom: 'Super Admin Danni Express',
        email: adminEmail,
        mot_de_passe: adminPassword,
        role: 'admin',
        statut: 'actif',
      });
      console.log('✅ Compte admin prêt :', adminEmail);
    }

    // 2. Dispatch Prédéfini
    const dispatchEmail = 'dispatch@danniexpress.cm';
    const dispatchPassword = 'Dispatch2024!';
    let dispatch = await User.findOne({ where: { email: dispatchEmail } });
    if (!dispatch) {
      dispatch = await User.create({
        nom: 'Gestionnaire Dispatch',
        email: dispatchEmail,
        mot_de_passe: dispatchPassword,
        role: 'dispatch',
        statut: 'actif',
      });
      console.log('✅ Compte dispatch prêt :', dispatchEmail);
    }

    // 3. Magasinier / Gestionnaire de stock Prédéfini
    const magasinEmail = 'magasin@danniexpress.cm';
    const magasinPassword = 'Magasin2024!';
    let magasinier = await User.findOne({ where: { email: magasinEmail } });
    if (!magasinier) {
      magasinier = await User.create({
        nom: 'Gestionnaire Stock & Magasin',
        email: magasinEmail,
        mot_de_passe: magasinPassword,
        role: 'magasinier',
        statut: 'actif',
      });
      console.log('✅ Compte magasinier prêt :', magasinEmail);
    } else if (magasinier.role !== 'magasinier') {
      await magasinier.update({ role: 'magasinier', statut: 'actif' });
      console.log('✅ Rôle magasinier mis à jour pour :', magasinEmail);
    }
    if (magasinier?.nom === 'Gestionnaire Stock & Magasin Hub Akwa') {
      await magasinier.update({ nom: 'Gestionnaire Stock & Magasin' });
    }

    // Clean up dummy demo partner and driver if they were seeded earlier
    const demoPartenaire = await User.findOne({ where: { email: 'partenaire@danniexpress.cm' } });
    if (demoPartenaire) {
      await Partenaire.destroy({ where: { user_id: demoPartenaire.id } });
      await demoPartenaire.destroy();
      console.log('🧹 Ancien compte démo partenaire supprimé.');
    }

    const demoLivreur = await User.findOne({ where: { email: 'livreur@danniexpress.cm' } });
    if (demoLivreur) {
      await Livreur.destroy({ where: { user_id: demoLivreur.id } });
      await demoLivreur.destroy();
      console.log('🧹 Ancien compte démo livreur supprimé.');
    }

    console.log('\n=== COMPTES SYSTÈME PRÉDÉFINIS CONFIGURÉS ===');
    console.log('Admin: admin@danniexpress.cm');
    console.log('Dispatch: dispatch@danniexpress.cm');
    console.log('Magasinier: magasin@danniexpress.cm (Pass: Magasin2024!)');
  } catch (err) {
    console.error('Erreur lors du seeding:', err.message);
  } finally {
    process.exit();
  }
}

seedSystemAccounts();
