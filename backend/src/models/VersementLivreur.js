const { DataTypes, Model } = require('sequelize');
const sequelize = require('../config/database');

class VersementLivreur extends Model {}

VersementLivreur.init({
  id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
  livreur_id: { type: DataTypes.INTEGER, allowNull: false },
  montant_recouvrement: { type: DataTypes.DECIMAL(12, 2), allowNull: false, defaultValue: 0 },
  montant_frais: { type: DataTypes.DECIMAL(12, 2), allowNull: false, defaultValue: 0 },
  montant_net: { type: DataTypes.DECIMAL(12, 2), allowNull: false },
  statut: { type: DataTypes.ENUM('en_attente', 'valide', 'refuse'), allowNull: false, defaultValue: 'en_attente' },
  date_demande: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
  date_validation: { type: DataTypes.DATE, allowNull: true },
  cree_par: { type: DataTypes.INTEGER, allowNull: true },
  valide_par: { type: DataTypes.INTEGER, allowNull: true },
  motif_refus: { type: DataTypes.STRING(255), allowNull: true },
  justificatif_path: { type: DataTypes.STRING(255), allowNull: true },
}, { sequelize, modelName: 'VersementLivreur', tableName: 'versements_livreurs', underscored: true });

module.exports = VersementLivreur;
