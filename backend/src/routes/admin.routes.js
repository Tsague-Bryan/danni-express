const express = require('express');
const router = express.Router();
const adminController = require('../controllers/admin.controller');
const authMiddleware = require('../middlewares/auth.middleware');
const requireRole = require('../middlewares/role.middleware');
const upload = require('../middlewares/upload.middleware');
const versementLivreurController = require('../controllers/versementLivreur.controller');
const justificatifRetraitController = require('../controllers/justificatifRetrait.controller');

router.use(authMiddleware, requireRole('admin'));

router.get('/dashboard/stats', adminController.getDashboardStats);
router.get('/notifications', adminController.getAdminNotifications);
router.delete('/notifications/:id', adminController.deleteAdminNotification);
router.get('/depenses-livreurs', adminController.getDepensesLivreurs);
router.put('/depenses-livreurs/:id/refuser', adminController.refuserDepenseLivreur);
router.get('/inscriptions', adminController.getInscriptions);
router.put('/inscriptions/:id/approuver', adminController.approuverInscription);
router.put('/inscriptions/:id/rejeter', adminController.rejeterInscription);
router.put('/inscriptions/:id/suspendre', adminController.suspendreInscription);
router.get('/livreurs', adminController.getLivreurs);
router.get('/livraisons', adminController.getLivraisons);
router.get('/partenaires-stocks', adminController.getPartenairesStocks);
router.post('/partenaires/:id/ajustement-gains', adminController.ajusterGainsPartenaire);
router.get('/rapport-quotidien', adminController.getRapportQuotidien);
router.get('/livraisons-mensuelles', adminController.getLivraisonsMensuelles);
router.put('/livraisons/:id/attribuer', adminController.attribuerLivraison);
router.post('/livraisons/:id/diffuser', adminController.diffuserLivraison);
router.get('/demandes-clients', adminController.getDemandesClients);
router.get('/litiges', adminController.getLitiges);
router.put('/litiges/:id/resoudre', adminController.resoudreLitige);

// Retraits de la caisse des gains partenaire
router.get('/retraits', adminController.getRetraitsPartenaires);
router.put('/retraits/:id/valider', upload.single('justificatif'), adminController.validerRetrait);
router.put('/retraits/:id/refuser', adminController.refuserRetrait);
router.put('/retraits/:id/justificatif', upload.single('justificatif'), justificatifRetraitController.ajouterJustificatifRetrait);

// Gestion salaires, commissions et versements chauffeurs
router.put('/chauffeurs/:id/salaire', adminController.setSalaireChauffeur);
router.post('/chauffeurs/:id/versements', adminController.creerVersementSalaire);
router.put('/chauffeurs/:id/versements/:versementId/justificatif', upload.single('justificatif'), adminController.ajouterJustificatifVersementSalaire);
router.post('/chauffeurs/:id/commission-manuelle', adminController.attribuerCommissionManuelle);

// Retraits de commissions des livreurs
router.get('/retraits-commissions', adminController.getRetraitsCommissionsLivreurs);
router.get('/journal-mouvements-financiers', adminController.getJournalMouvementsFinanciers);
router.get('/retraits-commissions-livreurs', adminController.getRetraitsCommissionsLivreurs);
router.put('/retraits-commissions/:id/valider', upload.single('justificatif'), adminController.validerRetraitCommissionLivreur);
router.put('/retraits-commissions-livreurs/:id/valider', upload.single('justificatif'), adminController.validerRetraitCommissionLivreur);
router.put('/retraits-commissions/:id/refuser', adminController.refuserRetraitCommissionLivreur);
router.put('/retraits-commissions-livreurs/:id/refuser', adminController.refuserRetraitCommissionLivreur);
router.get('/versements-livreurs', versementLivreurController.getAll);
router.put('/versements-livreurs/:id/valider', versementLivreurController.valider);
router.put('/versements-livreurs/:id/refuser', versementLivreurController.refuser);
router.put('/versements-livreurs/:id/justificatif', upload.single('justificatif'), versementLivreurController.ajouterJustificatif);

// Modification des personnels et réinitialisation de mot de passe
router.put('/users/:id', adminController.modifierUtilisateur);

// Paramètres généraux (Support WhatsApp, Prix de livraison initial, Grille tarifaire)
router.get('/parametres', adminController.getParametres);
router.put('/parametres', adminController.updateParametres);

module.exports = router;
