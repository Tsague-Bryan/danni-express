const { DataTypes, Model } = require('sequelize');
const sequelize = require('../config/database');

class Stock extends Model {}

Stock.init(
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
    nom_produit: {
      type: DataTypes.STRING(200),
      allowNull: false,
    },
    description: {
      type: DataTypes.TEXT,
      allowNull: true,
    },
    quantite_initiale: {
      type: DataTypes.INTEGER,
      allowNull: false,
      defaultValue: 0,
    },
    quantite_disponible: {
      type: DataTypes.INTEGER,
      allowNull: false,
      defaultValue: 0,
    },
    date_entree: {
      type: DataTypes.DATE,
      allowNull: true,
      defaultValue: DataTypes.NOW, // Permet de mettre la date du jour par défaut si omis
    },
    quantite_magasin: {
      type: DataTypes.INTEGER,
      allowNull: false,
      defaultValue: 0,
    },
    quantite_livree: {
      type: DataTypes.INTEGER,
      defaultValue: 0,
    },
    prix_unitaire: {
      type: DataTypes.DECIMAL(10, 2),
      allowNull: false,
      defaultValue: 0.0,
    },
    valeur_totale: {
      type: DataTypes.DECIMAL(12, 2),
      defaultValue: 0.0,
    },
    verrouille: {
      type: DataTypes.BOOLEAN,
      defaultValue: false,
    },
    photo_path: {
      type: DataTypes.STRING(255),
      allowNull: true,
    },
    photo_paths: {
      type: DataTypes.JSON,
      allowNull: true,
    },
  },
  {
    sequelize,
    modelName: 'Stock',
    tableName: 'stocks',
    hooks: {
      beforeSave: (stock) => {
        if (stock.quantite_initiale !== undefined && stock.prix_unitaire !== undefined) {
          stock.valeur_totale = Number(stock.quantite_initiale) * Number(stock.prix_unitaire);
        }
      },
    },
  }
);

module.exports = Stock;
