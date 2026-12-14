const { Notification, PushSubscription } = require('../models');

async function getPushPublicKey(req, res) {
  if (!process.env.VAPID_PUBLIC_KEY) return res.status(503).json({ message: 'Les notifications Push ne sont pas configurées.' });
  return res.json({ publicKey: process.env.VAPID_PUBLIC_KEY });
}

async function savePushSubscription(req, res) {
  try {
    const { endpoint, keys } = req.body || {};
    if (!endpoint || !keys?.p256dh || !keys?.auth) return res.status(400).json({ message: 'Abonnement Push incomplet.' });
    const [subscription] = await PushSubscription.findOrCreate({
      where: { user_id: req.user.id, endpoint },
      defaults: { user_id: req.user.id, endpoint, p256dh: keys.p256dh, auth: keys.auth },
    });
    if (subscription.p256dh !== keys.p256dh || subscription.auth !== keys.auth) await subscription.update({ p256dh: keys.p256dh, auth: keys.auth });
    return res.json({ message: 'Notifications Push activées sur cet appareil.' });
  } catch (err) {
    console.error('Erreur sauvegarde abonnement Push:', err);
    return res.status(500).json({ message: 'Impossible d’enregistrer cet appareil.' });
  }
}

async function deletePushSubscription(req, res) {
  try {
    await PushSubscription.destroy({ where: { user_id: req.user.id, endpoint: req.body?.endpoint } });
    return res.json({ message: 'Appareil désabonné des notifications Push.' });
  } catch (err) {
    return res.status(500).json({ message: 'Impossible de désabonner cet appareil.' });
  }
}

async function getNotifications(req, res) {
  try {
    const notifications = await Notification.findAll({
      where: { destinataire_id: req.user.id },
      order: [['created_at', 'DESC']],
      limit: 100,
    });
    return res.json(notifications);
  } catch (err) {
    console.error('Erreur chargement notifications:', err);
    return res.status(500).json({ message: 'Erreur lors du chargement des notifications.' });
  }
}

async function markNotificationsRead(req, res) {
  try {
    await Notification.update(
      { lu: true, lu_le: new Date() },
      { where: { destinataire_id: req.user.id, lu: false } }
    );
    return res.json({ message: 'Notifications marquées comme lues.' });
  } catch (err) {
    console.error('Erreur lecture notifications:', err);
    return res.status(500).json({ message: 'Erreur lors de la mise à jour des notifications.' });
  }
}

async function deleteNotification(req, res) {
  try {
    const deleted = await Notification.destroy({
      where: { id: req.params.id, destinataire_id: req.user.id },
    });
    if (!deleted) return res.status(404).json({ message: 'Notification introuvable.' });
    return res.json({ message: 'Notification supprimée.' });
  } catch (err) {
    console.error('Erreur suppression notification:', err);
    return res.status(500).json({ message: 'Erreur lors de la suppression de la notification.' });
  }
}

module.exports = { getNotifications, markNotificationsRead, deleteNotification, getPushPublicKey, savePushSubscription, deletePushSubscription };
