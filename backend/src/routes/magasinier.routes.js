const express = require('express');
const router = express.Router();
const magasinierController = require('../controllers/magasinier.controller');
const authMiddleware = require('../middlewares/auth.middleware');
const requireRole = require('../middlewares/role.middleware');
const upload = require('../middlewares/upload.middleware');

// Protection : Seuls les rôles 'magasinier' et 'admin' ont accès
router.use(authMiddleware);
router.use(requireRole(['admin', 'magasinier']));

// 1. Dashboard & KPI
router.get('/dashboard-kpis', magasinierController.getDashboardKpis);
router.get('/rapport-courses-hub', magasinierController.getRapportCoursesHub);

// 2. Inventaire des produits
router.get('/inventaire', magasinierController.getInventaire);
router.delete('/inventaire/:id', magasinierController.deleteStock);
router.put('/inventaire/:id', upload.single('photo'), magasinierController.updateStock);
router.put('/inventaire/:id/photo', upload.single('photo'), magasinierController.updateStockPhoto);

// 3. Dotations des livreurs (Magasin -> Livreur & Livreur -> Magasin)
router.get('/dotations-livreurs', magasinierController.getDotationsLivreurs);
router.post('/attribuer-livreur', magasinierController.attribuerStockLivreur);
router.post('/retour-livreur', magasinierController.retourStockLivreur);

// 4. Entrées en stock (Confirmations & Dépôts directs)
router.get('/entrees-en-attente', magasinierController.getEntreesEnAttente);
router.post('/confirmer-entree', magasinierController.confirmerEntreeStock);
router.post('/refuser-entree', magasinierController.refuserEntreeStock);
router.post('/entree-directe', upload.single('photo'), magasinierController.creerEntreeDirecte);

// 5. Sorties de stock magasin
router.get('/sorties-magasin', magasinierController.getSortiesMagasin);
router.post('/sorties-magasin/:id/valider', magasinierController.validerSortieMagasin);

// 6. Ajustements & Journal des mouvements
router.post('/ajuster-stock', magasinierController.ajusterStock);
router.get('/mouvements', magasinierController.getMouvementsStock);

// 7. Données d'assistance (Livreurs et Partenaires)
router.get('/livreurs', magasinierController.getLivreurs);
router.get('/partenaires', magasinierController.getPartenaires);

module.exports = router;
