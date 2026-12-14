const { DataTypes, Model } = require('sequelize');
const sequelize = require('../config/database');

class Partenaire extends Model {}

Partenaire.init(
  {
    id: {
      type: DataTypes.INTEGER,
      autoIncrement: true,
      primaryKey: true,
    },
    user_id: {
      type: DataTypes.INTEGER,
      allowNull: false,
    },
    raison_sociale: {
      type: DataTypes.STRING(200),
      allowNull: true,
    },
    telephone: {
      type: DataTypes.STRING(50),
      allowNull: true,
    },
    adresse: {
      type: DataTypes.STRING(255),
      allowNull: true,
    },
    ville: {
      type: DataTypes.STRING(100),
      allowNull: true,
    },
    type_activite: {
      type: DataTypes.STRING(100),
      allowNull: true,
    },
    description_activite: {
      type: DataTypes.TEXT,
      allowNull: true,
    },
    document_path: {
      type: DataTypes.STRING(255),
      allowNull: true,
    },
  },
  {
    sequelize,
    modelName: 'Partenaire',
    tableName: 'partenaires',
  }
);

module.exports = Partenaire;
