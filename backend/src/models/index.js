const User = require('./User');
const Partenaire = require('./Partenaire');
const Livreur = require('./Livreur');
const Stock = require('./Stock');
const StockLivreur = require('./StockLivreur');
const MouvementStock = require('./MouvementStock');
const OperationFinanciere = require('./OperationFinanciere');
const DemandeClient = require('./DemandeClient');
const Livraison = require('./Livraison');
const Notification = require('./Notification');
const LivraisonCandidature = require('./LivraisonCandidature');
const StatutHistorique = require('./StatutHistorique');
const CommentaireLivraison = require('./CommentaireLivraison');
const Litige = require('./Litige');
const Facture = require('./Facture');
const Parametre = require('./Parametre');
const DemandeRamassage = require('./DemandeRamassage');
const Message = require('./Message');
const PushSubscription = require('./PushSubscription');
const ConsommationMoto = require('./ConsommationMoto');
const VersementSalaire = require('./VersementSalaire');
const VersementLivreur = require('./VersementLivreur');
const CommissionChauffeur = require('./CommissionChauffeur');
const AttributionStock = require('./AttributionStock');
const TransfertStockLivreur = require('./TransfertStockLivreur');
const sequelize = require('../config/database');

// Associations (models/index.js)
User.hasOne(Partenaire, { foreignKey: 'user_id', as: 'partenaire', constraints: false });
User.hasOne(Livreur, { foreignKey: 'user_id', as: 'livreur', constraints: false });
Livreur.hasMany(VersementLivreur, { foreignKey: 'livreur_id', as: 'versementsCaisse', constraints: false });
VersementLivreur.belongsTo(Livreur, { foreignKey: 'livreur_id', as: 'livreur', constraints: false });
VersementLivreur.belongsTo(User, { foreignKey: 'valide_par', as: 'validateur', constraints: false });
VersementLivreur.belongsTo(User, { foreignKey: 'cree_par', as: 'createur', constraints: false });

Partenaire.belongsTo(User, { foreignKey: 'user_id', as: 'user', constraints: false });
Partenaire.hasMany(Stock, { foreignKey: 'partenaire_id', as: 'stocks', constraints: false });
Partenaire.hasMany(Livraison, { foreignKey: 'partenaire_id', as: 'livraisons', constraints: false });
Partenaire.hasMany(DemandeRamassage, { foreignKey: 'partenaire_id', as: 'demandesRamassage', constraints: false });
Partenaire.hasMany(Message, { foreignKey: 'partenaire_id', as: 'messages', constraints: false });

DemandeRamassage.belongsTo(Partenaire, { foreignKey: 'partenaire_id', as: 'partenaire', constraints: false });
DemandeRamassage.belongsTo(Livreur, { foreignKey: 'livreur_id', as: 'livreur', constraints: false });
DemandeRamassage.belongsTo(Livreur, { foreignKey: 'transfert_vers_livreur_id', as: 'transfertVersLivreur', constraints: false });
DemandeRamassage.belongsTo(Livreur, { foreignKey: 'transfert_depuis_livreur_id', as: 'transfertDepuisLivreur', constraints: false });

Message.belongsTo(User, { foreignKey: 'expediteur_id', as: 'expediteur', constraints: false });
Message.belongsTo(User, { foreignKey: 'destinataire_id', as: 'destinataire', constraints: false });
Message.belongsTo(Partenaire, { foreignKey: 'partenaire_id', as: 'partenaire', constraints: false });
Message.belongsTo(Livraison, { foreignKey: 'livraison_id', as: 'livraison', constraints: false });
Message.belongsTo(DemandeRamassage, { foreignKey: 'demande_ramassage_id', as: 'ramassage', constraints: false });
DemandeRamassage.hasMany(Message, { foreignKey: 'demande_ramassage_id', as: 'messages', constraints: false });

PushSubscription.belongsTo(User, { foreignKey: 'user_id', as: 'user', constraints: false });

