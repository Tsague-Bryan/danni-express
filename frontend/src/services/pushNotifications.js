import api from './api';

function decodeVapidKey(base64Key) {
  const padding = '='.repeat((4 - base64Key.length % 4) % 4);
  const raw = atob((base64Key + padding).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, (char) => char.charCodeAt(0));
}

export async function ensurePushSubscription({ requestPermission = false } = {}) {
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return { status: 'unsupported' };
  let permission = Notification.permission;
  if (permission !== 'granted' && requestPermission) permission = await Notification.requestPermission();
  if (permission !== 'granted') return { status: permission === 'denied' ? 'denied' : 'permission-required' };
  const registration = await navigator.serviceWorker.register('/sw.js');
  let subscription = await registration.pushManager.getSubscription();
  if (!subscription) {
    const { data } = await api.get('/notifications/push/public-key');
    subscription = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: decodeVapidKey(data.publicKey) });
  }
  await api.post('/notifications/push-subscribe', subscription.toJSON());
  return { status: 'subscribed' };
}
