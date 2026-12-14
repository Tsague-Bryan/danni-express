const express = require('express');
const router = express.Router();
const dispatchController = require('../controllers/dispatch.controller');
const authMiddleware = require('../middlewares/auth.middleware');
const requireRole = require('../middlewares/role.middleware');
const upload = require('../middlewares/upload.middleware');
const versementLivreurController = require('../controllers/versementLivreur.controller');
const adminController = require('../controllers/admin.controller');
const justificatifRetraitController = require('../controllers/justificatifRetrait.controller');

router.use(authMiddleware, requireRole(['dispatch', 'admin']));

router.get('/queue', dispatchController.getQueue);
router.get('/dashboard/stats', dispatchController.getStats);
router.post('/partenaires/:id/ajustement-gains', adminController.ajusterGainsPartenaire);
router.get('/livreurs', dispatchController.getLivreursDisponibles);
router.get('/consommations-livreurs', dispatchController.getConsommationsFlotte);
router.get('/partenaires-stocks', adminController.getPartenairesStocks);
router.post('/chauffeurs/:id/commission-manuelle', adminController.attribuerCommissionManuelle);

// Étapes cycle de vie des commandes
router.put('/livraisons/:id/appel', dispatchController.enregistrerAppel);
router.put('/livraisons/:id/avis', dispatchController.enregistrerAvis);
router.put('/livraisons/:id/heure', dispatchController.enregistrerHeure);
router.put('/livraisons/:id/tarif', dispatchController.modifierFraisLivraison);
router.put('/livraisons/:id/montant', dispatchController.modifierMontantCommande);
router.put('/livraisons/:id/course', dispatchController.lancerCourse);
router.delete('/livraisons/:id', dispatchController.supprimerCommandeDispatch);
router.delete('/livraisons/:id/non-confirmee', dispatchController.supprimerCourseAncienneNonConfirmee);
router.put('/livraisons/:id/resultat', dispatchController.validerResultat);

// Ramassages de stock
router.get('/ramassages', dispatchController.getRamassages);
router.put('/ramassages/:id/tarif', dispatchController.fixerTarifRamassage);
router.put('/ramassages/:id/assigner', dispatchController.assignerRamassage);
router.put('/ramassages/:id/reactiver', dispatchController.reactiverRamassageDispatch);
router.delete('/ramassages/:id', dispatchController.supprimerRamassageDispatch);

// Messagerie
router.get('/messages', dispatchController.getMessages);
router.post('/messages', dispatchController.envoyerMessage);

// Retraits de la caisse des gains partenaire
router.get('/retraits', dispatchController.getRetraitsPartenaires);
router.put('/retraits/:id/valider', upload.single('justificatif'), dispatchController.validerRetrait);
router.put('/retraits/:id/refuser', dispatchController.refuserRetrait);
router.put('/retraits/:id/justificatif', upload.single('justificatif'), justificatifRetraitController.ajouterJustificatifRetrait);

// Retraits de commissions livreurs
router.get('/retraits-commissions', dispatchController.getRetraitsCommissionsLivreurs);
router.get('/journal-mouvements-financiers', dispatchController.getJournalMouvementsFinanciers);
router.get('/retraits-commissions-livreurs', dispatchController.getRetraitsCommissionsLivreurs);
router.put('/retraits-commissions/:id/valider', upload.single('justificatif'), dispatchController.validerRetraitCommissionLivreur);
router.put('/retraits-commissions-livreurs/:id/valider', upload.single('justificatif'), dispatchController.validerRetraitCommissionLivreur);
router.put('/retraits-commissions/:id/refuser', dispatchController.refuserRetraitCommissionLivreur);
router.put('/retraits-commissions-livreurs/:id/refuser', dispatchController.refuserRetraitCommissionLivreur);
router.get('/versements-livreurs', versementLivreurController.getAll);
router.put('/versements-livreurs/:id/valider', versementLivreurController.valider);
router.put('/versements-livreurs/:id/refuser', versementLivreurController.refuser);
router.put('/versements-livreurs/:id/justificatif', upload.single('justificatif'), versementLivreurController.ajouterJustificatif);

module.exports = router;
