const { DataTypes, Model } = require('sequelize');
const sequelize = require('../config/database');

class Livreur extends Model {}

Livreur.init(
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
    telephone: {
      type: DataTypes.STRING(50),
      allowNull: true,
    },
    type_vehicule: {
      type: DataTypes.ENUM('moto', 'voiture', 'camionnette', 'velo'),
      defaultValue: 'moto',
    },
    numero_permis: {
      type: DataTypes.STRING(100),
      allowNull: true,
    },
    permis_path: {
      type: DataTypes.STRING(255),
      allowNull: true,
    },
    zones_couverture: {
      type: DataTypes.STRING(255),
      allowNull: true,
    },
    disponible: {
      type: DataTypes.BOOLEAN,
      defaultValue: true,
    },
    note_moyenne: {
      type: DataTypes.DECIMAL(3, 2),
      defaultValue: 5.0,
    },
    nb_livraisons: {
      type: DataTypes.INTEGER,
      defaultValue: 0,
    },
    salaire_actif: {
      type: DataTypes.BOOLEAN,
      defaultValue: false,
    },
    salaire_fixe: {
      type: DataTypes.DECIMAL(10, 2),
      defaultValue: 75000.0,
    },
    commission_active: {
      type: DataTypes.BOOLEAN,
      defaultValue: true,
    },
    commission_fixe: {
      type: DataTypes.DECIMAL(10, 2),
      defaultValue: 500.0,
    },
    solde_commissions: {
      type: DataTypes.DECIMAL(10, 2),
      defaultValue: 0.0,
    },
    moto_matricule: {
      type: DataTypes.STRING(100),
      defaultValue: 'Moto #04',
    },
    batterie_pct: {
      type: DataTypes.INTEGER,
      defaultValue: 92,
    },
    zone_affectee: {
      type: DataTypes.STRING(150),
      defaultValue: 'Zone Douala Nord',
    },
  },
  {
    sequelize,
    modelName: 'Livreur',
    tableName: 'livreurs',
  }
);

module.exports = Livreur;
