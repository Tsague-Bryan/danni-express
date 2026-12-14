const { DataTypes, Model } = require('sequelize');
const sequelize = require('../config/database');

class VersementSalaire extends Model {}

VersementSalaire.init(
  {
    id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
    livreur_id: { type: DataTypes.INTEGER, allowNull: false },
    montant: { type: DataTypes.DECIMAL(10, 2), allowNull: false },
    date_versement: { type: DataTypes.DATE, defaultValue: DataTypes.NOW },
    periode: { type: DataTypes.STRING(50), allowNull: true },
    statut: { type: DataTypes.ENUM('paye', 'en_attente', 'annule'), defaultValue: 'paye' },
    mode_paiement: { type: DataTypes.STRING(50), defaultValue: 'Virement / Mobile Money' },
    reference_paiement: { type: DataTypes.STRING(100), allowNull: true },
    justificatif_path: { type: DataTypes.STRING(255), allowNull: true },
    cree_par: { type: DataTypes.INTEGER, allowNull: true },
  },
  { sequelize, modelName: 'VersementSalaire', tableName: 'versements_salaire', underscored: true }
);

module.exports = VersementSalaire;
