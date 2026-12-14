const { DataTypes, Model } = require('sequelize');
const sequelize = require('../config/database');

class Parametre extends Model {}

Parametre.init(
  {
    id: {
      type: DataTypes.INTEGER,
      autoIncrement: true,
      primaryKey: true,
    },
    cle: {
      type: DataTypes.STRING(100),
      allowNull: false,
      unique: true,
    },
    valeur: {
      type: DataTypes.TEXT,
      allowNull: false,
    },
    description: {
      type: DataTypes.TEXT,
      allowNull: true,
    },
  },
  {
    sequelize,
    modelName: 'Parametre',
    tableName: 'parametres',
    timestamps: true,
    underscored: true,
  }
);

module.exports = Parametre;
