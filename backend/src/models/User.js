const { DataTypes, Model } = require('sequelize');
const bcrypt = require('bcrypt');
const sequelize = require('../config/database');

class User extends Model {
  async comparePassword(candidatePassword) {
    return bcrypt.compare(candidatePassword, this.mot_de_passe);
  }
}

User.init(
  {
    id: {
      type: DataTypes.INTEGER,
      autoIncrement: true,
      primaryKey: true,
    },
    nom: {
      type: DataTypes.STRING(150),
      allowNull: false,
    },
    email: {
      type: DataTypes.STRING(150),
      allowNull: false,
      unique: true,
      validate: { isEmail: true },
    },
    mot_de_passe: {
      type: DataTypes.STRING(255),
      allowNull: false,
    },
    role: {
      type: DataTypes.ENUM('admin', 'dispatch', 'partenaire', 'livreur', 'magasinier'),
      allowNull: false,
    },
    statut: {
      type: DataTypes.ENUM('en_attente', 'actif', 'suspendu', 'rejete'),
      defaultValue: 'en_attente',
    },
    valide_par: {
      type: DataTypes.INTEGER,
      allowNull: true,
    },
    refresh_token: {
      type: DataTypes.TEXT,
      allowNull: true,
    },
    derniere_connexion: {
      type: DataTypes.DATE,
      allowNull: true,
    },
  },
  {
    sequelize,
    modelName: 'User',
    tableName: 'users',
    hooks: {
      beforeCreate: async (user) => {
        if (user.mot_de_passe && !user.mot_de_passe.startsWith('$2b$')) {
          user.mot_de_passe = await bcrypt.hash(user.mot_de_passe, 12);
        }
      },
      beforeUpdate: async (user) => {
        if (user.changed('mot_de_passe') && !user.mot_de_passe.startsWith('$2b$')) {
          user.mot_de_passe = await bcrypt.hash(user.mot_de_passe, 12);
        }
      },
    },
  }
);

module.exports = User;
