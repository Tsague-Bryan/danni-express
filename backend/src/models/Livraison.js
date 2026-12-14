const { DataTypes, Model } = require('sequelize');
const sequelize = require('../config/database');

class Livraison extends Model {}

Livraison.init(
  {
    id: {
      type: DataTypes.INTEGER,
      autoIncrement: true,
      primaryKey: true,
    },
    reference: {
      type: DataTypes.STRING(100),
      allowNull: false,
      unique: true,
    },
    numero_suivi: {
      type: DataTypes.STRING(100),
      allowNull: true,
    },
    source: {
      type: DataTypes.ENUM('partenaire', 'client'),
      defaultValue: 'partenaire',
    },
    type_livraison: {
      type: DataTypes.ENUM('express', 'standard', 'ramassage', 'expedition'),
      defaultValue: 'express',
    },
    partenaire_id: {
      type: DataTypes.INTEGER,
      allowNull: true,
    },
    stock_id: {
      type: DataTypes.INTEGER,
      allowNull: true,
    },
    livreur_id: {
      type: DataTypes.INTEGER,
      allowNull: true,
    },
    produit_nom: {
      type: DataTypes.STRING(200),
      allowNull: true,
    },
    produit_couleur: {
      type: DataTypes.STRING(100),
      allowNull: true,
    },
    photo_colis: {
      type: DataTypes.STRING(255),
      allowNull: true,
    },
    description_colis: {
      type: DataTypes.TEXT,
      allowNull: true,
    },
    articles: {
      type: DataTypes.JSON,
      allowNull: true,
    },
    nom_expediteur: {
      type: DataTypes.STRING(150),
      allowNull: true,
      field: 'expediteur_nom',
    },
    telephone_expediteur: {
      type: DataTypes.STRING(50),
      allowNull: true,
      field: 'expediteur_telephone'
    },
    nom_destinataire: {
      type: DataTypes.STRING(150),
      allowNull: true,
    },
    telephone_destinataire: {
      type: DataTypes.STRING(50),
      allowNull: true,
    },
    ville_destination: {
      type: DataTypes.STRING(100),
      allowNull: true,
    },
    adresse_livraison: {
      type: DataTypes.STRING(255),
      allowNull: true,
    },
    creneau_livraison: {
      type: DataTypes.STRING(100),
      allowNull: true,
    },
    heure_souhaitee: {
      type: DataTypes.STRING(50),
      allowNull: true,
    },
    date_souhaitee: {
      type: DataTypes.DATEONLY,
      allowNull: true,
    },
    date_attribution: {
      type: DataTypes.DATE,
      allowNull: true,
    },
    client_joignable: {
      type: DataTypes.BOOLEAN,
      allowNull: true,
    },
    heure_appel: {
      type: DataTypes.DATE,
      allowNull: true,
    },
    commande_confirmee: {
      type: DataTypes.BOOLEAN,
      defaultValue: false,
    },
    avis_dispatch: {
      type: DataTypes.ENUM('en_attente', 'valide', 'annule'),
      defaultValue: 'en_attente',
    },
    quantite: {
      type: DataTypes.INTEGER,
      defaultValue: 1,
    },
    montant: {
      type: DataTypes.DECIMAL(10, 2),
      defaultValue: 0.0,
    },
    valeur_colis: {
      type: DataTypes.DECIMAL(12, 2),
      defaultValue: 0.0,
    },
    type_colis: {
      type: DataTypes.STRING(100),
      allowNull: true,
    },
    frais_livraison: {
      type: DataTypes.DECIMAL(10, 2),
      defaultValue: 0.0,
    },
    frais_expedition: {
      type: DataTypes.DECIMAL(10, 2),
      defaultValue: 0.0,
    },
    motif_refus: {
      type: DataTypes.STRING(255),
      allowNull: true,
    },
    statut: {
      type: DataTypes.ENUM('en_attente', 'attribuee', 'en_cours', 'livre', 'annulee', 'litige', 'retourne', 'echec'),
      defaultValue: 'en_attente',
    },
    heure_debut: {
      type: DataTypes.DATE,
      allowNull: true,
    },
    heure_fin: {
      type: DataTypes.DATE,
      allowNull: true,
    },
    duree_livraison: {
      type: DataTypes.INTEGER,
      allowNull: true,
    },
    diffusee_a_tous: {
      type: DataTypes.BOOLEAN,
      defaultValue: false,
    },
    sortie_magasin_validee: {
      type: DataTypes.BOOLEAN,
      defaultValue: false,
    },
    sortie_magasin_date: {
      type: DataTypes.DATE,
      allowNull: true,
    },
    sortie_magasin_par: {
      type: DataTypes.INTEGER,
      allowNull: true,
    },
    ville_collecte: {
      type: DataTypes.STRING(100),
      allowNull: true,
      defaultValue: 'Douala',
    },
    adresse_collecte: {
      type: DataTypes.STRING(255),
      allowNull: true, // ou false avec une valeur par défaut
      defaultValue: '',
    },
    reception_confirmee_livreur: {
      type: DataTypes.BOOLEAN,
      defaultValue: false,
    },
    reception_date_livreur: {
      type: DataTypes.DATE,
      allowNull: true,
    },
    transfert_statut: {
      type: DataTypes.ENUM('aucun', 'en_attente', 'accepte', 'refuse'),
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
  },
  {
    sequelize,
    modelName: 'Livraison',
    tableName: 'livraisons',
  }
);

module.exports = Livraison;
