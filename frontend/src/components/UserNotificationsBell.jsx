import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Bell, Trash2, X } from 'lucide-react';
import api from '../services/api';
import { ensurePushSubscription } from '../services/pushNotifications';
import { useSocket } from '../context/SocketContext';
import '../styles/user-notifications.css';

export function UserNotificationsBell({ label = 'Notifications' }) {
  const { socket } = useSocket();
  const [notifications, setNotifications] = useState([]);
  const [open, setOpen] = useState(false);
  const [pushMessage, setPushMessage] = useState('');

  const loadNotifications = useCallback(async () => {
    try {
      const { data } = await api.get('/notifications');
      setNotifications(Array.isArray(data) ? data : []);
    } catch (err) {
      console.error('Erreur chargement notifications:', err.response?.data || err.message);
    }
  }, []);

  useEffect(() => {
    loadNotifications();
  }, [loadNotifications]);

  useEffect(() => {
    if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
    ensurePushSubscription().catch((err) => console.error('Réabonnement Push impossible:', err.response?.data || err.message));
  }, []);

  useEffect(() => {
    if (!socket) return undefined;
    socket.on('nouvelle_notification', loadNotifications);
    return () => socket.off('nouvelle_notification', loadNotifications);
  }, [socket, loadNotifications]);

  const unreadCount = useMemo(() => notifications.filter((notification) => !notification.lu).length, [notifications]);

  const togglePanel = async () => {
    const opening = !open;
    setOpen(opening);
    if (opening) {
      ensurePushSubscription({ requestPermission: true }).then(({ status }) => {
        if (status === 'subscribed') setPushMessage('Notifications activées sur cet appareil.');
        else if (status === 'denied') setPushMessage('Autorisation refusée. Modifiez le réglage des notifications du site dans le navigateur.');
        else if (status === 'unsupported') setPushMessage('Les notifications Push ne sont pas prises en charge par ce navigateur.');
        else setPushMessage('Autorisez les notifications pour les recevoir lorsque l’application est fermée.');
      }).catch((err) => setPushMessage(err.response?.data?.message || 'Activation Push impossible.'));
      await loadNotifications();
      try {
        await api.put('/notifications/read');
        setNotifications((items) => items.map((item) => ({ ...item, lu: true })));
      } catch (err) {
        console.error('Erreur lecture notifications:', err.response?.data || err.message);
      }
    }
  };

  const deleteNotification = async (id) => {
    try {
      await api.delete(`/notifications/${id}`);
      setNotifications((items) => items.filter((item) => item.id !== id));
    } catch (err) {
      console.error('Erreur suppression notification:', err.response?.data || err.message);
    }
  };

  return (
    <div className="user-notifications-wrap">
      <button type="button" className="user-notifications-trigger" onClick={togglePanel} aria-label={`${label}${unreadCount ? `, ${unreadCount} non lue(s)` : ''}`} title={label}>
        <Bell size={19} />
        {unreadCount > 0 && <span>{unreadCount > 99 ? '99+' : unreadCount}</span>}
      </button>
      {open && (
        <section className="user-notifications-panel" aria-label={label}>
          <header><strong>{label}</strong><button type="button" onClick={() => setOpen(false)} aria-label="Fermer"><X size={16} /></button></header>
          {pushMessage && <div role="status" style={{ padding: '8px 12px', borderBottom: '1px solid #e2e8f0', fontSize: 12 }}>{pushMessage}</div>}
          <div className="user-notifications-list">
            {!notifications.length ? <p>Aucune notification enregistrée.</p> : notifications.map((notification) => (
              <article key={notification.id} className={!notification.lu ? 'unread' : ''}>
                <div><b>{notification.titre}</b><p>{notification.message}</p><small>{notification.created_at ? new Date(notification.created_at).toLocaleString('fr-FR') : ''}</small></div>
                <button type="button" onClick={() => deleteNotification(notification.id)} aria-label="Supprimer cette notification" title="Supprimer"><Trash2 size={15} /></button>
              </article>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
