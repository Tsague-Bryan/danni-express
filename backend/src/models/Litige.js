const { DataTypes, Model } = require('sequelize');
const sequelize = require('../config/database');

class Litige extends Model {}

Litige.init(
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
    commentaire_id: {
      type: DataTypes.INTEGER,
      allowNull: true,
    },
    motif: {
      type: DataTypes.TEXT,
      allowNull: false,
    },
    statut: {
      type: DataTypes.ENUM('ouvert', 'en_cours', 'resolu', 'rejete'),
      defaultValue: 'ouvert',
    },
    resolution: {
      type: DataTypes.TEXT,
      allowNull: true,
    },
    montant_compensation: {
      type: DataTypes.DECIMAL(10, 2),
      defaultValue: 0.0,
    },
  },
  {
    sequelize,
    modelName: 'Litige',
    tableName: 'litiges',
  }
);

module.exports = Litige;
