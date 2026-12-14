const { Op } = require('sequelize');
const { VersementSalaire, CommissionChauffeur, OperationFinanciere } = require('../models');

async function calculerCaissesLivreur(livreurId, transaction = null) {
  const [versements, commissions, retraits] = await Promise.all([
    VersementSalaire.findAll({ where: { livreur_id: livreurId }, attributes: ['id', 'montant', 'statut', 'reference_paiement', 'date_versement'], transaction }),
    CommissionChauffeur.findAll({ where: { livreur_id: livreurId, statut: { [Op.in]: ['valide', 'paye'] } }, attributes: ['id', 'montant', 'date'], transaction }),
    OperationFinanciere.findAll({
      where: { livreur_id: livreurId, type: 'retrait_commission_livreur', statut: { [Op.in]: ['valide', 'en_attente'] } },
      attributes: ['id', 'montant', 'statut', 'date_validation', 'created_at'],
      transaction,
    }),
  ]);

  const estRetraitGlobal = (v) => String(v.reference_paiement || '').startsWith('retrait-global:');
  const versementParRetrait = new Map(versements.filter(estRetraitGlobal).map((v) => [v.reference_paiement, v]));
  const evenements = [
    ...commissions.map((v) => ({ id: `commission-${v.id}`, date: v.date, type: 'commission', montant: Number(v.montant) })),
    ...versements
      .filter((v) => v.statut === 'paye' && !estRetraitGlobal(v))
      .map((v) => ({ id: `salary-${v.id}`, date: v.date_versement, type: 'salaire', montant: Number(v.montant) })),
    ...retraits
      .filter((op) => op.statut === 'valide')
      .map((op) => {
        const salaire = versementParRetrait.get(`retrait-global:${op.id}`);
        const salairePart = salaire?.statut === 'paye' ? Number(salaire.montant || 0) : 0;
        return { id: `gain-${op.id}`, date: op.date_validation || op.created_at, type: 'retrait', commissionPart: Math.max(0, Number(op.montant) - salairePart), salairePart };
      }),
  ].sort((a, b) => new Date(a.date) - new Date(b.date));

  let salaire = 0;
  let commission = 0;
  const compensations = [];
  let currentEvent = null;
  const compenserDette = (date) => {
    if (commission < 0 && salaire > 0) {
      const compensation = Math.min(salaire, -commission);
      salaire -= compensation;
      commission += compensation;
      if (compensation > 0) compensations.push({ date, montant: compensation, afterEventId: currentEvent?.id || null });
    }
  };

  for (const event of evenements) {
    currentEvent = event;
    if (event.type === 'commission') commission += event.montant;
    else if (event.type === 'salaire') salaire += event.montant;
    else {
      commission -= event.commissionPart;
      salaire -= event.salairePart;
    }
    compenserDette(event.date);
  }

  const retraitsEnAttente = retraits.filter((op) => op.statut === 'en_attente');
  const reserve = retraitsEnAttente.reduce((totaux, op) => {
    const ligneSalaire = versementParRetrait.get(`retrait-global:${op.id}`);
    const salairePart = ligneSalaire?.statut === 'en_attente' ? Number(ligneSalaire.montant || 0) : 0;
    totaux.salaire += salairePart;
    totaux.commission += Math.max(0, Number(op.montant) - salairePart);
    return totaux;
  }, { salaire: 0, commission: 0 });

  return { salaire, commission, salaireReserve: reserve.salaire, commissionReservee: reserve.commission, compensations };
}

module.exports = { calculerCaissesLivreur };
