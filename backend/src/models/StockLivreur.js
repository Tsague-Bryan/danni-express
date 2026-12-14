const { DataTypes, Model } = require('sequelize');
const sequelize = require('../config/database');

class StockLivreur extends Model {}

StockLivreur.init(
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
      defaultValue: 0,
    },
    quantite_allouee_cumul: {
      type: DataTypes.INTEGER,
      allowNull: false,
      defaultValue: 0,
    },
    quantite_livree: {
      type: DataTypes.INTEGER,
      allowNull: false,
      defaultValue: 0,
    },
    derniere_attribution: {
      type: DataTypes.DATE,
      allowNull: true,
    },
  },
  {
    sequelize,
    modelName: 'StockLivreur',
    tableName: 'stocks_livreurs',
  }
);

module.exports = StockLivreur;
