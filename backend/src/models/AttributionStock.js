const { DataTypes, Model } = require('sequelize');
const sequelize = require('../config/database');

class AttributionStock extends Model {}

AttributionStock.init(
  {
    id: {
      type: DataTypes.INTEGER,
      autoIncrement: true,
      primaryKey: true,
    },
    stock_id: {
      type: DataTypes.INTEGER,
      allowNull: false,
    },
    livreur_id: {
      type: DataTypes.INTEGER,
      allowNull: false,
    },
    quantite: {
      type: DataTypes.INTEGER,
      allowNull: false,
      defaultValue: 1,
    },
    statut: {
      type: DataTypes.ENUM('en_attente', 'confirme', 'refuse'),
      defaultValue: 'en_attente',
    },
    motif: {
      type: DataTypes.STRING(255),
      allowNull: true,
    },
    cree_par: {
      type: DataTypes.INTEGER,
      allowNull: true,
    },
    date_attribution: {
      type: DataTypes.DATE,
      defaultValue: DataTypes.NOW,
    },
    date_confirmation: {
      type: DataTypes.DATE,
      allowNull: true,
    },
  },
  {
    sequelize,
    modelName: 'AttributionStock',
    tableName: 'attributions_stock',
  }
);

module.exports = AttributionStock;
