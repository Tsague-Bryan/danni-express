const express = require('express');
const router = express.Router();
const authMiddleware = require('../middlewares/auth.middleware');
const upload = require('../middlewares/upload.middleware');
const courseMessageController = require('../controllers/courseMessage.controller');

router.use(authMiddleware);
router.get('/courses', courseMessageController.listerConversations);
router.get('/courses/:livraisonId', courseMessageController.lireConversation);
router.post('/courses/:livraisonId', upload.array('images', 4), courseMessageController.envoyerMessage);
router.get('/ramassages/:id', (req, res, next) => { req.params.type = 'ramassages'; next(); }, courseMessageController.lireConversation);
router.post('/ramassages/:id', upload.array('images', 4), (req, res, next) => { req.params.type = 'ramassages'; next(); }, courseMessageController.envoyerMessage);

module.exports = router;
