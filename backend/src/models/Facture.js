const { DataTypes, Model } = require('sequelize');
const sequelize = require('../config/database');

class Facture extends Model {}

Facture.init(
  {
    id: {
      type: DataTypes.INTEGER,
      autoIncrement: true,
      primaryKey: true,
    },
    numero_facture: {
      type: DataTypes.STRING(100),
      allowNull: false,
      unique: true,
    },
    livraison_id: {
      type: DataTypes.INTEGER,
      allowNull: false,
    },
    partenaire_id: {
      type: DataTypes.INTEGER,
      allowNull: true,
    },
    montant_total: {
      type: DataTypes.DECIMAL(10, 2),
      defaultValue: 0.0,
    },
    statut_paiement: {
      type: DataTypes.ENUM('en_attente', 'paye', 'annule'),
      defaultValue: 'en_attente',
    },
    date_emission: {
      type: DataTypes.DATE,
      defaultValue: DataTypes.NOW,
    },
    pdf_path: {
      type: DataTypes.STRING(255),
      allowNull: true,
    },
  },
  {
    sequelize,
    modelName: 'Facture',
    tableName: 'factures',
  }
);

module.exports = Facture;
