const { OperationFinanciere, Partenaire } = require('../models');
const { sendNotification } = require('./notification.service');

function gainsBalance(operations) {
  return operations.reduce((balance, op) => {
    const amount = Number(op.montant || 0);
    if (['cod_collecte', 'versement_recouvrement'].includes(op.type) && op.sens === 'credit') return balance + amount;
    if (['frais_expedition', 'frais_livraison', 'reversement_partenaire'].includes(op.type) && op.statut === 'valide') return balance - amount;
    if (op.type === 'ajustement_partenaire' && op.statut === 'valide') return balance + (op.sens === 'credit' ? amount : -amount);
    return balance;
  }, 0);
}

async function notifyPartnerDebtTransition(partenaireId, livraisonId) {
  if (!partenaireId || !livraisonId) return;
  const [partner, operations] = await Promise.all([
    Partenaire.findByPk(partenaireId),
    OperationFinanciere.findAll({ where: { partenaire_id: partenaireId, statut: 'valide' } }),
  ]);
  if (!partner?.user_id) return;
  const before = gainsBalance(operations.filter((op) => Number(op.livraison_id) !== Number(livraisonId)));
  const after = gainsBalance(operations);
  await notifyPartnerDebtBalanceChange(partenaireId, before, after);
}

async function notifyPartnerDebtBalanceChange(partenaireId, before, after) {
  if (!partenaireId) return;
  const partner = await Partenaire.findByPk(partenaireId);
  if (!partner?.user_id) return;
  if (before < 0 && after >= 0) {
    await sendNotification({ destinataire_id: partner.user_id, type: 'finance', titre: 'Dette de caisse régularisée', message: `Votre caisse a été créditée et votre dette est réglée. Votre solde est maintenant de ${after.toLocaleString('fr-FR')} FCFA.` });
  } else if (before >= 0 && after < 0) {
    await sendNotification({ destinataire_id: partner.user_id, type: 'finance', titre: 'Solde débiteur dans votre caisse gains', urgent: true, message: `Les frais appliqués dépassent les sommes disponibles. Votre solde est débiteur de ${Math.abs(after).toLocaleString('fr-FR')} FCFA; les prochains gains le compenseront automatiquement.` });
  }
}

module.exports = { gainsBalance, notifyPartnerDebtTransition, notifyPartnerDebtBalanceChange };
