import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { MessageSquare, RefreshCw, Search, UserRound } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useSocket } from '../context/SocketContext';
import api from '../services/api';
import CourseChatModal from './CourseChatModal';
import { courseDisplayReference } from '../utils/courseDisplayReference';

export default function CourseMessagesPage({ title = 'Messages des courses', subtitle = 'Échangez avec les personnes concernées par chaque course.' }) {
  const { user } = useAuth();
  const { socket } = useSocket();
  const [messages, setMessages] = useState([]);
  const [search, setSearch] = useState('');
  const [activeDeliveryId, setActiveDeliveryId] = useState(null);
  const [loading, setLoading] = useState(true);
  const fetchMessages = useCallback(async () => {
    try { const { data } = await api.get('/messagerie/courses'); setMessages(Array.isArray(data) ? data : []); }
    catch (err) { console.error('Messagerie des courses:', err.response?.data || err.message); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { fetchMessages(); }, [fetchMessages]);
  useEffect(() => {
    if (!socket) return undefined;
    socket.on('nouveau_message_course', fetchMessages);
    return () => socket.off('nouveau_message_course', fetchMessages);
  }, [socket, fetchMessages]);

  const conversations = useMemo(() => {
    const byDelivery = new Map();
    messages.forEach((message) => {
      const isPickup = Boolean(message.demande_ramassage_id || message.ramassage?.id);
      const entityId = isPickup ? (message.demande_ramassage_id || message.ramassage?.id) : (message.livraison_id || message.livraison?.id);
      const key = `${isPickup ? 'ramassage' : 'course'}:${entityId || ''}`;
      if (!entityId) return;
      const entry = byDelivery.get(key) || { id: key, entityId, isPickup, livraison: message.livraison || message.ramassage, messages: [], unread: 0 };
      entry.messages.push(message);
      if (Number(message.destinataire_id) === Number(user?.id) && !message.lu) entry.unread += 1;
      byDelivery.set(key, entry);
    });
    return [...byDelivery.values()].sort((a, b) => new Date(b.messages.at(-1)?.created_at || 0) - new Date(a.messages.at(-1)?.created_at || 0));
  }, [messages, user?.id]);
  const filtered = conversations.filter((item) => {
    const course = item.livraison || {};
    const text = `${course.reference || ''} ${course.numero_suivi || ''} ${course.produit_nom || course.nom_produit || ''} ${course.partenaire?.raison_sociale || ''} ${course.livreur?.user?.nom || ''}`.toLocaleLowerCase('fr');
    return text.includes(search.toLocaleLowerCase('fr'));
  });

  return <section style={{ padding: '20px clamp(12px, 3vw, 28px)', maxWidth: 1180, margin: '0 auto' }}>
    <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap', marginBottom: 16 }}>
      <div><h1 style={{ fontSize: 22, margin: '0 0 5px', color: '#0f172a' }}>{title}</h1><p style={{ margin: 0, color: '#64748b', fontSize: 13 }}>{subtitle}</p></div>
      <button type="button" onClick={fetchMessages} title="Actualiser" style={{ display: 'inline-flex', alignItems: 'center', gap: 7, padding: '9px 12px', background: '#fff', border: '1px solid #cbd5e1', borderRadius: 10, cursor: 'pointer', color: '#334155' }}><RefreshCw size={15} /> Actualiser</button>
    </header>
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '9px 12px', background: '#fff', border: '1px solid #dbe3ed', borderRadius: 11, marginBottom: 12 }}><Search size={16} color="#64748b" /><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Rechercher une course, un partenaire ou un livreur…" style={{ flex: 1, minWidth: 0, border: 0, outline: 0, font: 'inherit', fontSize: 13 }} /></div>
    <div style={{ background: '#fff', border: '1px solid #dbe3ed', borderRadius: 14, overflow: 'hidden' }}>
      {loading ? <p style={{ padding: 24, textAlign: 'center', color: '#64748b' }}>Chargement des conversations…</p> : filtered.length === 0 ? <div style={{ padding: 38, textAlign: 'center', color: '#64748b' }}><MessageSquare size={26} style={{ marginBottom: 8, color: '#94a3b8' }} /><div>Aucun échange de course pour le moment.</div></div> : filtered.map((item) => {
        const course = item.livraison || {};
        const latest = item.messages.at(-1);
        const displayReference = courseDisplayReference(course, { isPickup: item.isPickup, fallbackId: item.entityId });
        const partner = course.partenaire?.raison_sociale || course.partenaire?.user?.nom || 'Partenaire';
        const driver = course.livreur?.user?.nom || 'Livreur non attribué';
        return <button type="button" key={item.id} onClick={() => setActiveDeliveryId(item)} style={{ width: '100%', border: 0, borderBottom: '1px solid #edf2f7', background: item.unread ? '#f0f9ff' : '#fff', padding: '14px 16px', textAlign: 'left', display: 'grid', gridTemplateColumns: '40px minmax(0,1fr) auto', gap: 11, alignItems: 'center', cursor: 'pointer' }}>
          <span style={{ width: 38, height: 38, borderRadius: 12, display: 'grid', placeItems: 'center', color: '#0284c7', background: '#e0f2fe' }}><UserRound size={18} /></span>
          <span style={{ minWidth: 0 }}><span style={{ display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap' }}><b style={{ color: '#0f172a', fontSize: 13 }}>{displayReference}</b><small style={{ color: '#64748b' }}>{partner} · {driver}</small></span><small style={{ display: 'block', color: '#334155', marginTop: 4, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{latest?.contenu || (latest?.pieces_jointes?.length ? '📷 Image envoyée' : 'Conversation')}</small></span>
          <span style={{ display: 'grid', justifyItems: 'end', gap: 5 }}><small style={{ color: '#64748b', whiteSpace: 'nowrap' }}>{latest?.created_at ? new Date(latest.created_at).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' }) : ''}</small>{item.unread > 0 && <b style={{ borderRadius: 999, background: '#e11d48', color: '#fff', minWidth: 20, textAlign: 'center', padding: '2px 6px', fontSize: 10 }}>{item.unread}</b>}</span>
        </button>;
      })}
    </div>
    {activeDeliveryId && <CourseChatModal livraisonId={activeDeliveryId.isPickup ? undefined : activeDeliveryId.entityId} demandeRamassageId={activeDeliveryId.isPickup ? activeDeliveryId.entityId : undefined} onClose={() => { setActiveDeliveryId(null); fetchMessages(); }} />}
  </section>;
}
