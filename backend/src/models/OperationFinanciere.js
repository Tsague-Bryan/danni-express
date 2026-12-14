const { DataTypes, Model } = require('sequelize');
const sequelize = require('../config/database');

class OperationFinanciere extends Model {}

OperationFinanciere.init(
  {
    id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
    partenaire_id: { type: DataTypes.INTEGER, allowNull: true },
    livreur_id: { type: DataTypes.INTEGER, allowNull: true },
    livraison_id: { type: DataTypes.INTEGER, allowNull: true },
    type: {
      type: DataTypes.STRING(50),
      allowNull: false,
    },
    sens: { type: DataTypes.ENUM('credit', 'debit'), allowNull: false },
    montant: { type: DataTypes.DECIMAL(12, 2), allowNull: false },
    statut: { type: DataTypes.ENUM('valide', 'en_attente', 'annule'), defaultValue: 'valide' },
    date_validation: { type: DataTypes.DATE, allowNull: true },
    valide_par: { type: DataTypes.INTEGER, allowNull: true },
    solde_avant: { type: DataTypes.DECIMAL(12, 2), allowNull: true },
    solde_apres: { type: DataTypes.DECIMAL(12, 2), allowNull: true },
    motif: { type: DataTypes.STRING(255), allowNull: true },
    motif_refus: { type: DataTypes.STRING(255), allowNull: true },
    refuse_par: { type: DataTypes.INTEGER, allowNull: true },
    justificatif_path: { type: DataTypes.STRING(255), allowNull: true },
    cree_par: { type: DataTypes.INTEGER, allowNull: true },
  },
  { sequelize, modelName: 'OperationFinanciere', tableName: 'operations_financieres' }
);

module.exports = OperationFinanciere;