Livreur.belongsTo(User, { foreignKey: 'user_id', as: 'user', constraints: false });
Livreur.hasMany(Livraison, { foreignKey: 'livreur_id', as: 'livraisons', constraints: false });

Stock.belongsTo(Partenaire, { foreignKey: 'partenaire_id', as: 'partenaire', constraints: false });
Stock.hasMany(Livraison, { foreignKey: 'stock_id', as: 'livraisons', constraints: false });
Stock.hasMany(MouvementStock, { foreignKey: 'stock_id', as: 'mouvements', constraints: false });
Stock.hasMany(StockLivreur, { foreignKey: 'stock_id', as: 'allocationsLivreurs', constraints: false });

StockLivreur.belongsTo(Stock, { foreignKey: 'stock_id', as: 'stock', constraints: false });
StockLivreur.belongsTo(Livreur, { foreignKey: 'livreur_id', as: 'livreur', constraints: false });

MouvementStock.belongsTo(Stock, { foreignKey: 'stock_id', as: 'stock', constraints: false });
MouvementStock.belongsTo(Partenaire, { foreignKey: 'partenaire_id', as: 'partenaire', constraints: false });
MouvementStock.belongsTo(Livraison, { foreignKey: 'livraison_id', as: 'livraison', constraints: false });

Partenaire.hasMany(OperationFinanciere, { foreignKey: 'partenaire_id', as: 'operationsFinancieres', constraints: false });
Livreur.hasMany(OperationFinanciere, { foreignKey: 'livreur_id', as: 'operationsFinancieres', constraints: false });
Livraison.hasMany(OperationFinanciere, { foreignKey: 'livraison_id', as: 'operationsFinancieres', constraints: false });
OperationFinanciere.belongsTo(Partenaire, { foreignKey: 'partenaire_id', as: 'partenaire', constraints: false });
OperationFinanciere.belongsTo(Livreur, { foreignKey: 'livreur_id', as: 'livreur', constraints: false });
OperationFinanciere.belongsTo(Livraison, { foreignKey: 'livraison_id', as: 'livraison', constraints: false });
OperationFinanciere.belongsTo(User, { foreignKey: 'valide_par', as: 'validateur', constraints: false });
OperationFinanciere.belongsTo(User, { foreignKey: 'refuse_par', as: 'refuseur', constraints: false });
OperationFinanciere.belongsTo(User, { foreignKey: 'cree_par', as: 'createur', constraints: false });

Livraison.belongsTo(Partenaire, { foreignKey: 'partenaire_id', as: 'partenaire', constraints: false });
Livraison.belongsTo(Stock, { foreignKey: 'stock_id', as: 'stock', constraints: false });
Livraison.belongsTo(Livreur, { foreignKey: 'livreur_id', as: 'livreur', constraints: false });
Livraison.hasMany(StatutHistorique, { foreignKey: 'livraison_id', as: 'statutHistorique', constraints: false });
Livraison.hasOne(CommentaireLivraison, { foreignKey: 'livraison_id', as: 'commentaire', constraints: false });
Livraison.hasOne(Facture, { foreignKey: 'livraison_id', as: 'facture', constraints: false });
Livraison.hasMany(LivraisonCandidature, { foreignKey: 'livraison_id', as: 'candidatures', constraints: false });

CommentaireLivraison.belongsTo(Livraison, { foreignKey: 'livraison_id', as: 'livraison', constraints: false });
CommentaireLivraison.belongsTo(Partenaire, { foreignKey: 'partenaire_id', as: 'partenaire', constraints: false });
CommentaireLivraison.hasOne(Litige, { foreignKey: 'commentaire_id', as: 'litigeDetails', constraints: false });

Litige.belongsTo(Livraison, { foreignKey: 'livraison_id', as: 'livraison', constraints: false });
Litige.belongsTo(CommentaireLivraison, { foreignKey: 'commentaire_id', as: 'commentaire', constraints: false });

