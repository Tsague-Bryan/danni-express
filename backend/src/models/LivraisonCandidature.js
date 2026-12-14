const { DataTypes, Model } = require('sequelize');
const sequelize = require('../config/database');

class LivraisonCandidature extends Model {}

LivraisonCandidature.init(
  {
    id: {
      type: DataTypes.INTEGER,
      autoIncrement: true,
      primaryKey: true,
    },
    livraison_id: {
      type: DataTypes.INTEGER,
      allowNull: false,
    },
    livreur_id: {
      type: DataTypes.INTEGER,
      allowNull: false,
    },
    accepte: {
      type: DataTypes.BOOLEAN,
      defaultValue: true,
    },
  },
  {
    sequelize,
    modelName: 'LivraisonCandidature',
    tableName: 'livraison_candidatures',
  }
);

module.exports = LivraisonCandidature;
