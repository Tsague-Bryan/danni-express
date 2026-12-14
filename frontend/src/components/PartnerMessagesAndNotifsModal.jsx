import React, { useState, useEffect, useRef } from 'react';
import { appConfirm, appPrompt } from '../services/appDialog';
import { Bell, MessageSquare, Trash2, CheckCheck, Send, X, AlertTriangle, ShieldCheck } from 'lucide-react';
import api from '../services/api';
import { useSocket } from '../context/SocketContext';

export function PartnerMessagesAndNotifsModal({
  isOpen,
  onClose,
  initialTab = 'notifications',
  notifications = [],
  onRefreshNotifications,
  unreadMessagesCount = 0,
  onMessagesRead,
}) {
  const [tab, setTab] = useState(initialTab);
  const [messages, setMessages] = useState([]);
  const [inputText, setInputText] = useState('');
  const [loadingMsg, setLoadingMsg] = useState(false);
  const [sending, setSending] = useState(false);
  const messagesEndRef = useRef(null);
  const { socket } = useSocket();

  useEffect(() => {
    if (initialTab) setTab(initialTab);
  }, [initialTab]);

  const fetchMessages = async (markRead = false) => {
    setLoadingMsg(true);
    try {
      const res = await api.get('/partenaire/messages', { params: markRead ? { marquer_lu: 1 } : {} });
      if (Array.isArray(res.data)) {
        setMessages(res.data);
        if (markRead) onMessagesRead?.();
      }
    } catch (err) {
      console.error('Erreur chargement messages:', err);
    } finally {
      setLoadingMsg(false);
    }
  };

  useEffect(() => {
    if (isOpen && tab === 'messages') {
      fetchMessages(true);
    }
  }, [isOpen, tab]);

  useEffect(() => {
    if (!socket) return;
    const handleNewMessage = (msg) => {
      if (!msg) return;
      if (isOpen && tab === 'messages' && ['dispatch', 'admin'].includes(msg.expediteur?.role)) {
        fetchMessages(true);
        return;
      }
      setMessages((prev) => {
        if (msg.id && prev.some((m) => m.id === msg.id)) return prev;
        return [...prev, msg];
      });
      setTimeout(() => messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 100);
    };
    socket.on('nouveau_message', handleNewMessage);
    return () => socket.off('nouveau_message', handleNewMessage);
  }, [socket, isOpen, tab]);

  useEffect(() => {
    if (tab === 'messages') {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, tab]);

  const handleSendMessage = async (e) => {
    e.preventDefault();
    if (!inputText.trim()) return;
    setSending(true);
    try {
      const res = await api.post('/partenaire/messages', { contenu: inputText.trim() });
      if (res.data) {
        setMessages((prev) => {
          if (res.data.id && prev.some((m) => m.id === res.data.id)) return prev;
          return [...prev, res.data];
        });
        setInputText('');
      }
    } catch (err) {
      alert("Erreur lors de l'envoi du message au gestionnaire.");
    } finally {
      setSending(false);
    }
  };

  const handleDeleteOne = async (id) => {
    try {
      await api.delete(`/partenaire/notifications/${id}`);
      onRefreshNotifications();
    } catch (err) {
      console.error(err);
    }
  };

  const handleDeleteAll = async () => {
    if (!await appConfirm("Êtes-vous sûr de vouloir supprimer toutes les notifications ?")) return;
    try {
      await api.delete('/partenaire/notifications');
      onRefreshNotifications();
    } catch (err) {
      console.error(err);
    }
  };

  const handleMarkAllRead = async () => {
    try {
      await api.put('/partenaire/notifications/lire-tout');
      onRefreshNotifications();
    } catch (err) {
      console.error(err);
    }
  };

  if (!isOpen) return null;

  return (
    <div style={{
      position: 'fixed',
      inset: 0,
      backgroundColor: 'rgba(15, 23, 42, 0.65)',
      backdropFilter: 'blur(4px)',
      zIndex: 999,
      display: 'flex',
      justifyContent: 'flex-end',
    }}>
      <div style={{
        width: '100%',
        maxWidth: '460px',
        height: '100%',
        background: '#ffffff',
        display: 'flex',
        flexDirection: 'column',
        boxShadow: '-8px 0 25px rgba(0,0,0,0.2)',
      }}>
        {/* Header */}
        <header style={{
          padding: '1.25rem',
          borderBottom: '1px solid #e2e8f0',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
        }}>
          <div style={{ display: 'flex', gap: '8px' }}>
            <button
              onClick={() => setTab('notifications')}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                padding: '8px 14px',
                borderRadius: '8px',
                border: 'none',
                backgroundColor: tab === 'notifications' ? '#ed174d' : '#f1f5f9',
                color: tab === 'notifications' ? '#ffffff' : '#475569',
                fontWeight: '700',
                fontSize: '13px',
                cursor: 'pointer',
              }}
            >
              <Bell size={16} />
              Notifications
              {notifications.filter(n => !n.lu).length > 0 && (
                <span style={{
                  background: tab === 'notifications' ? '#ffffff' : '#ed174d',
                  color: tab === 'notifications' ? '#ed174d' : '#ffffff',
                  fontSize: '10px',
                  borderRadius: '10px',
                  padding: '1px 6px',
                  fontWeight: '800',
                }}>
                  {notifications.filter(n => !n.lu).length}
                </span>
              )}
            </button>
            <button
              onClick={() => setTab('messages')}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                padding: '8px 14px',
                borderRadius: '8px',
                border: 'none',
                backgroundColor: tab === 'messages' ? '#ed174d' : '#f1f5f9',
                color: tab === 'messages' ? '#ffffff' : '#475569',
                fontWeight: '700',
                fontSize: '13px',
                cursor: 'pointer',
              }}
            >
              <MessageSquare size={16} />
              Messagerie Hub
              {unreadMessagesCount > 0 && (
                <span style={{
                  minWidth: 18,
                  height: 18,
                  padding: '0 5px',
                  display: 'inline-grid',
                  placeItems: 'center',
                  borderRadius: '999px',
                  background: tab === 'messages' ? '#fff' : '#ed174d',
                  color: tab === 'messages' ? '#ed174d' : '#fff',
                  fontSize: 10,
                  fontWeight: 800,
                }}>{unreadMessagesCount > 99 ? '99+' : unreadMessagesCount}</span>
              )}
            </button>
          </div>
          <button
            onClick={onClose}
            style={{ background: 'none', border: 'none', color: '#64748b', cursor: 'pointer', padding: '4px' }}
          >
            <X size={20} />
          </button>
        </header>

        {/* Tab 1: Notifications */}
        {tab === 'notifications' && (
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
            <div style={{
              padding: '0.75rem 1.25rem',
              backgroundColor: '#f8fafc',
              borderBottom: '1px solid #e2e8f0',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
            }}>
              <span style={{ fontSize: '12px', color: '#64748b', fontWeight: '600' }}>
                {notifications.length} notification(s)
              </span>
              <div style={{ display: 'flex', gap: '10px' }}>
                <button
                  onClick={handleMarkAllRead}
                  style={{ background: 'none', border: 'none', color: '#0284c7', fontSize: '11px', fontWeight: '700', cursor: 'pointer' }}
                >
                  Tout marquer lu
                </button>
                <button
                  onClick={handleDeleteAll}
                  style={{ background: 'none', border: 'none', color: '#ef4444', fontSize: '11px', fontWeight: '700', cursor: 'pointer' }}
                >
                  Tout supprimer
                </button>
              </div>
            </div>

            <div style={{ flex: 1, overflowY: 'auto', padding: '1rem' }}>
              {notifications.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '3rem 1rem', color: '#94a3b8' }}>
                  <ShieldCheck size={40} style={{ margin: '0 auto 10px', color: '#cbd5e1' }} />
                  <p style={{ margin: 0, fontWeight: '600', fontSize: '14px' }}>Aucune notification</p>
                  <small style={{ fontSize: '12px' }}>Toutes vos notifications apparaîtront ici en direct.</small>
                </div>
              ) : (
                notifications.map((notif) => (
                  <div
                    key={notif.id}
                    style={{
                      padding: '12px 14px',
                      borderRadius: '10px',
                      backgroundColor: notif.lu ? '#ffffff' : '#fff5f7',
                      border: notif.lu ? '1px solid #e2e8f0' : '1px solid #fecdd3',
                      marginBottom: '10px',
                      position: 'relative',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '4px' }}>
                      <b style={{ fontSize: '13px', color: notif.urgent ? '#dc2626' : '#1e293b' }}>
                        {notif.titre}
                      </b>
                      <button
                        onClick={() => handleDeleteOne(notif.id)}
                        title="Supprimer"
                        style={{ background: 'none', border: 'none', color: '#94a3b8', cursor: 'pointer', padding: '2px' }}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                    <p style={{ margin: '0 0 6px 0', fontSize: '12px', color: '#475569', lineHeight: '1.4' }}>
                      {notif.message}
                    </p>
                    <div style={{ fontSize: '10px', color: '#94a3b8' }}>
                      {new Date(notif.created_at).toLocaleString('fr-FR')}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* Tab 2: Messagerie temps réel avec le Dispatch */}
        {tab === 'messages' && (
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
            <div style={{
              padding: '0.75rem 1.25rem',
              backgroundColor: '#f8fafc',
              borderBottom: '1px solid #e2e8f0',
              fontSize: '12px',
              color: '#475569',
            }}>
              <b>Canal direct :</b> Gestionnaire de stock & Dispatch Danni Express
            </div>

            <div style={{ flex: 1, overflowY: 'auto', padding: '1rem', display: 'flex', flexDirection: 'column', gap: '12px' }}>
              {messages.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '3rem 1rem', color: '#94a3b8' }}>
                  <MessageSquare size={36} style={{ margin: '0 auto 10px', color: '#cbd5e1' }} />
                  <p style={{ margin: 0, fontWeight: '600', fontSize: '13px' }}>Aucun message pour le moment</p>
                  <small style={{ fontSize: '11px' }}>Échangez en direct avec le gestionnaire de stock en cas d’échec ou de question.</small>
                </div>
              ) : (
                messages.map((m) => {
                  const isMine = m.expediteur?.role === 'partenaire';
                  return (
                    <div
                      key={m.id}
                      style={{
                        alignSelf: isMine ? 'flex-end' : 'flex-start',
                        maxWidth: '85%',
                        backgroundColor: isMine ? '#ed174d' : '#f1f5f9',
                        color: isMine ? '#ffffff' : '#1e293b',
                        padding: '10px 14px',
                        borderRadius: isMine ? '14px 14px 2px 14px' : '14px 14px 14px 2px',
                        fontSize: '13px',
                        lineHeight: '1.4',
                      }}
                    >
                      <div style={{ fontSize: '10px', fontWeight: '800', marginBottom: '3px', opacity: 0.85 }}>
                        {isMine ? 'Vous' : ['dispatch', 'admin'].includes(m.expediteur?.role) ? 'Gestionnaire Dispatch' : m.expediteur?.nom || 'Gestionnaire Dispatch'}
                      </div>
                      <div>{m.contenu}</div>
                      <div style={{ fontSize: '9px', textAlign: 'right', marginTop: '4px', opacity: 0.75 }}>
                        {new Date(m.created_at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}
                      </div>
                    </div>
                  );
                })
              )}
              <div ref={messagesEndRef} />
            </div>

            {/* Input message */}
            <form onSubmit={handleSendMessage} style={{
              padding: '12px',
              borderTop: '1px solid #e2e8f0',
              display: 'flex',
              gap: '8px',
              background: '#ffffff',
            }}>
              <input
                type="text"
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                placeholder="Écrire au gestionnaire de stock..."
                style={{
                  flex: 1,
                  padding: '10px 14px',
                  borderRadius: '10px',
                  border: '1px solid #cbd5e1',
                  fontSize: '13px',
                  outline: 'none',
                }}
              />
              <button
                type="submit"
                disabled={sending || !inputText.trim()}
                style={{
                  padding: '10px 16px',
                  borderRadius: '10px',
                  backgroundColor: '#ed174d',
                  color: '#ffffff',
                  border: 'none',
                  cursor: 'pointer',
                  opacity: sending || !inputText.trim() ? 0.6 : 1,
                  display: 'grid',
                  placeItems: 'center',
                }}
              >
                <Send size={16} />
              </button>
            </form>
          </div>
        )}
      </div>
    </div>
  );
}
