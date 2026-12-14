const fs = require('fs');
const path = require('path');

const filePath = path.join(__dirname, '../controllers/partenaire.controller.js');
let code = fs.readFileSync(filePath, 'utf8');

const target = 'module.exports = {';

const newCode = `async function updateProfil(req, res) {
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

module.exports = {
  updateProfil,
  updatePassword,`;

if (!code.includes('updateProfil')) {
  code = code.replace(target, newCode);
  fs.writeFileSync(filePath, code, 'utf8');
  console.log('partenaire.controller.js updated successfully!');
} else {
  console.log('Already contains updateProfil');
}