Facture.belongsTo(Livraison, { foreignKey: 'livraison_id', as: 'livraison', constraints: false });
Facture.belongsTo(Partenaire, { foreignKey: 'partenaire_id', as: 'partenaire', constraints: false });

Notification.belongsTo(User, { foreignKey: 'destinataire_id', as: 'destinataire', constraints: false });
Notification.belongsTo(Livraison, { foreignKey: 'livraison_id', as: 'livraison', constraints: false });

LivraisonCandidature.belongsTo(Livraison, { foreignKey: 'livraison_id', as: 'livraison', constraints: false });
LivraisonCandidature.belongsTo(Livreur, { foreignKey: 'livreur_id', as: 'livreur', constraints: false });

StatutHistorique.belongsTo(Livraison, { foreignKey: 'livraison_id', as: 'livraison', constraints: false });
StatutHistorique.belongsTo(User, { foreignKey: 'cree_par', as: 'auteur', constraints: false });

Livreur.hasMany(ConsommationMoto, { foreignKey: 'livreur_id', as: 'consommations', constraints: false });
ConsommationMoto.belongsTo(Livreur, { foreignKey: 'livreur_id', as: 'livreur', constraints: false });

Livreur.hasMany(VersementSalaire, { foreignKey: 'livreur_id', as: 'versementsSalaire', constraints: false });
VersementSalaire.belongsTo(Livreur, { foreignKey: 'livreur_id', as: 'livreur', constraints: false });

Livreur.hasMany(CommissionChauffeur, { foreignKey: 'livreur_id', as: 'commissions', constraints: false });
CommissionChauffeur.belongsTo(Livraison, { foreignKey: 'livraison_id', as: 'livraison', constraints: false });
CommissionChauffeur.belongsTo(Livreur, { foreignKey: 'livreur_id', as: 'livreur', constraints: false });

Livreur.hasMany(MouvementStock, { foreignKey: 'livreur_id', as: 'mouvementsStock', constraints: false });
MouvementStock.belongsTo(Livreur, { foreignKey: 'livreur_id', as: 'livreur', constraints: false });

Livreur.hasMany(StockLivreur, { foreignKey: 'livreur_id', as: 'stocksEmbarques', constraints: false });

AttributionStock.belongsTo(Stock, { foreignKey: 'stock_id', as: 'stock', constraints: false });
AttributionStock.belongsTo(Livreur, { foreignKey: 'livreur_id', as: 'livreur', constraints: false });
Stock.hasMany(AttributionStock, { foreignKey: 'stock_id', as: 'attributions', constraints: false });
Livreur.hasMany(AttributionStock, { foreignKey: 'livreur_id', as: 'attributionsStock', constraints: false });

TransfertStockLivreur.belongsTo(Livreur, { foreignKey: 'expediteur_livreur_id', as: 'expediteur', constraints: false });
TransfertStockLivreur.belongsTo(Livreur, { foreignKey: 'destinataire_livreur_id', as: 'destinataire', constraints: false });
TransfertStockLivreur.belongsTo(Stock, { foreignKey: 'stock_id', as: 'stock', constraints: false });

Livraison.belongsTo(Livreur, { foreignKey: 'transfert_vers_livreur_id', as: 'transfertVersLivreur', constraints: false });
Livraison.belongsTo(Livreur, { foreignKey: 'transfert_depuis_livreur_id', as: 'transfertDepuisLivreur', constraints: false });

module.exports = {
  sequelize,
  User,
  Partenaire,
  Livreur,
  Stock,
  StockLivreur,
  AttributionStock,
  TransfertStockLivreur,
  MouvementStock,
  OperationFinanciere,
  DemandeClient,
  Livraison,
  Notification,
  LivraisonCandidature,
  StatutHistorique,
  CommentaireLivraison,
  Litige,
  Facture,
  Parametre,
  DemandeRamassage,
  Message,
  PushSubscription,
  ConsommationMoto,
  VersementSalaire,
  VersementLivreur,
  CommissionChauffeur,
};
