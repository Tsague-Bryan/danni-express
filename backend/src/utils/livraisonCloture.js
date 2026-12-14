const { Op } = require('sequelize');
const { OperationFinanciere } = require('../models');

const STATUTS_CLOTURE = ['livre', 'echec', 'annulee', 'retourne'];

function estCloturee(statut) {
  return STATUTS_CLOTURE.includes(statut);
}

async function operationsDejaEnregistrees(livraisonId, transaction) {
  const existing = await OperationFinanciere.findOne({
    where: {
      livraison_id: livraisonId,
      type: { [Op.in]: ['cod_collecte', 'frais_livraison', 'frais_expedition'] },
      statut: { [Op.ne]: 'annule' },
    },
    transaction,
    lock: transaction ? transaction.LOCK.UPDATE : undefined,
  });
  return Boolean(existing);
}

module.exports = { STATUTS_CLOTURE, estCloturee, operationsDejaEnregistrees };
