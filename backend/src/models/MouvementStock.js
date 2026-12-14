const { DataTypes, Model } = require('sequelize');
const sequelize = require('../config/database');

class MouvementStock extends Model {}

MouvementStock.init(
  {
    id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
    stock_id: { type: DataTypes.INTEGER, allowNull: false },
    partenaire_id: { type: DataTypes.INTEGER, allowNull: false },
    livreur_id: { type: DataTypes.INTEGER, allowNull: true },
    livraison_id: { type: DataTypes.INTEGER, allowNull: true },
    type: {
      type: DataTypes.ENUM('entree', 'reservation', 'sortie', 'retour', 'ajustement', 'attribution', 'transfert'),
      allowNull: false,
    },
    quantite: { type: DataTypes.INTEGER, allowNull: false },
    quantite_avant: { type: DataTypes.INTEGER, allowNull: false },
    quantite_apres: { type: DataTypes.INTEGER, allowNull: false },
    motif: { type: DataTypes.STRING(255), allowNull: true },
    justificatif_path: { type: DataTypes.STRING(255), allowNull: true },
    cree_par: { type: DataTypes.INTEGER, allowNull: true },
  },
  { sequelize, modelName: 'MouvementStock', tableName: 'mouvements_stock' }
);

module.exports = MouvementStock;