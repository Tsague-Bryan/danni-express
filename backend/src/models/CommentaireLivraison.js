const { DataTypes, Model } = require('sequelize');
const sequelize = require('../config/database');

class CommentaireLivraison extends Model {}

CommentaireLivraison.init(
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
    partenaire_id: {
      type: DataTypes.INTEGER,
      allowNull: true,
    },
    note: {
      type: DataTypes.INTEGER,
      defaultValue: 5,
    },
    etat_colis: {
      type: DataTypes.ENUM('bon', 'endommage', 'perdu'),
      defaultValue: 'bon',
    },
    commentaire: {
      type: DataTypes.TEXT,
      allowNull: true,
    },
    litige: {
      type: DataTypes.BOOLEAN,
      defaultValue: false,
    },
    expire_le: {
      type: DataTypes.DATE,
      allowNull: true,
    },
  },
  {
    sequelize,
    modelName: 'CommentaireLivraison',
    tableName: 'commentaires_livraison',
  }
);

module.exports = CommentaireLivraison;
