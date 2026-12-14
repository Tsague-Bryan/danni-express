const express = require('express');
const router = express.Router();
const publicController = require('../controllers/public.controller');

router.post('/demande-client', publicController.createDemandeClient);
router.get('/suivi/:numero', publicController.suivreColis);

module.exports = router;
