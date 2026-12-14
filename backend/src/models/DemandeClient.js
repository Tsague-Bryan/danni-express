const { DataTypes, Model } = require('sequelize');
const sequelize = require('../config/database');

class DemandeClient extends Model {}

DemandeClient.init(
  {
    id: {
      type: DataTypes.INTEGER,
      autoIncrement: true,
      primaryKey: true,
    },
    numero_suivi: {
      type: DataTypes.STRING(100),
      allowNull: false,
      unique: true,
    },
    type: {
      type: DataTypes.ENUM('expedition', 'ramassage'),
      defaultValue: 'expedition',
    },
    expediteur_nom: {
      type: DataTypes.STRING(150),
      allowNull: true,
    },
    expediteur_tel: {
      type: DataTypes.STRING(50),
      allowNull: true,
    },
    ville_depart: {
      type: DataTypes.STRING(100),
      allowNull: true,
    },
    ville_arrivee: {
      type: DataTypes.STRING(100),
      allowNull: true,
    },
    point_a: {
      type: DataTypes.STRING(255),
      allowNull: true,
    },
    point_b: {
      type: DataTypes.STRING(255),
      allowNull: true,
    },
    destinataire_nom: {
      type: DataTypes.STRING(150),
      allowNull: true,
    },
    destinataire_tel: {
      type: DataTypes.STRING(50),
      allowNull: true,
    },
    description_colis: {
      type: DataTypes.TEXT,
      allowNull: true,
    },
    statut: {
      type: DataTypes.ENUM('recue', 'en_cours', 'traitee', 'annulee'),
      defaultValue: 'recue',
    },
  },
  {
    sequelize,
    modelName: 'DemandeClient',
    tableName: 'demandes_clients',
  }
);

module.exports = DemandeClient;
