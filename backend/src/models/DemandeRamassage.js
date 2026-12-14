const { DataTypes, Model } = require('sequelize');
const sequelize = require('../config/database');

class DemandeRamassage extends Model {}

DemandeRamassage.init(
  {
    id: {
      type: DataTypes.INTEGER,
      autoIncrement: true,
      primaryKey: true,
    },
    partenaire_id: {
      type: DataTypes.INTEGER,
      allowNull: false,
    },
    stock_id: {
      type: DataTypes.INTEGER,
      allowNull: true,
    },
    nom_produit: {
      type: DataTypes.STRING(200),
      allowNull: false,
    },
    telephone: {
      type: DataTypes.STRING(50),
      allowNull: false,
    },
    ville: {
      type: DataTypes.STRING(100),
      allowNull: false,
    },
    quantite: {
      type: DataTypes.INTEGER,
      allowNull: false,
    },
    nature_stock: {
      type: DataTypes.STRING(150),
      allowNull: true,
    },
    prix_unitaire: {
      type: DataTypes.DECIMAL(10, 2),
      allowNull: false,
      defaultValue: 0.0,
    },
    date_ramassage: {
      type: DataTypes.DATEONLY,
      allowNull: true,
    },
    livreur_id: {
      type: DataTypes.INTEGER,
      allowNull: true,
    },
    transfert_statut: {
      type: DataTypes.STRING(50),
      allowNull: false,
      defaultValue: 'aucun',
    },
    transfert_vers_livreur_id: {
      type: DataTypes.INTEGER,
      allowNull: true,
    },
    transfert_depuis_livreur_id: {
      type: DataTypes.INTEGER,
      allowNull: true,
    },
    transfert_motif: {
      type: DataTypes.STRING(255),
      allowNull: true,
    },
    transfert_date: {
      type: DataTypes.DATE,
      allowNull: true,
    },
    frais_ramassage: {
      type: DataTypes.DECIMAL(10, 2),
      allowNull: true,
    },
    reception_confirmee_livreur: {
      type: DataTypes.BOOLEAN,
      allowNull: false,
      defaultValue: false,
    },
    reception_date_livreur: {
      type: DataTypes.DATE,
      allowNull: true,
    },
    frais_ramassage_encaisse: {
      type: DataTypes.BOOLEAN,
      allowNull: false,
      defaultValue: false,
    },
    ramassage_confirme_le: {
      type: DataTypes.DATE,
      allowNull: true,
    },
    stock_cree: {
      type: DataTypes.BOOLEAN,
      allowNull: false,
      defaultValue: false,
    },
    stock_valide_le: {
      type: DataTypes.DATE,
      allowNull: true,
    },
    heure_ramassage: {
      type: DataTypes.STRING(50),
      allowNull: true,
    },
    photo_path: {
      type: DataTypes.STRING(255),
      allowNull: true,
    },
    photo_paths: {
      type: DataTypes.JSON,
      allowNull: true,
    },
    articles: {
      type: DataTypes.JSON,
      allowNull: true,
    },
    motif_refus: {
      type: DataTypes.STRING(500),
      allowNull: true,
    },
    statut: {
      type: DataTypes.ENUM('en_attente', 'ramasse', 'annule', 'refusee'),
      defaultValue: 'en_attente',
    },
  },
  {
    sequelize,
    modelName: 'DemandeRamassage',
    tableName: 'demandes_ramassage',
  }
);

module.exports = DemandeRamassage;
