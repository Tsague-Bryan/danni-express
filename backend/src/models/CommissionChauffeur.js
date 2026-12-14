const { DataTypes, Model } = require('sequelize');
const sequelize = require('../config/database');

class CommissionChauffeur extends Model {}

CommissionChauffeur.init(
  {
    id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
    livreur_id: { type: DataTypes.INTEGER, allowNull: false },
    livraison_id: { type: DataTypes.INTEGER, allowNull: true },
    type_calcul: { type: DataTypes.ENUM('fixe', 'pourcentage', 'par_course'), defaultValue: 'fixe' },
    montant: { type: DataTypes.DECIMAL(10, 2), allowNull: false },
    base_calcul: { type: DataTypes.DECIMAL(10, 2), allowNull: true },
    taux: { type: DataTypes.DECIMAL(5, 2), allowNull: true },
    statut: { type: DataTypes.ENUM('valide', 'en_attente', 'paye'), defaultValue: 'valide' },
    date: { type: DataTypes.DATE, defaultValue: DataTypes.NOW },
    notes: { type: DataTypes.STRING(255), allowNull: true },
  },
  { sequelize, modelName: 'CommissionChauffeur', tableName: 'commissions_chauffeur', underscored: true }
);

module.exports = CommissionChauffeur;
