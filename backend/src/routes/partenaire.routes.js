const express = require('express');
const router = express.Router();
const partenaireController = require('../controllers/partenaire.controller');
const authMiddleware = require('../middlewares/auth.middleware');
const requireRole = require('../middlewares/role.middleware');
const upload = require('../middlewares/upload.middleware');

router.use(authMiddleware, requireRole('partenaire'));
router.get('/lieux-livraison', partenaireController.getLieuxLivraison);

// Dashboard & Finances
router.get('/dashboard/stats', partenaireController.getDashboardStats);
router.get('/finances', partenaireController.getFinances);
router.post('/finances/retrait', partenaireController.demanderRetrait);
router.get('/releve-compte', partenaireController.getReleveCompte);
router.get('/numeros-retrait', partenaireController.getNumerosRetrait);

// Stocks & Ramassages
router.get('/stocks', partenaireController.getStocks);
router.post('/stocks', upload.single('photo'), partenaireController.createStock);
router.put('/stocks/:id/prix', partenaireController.updateStockPrix);
router.put('/stocks/:id/valider', partenaireController.validerStock);
router.get('/stocks/:id/mouvements', partenaireController.getMouvementsStock);

router.post('/ramassages', upload.array('photos', 8), partenaireController.createDemandeRamassage);
router.get('/ramassages', partenaireController.getDemandesRamassage);
router.delete('/ramassages/:id', partenaireController.supprimerRamassageTermine);

// Livraisons & Expéditions
router.get('/livraisons', partenaireController.getLivraisons);
router.post('/livraisons', upload.single('photo'), partenaireController.createLivraison);
router.put('/livraisons/:id', partenaireController.modifierLivraison);
router.post('/expeditions', upload.single('photo'), partenaireController.createExpedition);
router.put('/livraisons/:id/annuler', partenaireController.annulerLivraison);
router.delete('/livraisons/:id', partenaireController.supprimerLivraisonAnnulee);
router.post('/livraisons/:id/commenter', partenaireController.commenterLivraison);

// Notifications & Alertes
router.get('/notifications', partenaireController.getNotifications);
router.put('/notifications/lire-tout', partenaireController.marquerToutesNotificationsLues);
router.put('/notifications/:id/lire', partenaireController.marquerNotificationLue);
router.delete('/notifications/:id', partenaireController.supprimerNotification);
router.delete('/notifications', partenaireController.supprimerToutesNotifications);
router.put('/notifications/:id/valider-alerte', partenaireController.validerAlerte);

// Messagerie temps réel avec le Dispatch / Gestionnaire
router.get('/messages', partenaireController.getMessages);
router.post('/messages', partenaireController.envoyerMessage);

// Web Push Notifications
router.post('/push-subscribe', partenaireController.enregistrerPushSubscription);

// Factures
router.get('/factures', partenaireController.getFactures);
router.get('/factures/:id/pdf', partenaireController.downloadFacturePDF);

// Paramètres et Profil Partenaire
router.put('/profil', partenaireController.updateProfil);
router.put('/mot-de-passe', partenaireController.updatePassword);

module.exports = router;
