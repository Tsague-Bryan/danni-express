const { DataTypes, Model } = require('sequelize');
const sequelize = require('../config/database');

class Message extends Model {}

Message.init(
  {
    id: {
      type: DataTypes.INTEGER,
      autoIncrement: true,
      primaryKey: true,
    },
    expediteur_id: {
      type: DataTypes.INTEGER,
      allowNull: false,
    },
    destinataire_id: {
      type: DataTypes.INTEGER,
      allowNull: true,
    },
    partenaire_id: {
      type: DataTypes.INTEGER,
      allowNull: true,
    },
    livraison_id: {
      type: DataTypes.INTEGER,
      allowNull: true,
    },
    demande_ramassage_id: {
      type: DataTypes.INTEGER,
      allowNull: true,
    },
    livreur_conversation_id: {
      type: DataTypes.INTEGER,
      allowNull: true,
    },
    contenu: {
      type: DataTypes.TEXT,
      allowNull: false,
    },
    pieces_jointes: {
      type: DataTypes.JSON,
      allowNull: true,
    },
    lu: {
      type: DataTypes.BOOLEAN,
      defaultValue: false,
    },
  },
  {
    sequelize,
    modelName: 'Message',
    tableName: 'messages',
  }
);

module.exports = Message;
