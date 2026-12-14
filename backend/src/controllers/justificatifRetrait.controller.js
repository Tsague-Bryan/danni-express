const { OperationFinanciere } = require('../models');
const { getIO } = require('../config/socket');

async function ajouterJustificatifRetrait(req, res) {
  try {
    if (!req.file) return res.status(400).json({ message: 'Sélectionnez une capture de dépôt.' });
    const operation = await OperationFinanciere.findOne({ where: { id: req.params.id, type: 'reversement_partenaire' } });
    if (!operation) return res.status(404).json({ message: 'Demande de retrait introuvable.' });
    await operation.update({ justificatif_path: `/uploads/${req.file.filename}` });
    const io = getIO();
    if (io) {
      if (operation.partenaire_id) io.to(`partenaire_${operation.partenaire_id}`).emit('finances_partenaire_mises_a_jour');
      io.to('admin').emit('retraits_mis_a_jour');
      io.to('dispatch').emit('retraits_mis_a_jour');
    }
    return res.json({ message: 'Capture de dépôt enregistrée.', operation });
  } catch (err) {
    console.error('Erreur justificatif retrait partenaire:', err);
    return res.status(500).json({ message: 'Impossible d’enregistrer la capture.' });
  }
}

module.exports = { ajouterJustificatifRetrait };
