const { DataTypes, Model } = require('sequelize');
const sequelize = require('../config/database');

class TransfertStockLivreur extends Model {}

TransfertStockLivreur.init(
  {
    id: {
      type: DataTypes.INTEGER,
      autoIncrement: true,
      primaryKey: true,
    },
    expediteur_livreur_id: {
      type: DataTypes.INTEGER,
      allowNull: false,
    },
    destinataire_livreur_id: {
      type: DataTypes.INTEGER,
      allowNull: false,
    },
    stock_id: {
      type: DataTypes.INTEGER,
      allowNull: false,
    },
    quantite: {
      type: DataTypes.INTEGER,
      allowNull: false,
      defaultValue: 1,
    },
    motif: {
      type: DataTypes.STRING(255),
      allowNull: true,
    },
    statut: {
      type: DataTypes.ENUM('en_attente', 'accepte', 'refuse'),
      defaultValue: 'en_attente',
    },
    date_demande: {
      type: DataTypes.DATE,
      defaultValue: DataTypes.NOW,
    },
    date_reponse: {
      type: DataTypes.DATE,
      allowNull: true,
    },
  },
  {
    sequelize,
    modelName: 'TransfertStockLivreur',
    tableName: 'transferts_stock_livreurs',
    underscored: true,
  }
);

module.exports = TransfertStockLivreur;
