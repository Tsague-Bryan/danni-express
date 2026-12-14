const { DataTypes, Model } = require('sequelize');
const sequelize = require('../config/database');

class ConsommationMoto extends Model {}

ConsommationMoto.init(
  {
    id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
    livreur_id: { type: DataTypes.INTEGER, allowNull: false },
    date: { type: DataTypes.DATEONLY, defaultValue: DataTypes.NOW },
    heure: { type: DataTypes.STRING(20), allowNull: true },
    kilometrage_depart: { type: DataTypes.DECIMAL(10, 2), allowNull: true },
    kilometrage_arrivee: { type: DataTypes.DECIMAL(10, 2), allowNull: true },
    batterie_depart: { type: DataTypes.INTEGER, allowNull: true },
    batterie_arrivee: { type: DataTypes.INTEGER, allowNull: true },
    recharge_effectuee: { type: DataTypes.BOOLEAN, defaultValue: false },
    recharge_montant: { type: DataTypes.DECIMAL(10, 2), defaultValue: 0.0 },
    recharge_kwh: { type: DataTypes.DECIMAL(10, 2), allowNull: true },
    notes: { type: DataTypes.TEXT, allowNull: true },
  },
  { sequelize, modelName: 'ConsommationMoto', tableName: 'consommations_moto', underscored: true }
);

module.exports = ConsommationMoto;
