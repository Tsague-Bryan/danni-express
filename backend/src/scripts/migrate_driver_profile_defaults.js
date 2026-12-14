require('dotenv').config();
const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

async function migrateDriverProfileDefaults() {
  const query = sequelize.getQueryInterface();
  const columns = {
    salaire_fixe: { type: DataTypes.DECIMAL(10, 2), allowNull: true, defaultValue: null },
    commission_fixe: { type: DataTypes.DECIMAL(10, 2), allowNull: true, defaultValue: null },
    moto_matricule: { type: DataTypes.STRING(100), allowNull: true, defaultValue: null },
    batterie_pct: { type: DataTypes.INTEGER, allowNull: true, defaultValue: null },
    zone_affectee: { type: DataTypes.STRING(150), allowNull: true, defaultValue: null },
  };

  try {
    await sequelize.authenticate();
    const existing = await query.describeTable('livreurs');
    for (const [name, definition] of Object.entries(columns)) {
      if (existing[name]) await query.changeColumn('livreurs', name, definition);
    }
    console.log('Defaults fictifs retirés du schéma livreurs. Les valeurs déjà enregistrées ont été conservées.');
  } catch (error) {
    console.error('Échec de la migration des profils livreurs:', error.message);
    process.exitCode = 1;
  } finally {
    await sequelize.close();
  }
}

migrateDriverProfileDefaults();
