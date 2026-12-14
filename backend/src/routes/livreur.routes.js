const express = require('express');
const router = express.Router();
const livreurController = require('../controllers/livreur.controller');
const authMiddleware = require('../middlewares/auth.middleware');
const requireRole = require('../middlewares/role.middleware');
const upload = require('../middlewares/upload.middleware');

router.use(authMiddleware, requireRole('livreur'));

// 1. Dashboard & KPIs
router.get('/dashboard', livreurController.getDashboardData);
router.get('/dashboard/stats', livreurController.getDashboardData);
router.get('/finances', livreurController.getDashboardData);
router.get('/versements', livreurController.getVersementsCaisse);
router.post('/versements', livreurController.demanderVersementCaisse);
router.put('/mon-profil', livreurController.updateMonProfil);

// 2. Mes commandes & Actions de livraison
router.get('/commandes', livreurController.getMesCommandes);
router.get('/livraisons/mes-missions', livreurController.getMesCommandes);
router.get('/collegues-disponibles', livreurController.getColleguesDisponibles);
router.put('/commandes/:id/confirmer-reception', livreurController.confirmerReceptionCommande);
router.put('/commandes/:id/refuser-reception', livreurController.refuserReceptionCommande);
router.put('/commandes/:id/confirmer', livreurController.confirmerLivraison);
router.put('/commandes/:id/echec', livreurController.declarerNonLivree);
router.put('/commandes/:id/frais', livreurController.modifierFraisLivraison);
router.put('/commandes/:id/transmettre', livreurController.transmettreLivraison);
router.put('/commandes/:id/repondre-transfert', livreurController.repondreTransfertLivraison);
router.get('/ramassages', livreurController.getMesRamassages);
router.put('/ramassages/:id/transmettre', livreurController.transmettreRamassage);
router.put('/ramassages/:id/repondre-transfert', livreurController.repondreTransfertRamassage);
router.put('/ramassages/:id/confirmer', livreurController.confirmerRamassage);
// Compatibilité avec le bouton de confirmation présent dans le dashboard livreur.
router.put('/ramassages/:id/confirmer-reception', livreurController.confirmerReceptionRamassage);
router.put('/ramassages/:id/refuser-reception', livreurController.refuserReceptionRamassage);
router.get('/commandes/:id/facture', livreurController.downloadFacturePDF);
router.put('/livraisons/:id/frais', livreurController.modifierFraisLivraison);

// 3. Mouvements de stock, Stock embarqué & Attributions
router.get('/stock-mouvements', livreurController.getMouvementsStockChauffeur);
router.get('/stock-embarque', livreurController.getStockEmbarqueChauffeur);
router.get('/stock-transferts', livreurController.getTransfertsStock);
router.post('/stock-transferts', livreurController.demanderTransfertStock);
router.put('/stock-transferts/:id/repondre', livreurController.repondreTransfertStock);
router.get('/attributions-en-attente', livreurController.getAttributionsEnAttente);
router.put('/attributions/:id/confirmer', livreurController.confirmerAttributionStock);
router.put('/attributions/:id/refuser', livreurController.refuserAttributionStock);

// 4. Consommations journalières moto électrique
router.get('/consommations', livreurController.getConsommations);
router.post('/consommations', livreurController.createConsommation);

// 5. Dépenses déclarées
router.get('/depenses', livreurController.getDepenses);
router.post('/depenses', upload.single('justificatif'), livreurController.createDepense);

// 6. Mon salaire & Versements
router.get('/salaire', livreurController.getSalaire);

// 7. Mes commissions & Retraits
router.get('/commissions', livreurController.getCommissions);
router.get('/commissions/retraits', livreurController.getRetraitsCommissions);
router.post('/commissions/retraits', livreurController.demanderRetraitCommissions);

// 8. Relance et suivi (Rappels)
router.get('/relances', livreurController.getRelances);

// 9. Relevé de compte complet
router.get('/releve-compte', livreurController.getReleveCompte);

module.exports = router;
