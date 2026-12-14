const fs = require('fs');
const path = require('path');

const filePath = path.join(__dirname, '../controllers/admin.controller.js');
let code = fs.readFileSync(filePath, 'utf8');

const target = 'module.exports = {';

const newCode = `async function modifierUtilisateur(req, res) {
  try {
    const { id } = req.params;
    const { nom, email, role, statut, telephone, mot_de_passe } = req.body;
    const user = await User.findByPk(id, {
      include: [
        { model: Partenaire, as: 'partenaire' },
        { model: Livreur, as: 'livreur' },
      ],
    });
    if (!user) return res.status(404).json({ message: 'Utilisateur introuvable.' });

    if (nom) user.nom = nom.trim();
    if (email) user.email = email.trim().toLowerCase();
    if (role) user.role = role;
    if (statut) user.statut = statut;
    if (mot_de_passe && mot_de_passe.trim()) {
      user.mot_de_passe = mot_de_passe.trim();
    }
    await user.save();

    if (telephone) {
      if (user.role === 'livreur' && user.livreur) {
        await user.livreur.update({ telephone: telephone.trim() });
      } else if (user.role === 'partenaire' && user.partenaire) {
        await user.partenaire.update({ telephone: telephone.trim() });
      }
    }

    const updatedUser = await User.findByPk(id, {
      include: [
        { model: Partenaire, as: 'partenaire' },
        { model: Livreur, as: 'livreur' },
      ],
    });

    return res.json({ message: 'Compte mis à jour avec succès.', user: updatedUser });
  } catch (err) {
    console.error('Erreur modifierUtilisateur:', err);
    return res.status(500).json({ message: 'Erreur lors de la modification du compte.', error: err.message });
  }
}

async function getParametres(req, res) {
  try {
    const params = await Parametre.findAll();
    const map = {};
    params.forEach((p) => {
      map[p.cle] = p.valeur;
    });

    let grilleTarifs = null;
    try {
      if (map.grille_tarifs) grilleTarifs = JSON.parse(map.grille_tarifs);
    } catch (e) {
      grilleTarifs = null;
    }

    return res.json({
      assistance_whatsapp: map.assistance_whatsapp || '+237 600 00 00 00',
      prix_livraison_base: Number(map.prix_livraison_base || 1500),
      grille_tarifs: grilleTarifs || {
        standard: 1500,
        express: 2500,
        ramassage: 1000,
        expedition: 3500,
        zones: {
          Douala: 1500,
          Yaoundé: 3500,
          Bafoussam: 4000,
        },
      },
    });
  } catch (err) {
    console.error('Erreur getParametres:', err);
    return res.status(500).json({ message: 'Erreur chargement des paramètres.' });
  }
}

async function updateParametres(req, res) {
  try {
    const { assistance_whatsapp, prix_livraison_base, grille_tarifs } = req.body;

    if (assistance_whatsapp !== undefined) {
      await Parametre.upsert({
        cle: 'assistance_whatsapp',
        valeur: String(assistance_whatsapp).trim(),
        description: 'Numéro WhatsApp pour le support et assistance client Danni Express',
      });
    }

    if (prix_livraison_base !== undefined) {
      await Parametre.upsert({
        cle: 'prix_livraison_base',
        valeur: String(Number(prix_livraison_base) || 1500),
        description: 'Prix de base initial de livraison standard',
      });
    }

    if (grille_tarifs !== undefined) {
      const payloadStr = typeof grille_tarifs === 'object' ? JSON.stringify(grille_tarifs) : String(grille_tarifs);
      await Parametre.upsert({
        cle: 'grille_tarifs',
        valeur: payloadStr,
        description: 'Grille tarifaire dynamique par type et par zone',
      });
    }

    return res.json({ message: 'Paramètres mis à jour avec succès.' });
  } catch (err) {
    console.error('Erreur updateParametres:', err);
    return res.status(500).json({ message: 'Erreur enregistrement des paramètres.', error: err.message });
  }
}

module.exports = {
  modifierUtilisateur,
  getParametres,
  updateParametres,`;

if (!code.includes('modifierUtilisateur')) {
  code = code.replace(target, newCode);
  fs.writeFileSync(filePath, code, 'utf8');
  console.log('admin.controller.js patched successfully!');
} else {
  console.log('Already contains modifierUtilisateur');
}
