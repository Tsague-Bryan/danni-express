const { Notification, User, PushSubscription } = require('../models');
const { getIO } = require('../config/socket');
const webpush = require('web-push');

const vapidConfigured = Boolean(process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY);
if (vapidConfigured) {
  webpush.setVapidDetails(process.env.VAPID_SUBJECT || 'mailto:admin@danniexpress.cm', process.env.VAPID_PUBLIC_KEY, process.env.VAPID_PRIVATE_KEY);
}

async function deliverPush(userId, payload) {
  if (!vapidConfigured) return;
  const subscriptions = await PushSubscription.findAll({ where: { user_id: userId } });
  await Promise.allSettled(subscriptions.map(async (row) => {
    try {
      await webpush.sendNotification({ endpoint: row.endpoint, keys: { p256dh: row.p256dh, auth: row.auth } }, JSON.stringify(payload), { TTL: 60 * 60, urgency: payload.urgent ? 'high' : 'normal' });
    } catch (err) {
      if ([404, 410].includes(err.statusCode)) await row.destroy();
      else console.error('Web Push delivery failed:', err.statusCode || err.message);
    }
  }));
}

async function sendNotification({ destinataire_id, type, titre, message, livraison_id = null, urgent = false, tag = null }) {
  try {
    const notif = await Notification.create({
      destinataire_id,
      type,
      titre,
      message,
      livraison_id,
      lu: false,
      urgent,
    });

    const io = getIO();
    if (io) {
      io.to(`user_${destinataire_id}`).emit('nouvelle_notification', {
        id: notif.id,
        titre,
        message,
        type,
        livraison_id,
        created_at: notif.created_at,
      });
    }

    await deliverPush(destinataire_id, { title: titre, message, type, livraison_id, urgent, tag });

    return notif;
  } catch (err) {
    console.error('Erreur lors de la création de la notification:', err.message);
  }
}

async function sendNotificationToRole({ role, type, titre, message, livraison_id = null }) {
  try {
    const recipients = await User.findAll({ where: { role, statut: 'actif' }, attributes: ['id'] });
    const notifications = await Promise.all(recipients.map((recipient) =>
      Notification.create({
        destinataire_id: recipient.id,
        type,
        titre,
        message,
        livraison_id,
        lu: false,
      })
    ));

    const io = getIO();
    if (io) notifications.forEach((notif) => io.to(`user_${notif.destinataire_id}`).emit('nouvelle_notification', notif.toJSON()));
    await Promise.all(notifications.map((notif) => deliverPush(notif.destinataire_id, { title: notif.titre, message: notif.message, type, livraison_id, urgent: false })));
    return notifications;
  } catch (err) {
    console.error('Erreur lors de la création des notifications de rôle:', err.message);
    return [];
  }
}

module.exports = { sendNotification, sendNotificationToRole, deliverPush };
