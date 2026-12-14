const express = require('express');
const router = express.Router();
const authMiddleware = require('../middlewares/auth.middleware');
const notificationController = require('../controllers/notification.controller');

router.use(authMiddleware);
router.get('/push/public-key', notificationController.getPushPublicKey);
router.post('/push-subscribe', notificationController.savePushSubscription);
router.delete('/push-subscribe', notificationController.deletePushSubscription);
router.get('/', notificationController.getNotifications);
router.put('/read', notificationController.markNotificationsRead);
router.delete('/:id', notificationController.deleteNotification);

module.exports = router;
