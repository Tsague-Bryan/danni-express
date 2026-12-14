import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ImagePlus, LoaderCircle, MessageSquare, Send, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useSocket } from '../context/SocketContext';
import api from '../services/api';
import { getServerOrigin } from '../services/urls';
import { courseDisplayReference } from '../utils/courseDisplayReference';

const fullImageUrl = (url) => /^https?:\/\//i.test(url || '') ? url : `${getServerOrigin()}${url?.startsWith('/') ? '' : '/'}${url || ''}`;

const getAttachments = (value) => {
  if (Array.isArray(value)) return value.filter((file) => file && typeof file === 'object');
  if (typeof value === 'string') {
    try {
      const parsed = JSON.parse(value);
      if (Array.isArray(parsed)) return parsed.filter((file) => file && typeof file === 'object');
      return parsed && typeof parsed === 'object' ? [parsed] : [];
    } catch (_) {
      return [];
    }
  }
  return value && typeof value === 'object' ? [value] : [];
};

export function CourseChatModal({ livraisonId, demandeRamassageId, onClose }) {
  const entityId = demandeRamassageId || livraisonId;
  const entityType = demandeRamassageId ? 'ramassages' : 'courses';
  const { user } = useAuth();
  const { socket } = useSocket();
  const [messages, setMessages] = useState([]);
  const [delivery, setDelivery] = useState(null);
  const [text, setText] = useState('');
  const [files, setFiles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const endRef = useRef(null);
  const fetchMessages = useCallback(async () => {
    try {
      const { data } = await api.get(`/messagerie/${entityType}/${entityId}`);
      setMessages(Array.isArray(data.messages) ? data.messages : []);
      setDelivery(data.livraison || data.ramassage || null);
    } catch (err) {
      console.error('Conversation de course:', err.response?.data || err.message);
    } finally { setLoading(false); }
  }, [entityId, entityType]);

  useEffect(() => { fetchMessages(); }, [fetchMessages]);
  useEffect(() => {
    if (!socket) return undefined;
    const refresh = (message) => {
      const messageId = demandeRamassageId ? message?.demande_ramassage_id : message?.livraison_id;
      if (Number(messageId) === Number(entityId)) fetchMessages();
    };
    socket.on('nouveau_message_course', refresh);
    return () => socket.off('nouveau_message_course', refresh);
  }, [socket, entityId, demandeRamassageId, fetchMessages]);
  useEffect(() => { endRef.current?.scrollIntoView({ behavior: 'smooth' }); }, [messages]);

  const send = async (event) => {
    event.preventDefault();
    if ((!text.trim() && !files.length) || sending) return;
    const body = new FormData();
    body.append('contenu', text.trim());
    files.forEach((file) => body.append('images', file));
    setSending(true);
    try {
      await api.post(`/messagerie/${entityType}/${entityId}`, body, { headers: { 'Content-Type': 'multipart/form-data' } });
      setText(''); setFiles([]); await fetchMessages();
    } catch (err) {
      window.alert(err.response?.data?.message || 'Le message n’a pas pu être envoyé.');
    } finally { setSending(false); }
  };

  const counterpart = user?.role === 'livreur'
    ? (delivery?.partenaire?.raison_sociale || delivery?.partenaire?.user?.nom || 'Partenaire')
    : user?.role === 'partenaire'
      ? (delivery?.livreur?.user?.nom || 'Livreur')
            : `${delivery?.partenaire?.raison_sociale || delivery?.partenaire?.user?.nom || 'Partenaire'} · ${delivery?.livreur?.user?.nom || 'Livreur'}`;

  return <div role="dialog" aria-modal="true" aria-label="Messages de la course" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }} style={{ position: 'fixed', inset: 0, zIndex: 1400, background: '#0f172a80', display: 'grid', placeItems: 'center', padding: 12 }}>
    <section style={{ width: 'min(560px, 100%)', height: 'min(680px, 92dvh)', background: '#fff', borderRadius: 18, boxShadow: '0 25px 80px #02061755', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
      <header style={{ padding: '14px 16px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid #e2e8f0' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}><span style={{ width: 38, height: 38, borderRadius: 12, display: 'grid', placeItems: 'center', background: '#eff6ff', color: '#0284c7' }}><MessageSquare size={19} /></span><div><b style={{ color: '#0f172a' }}>Messages · {counterpart}</b><small style={{ display: 'block', color: '#64748b', marginTop: 3 }}>{courseDisplayReference(delivery || {}, { isPickup: Boolean(demandeRamassageId), fallbackId: entityId })}</small></div></div>
        <button type="button" onClick={onClose} aria-label="Fermer" style={{ border: 0, background: '#f1f5f9', borderRadius: 9, width: 34, height: 34, cursor: 'pointer' }}><X size={17} /></button>
      </header>
      <div style={{ flex: 1, overflowY: 'auto', padding: 16, background: '#f8fafc' }}>
        {loading ? <div style={{ textAlign: 'center', color: '#64748b', padding: 30 }}><LoaderCircle size={18} /> Chargement…</div> : messages.length === 0 ? <div style={{ textAlign: 'center', color: '#64748b', padding: 30 }}>Aucun message pour cette course. Échangez ici avec votre interlocuteur.</div> : messages.map((message) => {
          const mine = Number(message.expediteur_id) === Number(user?.id);
          return <div key={message.id} style={{ display: 'flex', justifyContent: mine ? 'flex-end' : 'flex-start', marginBottom: 10 }}><article style={{ maxWidth: '84%', padding: '10px 12px', borderRadius: mine ? '14px 14px 4px 14px' : '14px 14px 14px 4px', background: mine ? '#e0f2fe' : '#fff', border: '1px solid #dbeafe', color: '#1e293b', boxShadow: '0 1px 3px #0f172a0a' }}>
            {!mine && <b style={{ color: '#0369a1', fontSize: 11, display: 'block', marginBottom: 4 }}>{['dispatch', 'admin'].includes(message.expediteur?.role) || /dispatch/i.test(message.expediteur?.nom || '') ? 'Dispatch' : (message.expediteur?.nom || 'Utilisateur')}</b>}
            {message.contenu && <div style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', fontSize: 13 }}>{message.contenu}</div>}
            {getAttachments(message.pieces_jointes).filter((file) => file.url).map((file, index) => <a key={`${file.url}-${index}`} href={fullImageUrl(file.url)} target="_blank" rel="noreferrer"><img src={fullImageUrl(file.url)} alt={file.nom || 'Image envoyée'} style={{ display: 'block', maxWidth: '100%', maxHeight: 230, objectFit: 'contain', borderRadius: 8, marginTop: 7 }} /></a>)}
            <small style={{ display: 'block', textAlign: 'right', color: '#64748b', fontSize: 10, marginTop: 5 }}>{new Date(message.created_at).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })}</small>
          </article></div>;
        })}<div ref={endRef} />
      </div>
      <form onSubmit={send} style={{ borderTop: '1px solid #e2e8f0', padding: 12, background: '#fff' }}>
        {files.length > 0 && <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 8 }}>{files.map((file, index) => <span key={`${file.name}-${index}`} style={{ fontSize: 11, background: '#f1f5f9', padding: '4px 7px', borderRadius: 8 }}>{file.name}<button type="button" onClick={() => setFiles((current) => current.filter((_, i) => i !== index))} style={{ border: 0, background: 'transparent', marginLeft: 5, cursor: 'pointer' }}>×</button></span>)}</div>}
        <div style={{ display: 'flex', alignItems: 'flex-end', gap: 8 }}>
          <label title="Joindre des images" style={{ flex: 'none', width: 40, height: 40, display: 'grid', placeItems: 'center', border: '1px solid #cbd5e1', borderRadius: 10, color: '#0284c7', cursor: 'pointer' }}><ImagePlus size={18} /><input type="file" accept="image/png,image/jpeg,image/webp" multiple hidden onChange={(e) => { const added = [...(e.target.files || [])]; setFiles((current) => [...current, ...added].slice(0, 4)); e.target.value = ''; }} /></label>
          <textarea value={text} onChange={(e) => setText(e.target.value)} rows={1} placeholder="Écrire un message…" style={{ flex: 1, minWidth: 0, resize: 'vertical', maxHeight: 100, border: '1px solid #cbd5e1', borderRadius: 10, padding: '10px 12px', font: 'inherit', fontSize: 13 }} />
          <button disabled={sending || (!text.trim() && !files.length)} type="submit" aria-label="Envoyer" style={{ flex: 'none', width: 42, height: 40, border: 0, borderRadius: 10, background: '#0284c7', color: '#fff', display: 'grid', placeItems: 'center', cursor: 'pointer', opacity: sending || (!text.trim() && !files.length) ? .55 : 1 }}>{sending ? <LoaderCircle size={17} /> : <Send size={17} />}</button>
        </div>
      </form>
    </section>
  </div>;
}

export default CourseChatModal;
