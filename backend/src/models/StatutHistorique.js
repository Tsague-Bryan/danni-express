const { DataTypes, Model } = require('sequelize');
const sequelize = require('../config/database');

class StatutHistorique extends Model {}

StatutHistorique.init(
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
    statut_avant: {
      type: DataTypes.STRING(50),
      allowNull: true,
    },
    statut_apres: {
      type: DataTypes.STRING(50),
      allowNull: false,
    },
    cree_par: {
      type: DataTypes.INTEGER,
      allowNull: true,
      // La base existante appelle cette colonne `change_par`.
      field: 'change_par',
    },
    commentaire: {
      type: DataTypes.TEXT,
      allowNull: true,
    },
  },
  {
    sequelize,
    modelName: 'StatutHistorique',
    tableName: 'statuts_historique',
    // La table historique ne contient pas de colonne updated_at.
    timestamps: true,
    createdAt: 'created_at',
    updatedAt: false,
  }
);

module.exports = StatutHistorique;
