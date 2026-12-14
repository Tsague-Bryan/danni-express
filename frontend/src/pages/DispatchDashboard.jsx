import React, { useEffect, useMemo, useState } from 'react';
import { appConfirm, appPrompt } from '../services/appDialog';
import { usePersistentTab } from '../hooks/usePersistentTab';
import { useOutsideClick } from '../hooks/useOutsideClick';
import {
  AlertCircle,
  Banknote,
  Upload,
  ArrowUpRight,
  Bike,
  Box,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock3,
  DollarSign,
  Edit2,
  Info,
  LayoutDashboard,
  Menu,
  MessageSquare,
  Moon,
  Package,
  PackageCheck,
  Phone,
  PhoneCall,
  PhoneOff,
  RefreshCw,
  Search,
  Send,
  Settings,
  Smartphone,
  Truck,
  Trash2,
  WalletCards,
  FileSpreadsheet,
  Fuel,
  Download,
  Calendar,
  X,
  XCircle,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import api from '../services/api';
import ImageLightboxModal from '../components/ImageLightboxModal';
import JournalFinancierAuditTable from '../components/JournalFinancierAuditTable';
import ConsommationsTable from '../components/ConsommationsTable';
import CourseMessagesPage from '../components/CourseMessagesPage';
function resolveImageUrl(p) {
  if (!p) return '';
  if (p.startsWith('http://') || p.startsWith('https://') || p.startsWith('data:')) return p;
  const clean = p.startsWith('/') ? p : '/' + p;
  return `${getServerOrigin()}${clean}`;
}

import '../styles/dispatch-dashboard.css';
import '../styles/mobile-dashboards.css';
import { DashboardMobileTools } from '../components/DashboardMobileTools';
import { useSocket } from '../context/SocketContext';
import { useNotificationSound } from '../hooks/useNotificationSound';
import { UserNotificationsBell } from '../components/UserNotificationsBell';
import { ProductImage } from '../components/ProductImage';
import { getServerOrigin } from '../services/urls';
import { SeasonalLogo } from '../components/SeasonalLogo';

const NOTIFICATION_EVENTS = [
  'nouvelle_livraison_disponible',
  'statut_livraison_change',
  'nouveau_message',
  'nouveau_message_course',
  'nouvelle_demande_ramassage',
  'nouvelle_demande_retrait',
  'retraits_mis_a_jour',
  'demande_retrait_commission_livreur',
  'retraits_commissions_mis_a_jour',
  'course_stock_disponible',
  'nouvelle_notification',
];
const localDateInput = () => {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
};

export function DispatchDashboard({ theme = 'light', toggleTheme, onLogout }) {
  const { user } = useAuth();
  const { socket } = useSocket();

  const [lightboxImage, setLightboxImage] = useState(null);
  const [activeTab, setActiveTab] = usePersistentTab('danni-active-tab-dispatch', 'queue', ['queue','pickups','consommations','versements','retraits','rapport','messages','messages-livreurs']); // 'queue' | 'pickups' | 'consommations' | 'retraits' | 'rapport' | 'messages'
  const [drawer, setDrawer] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const profileMenuRef = useOutsideClick(profileOpen, () => setProfileOpen(false));
  const [queue, setQueue] = useState([]);
  const [drivers, setDrivers] = useState([]);
  const [pickups, setPickups] = useState([]);
  const [pickupDriverIds, setPickupDriverIds] = useState({});
  const [pickupFees, setPickupFees] = useState({});
  const [pickupDate, setPickupDate] = useState(localDateInput);
  const [retraits, setRetraits] = useState([]);
  const [retraitsLivreurs, setRetraitsLivreurs] = useState([]);
  const [versementsLivreurs, setVersementsLivreurs] = useState([]);
  const [partnersStocks, setPartnersStocks] = useState([]);
  const [retraitSousOnglet, setRetraitSousOnglet] = useState('partenaires'); // 'partenaires' | 'livreurs'
  const [modalValiderRetraitLivreur, setModalValiderRetraitLivreur] = useState(null);
  const [refTransactionLivreur, setRefTransactionLivreur] = useState('');
  const [justificatifFileLivreur, setJustificatifFileLivreur] = useState(null);
  const [justificatifPreviewLivreur, setJustificatifPreviewLivreur] = useState(null);
  const [noteVirementLivreur, setNoteVirementLivreur] = useState('');
  const [modalRefuserRetraitLivreur, setModalRefuserRetraitLivreur] = useState(null);
  const [motifRefusRetraitLivreur, setMotifRefusRetraitLivreur] = useState('');
  const [rapportDate, setRapportDate] = useState(localDateInput);
  const [rapportCourses, setRapportCourses] = useState([]);
  const [loadingRapport, setLoadingRapport] = useState(false);
  const [rapportSearch, setRapportSearch] = useState('');
  const [rapportFilter, setRapportFilter] = useState('all');
  const [rapportPage, setRapportPage] = useState(1);
  const [retraitNotice, setRetraitNotice] = useState(null);
  const [modalValiderRetrait, setModalValiderRetrait] = useState(null);
  const [refTransaction, setRefTransaction] = useState('');
  const [justificatifFile, setJustificatifFile] = useState(null);
  const [justificatifPreview, setJustificatifPreview] = useState(null);
  const [noteVirement, setNoteVirement] = useState('');
  const [modalRefuserRetrait, setModalRefuserRetrait] = useState(null);
  const [motifRefusRetrait, setMotifRefusRetrait] = useState('');
  const [submittingRetrait, setSubmittingRetrait] = useState(false);
  const [retraitFilter, setRetraitFilter] = useState('all'); // 'all' | 'en_attente' | 'valide' | 'annule'
  const [retraitSearch, setRetraitSearch] = useState('');
  const [messages, setMessages] = useState([]);
  const [activePartnerId, setActivePartnerId] = useState(null);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState(null);
  const [search, setSearch] = useState('');
  const [queueDate, setQueueDate] = useState(localDateInput);
  const [clockNow, setClockNow] = useState(Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setClockNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const conversations = useMemo(() => {
    const messagesByPartner = new Map();
    messages.forEach((message) => {
      const partnerId = message.partenaire_id || message.partenaire?.id;
      if (!partnerId) return;
      const key = String(partnerId);
      const thread = messagesByPartner.get(key) || [];
      thread.push(message);
      messagesByPartner.set(key, thread);
    });
    return partnersStocks.map((partner) => ({
      id: String(partner.id),
      partner,
      messages: messagesByPartner.get(String(partner.id)) || [],
    })).sort((a, b) => {
      const aLast = a.messages[a.messages.length - 1];
      const bLast = b.messages[b.messages.length - 1];
      const aTime = new Date(aLast?.created_at || 0).getTime();
      const bTime = new Date(bLast?.created_at || 0).getTime();
      return bTime - aTime || String(a.partner?.raison_sociale || '').localeCompare(String(b.partner?.raison_sociale || ''), 'fr');
    });
  }, [messages, partnersStocks]);

  const activeConversation = conversations.find((conversation) => conversation.id === String(activePartnerId));

  // Form states for selected delivery
  const [customHour, setCustomHour] = useState('');
  const [customDate, setCustomDate] = useState(localDateInput);
  const [selectedDriverId, setSelectedDriverId] = useState('');
  const [driverDetailsOpen, setDriverDetailsOpen] = useState(false);
  const [stockSuggestionModal, setStockSuggestionModal] = useState(null);
  const [deliveryCost, setDeliveryCost] = useState('2500');
  const [orderAmount, setOrderAmount] = useState('0');
  const [failureReason, setFailureReason] = useState('Client injoignable ou absent');
  const [unreachableReason, setUnreachableReason] = useState('');
  const [sendingUnreachableReason, setSendingUnreachableReason] = useState(false);
  const [chatInput, setChatInput] = useState('');
  const [pickupNotice, setPickupNotice] = useState(null);
  const { enabled: soundEnabled, toggle: toggleNotificationSound } = useNotificationSound(socket, NOTIFICATION_EVENTS);

  const fetchAll = async ({ silent = false } = {}) => {
    if (!silent) setLoading(true);
    try {
      const [queueRes, driversRes, pickupsRes, msgRes, retraitsRes, retraitsLivreursRes, versementsRes, partnersRes] = await Promise.all([
        api.get('/dispatch/queue', { params: { date: queueDate, includeCancelled: true } }).catch((err) => { console.error('File dispatch:', err.response?.data || err.message); return null; }),
        api.get('/dispatch/livreurs', { params: { date: queueDate } }).catch((err) => { console.error('Livreurs dispatch:', err.response?.data || err.message); return null; }),
        api.get('/dispatch/ramassages').catch((err) => { console.error('Ramassages dispatch:', err.response?.data || err.message); return null; }),
        api.get('/dispatch/messages').catch((err) => { console.error('Messages dispatch:', err.response?.data || err.message); return null; }),
        api.get('/dispatch/retraits').catch((err) => { console.error('Retraits dispatch:', err.response?.data || err.message); return null; }),
        api.get('/dispatch/retraits-commissions').catch((err) => { console.error('Retraits livreurs dispatch:', err.response?.data || err.message); return null; }),
        api.get('/dispatch/versements-livreurs').catch(() => null),
        api.get('/dispatch/partenaires-stocks').catch(() => null),
      ]);

      if (Array.isArray(queueRes?.data)) {
        setQueue(queueRes.data);
        setSelected((current) => {
          if (!current) return queueRes.data[0] || null;
          return queueRes.data.find((q) => String(q.id) === String(current.id)) || current;
        });
      }

      if (Array.isArray(driversRes?.data)) {
        setDrivers(driversRes.data);
        if (driversRes.data.length > 0 && !selectedDriverId) {
          setSelectedDriverId((driversRes.data.find((driver) => driver.disponible) || driversRes.data[0]).id);
        }
      }

      if (Array.isArray(pickupsRes?.data)) {
        setPickups(pickupsRes.data);
      }

      if (Array.isArray(msgRes?.data)) {
        setMessages(msgRes.data);
      }

      if (Array.isArray(retraitsRes?.data)) {
        setRetraits(retraitsRes.data);
      }

      if (Array.isArray(retraitsLivreursRes?.data)) {
        setRetraitsLivreurs(retraitsLivreursRes.data);
      }
      if (Array.isArray(versementsRes?.data)) setVersementsLivreurs(versementsRes.data);
      if (Array.isArray(partnersRes?.data)) setPartnersStocks(partnersRes.data);
    } catch (err) {
      console.error('Erreur dispatch fetchAll:', err);
    } finally {
      if (!silent) setLoading(false);
    }
  };

  const fetchRapport = async (targetDate) => {
    const d = targetDate || rapportDate;
    setLoadingRapport(true);
    try {
      const res = await api.get('/dispatch/queue', { params: { date: d, includeCancelled: true } });
      if (Array.isArray(res.data)) {
        setRapportCourses(res.data);
      }
    } catch (err) {
      console.error('Erreur chargement rapport dispatch:', err);
    } finally {
      setLoadingRapport(false);
    }
  };

  useEffect(() => {
    if (activeTab === 'rapport') {
      fetchRapport(rapportDate);
    }
  }, [activeTab, rapportDate]);

  const exporterRapportExcel = () => {
    if ((!rapportCourses || rapportCourses.length === 0) && reportPickups.length === 0) {
      alert('Aucune course ni aucun ramassage à exporter pour cette date.');
      return;
    }
    let csv = '\uFEFFType;Commande / Référence;Date;Heure d’envoi;Heure souhaitée;Heure de livraison;Partenaire;Destinataire / Produits;Téléphone;Commune;Adresse;Livreur;Résultat / Statut;Montant COD (FCFA);Frais (FCFA)\n';
    rapportCourses.forEach((c) => {
      const ref = `"${(c.numero_suivi || c.reference || `CMD-${c.id}`).replace(/"/g, '""')}"`;
      const dateStr = c.created_at ? new Date(c.created_at).toLocaleDateString('fr-FR') : '';
      const heureEnvoi = c.created_at ? new Date(c.created_at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) : '';
      const heureSouhaitee = c.heure_souhaitee || '';
      const heureLivraison = c.heure_fin ? new Date(c.heure_fin).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) : '';
      const partenaire = `"${(c.partenaire?.user?.nom || c.partenaire?.nom_boutique || 'Partenaire').replace(/"/g, '""')}"`;
      const destinataire = `"${(c.nom_client || 'Client').replace(/"/g, '""')}"`;
      const tel = `"${(c.telephone_client || '').replace(/"/g, '""')}"`;
      const commune = `"${(c.commune || '').replace(/"/g, '""')}"`;
      const adresse = `"${(c.adresse_livraison || '').replace(/"/g, '""')}"`;
      const livreur = `"${(c.livreur?.user?.nom || 'Non assigné').replace(/"/g, '""')}"`;
      let statutLabel = c.statut;
      if (c.statut === 'livre') statutLabel = 'Livrée';
      else if (c.statut === 'en_cours' || c.statut === 'attribuee') statutLabel = 'En cours';
      else if (c.statut === 'en_attente') statutLabel = 'En attente';
      else if (c.statut === 'echec') statutLabel = 'Échec de livraison';
      else if (c.statut === 'annulee') statutLabel = 'Annulée';
      const statut = `"${statutLabel}"`;
      const cod = Number(c.montant_cod || c.montant || 0);
      const frais = Number(c.frais_livraison || c.tarif_livraison || 0);

      csv += `Course;${ref};${dateStr};${heureEnvoi};${heureSouhaitee};${heureLivraison};${partenaire};${destinataire};${tel};${commune};${adresse};${livreur};${statut};${cod};${frais}\n`;
    });
    reportPickups.forEach((pickup) => {
      let items = pickup.articles;
      if (typeof items === 'string') { try { items = JSON.parse(items); } catch (_) { items = []; } }
      const products = Array.isArray(items) && items.length
        ? items.map((item) => `${item.nom_produit || item.produit_nom || 'Produit'} (x${item.quantite || 0})`).join(', ')
        : pickup.nom_produit || 'Ramassage de stock';
      const dateValue = pickup.date_ramassage || pickup.created_at;
      const pickupDay = dateValue ? new Date(`${String(dateValue).slice(0, 10)}T00:00:00`).toLocaleDateString('fr-FR') : '';
      const partner = `"${(pickup.partenaire?.raison_sociale || pickup.partenaire?.user?.nom || 'Partenaire').replace(/"/g, '""')}"`;
      const safeProducts = `"${products.replace(/"/g, '""')}"`;
      const phone = `"${String(pickup.telephone || '').replace(/"/g, '""')}"`;
      const city = `"${String(pickup.ville || '').replace(/"/g, '""')}"`;
      const driver = `"${(pickup.livreur?.user?.nom || 'Non assigné').replace(/"/g, '""')}"`;
      const status = pickup.stock_cree ? 'Réceptionné' : pickup.statut === 'ramasse' ? 'Ramassé' : 'En attente';
      csv += `Ramassage;"RAM-${pickup.id}";${pickupDay};;${pickup.heure_ramassage || ''};;${partner};${safeProducts};${phone};${city};;${driver};${status};0;${Number(pickup.frais_ramassage || 0)}\n`;
    });

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `Rapport_Dispatch_${rapportDate === 'all' ? 'Toutes_les_dates' : rapportDate}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  useEffect(() => {
    fetchAll();
  }, [queueDate]);

  useEffect(() => {
    if (!selected) return;
    const currentFee = Number(selected.frais_livraison || selected.frais_expedition || 0) > 0
      ? (selected.frais_livraison ?? selected.frais_expedition)
      : selected.tarif_lieu != null ? selected.tarif_lieu : 2500;
    setDeliveryCost(String(currentFee));
    setOrderAmount(String(selected.montant ?? 0));
  }, [selected?.id, selected?.frais_livraison, selected?.frais_expedition, selected?.tarif_lieu, selected?.montant]);

  useEffect(() => {
    if (!selected) return;
    setCustomHour(selected.heure_souhaitee || '');
    setCustomDate(selected.date_souhaitee || localDateInput());
  }, [selected?.id, selected?.heure_souhaitee, selected?.date_souhaitee]);

  useEffect(() => {
    if (!socket) return undefined;
    const refresh = () => fetchAll({ silent: true });
    const refreshForPickup = async (demande) => {
      setPickupNotice(demande || { nom_produit: 'Nouvelle demande' });
      try {
        const [pickupResponse, driverResponse] = await Promise.all([
          api.get('/dispatch/ramassages'),
          api.get('/dispatch/livreurs', { params: { date: queueDate } }),
        ]);
        if (Array.isArray(pickupResponse.data)) setPickups(pickupResponse.data);
        if (Array.isArray(driverResponse.data)) setDrivers(driverResponse.data);
      } catch (error) {
        console.error('Erreur actualisation des ramassages:', error);
      }
    };
    const refreshForRetrait = (demande) => {
      setRetraitNotice(demande || { partenaire_nom: 'Un partenaire', montant: 0 });
      fetchAll();
    };
    socket.on('nouvelle_livraison_disponible', refresh);
    socket.on('livraison_mise_a_jour', refresh);
    socket.on('statut_livraison_change', refresh);
    socket.on('nouveau_message', refresh);
    socket.on('nouvelle_demande_ramassage', refreshForPickup);
    socket.on('statut_ramassage_change', refreshForPickup);
    socket.on('stock_mis_a_jour', refreshForPickup);
    socket.on('stock_mis_a_jour', refreshForPickup);
    socket.on('nouvelle_demande_retrait', refreshForRetrait);
    socket.on('retraits_mis_a_jour', refresh);
    socket.on('demande_retrait_commission_livreur', refresh);
    socket.on('retraits_commissions_mis_a_jour', refresh);
    socket.on('versements_livreurs_mis_a_jour', refresh);
    socket.on('livraison_supprimee', refresh);
    socket.on('course_stock_disponible', refresh);
    return () => {
      socket.off('nouvelle_livraison_disponible', refresh);
      socket.off('livraison_mise_a_jour', refresh);
      socket.off('statut_livraison_change', refresh);
      socket.off('nouveau_message', refresh);
      socket.off('nouvelle_demande_ramassage', refreshForPickup);
      socket.off('statut_ramassage_change', refreshForPickup);
      socket.off('stock_mis_a_jour', refreshForPickup);
      socket.off('stock_mis_a_jour', refreshForPickup);
      socket.off('nouvelle_demande_retrait', refreshForRetrait);
      socket.off('retraits_mis_a_jour', refresh);
      socket.off('demande_retrait_commission_livreur', refresh);
      socket.off('retraits_commissions_mis_a_jour', refresh);
      socket.off('versements_livreurs_mis_a_jour', refresh);
      socket.off('livraison_supprimee', refresh);
      socket.off('course_stock_disponible', refresh);
    };
  }, [socket, queueDate]);

  useEffect(() => {
    if (!pickupNotice) return undefined;
    const timeout = window.setTimeout(() => setPickupNotice(null), 7000);
    return () => window.clearTimeout(timeout);
  }, [pickupNotice]);

  useEffect(() => {
    if (!retraitNotice) return undefined;
    const timeout = window.setTimeout(() => setRetraitNotice(null), 8000);
    return () => window.clearTimeout(timeout);
  }, [retraitNotice]);

  const handleValiderRetrait = async (e) => {
    e.preventDefault();
    if (!modalValiderRetrait) return;
    setSubmittingRetrait(true);
    try {
      let res;
      if (justificatifFile) {
        const formData = new FormData();
        if (refTransaction.trim()) formData.append('reference_transaction', refTransaction.trim());
        if (noteVirement.trim()) formData.append('note', noteVirement.trim());
        formData.append('justificatif', justificatifFile);
        res = await api.put(`/dispatch/retraits/${modalValiderRetrait.id}/valider`, formData);
      } else {
        res = await api.put(`/dispatch/retraits/${modalValiderRetrait.id}/valider`, {
          reference_transaction: refTransaction.trim() || undefined,
          note: noteVirement.trim() || undefined,
        });
      }
      alert(res.data?.message || 'Retrait validé avec succès ! Le montant a été soustrait de la caisse des gains du partenaire.');
      setModalValiderRetrait(null);
      setRefTransaction('');
      setNoteVirement('');
      setJustificatifFile(null);
      setJustificatifPreview(null);
      await fetchAll();
    } catch (err) {
      alert(err.response?.data?.message || 'Erreur lors de la validation du retrait.');
    } finally {
      setSubmittingRetrait(false);
    }
  };

  const handleRefuserRetrait = async (e) => {
    e.preventDefault();
    if (!modalRefuserRetrait) return;
    if (!motifRefusRetrait.trim()) {
      alert('Veuillez renseigner le motif obligatoire du refus.');
      return;
    }
    setSubmittingRetrait(true);
    try {
      const res = await api.put(`/dispatch/retraits/${modalRefuserRetrait.id}/refuser`, {
        motif: motifRefusRetrait.trim(),
      });
      alert(res.data?.message || 'Demande de retrait refusée.');
      setModalRefuserRetrait(null);
      setMotifRefusRetrait('');
      await fetchAll();
    } catch (err) {
      alert(err.response?.data?.message || 'Erreur lors du refus du retrait.');
    } finally {
      setSubmittingRetrait(false);
    }
  };

  const handleValiderRetraitLivreur = async (e) => {
    e.preventDefault();
    if (!modalValiderRetraitLivreur) return;
    setSubmittingRetrait(true);
    try {
      let res;
      if (justificatifFileLivreur) {
        const formData = new FormData();
        if (refTransactionLivreur.trim()) formData.append('reference_transaction', refTransactionLivreur.trim());
        if (noteVirementLivreur.trim()) formData.append('note', noteVirementLivreur.trim());
        formData.append('justificatif', justificatifFileLivreur);
        res = await api.put(`/dispatch/retraits-commissions/${modalValiderRetraitLivreur.id}/valider`, formData);
      } else {
        res = await api.put(`/dispatch/retraits-commissions/${modalValiderRetraitLivreur.id}/valider`, {
          reference_transaction: refTransactionLivreur.trim() || undefined,
          note: noteVirementLivreur.trim() || undefined,
        });
      }
      alert(res.data?.message || 'Retrait de commissions validé avec succès ! Le solde du livreur a été débité.');
      setModalValiderRetraitLivreur(null);
      setRefTransactionLivreur('');
      setNoteVirementLivreur('');
      setJustificatifFileLivreur(null);
      setJustificatifPreviewLivreur(null);
      await fetchAll();
    } catch (err) {
      alert(err.response?.data?.message || 'Erreur lors de la validation du retrait de commissions.');
    } finally {
      setSubmittingRetrait(false);
    }
  };

  const handleRefuserRetraitLivreur = async (e) => {
    e.preventDefault();
    if (!modalRefuserRetraitLivreur) return;
    if (!motifRefusRetraitLivreur.trim()) {
      alert('Veuillez renseigner le motif obligatoire du refus.');
      return;
    }
    setSubmittingRetrait(true);
    try {
      const res = await api.put(`/dispatch/retraits-commissions/${modalRefuserRetraitLivreur.id}/refuser`, {
        motif: motifRefusRetraitLivreur.trim(),
      });
      alert(res.data?.message || 'Demande de retrait de commissions refusée.');
      setModalRefuserRetraitLivreur(null);
      setMotifRefusRetraitLivreur('');
      await fetchAll();
    } catch (err) {
      alert(err.response?.data?.message || 'Erreur lors du refus du retrait de commissions.');
    } finally {
      setSubmittingRetrait(false);
    }
  };

  // Étape b : Appel client
  const handleAppel = async (isJoignable) => {
    if (!selected) return;
    try {
      if (!isJoignable) setUnreachableReason('');
      await api.put(`/dispatch/livraisons/${selected.id}/appel`, { client_joignable: isJoignable });
      await fetchAll();
    } catch (err) {
      alert(err.response?.data?.message || 'Erreur enregistrement appel.');
    }
  };

  const handleSendUnreachableReason = async (event) => {
    event.preventDefault();
    if (!selected || !unreachableReason.trim()) return;
    try {
      setSendingUnreachableReason(true);
      const reference = selected.numero_suivi || selected.reference;
      await api.post('/dispatch/messages', {
        contenu: `Concernant la commande ${reference} : le client est injoignable. Motif : ${unreachableReason.trim()}`,
        partenaire_id: Number(selected.partenaire_id),
        destinataire_id: selected.partenaire?.user_id || null,
        livraison_id: selected.id,
      });
      setUnreachableReason('');
      alert('Le motif a été envoyé au partenaire. La commande reste active.');
      await fetchAll();
    } catch (err) {
      alert(err.response?.data?.message || 'Impossible d’envoyer le motif au partenaire.');
    } finally {
      setSendingUnreachableReason(false);
    }
  };

  // Étape c : Avis dispatch
  const handleAvis = async (avisValide) => {
    if (!selected) return;
    try {
      await api.put(`/dispatch/livraisons/${selected.id}/avis`, {
        avis: avisValide ? 'valide' : 'annule',
        heure_souhaitee: customHour || selected.heure_souhaitee,
      });
      await fetchAll();
    } catch (err) {
      alert(err.response?.data?.message || 'Erreur enregistrement avis.');
    }
  };

  // Étape d : Heure souhaitée
  const handleSaveHour = async () => {
    if (!selected || (!customDate && !customHour)) return;
    try {
      await api.put(`/dispatch/livraisons/${selected.id}/heure`, { heure_souhaitee: customHour, date_souhaitee: customDate });
      await fetchAll();
      alert('Date et heure de course enregistrées.');
    } catch (err) {
      alert(err.response?.data?.message || 'Erreur mise à jour heure.');
    }
  };

  const handleSaveDeliveryCost = async () => {
    if (!selected) return;
    const amount = Number(deliveryCost);
    if (!Number.isFinite(amount) || amount < 0) {
      alert('Saisissez un montant positif ou nul.');
      return;
    }
    try {
      await api.put(`/dispatch/livraisons/${selected.id}/tarif`, { frais_livraison: amount });
      await fetchAll();
      alert('Frais de livraison enregistrés.');
    } catch (err) {
      alert(err.response?.data?.message || 'Erreur lors de l’enregistrement des frais.');
    }
  };

  const handleSaveOrderAmount = async () => {
    if (!selected) return;
    const amount = Number(orderAmount);
    if (!Number.isFinite(amount) || amount < 0) {
      alert('Saisissez un montant positif ou nul.');
      return;
    }
    try {
      const { data } = await api.put(`/dispatch/livraisons/${selected.id}/montant`, { montant: amount });
      if (data?.livraison) {
        setQueue((current) => current.map((item) => item.id === data.livraison.id ? { ...item, ...data.livraison } : item));
        setSelected((current) => current?.id === data.livraison.id ? { ...current, ...data.livraison } : current);
      }
      setOrderAmount(String(data?.livraison?.montant ?? amount));
      alert(data?.message || 'Montant de la commande mis à jour.');
    } catch (err) {
      alert(err.response?.data?.message || 'Erreur lors de la mise à jour du montant.');
    }
  };

  // Étape e : Lancer la course (avec assignation livreur)
  const handleLancerCourse = async (action) => {
    if (!selected) return;
    try {
      const { data } = await api.put(`/dispatch/livraisons/${selected.id}/course`, {
        action,
        livreur_id: selectedDriverId || (drivers.find((driver) => driver.disponible)?.id || null),
        frais_livraison: parseFloat(deliveryCost || 2500),
      });
      if (data?.livraison) {
        const updated = data.livraison;
        setQueue((current) => current.map((item) => item.id === updated.id ? { ...item, ...updated } : item));
        setSelected((current) => current?.id === updated.id ? { ...current, ...updated } : current);
      }
      alert(data?.message || 'Course attribuée au livreur.');
      void fetchAll();
    } catch (err) {
      const details = err.response?.data;
      setStockSuggestionModal({
        action,
        message: details?.message || 'Impossible d’attribuer cette course au livreur sélectionné.',
        suggestions: Array.isArray(details?.suggested_livreurs) ? details.suggested_livreurs : [],
        stock: details?.stock_manquant || null,
      });
    }
  };

  const handleDeleteOrderFromQueue = async (order) => {
    const reference = order.numero_suivi || order.reference || `CMD-${order.id}`;
    if (!await appConfirm(`Supprimer définitivement la course #${reference} ? Le stock non livré sera réintégré au magasin du partenaire.`, { title: 'Supprimer cette course ?' })) return;
    try {
      const { data } = await api.delete(`/dispatch/livraisons/${order.id}`);
      alert(data?.message || 'Course supprimée.');
      await fetchAll();
    } catch (err) {
      alert(err.response?.data?.message || 'Impossible de supprimer cette commande.');
    }
  };

  const handleCancelOrder = async (order) => {
    const reference = order.numero_suivi || order.reference || `CMD-${order.id}`;
    if (!await appConfirm(`Annuler la course #${reference} ? Elle restera dans l’historique avec le statut « annulée ».`, { title: 'Annuler cette course ?' })) return;
    try {
      const { data } = await api.put(`/dispatch/livraisons/${order.id}/course`, {
        action: 'annuler',
        livreur_id: order.livreur_id || undefined,
      });
      alert(data?.message || 'Course annulée. Elle reste dans l’historique.');
      await fetchAll();
    } catch (err) {
      alert(err.response?.data?.message || 'Impossible d’annuler cette course.');
    }
  };

  const handleReactivateOrder = async (order) => {
    const reference = order.numero_suivi || order.reference || `CMD-${order.id}`;
    if (!await appConfirm(`Réactiver la course #${reference} ? Sa date et son heure seront réinitialisées à maintenant.`, { title: 'Réactiver cette course ?' })) return;
    try {
      const { data } = await api.put(`/dispatch/livraisons/${order.id}/course`, { action: 'reactiver' });
      if (data?.livraison) {
        setQueue((current) => current.map((item) => item.id === order.id ? { ...item, ...data.livraison } : item));
        setSelected((current) => current?.id === order.id ? { ...current, ...data.livraison } : current);
      }
      await fetchAll();
    } catch (err) {
      alert(err.response?.data?.message || 'Impossible de réactiver cette course.');
    }
  };

  const handleChooseSuggestedDriver = async (driver) => {
    if (!selected || !driver) return;
    try {
      const { data } = await api.put(`/dispatch/livraisons/${selected.id}/course`, {
        action: stockSuggestionModal?.action || 'en_cours',
        livreur_id: driver.id,
        frais_livraison: parseFloat(deliveryCost || 2500),
      });
      setSelectedDriverId(String(driver.id));
      if (data?.livraison) {
        setQueue((current) => current.map((item) => item.id === data.livraison.id ? { ...item, ...data.livraison } : item));
        setSelected((current) => current?.id === data.livraison.id ? { ...current, ...data.livraison } : current);
      }
      setStockSuggestionModal(null);
      await fetchAll();
    } catch (err) {
      const details = err.response?.data;
      setStockSuggestionModal((current) => ({
        ...current,
        message: details?.message || 'Impossible d’attribuer cette course à ce livreur.',
        suggestions: Array.isArray(details?.suggested_livreurs) ? details.suggested_livreurs : [],
        stock: details?.stock_manquant || current?.stock || null,
      }));
    }
  };

  const handleDeleteOldUnconfirmedCourse = async () => {
    if (!selected) return;
    if (!await appConfirm(`Supprimer définitivement la course #${selected.numero_suivi || selected.reference} ? Son stock réservé sera rendu au partenaire.`)) return;
    try {
      const { data } = await api.delete(`/dispatch/livraisons/${selected.id}/non-confirmee`);
      alert(data?.message || 'Course supprimée.');
      await fetchAll();
    } catch (err) {
      alert(err.response?.data?.message || 'Impossible de supprimer cette course.');
    }
  };

  // Étape f : Résultat (Livré ou Échec)
  const handleResultat = async (resultat) => {
    if (!selected) return;
    try {
      await api.put(`/dispatch/livraisons/${selected.id}/resultat`, {
        resultat,
        motif_refus: failureReason,
        frais_expedition: parseFloat(deliveryCost || 2500),
        frais_livraison: parseFloat(deliveryCost || 2500),
      });
      await fetchAll();
    } catch (err) {
      alert(err.response?.data?.message || 'Erreur enregistrement résultat.');
    }
  };

  const handleAssignPickup = async (id) => {
    const livreur_id = pickupDriverIds[id] || drivers.find((driver) => driver.disponible)?.id || drivers[0]?.id;
    if (!livreur_id) { alert('Aucun livreur actif enregistré.'); return; }
    try {
      await api.put('/dispatch/ramassages/' + id + '/assigner', { livreur_id });
      await fetchAll();
    } catch (err) {
      alert(err.response?.data?.message || 'Erreur lors de l’affectation du ramassage.');
    }
  };

  const handleSavePickupFee = async (id) => {
    const frais_ramassage = Number(pickupFees[id]);
    if (!Number.isFinite(frais_ramassage) || frais_ramassage <= 0) {
      alert('Saisissez un tarif de ramassage supérieur à 0 FCFA.');
      return;
    }
    try {
      await api.put(`/dispatch/ramassages/${id}/tarif`, { frais_ramassage });
      await fetchAll();
    } catch (err) {
      alert(err.response?.data?.message || 'Impossible d’enregistrer le tarif du ramassage.');
    }
  };

  const handleDeletePickup = async (pickup) => {
    const alreadyCancelled = ['annule', 'refusee'].includes(pickup.statut);
    const explanation = alreadyCancelled
      ? `Ce ramassage est déjà clôturé et restera dans l’historique.`
      : `Annuler la demande de ramassage de « ${pickup.nom_produit} » ? Elle restera conservée dans l’historique.`;
    if (!await appConfirm(explanation, { title: alreadyCancelled ? 'Ramassage déjà annulé' : 'Annuler ce ramassage ?' })) return;
    try {
      const { data } = await api.delete(`/dispatch/ramassages/${pickup.id}`);
      alert(data?.message || 'Ramassage annulé.');
      await fetchAll();
    } catch (err) {
      alert(err.response?.data?.message || 'Impossible de supprimer ce ramassage.');
    }
  };

  const handleReactivatePickup = async (pickup) => {
    if (!await appConfirm(`Réactiver le ramassage de ${pickup.nom_produit || 'ce stock'} ? La date et l’heure seront remises à maintenant.`, { title: 'Réactiver le ramassage ?' })) return;
    try {
      await api.put(`/dispatch/ramassages/${pickup.id}/reactiver`);
      await fetchAll();
    } catch (err) {
      alert(err.response?.data?.message || 'Impossible de réactiver ce ramassage.');
    }
  };

  // Envoi message chat Dispatch -> Partenaire
  const handleSendChat = async (e) => {
    e.preventDefault();
    if (!chatInput.trim()) return;
    if (!activeConversation) {
      alert('Sélectionnez une conversation partenaire avant de répondre.');
      return;
    }
    try {
      await api.post('/dispatch/messages', {
        contenu: chatInput.trim(),
        partenaire_id: Number(activeConversation.id),
        destinataire_id: activeConversation.partner?.user_id || null,
      });
      setChatInput('');
      await fetchAll();
    } catch (err) {
      alert("Erreur envoi message.");
    }
  };

  const rows = queue.filter((x) =>
    `${x.numero_suivi || ''} ${x.nom_destinataire || ''} ${x.telephone_destinataire || ''} ${x.produit_nom || ''}`
      .toLowerCase()
      .includes(search.toLowerCase())
  );
  const reportPickups = pickups.filter((pickup) => {
    if (rapportDate === 'all') return true;
    const pickupDay = pickup.date_ramassage || String(pickup.created_at || '').slice(0, 10);
    return pickupDay === rapportDate;
  });
  const filteredReportCourses = rapportCourses.filter((course) => {
    if (rapportFilter === 'livre' && course.statut !== 'livre') return false;
    if (rapportFilter === 'en_cours' && !['en_cours', 'attribuee'].includes(course.statut)) return false;
    if (rapportFilter === 'en_attente' && course.statut !== 'en_attente') return false;
    if (rapportFilter === 'echec' && course.statut !== 'echec') return false;
    if (rapportFilter === 'annulee' && !['annulee', 'retourne'].includes(course.statut)) return false;
    if (rapportFilter === 'ramassages') return false;
    if (rapportSearch.trim()) {
      const term = rapportSearch.toLowerCase();
      const text = `${course.numero_suivi || ''} ${course.reference || ''} ${course.nom_destinataire || ''} ${course.telephone_destinataire || ''} ${course.ville_destination || ''} ${course.adresse_livraison || ''} ${course.produit_nom || ''} ${course.partenaire?.raison_sociale || course.partenaire?.user?.nom || ''} ${course.livreur?.user?.nom || ''}`.toLowerCase();
      return text.includes(term);
    }
    return true;
  });
  const filteredReportPickups = (rapportFilter === 'all' || rapportFilter === 'ramassages')
    ? reportPickups.filter((pickup) => {
        if (!rapportSearch.trim()) return true;
        const term = rapportSearch.toLowerCase();
        let items = pickup.articles;
        if (typeof items === 'string') { try { items = JSON.parse(items); } catch (_) { items = []; } }
        const names = Array.isArray(items) ? items.map((item) => item.nom_produit || item.produit_nom || '').join(' ') : '';
        const text = `${pickup.nom_produit || ''} ${names} ${pickup.telephone || ''} ${pickup.ville || ''} ${pickup.partenaire?.raison_sociale || pickup.partenaire?.user?.nom || ''} ${pickup.livreur?.user?.nom || ''}`.toLowerCase();
        return text.includes(term);
      })
    : [];
  const reportRows = [
    ...filteredReportCourses.map((data) => ({ kind: 'course', data })),
    ...filteredReportPickups.map((data) => ({ kind: 'ramassage', data })),
  ];
  const reportPageSize = 10;
  const reportTotalPages = Math.max(1, Math.ceil(reportRows.length / reportPageSize));
  const visibleReportRows = reportRows.slice((rapportPage - 1) * reportPageSize, rapportPage * reportPageSize);
  useEffect(() => setRapportPage(1), [rapportDate, rapportFilter, rapportSearch]);
  useEffect(() => setRapportPage((page) => Math.min(page, reportTotalPages)), [reportTotalPages]);
  const pickupRows = pickups.filter((pickup) => {
    if (pickup.statut === 'annule') return false;
    if (!pickupDate) return true;
    const pickupDay = pickup.date_ramassage || String(pickup.created_at || '').slice(0, 10);
    return pickupDay === pickupDate;
  });
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);
  const canDeleteOldUnconfirmedCourse = Boolean(
    selected?.livreur_id &&
    !selected.reception_confirmee_livreur &&
    ['attribuee', 'en_cours'].includes(selected.statut) &&
    selected.created_at && new Date(selected.created_at) < startOfToday
  );

  return (
    <div className="dispatch-page">
      {/* Sidebar */}
      <aside className="dispatch-sidebar">
        <div className="dispatch-brand">
          <SeasonalLogo alt="Danni Express" />
          <div>
            <b>DANNI EXPRESS</b>
            <small>Gestionnaire Dispatch</small>
          </div>
        </div>
        <nav>
          <button className={activeTab === 'queue' ? 'active' : ''} onClick={() => setActiveTab('queue')}>
            <Clock3 size={18} />
            File des commandes
            <em>{queue.length}</em>
          </button>
          <button className={activeTab === 'pickups' ? 'active' : ''} onClick={() => setActiveTab('pickups')}>
            <Box size={18} />
            Ramassages de stock
            <em>{pickups.filter((p) => p.statut === 'en_attente').length}</em>
          </button>
          <button className={activeTab === 'consommations' ? 'active' : ''} onClick={() => setActiveTab('consommations')}>
            <Fuel size={18} />
            Consommations livreurs
          </button>
          <button className={activeTab === 'versements' ? 'active' : ''} onClick={() => setActiveTab('versements')}>
            <Banknote size={18} />
            Versements Caisses
            <em style={versementsLivreurs.filter((v) => v.statut === 'en_attente').length > 0 ? { background: '#ed174d', color: '#ffffff' } : {}}>
              {versementsLivreurs.filter((v) => v.statut === 'en_attente').length}
            </em>
          </button>
          <button className={activeTab === 'retraits' ? 'active' : ''} onClick={() => setActiveTab('retraits')}>
            <WalletCards size={18} />
            Retraits & Gains
            <em style={(retraits.filter((r) => r.statut === 'en_attente').length + retraitsLivreurs.filter((r) => r.statut === 'en_attente').length) > 0 ? { background: '#ed174d', color: '#ffffff' } : {}}>
              {retraits.filter((r) => r.statut === 'en_attente').length + retraitsLivreurs.filter((r) => r.statut === 'en_attente').length}
            </em>
          </button>
          <button className={activeTab === 'rapport' ? 'active' : ''} onClick={() => setActiveTab('rapport')}>
            <FileSpreadsheet size={18} />
            Rapport journalier
          </button>
          <button className={activeTab === 'messages' ? 'active' : ''} onClick={() => setActiveTab('messages')}>
            <MessageSquare size={18} />
            Messagerie Partenaires
            <em>{messages.length}</em>
          </button>
          <button className={activeTab === 'messages-livreurs' ? 'active' : ''} onClick={() => setActiveTab('messages-livreurs')}>
            <Bike size={18} />
            Messagerie livreurs
          </button>
        </nav>
        <div className="dispatch-sidebar-footer">
          <span style={{ width: '8px', height: '8px', borderRadius: '50%', background: '#10b981', display: 'inline-block', marginRight: '6px' }} />
          Réseau Hub National Synchro
        </div>
      </aside>

      {/* Main Content */}
      <main className="dispatch-main">
        {/* Topbar */}
        <header className="dispatch-topbar" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 24px', height: '64px', background: theme === 'dark' ? '#1e293b' : '#ffffff', borderBottom: theme === 'dark' ? '1px solid #334155' : '1px solid #e2e8f0', position: 'relative' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <button
              type="button"
              className="dispatch-menu-button"
              onClick={() => setDrawer(true)}
              aria-label="Menu principal"
              style={{ border: 0, background: 'transparent', cursor: 'pointer', padding: '4px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
            >
              <Menu size={22} color={theme === 'dark' ? '#f1f5f9' : '#1e293b'} />
            </button>
            <SeasonalLogo alt="" style={{ height: '28px' }} />
            <b style={{ fontSize: '15px', color: theme === 'dark' ? '#f1f5f9' : '#1e293b' }}>Dispatch</b>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
            <UserNotificationsBell label="Notifications Dispatch" />
            <div ref={profileMenuRef} style={{ position: 'relative' }}>
              <button
                onClick={() => setProfileOpen(!profileOpen)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  background: theme === 'dark' ? '#0f172a' : '#f8fafc',
                  border: theme === 'dark' ? '1px solid #334155' : '1px solid #e2e8f0',
                  borderRadius: '20px',
                  padding: '4px 12px 4px 6px',
                  cursor: 'pointer',
                }}
              >
                <div style={{ width: 28, height: 28, borderRadius: '50%', background: '#0284c7', color: '#fff', display: 'grid', placeItems: 'center', fontWeight: 'bold', fontSize: '12px' }}>
                  GD
                </div>
                <div style={{ textAlign: 'left', lineHeight: 1.2 }}>
                  <b style={{ fontSize: '12px', color: theme === 'dark' ? '#f1f5f9' : '#0f172a', display: 'block' }}>Gestionnaire Dispatch</b>
                  <small style={{ fontSize: '10px', color: theme === 'dark' ? '#94a3b8' : '#64748b' }}>Régulateur</small>
                </div>
                <ChevronDown size={14} style={{ color: theme === 'dark' ? '#94a3b8' : '#64748b' }} />
              </button>

              {profileOpen && (
                <div
                  style={{
                    position: 'absolute',
                    top: '115%',
                    right: 0,
                    width: '220px',
                    background: theme === 'dark' ? '#1e293b' : '#ffffff',
                    border: theme === 'dark' ? '1px solid #334155' : '1px solid #e2e8f0',
                    borderRadius: '12px',
                    boxShadow: '0 10px 25px rgba(0,0,0,0.3)',
                    zIndex: 100,
                    padding: '8px',
                  }}
                >
                  <div style={{ padding: '6px 10px', borderBottom: theme === 'dark' ? '1px solid #334155' : '1px solid #f1f5f9', marginBottom: '6px' }}>
                    <b style={{ fontSize: '13px', color: theme === 'dark' ? '#f1f5f9' : '#0f172a' }}>Gestionnaire Dispatch</b>
                    <span style={{ fontSize: '11px', color: theme === 'dark' ? '#94a3b8' : '#64748b', display: 'block' }}>{user?.email}</span>
                  </div>
                  <button
                    type="button"
                    onClick={toggleNotificationSound}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '8px',
                      width: '100%',
                      padding: '8px 10px',
                      background: 'transparent',
                      border: 'none',
                      borderRadius: '6px',
                      cursor: 'pointer',
                      fontSize: '12px',
                      color: theme === 'dark' ? '#e2e8f0' : '#334155',
                    }}
                  >
                    {soundEnabled ? <Volume2 size={16} color="#047857" /> : <VolumeX size={16} color="#475569" />}
                    <span>Sonnerie : {soundEnabled ? 'Activée' : 'Coupée'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => { toggleTheme?.(); setProfileOpen(false); }}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '8px',
                      width: '100%',
                      padding: '8px 10px',
                      background: 'transparent',
                      border: 'none',
                      borderRadius: '6px',
                      cursor: 'pointer',
                      fontSize: '12px',
                      color: theme === 'dark' ? '#e2e8f0' : '#334155',
                    }}
                  >
                    <Moon size={15} />
                    <span>Mode {theme === 'dark' ? 'clair' : 'sombre'}</span>
                  </button>
                  <button
                    onClick={onLogout}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '8px',
                      width: '100%',
                      padding: '8px 10px',
                      marginTop: '4px',
                      background: '#fee2e2',
                      border: 'none',
                      borderRadius: '6px',
                      cursor: 'pointer',
                      fontSize: '12px',
                      fontWeight: 700,
                      color: '#dc2626',
                    }}
                  >
                    Déconnexion
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Mobile Drawer Slide-over */}
        {drawer && (
          <div className="dispatch-drawer" style={{ display: 'block' }}>
            <div onClick={() => setDrawer(false)} />
            <div className="dispatch-drawer-panel">
              <div className="dispatch-brand" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingBottom: '20px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                  <SeasonalLogo alt="Danni Express" />
                  <div>
                    <b>DANNI EXPRESS</b>
                    <small>Gestionnaire Dispatch</small>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setDrawer(false)}
                  style={{ background: 'none', border: 'none', color: '#fff', cursor: 'pointer', padding: 4 }}
                >
                  <X size={22} />
                </button>
              </div>

              <nav style={{ marginTop: '14px', display: 'grid', gap: '8px' }}>
                <button
                  className={activeTab === 'queue' ? 'active' : ''}
                  onClick={() => {
                    setActiveTab('queue');
                    setDrawer(false);
                  }}
                >
                  <Clock3 size={18} />
                  File des commandes
                  <em>{queue.length}</em>
                </button>
                <button
                  className={activeTab === 'pickups' ? 'active' : ''}
                  onClick={() => {
                    setActiveTab('pickups');
                    setDrawer(false);
                  }}
                >
                  <Box size={18} />
                  Ramassages de stock
                  <em>{pickups.filter((p) => p.statut === 'en_attente').length}</em>
                </button>
                <button className={activeTab === 'consommations' ? 'active' : ''} onClick={() => { setActiveTab('consommations'); setDrawer(false); }}>
                  <Fuel size={18} />
                  Consommations livreurs
                </button>
                <button
                  className={activeTab === 'versements' ? 'active' : ''}
                  onClick={() => {
                    setActiveTab('versements');
                    setDrawer(false);
                  }}
                >
                  <Banknote size={18} />
                  Versements Caisses
                  <em style={versementsLivreurs.filter((v) => v.statut === 'en_attente').length > 0 ? { background: '#ed174d', color: '#ffffff' } : {}}>
                    {versementsLivreurs.filter((v) => v.statut === 'en_attente').length}
                  </em>
                </button>
                <button
                  className={activeTab === 'retraits' ? 'active' : ''}
                  onClick={() => {
                    setActiveTab('retraits');
                    setDrawer(false);
                  }}
                >
                  <WalletCards size={18} />
                  Retraits & Gains
                  <em style={(retraits.filter((r) => r.statut === 'en_attente').length + retraitsLivreurs.filter((r) => r.statut === 'en_attente').length) > 0 ? { background: '#ed174d', color: '#ffffff' } : {}}>
                    {retraits.filter((r) => r.statut === 'en_attente').length + retraitsLivreurs.filter((r) => r.statut === 'en_attente').length}
                  </em>
                </button>
                <button
                  className={activeTab === 'rapport' ? 'active' : ''}
                  onClick={() => {
                    setActiveTab('rapport');
                    setDrawer(false);
                  }}
                >
                  <FileSpreadsheet size={18} />
                  Rapport journalier
                </button>
                <button
                  className={activeTab === 'messages' ? 'active' : ''}
                  onClick={() => {
                    setActiveTab('messages');
                    setDrawer(false);
                  }}
                >
                  <MessageSquare size={18} />
                  Messagerie Partenaires
                  <em>{messages.length}</em>
                </button>
                <button
                  className={activeTab === 'messages-livreurs' ? 'active' : ''}
                  onClick={() => {
                    setActiveTab('messages-livreurs');
                    setDrawer(false);
                  }}
                >
                  <Bike size={18} />
                  Messagerie livreurs
                </button>
              </nav>

              <div className="dispatch-sidebar-footer" style={{ marginTop: 'auto' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 12 }}>
                  <span style={{ width: 8, height: 8, borderRadius: '50%', background: '#10b981', display: 'inline-block' }} />
                  <small style={{ color: '#cbd5e1', fontSize: 11 }}>Hub National Synchro</small>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setDrawer(false);
                    onLogout?.();
                  }}
                  style={{
                    width: '100%',
                    padding: '10px',
                    borderRadius: 8,
                    border: 'none',
                    background: '#dc2626',
                    color: '#fff',
                    fontWeight: 700,
                    fontSize: 12,
                    cursor: 'pointer',
                  }}
                >
                  Déconnexion
                </button>
              </div>
            </div>
          </div>
        )}

        {pickupNotice && (
          <div role="status" aria-live="assertive" style={{ position: 'fixed', top: '78px', right: '16px', zIndex: 1000, width: 'calc(100vw - 32px)', maxWidth: '380px', boxSizing: 'border-box', padding: '14px 18px', borderRadius: '12px', background: '#065f46', color: '#fff', boxShadow: '0 12px 30px rgba(15, 23, 42, .22)', overflowWrap: 'anywhere' }}>
            <strong style={{ display: 'block', marginBottom: '3px' }}>Nouveau ramassage reçu</strong>
            <span style={{ fontSize: '13px' }}>{pickupNotice.nom_produit || 'Une demande de ramassage'}{pickupNotice.quantite ? ` • ${pickupNotice.quantite} unités` : ''}</span>
            <button type="button" onClick={() => { setActiveTab('pickups'); setPickupNotice(null); }} style={{ display: 'block', marginTop: '8px', border: 0, padding: 0, background: 'transparent', color: '#d1fae5', fontWeight: 700, textDecoration: 'underline', cursor: 'pointer' }}>
              Voir les demandes
            </button>
          </div>
        )}

        {retraitNotice && (
          <div
            role="status"
            aria-live="assertive"
            style={{
              position: 'fixed',
              top: pickupNotice ? '170px' : '78px',
              right: '16px',
              zIndex: 1000,
              width: 'calc(100vw - 32px)',
              maxWidth: '400px',
              boxSizing: 'border-box',
              padding: '14px 18px',
              borderRadius: '12px',
              background: '#0f172a',
              color: '#fff',
              borderLeft: '5px solid #10b981',
              boxShadow: '0 12px 30px rgba(15, 23, 42, .3)',
              overflowWrap: 'anywhere',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
              <strong style={{ display: 'flex', alignItems: 'center', gap: '6px', color: '#34d399', fontSize: '13px' }}>
                <WalletCards size={16} /> Demande de retrait marchand
              </strong>
              <button
                type="button"
                onClick={() => setRetraitNotice(null)}
                style={{ background: 'none', border: 0, color: '#94a3b8', cursor: 'pointer', padding: 0 }}
              >
                <X size={16} />
              </button>
            </div>
            <p style={{ margin: '6px 0 0', fontSize: '12px', color: '#e2e8f0' }}>
              <b>{retraitNotice.partenaire_nom || 'Un partenaire'}</b> sollicite un virement de{' '}
              <b style={{ color: '#34d399' }}>{Number(retraitNotice.montant || 0).toLocaleString('fr-FR')} FCFA</b>.
            </p>
            {retraitNotice.motif && (
              <div style={{ fontSize: '11px', color: '#94a3b8', marginTop: '4px' }}>
                Coordonnées : {retraitNotice.motif}
              </div>
            )}
            <button
              type="button"
              onClick={() => {
                setActiveTab('retraits');
                setRetraitNotice(null);
              }}
              style={{
                display: 'inline-block',
                marginTop: '10px',
                border: 0,
                padding: '6px 14px',
                borderRadius: '6px',
                background: '#10b981',
                color: '#fff',
                fontWeight: 700,
                fontSize: '11px',
                cursor: 'pointer',
              }}
            >
              Traiter le retrait →
            </button>
          </div>
        )}

        {/* Section Onglet 1 : File des commandes & étapes */}
        {activeTab === 'queue' && (
          <div style={{ padding: '1.5rem' }}>
            <div className="dispatch-queue-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem', flexWrap: 'wrap', gap: '10px' }}>
              <div>
                <h1 style={{ margin: 0, fontSize: '22px', fontWeight: '850', color: '#1e293b' }}>
                  Pilotage du flux des commandes partenaires
                </h1>
              </div>

              <div className="dispatch-queue-tools" style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
                <label className="dispatch-queue-date" aria-label="Filtrer les commandes par date">
                  <Calendar size={16} aria-hidden="true" />
                  <input
                    type="date"
                    value={queueDate}
                    onChange={(e) => setQueueDate(e.target.value || localDateInput())}
                    aria-label="Date des commandes"
                  />
                </label>
                <input className="dispatch-queue-search-input"
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Rechercher par N°, client, tél..."
                  style={{ padding: '8px 14px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '13px', width: '280px' }}
                />
              </div>
            </div>

            {/* Workspace double panel */}
            <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr', gap: '1.5rem', alignItems: 'start' }}>
              {/* Panneau gauche : File d'attente */}
              <div style={{ background: '#ffffff', borderRadius: '14px', border: '1px solid #e2e8f0', overflow: 'hidden' }}>
                <div style={{ padding: '12px 16px', background: '#f8fafc', borderBottom: '1px solid #e2e8f0', fontWeight: '800', fontSize: '12px', color: '#64748b' }}>
                  COMMANDES RÉPERTORIÉES ({rows.length})
                </div>

                <div style={{ maxHeight: '600px', overflowY: 'auto' }}>
                  {rows.length === 0 ? (
                    <div style={{ padding: '3rem', textAlign: 'center', color: '#94a3b8' }}>
                      Aucune commande en attente dans la file.
                    </div>
                  ) : (
                    rows.map((row) => {
                      const commandNumber = String(row.numero_suivi || row.reference || `CMD-${row.id}`).replace(/^LIV-(?:\d{8}-)?/i, '');
                      const productNames = Array.isArray(row.articles) && row.articles.length
                        ? row.articles.map((article) => article.produit_nom || article.nom_produit || article.nom).filter(Boolean).join(', ')
                        : row.produit_nom || row.type_colis || 'Colis';
                      const commandDate = row.created_at && !Number.isNaN(new Date(row.created_at).getTime())
                        ? new Date(row.created_at).toLocaleDateString('fr-FR')
                        : 'Date inconnue';
                      return (<div
                        key={row.id}
                        onClick={() => {
                          setSelected(row);
                          setCustomHour(row.heure_souhaitee || '');
                          setCustomDate(row.date_souhaitee || localDateInput());
                        }}
                        style={{
                          padding: '14px 16px',
                          borderBottom: '1px solid #f1f5f9',
                          cursor: 'pointer',
                          backgroundColor: selected?.id === row.id ? '#fff1f2' : '#ffffff',
                          borderLeft: selected?.id === row.id ? '4px solid #ed174d' : '4px solid transparent',
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <div style={{ minWidth: 0 }}>
                            <b style={{ color: '#1e293b', fontSize: '14px', display: 'block' }}>
                              {commandNumber} — {productNames}
                            </b>
                            <small style={{ color: '#64748b', display: 'block', marginTop: 3 }}>{commandDate}{row.created_at && <span style={{ marginLeft: 8, display: 'inline-flex', alignItems: 'center', gap: 4, padding: '2px 7px', background: '#eff6ff', color: '#1d4ed8', borderRadius: 999, fontWeight: 700 }}><Clock3 size={11} /> Envoyée à {new Date(row.created_at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}</span>}</small>
                          </div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexShrink: 0 }}>
                            {row.statut === 'en_attente' && row.created_at && (() => {
                              const elapsed = Math.max(0, clockNow - new Date(row.created_at).getTime());
                              const overdue = elapsed >= Number(row.delai_confirmation_minutes || 2) * 60000;
                              const elapsedLabel = `${String(Math.floor(elapsed / 60000)).padStart(2, '0')}:${String(Math.floor((elapsed % 60000) / 1000)).padStart(2, '0')}`;
                              return <span className={`dispatch-course-clock ${overdue ? 'is-overdue' : ''}`} title={overdue ? 'Délai de traitement dépassé' : 'Temps écoulé depuis la réception'}><Clock3 size={13} /> {elapsedLabel}</span>;
                            })()}
                            <span style={{
                              padding: '2px 8px',
                              borderRadius: '12px',
                              fontSize: '10px',
                              fontWeight: '700',
                              backgroundColor: row.statut === 'livre' ? '#dcfce7' : row.statut === 'en_cours' ? '#e0f2fe' : row.statut === 'echec' || row.statut === 'annulee' ? '#fee2e2' : '#fef3c7',
                              color: row.statut === 'livre' ? '#15803d' : row.statut === 'en_cours' ? '#0369a1' : row.statut === 'echec' || row.statut === 'annulee' ? '#dc2626' : '#b45309',
                            }}>
                              {row.statut}
                            </span>
                            {['en_attente', 'attribuee', 'en_cours'].includes(row.statut) &&
                              <button
                                type="button"
                                onClick={(event) => { event.stopPropagation(); handleCancelOrder(row); }}
                                aria-label={`Annuler la course ${commandNumber}`}
                                title="Annuler la course sans la supprimer"
                                style={{ width: 28, height: 28, padding: 0, display: 'grid', placeItems: 'center', border: '1px solid #fed7aa', borderRadius: 7, background: '#fff7ed', color: '#c2410c', cursor: 'pointer' }}
                              >
                                <XCircle size={14} />
                              </button>
                            }
                            {row.statut === 'annulee' && <button type="button" onClick={(event) => { event.stopPropagation(); handleReactivateOrder(row); }} className="dispatch-reactivate-button">Réactiver</button>}
                            {['en_attente', 'attribuee', 'en_cours', 'annulee'].includes(row.statut) &&
                              <button
                                type="button"
                                onClick={(event) => { event.stopPropagation(); handleDeleteOrderFromQueue(row); }}
                                aria-label={`Supprimer définitivement la course ${commandNumber}`}
                                title="Supprimer définitivement cette course"
                                style={{ width: 28, height: 28, padding: 0, display: 'grid', placeItems: 'center', border: '1px solid #fecaca', borderRadius: 7, background: '#fff1f2', color: '#b91c1c', cursor: 'pointer' }}
                              >
                                <Trash2 size={14} />
                              </button>
                            }
                          </div>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 9, fontSize: '12px', color: '#64748b', marginTop: '6px' }}>
                          {(row.stock?.photo_path || row.photo_colis) && <ProductImage src={row.stock?.photo_path || row.photo_colis} alt={row.produit_nom || 'Colis'} style={{ width: 42, height: 42, objectFit: 'cover', borderRadius: 7, border: '1px solid #e2e8f0' }} />}
                          <span>{row.type_livraison === 'expedition' ? 'Expédition' : 'Livraison'} · {row.nom_destinataire || 'Client'} · {row.ville_destination || row.destination || ''} ({row.adresse_livraison || 'Adresse non précisée'})</span>
                        </div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px', color: '#94a3b8', marginTop: '6px' }}>
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                            Appel: {row.client_joignable === true ? (
                              <><Check size={12} color="#10b981" /> Joignable</>
                            ) : row.client_joignable === false ? (
                              <><X size={12} color="#ef4444" /> Injoignable</>
                            ) : (
                              'À appeler'
                            )}
                          </span>
                          <b style={{ color: '#ed174d' }}>{(Number(row.montant || 0)).toLocaleString('fr-FR')} FCFA</b>
                        </div>
                        {row.tarif_lieu != null && <small style={{ display: 'block', marginTop: 5, color: row.tarif_lieu_promotionnel ? '#7c3aed' : '#047857', fontWeight: 800 }}>{row.tarif_lieu_promotionnel ? 'Tarif promotionnel' : 'Tarif de zone'} · {Number(row.tarif_lieu).toLocaleString('fr-FR')} FCFA · {row.tarif_lieu_arrondissement}</small>}
                      </div>);
                    })
                  )}
                </div>
              </div>

              {/* Panneau droite : Actionneur étape par étape */}
              {selected ? (
                <div style={{ background: '#ffffff', borderRadius: '14px', border: '1px solid #e2e8f0', padding: '1.5rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 10, marginBottom: '1rem' }}>
                    <div>
                      <h3 style={{ margin: 0, fontSize: '17px', fontWeight: '800', color: '#1e293b' }}>
                        Détails & Actions : #{selected.numero_suivi || selected.reference}
                      </h3>
                      <small style={{ color: '#64748b' }}>Client : {selected.nom_destinataire} <b className="dispatch-phone-number">({selected.telephone_destinataire})</b></small>
                    </div>
                    {canDeleteOldUnconfirmedCourse && (
                      <button
                        type="button"
                        onClick={handleDeleteOldUnconfirmedCourse}
                        style={{ border: 0, borderRadius: 7, padding: '8px 10px', background: '#fee2e2', color: '#b91c1c', fontSize: 11, fontWeight: 800, cursor: 'pointer', maxWidth: '100%', whiteSpace: 'normal', textAlign: 'left' }}
                      >
                        Supprimer la course non confirmée
                      </button>
                    )}
                  </div>

                  {['livre', 'echec', 'annulee', 'retourne'].includes(selected.statut) && (
                    <div role="status" style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '12px 14px', marginBottom: 14, borderRadius: 9, background: selected.statut === 'livre' ? '#ecfdf5' : '#fff7ed', color: selected.statut === 'livre' ? '#047857' : '#c2410c', fontWeight: 800 }}>
                      {selected.statut === 'livre' ? (
                        <><CheckCircle2 size={16} /> Livraison confirmée comme livrée par le chauffeur.</>
                      ) : (
                        `Opération clôturée : ${selected.statut}.`
                      )}
                    </div>
                  )}
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 8, marginBottom: 14, padding: 12, borderRadius: 9, background: '#f8fafc', fontSize: 12, color: '#475569' }}>
                    <span><b>Expéditeur :</b> {selected.nom_expediteur || selected.partenaire?.raison_sociale || 'Partenaire'}</span>
                    <span><b>Téléphone :</b> <b className="dispatch-phone-number">{selected.telephone_expediteur || selected.partenaire?.telephone || '—'}</b></span>
                    <span><b>Qté :</b> {selected.quantite || 1}</span>
                    <span><b>Heure souhaitée :</b> {selected.heure_souhaitee || selected.creneau_livraison || 'Non renseignée'}</span>
                    <span><b>Montant client :</b> {Number(selected.montant || 0).toLocaleString('fr-FR')} FCFA</span>
                    <span><b>Frais livraison :</b> {Number(selected.frais_livraison || 0).toLocaleString('fr-FR')} FCFA</span>
                    <span><b>Livreur :</b> {selected.livreur?.user?.nom || 'Non attribué'}</span>
                  </div>
                  {['en_attente', 'livre'].includes(selected.statut) && <div className="dispatch-fee-editor" style={{ display: 'flex', alignItems: 'end', gap: 9, marginBottom: 14, padding: 12, borderRadius: 9, background: '#eff6ff', border: '1px solid #bfdbfe' }}>
                    <label style={{ flex: 1, minWidth: 0, fontSize: 11, color: '#334155', fontWeight: 800 }}>Frais de livraison à appliquer (FCFA){selected.tarif_lieu != null && <small style={{ display: 'block', marginTop: 2, color: '#475569' }}>Tarif {selected.tarif_lieu_promotionnel ? 'promotionnel' : 'normal'} proposé pour {selected.tarif_lieu_arrondissement}; vous pouvez le modifier.</small>}
                      <input className="dispatch-fee-input" type="number" min="0" step="1" value={deliveryCost} onChange={(event) => setDeliveryCost(event.target.value)} style={{ display: 'block', width: '100%', marginTop: 5, padding: '9px 10px', borderRadius: 7, border: '1px solid #cbd5e1', fontSize: 13, boxSizing: 'border-box' }} />
                    </label>
                    <button className="dispatch-save-fee" type="button" onClick={handleSaveDeliveryCost} style={{ padding: '10px 13px', border: 0, borderRadius: 7, background: '#0284c7', color: '#fff', fontWeight: 800, cursor: 'pointer' }}>Enregistrer le tarif</button>
                  </div>}
                  {!['livre', 'echec', 'annulee', 'retourne'].includes(selected.statut) && <div className="dispatch-fee-editor" style={{ display: 'flex', alignItems: 'end', gap: 9, marginBottom: 14, padding: 12, borderRadius: 9, background: '#f0fdf4', border: '1px solid #bbf7d0' }}>
                    <label style={{ flex: 1, minWidth: 0, fontSize: 11, color: '#166534', fontWeight: 800 }}>Montant de la commande à encaisser (FCFA)
                      <input className="dispatch-fee-input" type="number" min="0" step="1" value={orderAmount} onChange={(event) => setOrderAmount(event.target.value)} style={{ display: 'block', width: '100%', marginTop: 5, padding: '9px 10px', borderRadius: 7, border: '1px solid #86efac', fontSize: 13, boxSizing: 'border-box' }} />
                    </label>
                    <button className="dispatch-save-fee" type="button" onClick={handleSaveOrderAmount} style={{ padding: '10px 13px', border: 0, borderRadius: 7, background: '#059669', color: '#fff', fontWeight: 800, cursor: 'pointer' }}>Enregistrer le montant</button>
                  </div>}
                  {(selected.stock?.photo_path || selected.photo_colis) && <ProductImage src={selected.stock?.photo_path || selected.photo_colis} alt={`Photo de ${selected.produit_nom || 'la commande'}`} style={{ display: 'block', width: 'min(100%, 360px)', maxHeight: 220, objectFit: 'contain', borderRadius: 10, border: '1px solid #e2e8f0', margin: '0 0 14px' }} />}

                  {/* ÉTAPE b : APPEL DU CLIENT */}
                  {!['livre', 'echec', 'annulee', 'retourne'].includes(selected.statut) && <div style={{ background: '#f8fafc', padding: '12px', borderRadius: '10px', marginBottom: '12px', border: '1px solid #e2e8f0' }}>
                    <div style={{ fontSize: '12px', fontWeight: '800', color: '#334155', marginBottom: '6px' }}>
                      Étape 1 : Appel téléphonique au client
                    </div>
                    <div className="dispatch-call-actions" style={{ display: 'flex', gap: '8px', minWidth: 0 }}>
                      <button
                        onClick={() => handleAppel(true)}
                        style={{
                          flex: 1,
                          minWidth: 0,
                          overflowWrap: 'anywhere',
                          padding: '8px',
                          borderRadius: '8px',
                          border: 'none',
                          background: selected.client_joignable === true ? '#10b981' : '#e2e8f0',
                          color: selected.client_joignable === true ? '#fff' : '#334155',
                          fontWeight: '700',
                          fontSize: '12px',
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: 5,
                        }}
                      >
                        <Check size={14} /> Client Joint (Joignable)
                      </button>
                      <button
                        onClick={() => handleAppel(false)}
                        style={{
                          flex: 1,
                          minWidth: 0,
                          overflowWrap: 'anywhere',
                          padding: '8px',
                          borderRadius: '8px',
                          border: 'none',
                          background: selected.client_joignable === false ? '#dc2626' : '#fee2e2',
                          color: selected.client_joignable === false ? '#fff' : '#dc2626',
                          fontWeight: '700',
                          fontSize: '12px',
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: 5,
                        }}
                      >
                        <X size={14} /> Client Injoignable
                      </button>
                    </div>
                  </div>}

                  {selected.client_joignable === false && !['livre', 'echec', 'annulee', 'retourne'].includes(selected.statut) && (
                    <form onSubmit={handleSendUnreachableReason} style={{ background: '#fff7ed', padding: 12, borderRadius: 10, marginBottom: 12, border: '1px solid #fed7aa' }}>
                      <b style={{ display: 'block', color: '#9a3412', fontSize: 12, marginBottom: 5 }}>La commande reste active</b>
                      <label htmlFor="unreachable-partner-reason" style={{ display: 'block', color: '#475569', fontSize: 12, marginBottom: 7 }}>Indiquez au partenaire pourquoi le client n’a pas pu être joint.</label>
                      <textarea id="unreachable-partner-reason" value={unreachableReason} onChange={(event) => setUnreachableReason(event.target.value)} rows={3} maxLength={1000} required placeholder="Ex. Le numéro ne répond pas après plusieurs appels…" style={{ display: 'block', width: '100%', boxSizing: 'border-box', padding: 10, border: '1px solid #fdba74', borderRadius: 8, resize: 'vertical', font: 'inherit', fontSize: 13 }} />
                      <button type="submit" disabled={!unreachableReason.trim() || sendingUnreachableReason || !selected.partenaire?.user_id} style={{ marginTop: 8, padding: '8px 12px', border: 0, borderRadius: 7, background: '#c2410c', color: '#fff', fontWeight: 800, cursor: 'pointer', opacity: !unreachableReason.trim() || sendingUnreachableReason || !selected.partenaire?.user_id ? 0.55 : 1 }}>
                        {sendingUnreachableReason ? 'Envoi…' : 'Envoyer le motif au partenaire'}
                      </button>
                    </form>
                  )}

                  {/* ÉTAPE c & d : AVIS DISPATCH ET HEURE SOUHAITÉE */}
                  {selected.client_joignable === true && !['livre', 'echec', 'annulee', 'retourne'].includes(selected.statut) && (
                    <div style={{ background: '#f8fafc', padding: '12px', borderRadius: '10px', marginBottom: '12px', border: '1px solid #e2e8f0' }}>
                      <div style={{ fontSize: '12px', fontWeight: '800', color: '#334155', marginBottom: '6px' }}>
                        Étape 2 & 3 : Avis client et Heure souhaitée
                      </div>
                      <div style={{ display: 'flex', gap: '8px', marginBottom: '8px' }}>
                        <button
                          onClick={() => handleAvis(true)}
                          style={{
                            flex: 1,
                            padding: '8px',
                            borderRadius: '8px',
                            border: 'none',
                            background: selected.avis_dispatch === 'valide' ? '#10b981' : '#f1f5f9',
                            color: selected.avis_dispatch === 'valide' ? '#fff' : '#334155',
                            fontWeight: '700',
                            fontSize: '12px',
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            gap: 5,
                          }}
                        >
                          <Check size={14} /> Valider la commande
                        </button>
                        <button
                          onClick={() => handleAvis(false)}
                          style={{
                            flex: 1,
                            padding: '8px',
                            borderRadius: '8px',
                            border: 'none',
                            background: '#fee2e2',
                            color: '#dc2626',
                            fontWeight: '700',
                            fontSize: '12px',
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            gap: 5,
                          }}
                        >
                          <X size={14} /> Annuler (ne reconnaît pas)
                        </button>
                      </div>

                      <div className="dispatch-hour-editor" style={{ display: 'flex', gap: '6px', minWidth: 0, flexWrap: 'wrap' }}>
                        <input
                          type="date"
                          value={customDate}
                          onChange={(e) => setCustomDate(e.target.value)}
                          aria-label="Date prévue de la course"
                          style={{ flex: 1, minWidth: 130, padding: '6px 8px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '12px' }}
                        />
                        <input
                          className="dispatch-hour-input"
                          type="text"
                          value={customHour}
                          onChange={(e) => setCustomHour(e.target.value)}
                          placeholder="Ex: 14:30"
                          style={{ flex: 1, padding: '6px 10px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '12px' }}
                        />
                        <button
                          className="dispatch-save-hour"
                          onClick={handleSaveHour}
                          style={{ padding: '6px 12px', borderRadius: '6px', border: 'none', background: '#0284c7', color: '#fff', fontSize: '12px', fontWeight: '700', cursor: 'pointer' }}
                        >
                          Enregistrer
                        </button>
                      </div>
                    </div>
                  )}

                  {/* ÉTAPE e : COURSE AVEC ASSIGNATION LIVREUR */}
                  {selected.avis_dispatch === 'valide' && !['livre', 'echec', 'annulee', 'retourne'].includes(selected.statut) && (
                    <div style={{ background: '#f8fafc', padding: '12px', borderRadius: '10px', marginBottom: '12px', border: '1px solid #e2e8f0' }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, fontSize: '12px', fontWeight: '800', color: '#334155', marginBottom: '6px' }}>
                        Étape 4 : Rappel avant départ & Lancer la course
                        <button type="button" onClick={() => { setDriverDetailsOpen(true); api.get('/dispatch/livreurs', { params: { date: queueDate } }).then(({ data }) => { if (Array.isArray(data)) setDrivers(data); }).catch((error) => console.error('Actualisation des détails livreurs:', error)); }} style={{ flexShrink: 0, display: 'inline-flex', alignItems: 'center', gap: 4, padding: '4px 8px', border: '1px solid #bfdbfe', borderRadius: 7, background: '#eff6ff', color: '#0369a1', fontSize: 10, fontWeight: 800, cursor: 'pointer' }}><Info size={12} /> Détails</button>
                      </div>

                      <div style={{ marginBottom: '8px' }}>
                        <label style={{ display: 'block', fontSize: '11px', color: '#64748b', marginBottom: '2px' }}>Chauffeur assigné :</label>
                        <select
                          value={selectedDriverId}
                          onChange={(e) => setSelectedDriverId(e.target.value)}
                          style={{ width: '100%', padding: '6px 8px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '12px' }}
                        >
                          {drivers.map((d) => (
                            <option key={d.id} value={d.id}>
                              {d.user?.nom} ({d.telephone || d.type_vehicule}) {d.disponible ? '• Disponible' : '• En course (Cumul possible)'}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div style={{ display: 'flex', gap: '8px' }}>
                        <button
                          onClick={() => handleLancerCourse('en_cours')}
                          style={{
                            flex: 2,
                            padding: '9px',
                            borderRadius: '8px',
                            border: 'none',
                            background: '#0284c7',
                            color: '#fff',
                            fontWeight: '700',
                            fontSize: '12px',
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            gap: 6,
                          }}
                        >
                          <Truck size={15} /> Lancer la course (En cours)
                        </button>
                        <button
                          onClick={() => handleLancerCourse('annuler')}
                          style={{
                            flex: 1,
                            padding: '9px',
                            borderRadius: '8px',
                            border: 'none',
                            background: '#fee2e2',
                            color: '#dc2626',
                            fontWeight: '700',
                            fontSize: '12px',
                            cursor: 'pointer',
                          }}
                        >
                          Annuler
                        </button>
                      </div>
                    </div>
                  )}

                  {/* ÉTAPE f : RÉSULTAT */}
                  {selected.statut === 'en_cours' && (
                    <div style={{ background: '#f8fafc', padding: '12px', borderRadius: '10px', border: '1px solid #e2e8f0' }}>
                      <div style={{ fontSize: '12px', fontWeight: '800', color: '#334155', marginBottom: '6px' }}>
                        Étape 5 : Clôturer le résultat (Livré ou Échec)
                      </div>

                      <div style={{ display: 'flex', gap: '8px', marginBottom: '8px' }}>
                        <button
                          onClick={() => handleResultat('livre')}
                          style={{
                            flex: 1,
                            padding: '10px',
                            borderRadius: '8px',
                            border: 'none',
                            background: '#10b981',
                            color: '#fff',
                            fontWeight: '700',
                            fontSize: '12px',
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            gap: 6,
                          }}
                        >
                          <CheckCircle2 size={15} /> Livré avec succès
                        </button>
                        <button
                          onClick={() => handleResultat('echec')}
                          style={{
                            flex: 1,
                            padding: '10px',
                            borderRadius: '8px',
                            border: 'none',
                            background: '#dc2626',
                            color: '#fff',
                            fontWeight: '700',
                            fontSize: '12px',
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            gap: 6,
                          }}
                        >
                          <XCircle size={15} /> Déclarer Échec
                        </button>
                      </div>

                      <div>
                        <input
                          type="text"
                          value={failureReason}
                          onChange={(e) => setFailureReason(e.target.value)}
                          placeholder="Motif de refus ou d'échec..."
                          style={{ width: '100%', padding: '6px 10px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '11px', boxSizing: 'border-box' }}
                        />
                      </div>
                    </div>
                  )}
                </div>
              ) : null}
            </div>
          </div>
        )}

        {/* Section Onglet 2 : Ramassages de stock */}
        {activeTab === 'pickups' && (
          <div className="dispatch-pickups-section" style={{ padding: '1.5rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', marginBottom: '1rem' }}>
              <h2 style={{ fontSize: '20px', fontWeight: '850', color: '#1e293b', margin: 0 }}>
                Demandes de ramassage de stock partenaires ({pickupRows.length})
              </h2>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, padding: '8px 10px', border: '1px solid #cbd5e1', borderRadius: 8, background: '#fff', color: '#475569', fontSize: 12, fontWeight: 700 }}>
                <Calendar size={15} />
                <span>Date</span>
                <input type="date" value={pickupDate} onChange={(event) => setPickupDate(event.target.value)} aria-label="Filtrer les ramassages par date" style={{ border: 0, outline: 0, font: 'inherit', color: '#1e293b' }} />
                {pickupDate && <button type="button" onClick={() => setPickupDate('')} title="Afficher toutes les dates" style={{ border: 0, background: 'transparent', color: '#64748b', cursor: 'pointer', fontWeight: 800 }}>Tout</button>}
              </label>
            </div>

            <div className="dispatch-pickup-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '1rem' }}>
              {pickupRows.length === 0 ? (
                <div style={{ padding: '3rem', textAlign: 'center', color: '#94a3b8' }}>
                  Aucun ramassage pour cette date.
                </div>
              ) : (
                pickupRows.map((p) => {
                  let storedItems = p.articles;
                  if (typeof storedItems === 'string') {
                    try { storedItems = JSON.parse(storedItems); } catch (_) { storedItems = []; }
                  }
                  let storedPhotos = p.photo_paths;
                  if (typeof storedPhotos === 'string') {
                    try { storedPhotos = JSON.parse(storedPhotos); } catch (_) { storedPhotos = []; }
                  }
                  const rawItems = Array.isArray(storedItems) && storedItems.length
                    ? storedItems
                    : [{ nom_produit: p.nom_produit, quantite: p.quantite, nature_stock: p.nature_stock, photo_path: p.photo_path }];
                  const items = rawItems.map((item, index) => ({
                    ...item,
                    photo_path: item.photo_path || (Array.isArray(storedPhotos) && storedPhotos.length === rawItems.length ? storedPhotos[index] : null) || (index === 0 ? p.photo_path : null),
                  }));
                  return (
                  <div className="dispatch-pickup-card" key={p.id} style={{ background: '#fff', borderRadius: 12, border: '1px solid #e2e8f0', padding: '1.25rem' }}>
                    <div className="dispatch-pickup-card-head" style={{ display: 'flex', justifyContent: 'space-between', gap: 10 }}>
                      <b>{items.length === 1 ? (items[0].nom_produit || items[0].produit_nom || p.nom_produit) : `${items.length} produits à ramasser`}</b>
                      <span style={{ color: p.stock_cree ? '#15803d' : p.statut === 'ramasse' ? '#1d4ed8' : '#b45309', fontWeight: 700, fontSize: 12 }}>
                        {p.stock_cree ? 'Stock réceptionné' : p.statut === 'refusee' ? 'Refusé par le magasin' : p.statut === 'ramasse' ? 'Ramassé et payé · attente magasin' : p.livreur_id && p.reception_confirmee_livreur ? 'Demande acceptée · ramassage attendu' : p.livreur_id ? 'Livreur assigné · confirmation attendue' : Number(p.frais_ramassage) > 0 ? 'Tarif fixé · à affecter' : 'Tarif à fixer'}
                      </span>
                    </div>
                    <div style={{ fontSize: 13, color: '#334155', marginTop: 7 }}>Partenaire : <b>{p.partenaire?.raison_sociale || p.partenaire?.user?.nom || `Partenaire #${p.partenaire_id}`}</b></div>
                    <div className="dispatch-pickup-products" style={{ display: 'grid', gap: 7, marginTop: 10 }}>
                      {items.map((item, index) => (
                        <div className="dispatch-pickup-product-row" key={`${p.id}-article-${index}`}>
                          <div className="dispatch-pickup-product-info">
                            <b>{item.nom_produit || item.produit_nom || item.nom || 'Produit sans nom'}</b>
                            <small>{Number(item.quantite || 0)} unité(s){item.nature_stock ? ` · ${item.nature_stock}` : ''}</small>
                          </div>
                          {item.photo_path && <ProductImage className="dispatch-pickup-product-image" src={item.photo_path} alt={`${item.nom_produit || item.produit_nom || 'Produit'} — agrandir la photo`} onClick={setLightboxImage} />}
                        </div>
                      ))}
                    </div>
                    <div style={{ fontSize: 13, color: '#475569', margin: '8px 0' }}>Quantité : <b>{p.quantite} unités</b></div>
                    <div className="dispatch-pickup-contact" style={{ fontSize: 12, color: '#64748b' }}>Contact : {p.telephone} ({p.ville}) · Date prévue : {p.date_ramassage || 'À confirmer'} · Heure prévue : {p.heure_ramassage || '10:00'}</div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginTop: 7 }}>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, padding: '5px 9px', borderRadius: 999, background: '#eff6ff', color: '#1d4ed8', fontSize: 11, fontWeight: 800 }}><Clock3 size={12} /> Demande reçue {p.created_at ? new Date(p.created_at).toLocaleString('fr-FR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—'}</span>
                      {p.statut === 'en_attente' && !p.livreur_id && p.created_at && (() => { const elapsed = Math.max(0, clockNow - new Date(p.created_at).getTime()); const overdue = elapsed >= Number(p.delai_confirmation_minutes || 2) * 60000; return <span className={`dispatch-course-clock ${overdue ? 'is-overdue' : ''}`}><Clock3 size={13} /> {String(Math.floor(elapsed / 60000)).padStart(2, '0')}:{String(Math.floor((elapsed % 60000) / 1000)).padStart(2, '0')}</span>; })()}
                    </div>
                    {p.statut === 'en_attente' && !p.livreur_id && <div style={{ display: 'flex', gap: 8, marginTop: 12, alignItems: 'center' }}>
                      <input type="number" min="1" step="1" value={pickupFees[p.id] ?? p.frais_ramassage ?? ''} onChange={(event) => setPickupFees({ ...pickupFees, [p.id]: event.target.value })} aria-label="Tarif du ramassage en FCFA" placeholder="Tarif FCFA" style={{ minWidth: 0, width: 130, padding: 9, borderRadius: 8, border: '1px solid #cbd5e1' }} />
                      <button onClick={() => handleSavePickupFee(p.id)} style={{ padding: '9px 12px', borderRadius: 8, border: 0, background: '#0f766e', color: '#fff', fontWeight: 700 }}>{Number(p.frais_ramassage) > 0 ? 'Modifier tarif' : 'Fixer tarif'}</button>
                    </div>}
                    {p.frais_ramassage != null && <div style={{ marginTop: 8, fontSize: 13 }}>Tarif à encaisser : <b>{Number(p.frais_ramassage).toLocaleString('fr-FR')} FCFA</b>{p.frais_ramassage_encaisse ? ' · encaissé par le livreur' : ''}</div>}
                    {!p.livreur_id && p.statut === 'en_attente' && <div className="dispatch-pickup-card-actions" style={{ display: 'flex', gap: 8, marginTop: 12 }}>
                      <select className="dispatch-pickup-driver-select" value={pickupDriverIds[p.id] || ''} onChange={(event) => setPickupDriverIds({ ...pickupDriverIds, [p.id]: event.target.value })} style={{ flex: 1, padding: 9, borderRadius: 8, border: '1px solid #cbd5e1' }}>
                        <option value=''>Choisir un livreur</option>
                        {drivers.map((driver) => <option key={driver.id} value={driver.id}>{driver.user?.nom || driver.nom || ('Livreur #' + driver.id)}{driver.disponible ? ' · Disponible' : ' · Déjà en mission (cumul possible)'}</option>)}
                      </select>
                      <button className="dispatch-pickup-assign" disabled={Number(p.frais_ramassage) <= 0} title={Number(p.frais_ramassage) <= 0 ? 'Fixez et enregistrez le tarif avant l’affectation' : 'Assigner ce ramassage au livreur sélectionné'} onClick={() => handleAssignPickup(p.id)} style={{ padding: '9px 12px', borderRadius: 8, border: 0, background: '#ed174d', color: '#fff', fontWeight: 700, cursor: Number(p.frais_ramassage) <= 0 ? 'not-allowed' : 'pointer', opacity: Number(p.frais_ramassage) <= 0 ? 0.55 : 1 }}>Assigner</button>
                    </div>}
                    {p.livreur_id && !p.stock_cree && <div style={{ marginTop: 12, fontSize: 12, color: '#475569' }}>Livreur : <b>{p.livreur?.user?.nom || 'Affecté'}</b> · {p.statut === 'ramasse' ? 'En attente de contrôle du magasinier.' : 'En attente de confirmation du livreur.'}</div>}
                    {['en_attente', 'annule', 'refusee'].includes(p.statut) && !p.stock_cree && !p.ramassage_confirme_le && !p.frais_ramassage_encaisse && (
                      <>
                      {['annule', 'refusee'].includes(p.statut) && <button type="button" onClick={() => handleReactivatePickup(p)} className="dispatch-reactivate-button" style={{ marginTop: 12, marginRight: 8 }}>Réactiver le ramassage</button>}
                      <button type="button" onClick={() => handleDeletePickup(p)} aria-label={`${['annule', 'refusee'].includes(p.statut) ? 'Supprimer' : 'Annuler et supprimer'} le ramassage de ${p.nom_produit}`} title="Supprimer cette demande" style={{ marginTop: 12, display: 'inline-flex', alignItems: 'center', gap: 6, padding: '8px 11px', border: '1px solid #fecaca', borderRadius: 7, background: '#fff1f2', color: '#b91c1c', fontSize: 12, fontWeight: 800, cursor: 'pointer' }}>
                        <Trash2 size={14} /> Supprimer
                      </button>
                      </>
                    )}
                  </div>
                  );
                })
              )}
            </div>
          </div>
        )}

        {/* Section Onglet 3 : Retraits de la caisse des gains partenaires */}
        {activeTab === 'consommations' && <ConsommationsTable endpoint="/dispatch/consommations-livreurs" title="Consommations des livreurs" />}

        {activeTab === 'retraits' && (
          <div style={{ padding: '1.5rem', display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
            {/* Bannière titre & explication */}
            <div style={{ background: '#ffffff', borderRadius: '14px', border: '1px solid #e2e8f0', padding: '1.5rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                  <div style={{ width: '40px', height: '40px', borderRadius: '10px', background: '#ecfdf5', color: '#059669', display: 'grid', placeItems: 'center' }}>
                    <WalletCards size={22} />
                  </div>
                  <div>
                    <h2 style={{ fontSize: '18px', fontWeight: '850', color: '#1e293b', margin: 0 }}>
                      Demandes de retrait & Reversements Partenaires
                    </h2>
                  </div>
                </div>
              </div>

              <button
                onClick={() => fetchAll()}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                  padding: '9px 14px',
                  borderRadius: '8px',
                  border: '1px solid #cbd5e1',
                  background: '#ffffff',
                  color: '#475569',
                  fontSize: '12px',
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                <RefreshCw size={14} /> Actualiser
              </button>
            </div>

            {/* Sélecteur de sous-onglets Retraits */}
            <div style={{ display: 'flex', gap: '10px', background: theme === 'dark' ? '#0f172a' : '#f1f5f9', padding: '6px', borderRadius: '12px', width: 'fit-content', border: theme === 'dark' ? '1px solid #334155' : 'none', flexWrap: 'wrap' }}>
              <button
                type="button"
                onClick={() => setRetraitSousOnglet('partenaires')}
                style={{
                  padding: '8px 16px',
                  borderRadius: '8px',
                  border: 'none',
                  background: retraitSousOnglet === 'partenaires' ? '#ed174d' : 'transparent',
                  color: retraitSousOnglet === 'partenaires' ? '#ffffff' : (theme === 'dark' ? '#94a3b8' : '#64748b'),
                  fontWeight: 800,
                  fontSize: '13px',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                }}
              >
                <WalletCards size={16} />
                Retraits Partenaires
                <span
                  style={{
                    background: retraitSousOnglet === 'partenaires' ? 'rgba(255,255,255,0.25)' : (theme === 'dark' ? '#1e293b' : '#e2e8f0'),
                    color: retraitSousOnglet === 'partenaires' ? '#ffffff' : (theme === 'dark' ? '#cbd5e1' : '#475569'),
                    padding: '2px 7px',
                    borderRadius: '10px',
                    fontSize: '11px',
                    fontWeight: 800,
                  }}
                >
                  {retraits.filter((r) => r.statut === 'en_attente').length}
                </span>
              </button>
              <button
                type="button"
                onClick={() => setRetraitSousOnglet('livreurs')}
                style={{
                  padding: '8px 16px',
                  borderRadius: '8px',
                  border: 'none',
                  background: retraitSousOnglet === 'livreurs' ? '#ed174d' : 'transparent',
                  color: retraitSousOnglet === 'livreurs' ? '#ffffff' : (theme === 'dark' ? '#94a3b8' : '#64748b'),
                  fontWeight: 800,
                  fontSize: '13px',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                }}
              >
                <Bike size={16} />
                Retraits Commissions Livreurs
                <span
                  style={{
                    background: retraitSousOnglet === 'livreurs' ? 'rgba(255,255,255,0.25)' : (theme === 'dark' ? '#1e293b' : '#e2e8f0'),
                    color: retraitSousOnglet === 'livreurs' ? '#ffffff' : (theme === 'dark' ? '#cbd5e1' : '#475569'),
                    padding: '2px 7px',
                    borderRadius: '10px',
                    fontSize: '11px',
                    fontWeight: 800,
                  }}
                >
                  {retraitsLivreurs.filter((r) => r.statut === 'en_attente').length}
                </span>
              </button>
            </div>

            {retraitSousOnglet === 'partenaires' && (
              <>
            {/* KPI Cards */}
            <div className="dispatch-retrait-kpis" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '1rem' }}>
              <div style={{ background: '#ffffff', borderRadius: '12px', border: '1px solid #fef3c7', padding: '1.25rem', borderLeft: '4px solid #f59e0b' }}>
                <span style={{ fontSize: '11px', fontWeight: 800, color: '#b45309', textTransform: 'uppercase', display: 'flex', alignItems: 'center', gap: '5px' }}>
                  <Clock3 size={13} color="#d97706" /> En attente de virement
                </span>
                <div style={{ fontSize: '24px', fontWeight: 900, color: '#92400e', marginTop: '6px' }}>
                  {retraits.filter((r) => r.statut === 'en_attente').reduce((sum, r) => sum + Number(r.montant || 0), 0).toLocaleString('fr-FR')} <small style={{ fontSize: '13px' }}>FCFA</small>
                </div>
                <small style={{ color: '#b45309', fontSize: '12px' }}>
                  <b>{retraits.filter((r) => r.statut === 'en_attente').length}</b> demande(s) à traiter
                </small>
              </div>

              <div style={{ background: '#ffffff', borderRadius: '12px', border: '1px solid #dcfce7', padding: '1.25rem', borderLeft: '4px solid #10b981' }}>
                <span style={{ fontSize: '11px', fontWeight: 800, color: '#15803d', textTransform: 'uppercase', display: 'flex', alignItems: 'center', gap: '5px' }}>
                  <CheckCircle2 size={13} color="#10b981" /> Virements effectués & Débités
                </span>
                <div style={{ fontSize: '24px', fontWeight: 900, color: '#065f46', marginTop: '6px' }}>
                  {retraits.filter((r) => r.statut === 'valide').reduce((sum, r) => sum + Number(r.montant || 0), 0).toLocaleString('fr-FR')} <small style={{ fontSize: '13px' }}>FCFA</small>
                </div>
                <small style={{ color: '#15803d', fontSize: '12px' }}>
                  <b>{retraits.filter((r) => r.statut === 'valide').length}</b> paiement(s) validé(s)
                </small>
              </div>

              <div style={{ background: '#ffffff', borderRadius: '12px', border: '1px solid #fee2e2', padding: '1.25rem', borderLeft: '4px solid #ef4444' }}>
                <span style={{ fontSize: '11px', fontWeight: 800, color: '#b91c1c', textTransform: 'uppercase', display: 'flex', alignItems: 'center', gap: '5px' }}>
                  <XCircle size={13} color="#ef4444" /> Retraits refusés
                </span>
                <div style={{ fontSize: '24px', fontWeight: 900, color: '#991b1b', marginTop: '6px' }}>
                  {retraits.filter((r) => r.statut === 'annule').length}
                </div>
                <small style={{ color: '#b91c1c', fontSize: '12px' }}>
                  Fonds restitués au partenaire
                </small>
              </div>
            </div>

            {/* Filtres & Recherche */}
            <div className="dispatch-retrait-filters" style={{ background: '#ffffff', borderRadius: '12px', border: '1px solid #e2e8f0', padding: '1rem', display: 'flex', gap: '1rem', alignItems: 'center', flexWrap: 'wrap', justifyContent: 'space-between' }}>
              <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                {[
                  { key: 'all', label: 'Toutes les demandes', count: retraits.length },
                  { key: 'en_attente', label: 'En attente', count: retraits.filter((r) => r.statut === 'en_attente').length },
                  { key: 'valide', label: 'Validés / Payés', count: retraits.filter((r) => r.statut === 'valide').length },
                  { key: 'annule', label: 'Refusés', count: retraits.filter((r) => r.statut === 'annule').length },
                ].map((f) => (
                  <button
                    key={f.key}
                    onClick={() => setRetraitFilter(f.key)}
                    style={{
                      padding: '7px 12px',
                      borderRadius: '8px',
                      border: retraitFilter === f.key ? '1px solid #0284c7' : '1px solid #cbd5e1',
                      background: retraitFilter === f.key ? '#e0f2fe' : '#ffffff',
                      color: retraitFilter === f.key ? '#0369a1' : '#475569',
                      fontWeight: 700,
                      fontSize: '12px',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '6px',
                    }}
                  >
                    <span>{f.label}</span>
                    <span style={{ fontSize: '10px', background: retraitFilter === f.key ? '#0284c7' : '#f1f5f9', color: retraitFilter === f.key ? '#fff' : '#64748b', padding: '1px 6px', borderRadius: '10px' }}>
                      {f.count}
                    </span>
                  </button>
                ))}
              </div>

              <div className="dispatch-retrait-search" style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: '260px' }}>
                <Search size={16} color="#94a3b8" />
                <input
                  type="text"
                  placeholder="Rechercher partenaire, tél, motif..."
                  value={retraitSearch}
                  onChange={(e) => setRetraitSearch(e.target.value)}
                  style={{
                    flex: 1,
                    padding: '8px 12px',
                    borderRadius: '8px',
                    border: '1px solid #cbd5e1',
                    fontSize: '12px',
                  }}
                />
              </div>
            </div>

            {/* Table des retraits */}
            <div style={{ background: '#ffffff', borderRadius: '14px', border: '1px solid #e2e8f0', overflow: 'hidden' }}>
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px' }}>
                  <thead>
                    <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0', textAlign: 'left', color: '#64748b', fontSize: '11px', textTransform: 'uppercase' }}>
                      <th style={{ padding: '12px 16px' }}>Date</th>
                      <th style={{ padding: '12px 16px' }}>Partenaire</th>
                      <th style={{ padding: '12px 16px' }}>Coordonnées de paiement (Mobile Money)</th>
                      <th style={{ padding: '12px 16px', textAlign: 'right' }}>Montant</th>
                      <th style={{ padding: '12px 16px', textAlign: 'center' }}>Statut</th>
                      <th style={{ padding: '12px 16px', textAlign: 'center' }}>Capture / Reçu</th>
                      <th style={{ padding: '12px 16px', textAlign: 'center' }}>Action Dispatch</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(() => {
                      const filtered = retraits.filter((r) => {
                        if (retraitFilter !== 'all' && r.statut !== retraitFilter) return false;
                        if (!retraitSearch.trim()) return true;
                        const q = retraitSearch.toLowerCase();
                        const nom = (r.partenaire?.user?.nom || r.partenaire?.raison_sociale || '').toLowerCase();
                        const tel = (r.partenaire?.telephone || '').toLowerCase();
                        const motif = (r.motif || '').toLowerCase();
                        return nom.includes(q) || tel.includes(q) || motif.includes(q);
                      });

                      if (filtered.length === 0) {
                        return (
                          <tr>
                            <td colSpan="7" style={{ padding: '3rem', textAlign: 'center', color: '#94a3b8' }}>
                              Aucune demande de retrait correspondant à vos critères.
                            </td>
                          </tr>
                        );
                      }

                      return filtered.map((r) => (
                        <tr key={r.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                          <td style={{ padding: '14px 16px', color: '#64748b', fontSize: '12px', whiteSpace: 'nowrap' }}>
                            <div>{new Date(r.created_at).toLocaleDateString('fr-FR')}</div>
                            <small>{new Date(r.created_at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}</small>
                          </td>
                          <td style={{ padding: '14px 16px' }}>
                            <b style={{ color: '#1e293b', display: 'block', fontSize: '13px' }}>
                              {r.partenaire?.user?.nom || r.partenaire?.raison_sociale || `Partenaire #${r.partenaire_id}`}
                            </b>
                            {r.partenaire?.telephone && (
                              <span style={{ fontSize: '11px', color: '#64748b', display: 'flex', alignItems: 'center', gap: '4px', marginTop: '2px' }}>
                                <Phone size={11} /> {r.partenaire.telephone}
                              </span>
                            )}
                          </td>
                          <td style={{ padding: '14px 16px' }}>
                            <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '8px', padding: '6px 10px', fontSize: '12px', color: '#0f172a', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                              <Smartphone size={13} color="#0284c7" />
                              <span>{r.motif || 'Mobile Money non renseigné'}</span>
                            </div>
                          </td>
                          <td style={{ padding: '14px 16px', textAlign: 'right', whiteSpace: 'nowrap' }}>
                            <span style={{ fontSize: '16px', fontWeight: 900, color: '#059669' }}>
                              {Number(r.montant || 0).toLocaleString('fr-FR')} <small style={{ fontSize: '11px' }}>FCFA</small>
                            </span>
                            <small style={{ display: 'block', color: '#64748b' }}>Avant {Number(r.solde_avant || 0).toLocaleString('fr-FR')} · Après {Number(r.solde_apres ?? (Number(r.solde_avant || 0) - Number(r.montant || 0))).toLocaleString('fr-FR')} FCFA</small>
                          </td>
                          <td style={{ padding: '14px 16px', textAlign: 'center', whiteSpace: 'nowrap' }}>
                            <span style={{
                              padding: '4px 12px',
                              borderRadius: '20px',
                              fontSize: '11px',
                              fontWeight: 700,
                              background: r.statut === 'valide' ? '#dcfce7' : r.statut === 'annule' ? '#fee2e2' : '#fef3c7',
                              color: r.statut === 'valide' ? '#15803d' : r.statut === 'annule' ? '#b91c1c' : '#b45309',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '4px',
                            }}>
                              {r.statut === 'valide' ? (
                                <><Check size={12} /> Virement effectué</>
                              ) : r.statut === 'annule' ? (
                                <><X size={12} /> Refusé</>
                              ) : (
                                <><Clock3 size={12} /> En attente</>
                              )}
                            </span>
                          </td>
                          <td style={{ padding: '14px 16px', textAlign: 'center', whiteSpace: 'nowrap' }}>
                            {r.statut !== 'en_attente' && <small style={{ display: 'block', color: '#64748b' }}>Traité {new Date(r.date_validation || r.updated_at || r.created_at).toLocaleString('fr-FR')}</small>}
                            {r.statut === 'en_attente' ? (
                              <div style={{ display: 'flex', gap: '8px', justifyContent: 'center' }}>
                                <button
                                  onClick={() => {
                                    setModalValiderRetrait(r);
                                    setRefTransaction('');
                                    setNoteVirement('');
                                  }}
                                  style={{
                                    padding: '7px 14px',
                                    borderRadius: '8px',
                                    border: 'none',
                                    background: '#10b981',
                                    color: '#ffffff',
                                    fontWeight: 700,
                                    fontSize: '12px',
                                    cursor: 'pointer',
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: '5px',
                                    boxShadow: '0 2px 6px rgba(16, 185, 129, 0.3)',
                                  }}
                                >
                                  <Check size={14} /> Valider virement
                                </button>
                                <button
                                  onClick={() => {
                                    setModalRefuserRetrait(r);
                                    setMotifRefusRetrait('');
                                  }}
                                  style={{
                                    padding: '7px 12px',
                                    borderRadius: '8px',
                                    border: '1px solid #cbd5e1',
                                    background: '#ffffff',
                                    color: '#dc2626',
                                    fontWeight: 700,
                                    fontSize: '12px',
                                    cursor: 'pointer',
                                  }}
                                >
                                  Refuser
                                </button>
                              </div>
                            ) : r.statut === 'valide' ? (
                              <span style={{ fontSize: '11px', color: '#15803d', fontWeight: 600 }}>
                                Débité de la caisse gains
                              </span>
                            ) : (
                              <span style={{ fontSize: '11px', color: '#b91c1c', fontStyle: 'italic' }}>
                                {r.motif_refus || 'Refusé'}
                              </span>
                            )}
                            
                            
                          </td>
                        </tr>
                      ));
                    })()}
                  </tbody>
                </table>
              </div>
            </div>
              </>
            )}

            {retraitSousOnglet === 'partenaires' && (
              <>
              <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 14, padding: '20px', boxShadow: '0 2px 8px rgba(0,0,0,0.03)', marginTop: 20 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
                  <div>
                    <h3 style={{ margin: 0, fontSize: 16, fontWeight: 800, color: '#0f172a' }}>Ajustements manuels des caisses partenaires</h3>
                    <p style={{ margin: '4px 0 0', fontSize: 12, color: '#64748b' }}>Créditer ou débiter la caisse des gains d'un partenaire (ex: régularisation, compensation, frais expédition).</p>
                  </div>
                </div>
                <div style={{ overflowX: 'auto' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
                    <thead>
                      <tr style={{ borderBottom: '2px solid #f1f5f9', background: '#f8fafc' }}>
                        <th style={{ padding: '12px 14px', fontSize: 12, fontWeight: 700, color: '#475569' }}>PARTENAIRE</th>
                        <th style={{ padding: '12px 14px', fontSize: 12, fontWeight: 700, color: '#475569' }}>VILLE</th>
                        <th style={{ padding: '12px 14px', fontSize: 12, fontWeight: 700, color: '#475569', textAlign: 'right' }}>ACTIONS DE GESTION</th>
                      </tr>
                    </thead>
                    <tbody>
                      {partnersStocks.map((p) => (
                        <tr key={p.id} style={{ borderBottom: '1px solid #f1f5f9', transition: 'background 0.2s' }}>
                          <td style={{ padding: '14px', fontSize: 13, fontWeight: 700, color: '#1e293b' }}>
                            {p.raison_sociale || p.user?.nom}
                          </td>
                          <td style={{ padding: '14px', fontSize: 13, color: '#64748b' }}>
                            {p.ville || '—'}
                          </td>
                          <td style={{ padding: '14px', textAlign: 'right' }}>
                            <div style={{ display: 'inline-flex', gap: 8 }}>
                              <button
                                type="button"
                                onClick={async () => {
                                  const soldeActuel = Number(p.solde_gains_actuel || 0).toLocaleString('fr-FR');
                                  const montant = Number(await appPrompt(`Solde actuel du partenaire : ${soldeActuel} FCFA\nMontant à créditer dans la caisse gains (FCFA) :`));
                                  const motif = await appPrompt('Motif explicatif du crédit :');
                                  if (montant > 0 && motif?.trim()) {
                                    await api.post(`/dispatch/partenaires/${p.id}/ajustement-gains`, { montant, sens: 'credit', motif: motif.trim() });
                                    fetchAll();
                                  }
                                }}
                                style={{
                                  padding: '8px 14px',
                                  borderRadius: 8,
                                  border: '1px solid #10b981',
                                  background: '#ecfdf5',
                                  color: '#047857',
                                  fontWeight: 700,
                                  fontSize: 12,
                                  cursor: 'pointer',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: 5
                                }}
                              >
                                + Créditer
                              </button>
                              <button
                                type="button"
                                onClick={async () => {
                                  const soldeActuel = Number(p.solde_gains_actuel || 0).toLocaleString('fr-FR');
                                  const montant = Number(await appPrompt(`Solde actuel du partenaire : ${soldeActuel} FCFA\nMontant à débiter de la caisse gains (FCFA) :`));
                                  const motif = await appPrompt('Motif obligatoire du débit :');
                                  if (montant > 0 && motif?.trim()) {
                                    await api.post(`/dispatch/partenaires/${p.id}/ajustement-gains`, { montant, sens: 'debit', motif: motif.trim() });
                                    fetchAll();
                                  }
                                }}
                                style={{
                                  padding: '8px 14px',
                                  borderRadius: 8,
                                  border: '1px solid #f87171',
                                  background: '#fef2f2',
                                  color: '#b91c1c',
                                  fontWeight: 700,
                                  fontSize: 12,
                                  cursor: 'pointer',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: 5
                                }}
                              >
                                - Débiter
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                      {!partnersStocks.length && (
                        <tr><td colSpan="3" style={{ textAlign: 'center', padding: 24, color: '#94a3b8' }}>Aucun partenaire disponible.</td></tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

                            <div style={{ marginTop: 24 }}>
                <JournalFinancierAuditTable
                  endpoint="/dispatch/journal-mouvements-financiers"
                  defaultCategorie="all"
                  title="Audit & Historique des Mouvements Financiers Partenaires"
                />
              </div>
              </>
            )}

            {retraitSousOnglet === 'livreurs' && (
              <>
                {/* KPI Cards Livreurs */}
                <div className="dispatch-retrait-kpis" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '1rem' }}>
                  <div style={{ background: '#ffffff', borderRadius: '12px', border: '1px solid #fef3c7', padding: '1.25rem', borderLeft: '4px solid #f59e0b' }}>
                    <span style={{ fontSize: '11px', fontWeight: 800, color: '#b45309', textTransform: 'uppercase', display: 'flex', alignItems: 'center', gap: '5px' }}>
                      <Clock3 size={13} color="#d97706" /> Commissions en attente
                    </span>
                    <div style={{ fontSize: '24px', fontWeight: 900, color: '#92400e', marginTop: '6px' }}>
                      {retraitsLivreurs.filter((r) => r.statut === 'en_attente').reduce((sum, r) => sum + Number(r.montant || 0), 0).toLocaleString('fr-FR')} <small style={{ fontSize: '13px' }}>FCFA</small>
                    </div>
                    <small style={{ color: '#b45309', fontSize: '12px' }}>
                      <b>{retraitsLivreurs.filter((r) => r.statut === 'en_attente').length}</b> demande(s) de livreurs à traiter
                    </small>
                  </div>

                  <div style={{ background: '#ffffff', borderRadius: '12px', border: '1px solid #dcfce7', padding: '1.25rem', borderLeft: '4px solid #10b981' }}>
                    <span style={{ fontSize: '11px', fontWeight: 800, color: '#15803d', textTransform: 'uppercase', display: 'flex', alignItems: 'center', gap: '5px' }}>
                      <CheckCircle2 size={13} color="#10b981" /> Commissions virées & Débitées
                    </span>
                    <div style={{ fontSize: '24px', fontWeight: 900, color: '#065f46', marginTop: '6px' }}>
                      {retraitsLivreurs.filter((r) => r.statut === 'valide').reduce((sum, r) => sum + Number(r.montant || 0), 0).toLocaleString('fr-FR')} <small style={{ fontSize: '13px' }}>FCFA</small>
                    </div>
                    <small style={{ color: '#15803d', fontSize: '12px' }}>
                      <b>{retraitsLivreurs.filter((r) => r.statut === 'valide').length}</b> règlement(s) validé(s)
                    </small>
                  </div>

                  <div style={{ background: '#ffffff', borderRadius: '12px', border: '1px solid #fee2e2', padding: '1.25rem', borderLeft: '4px solid #ef4444' }}>
                    <span style={{ fontSize: '11px', fontWeight: 800, color: '#b91c1c', textTransform: 'uppercase', display: 'flex', alignItems: 'center', gap: '5px' }}>
                      <XCircle size={13} color="#ef4444" /> Retraits livreurs refusés
                    </span>
                    <div style={{ fontSize: '24px', fontWeight: 900, color: '#991b1b', marginTop: '6px' }}>
                      {retraitsLivreurs.filter((r) => r.statut === 'annule').length}
                    </div>
                    <small style={{ color: '#b91c1c', fontSize: '12px' }}>
                      Commissions maintenues dans le solde du livreur
                    </small>
                  </div>
                </div>

                {/* Table Retraits Livreurs */}
                <div style={{ background: '#ffffff', borderRadius: '12px', border: '1px solid #e2e8f0', overflow: 'hidden' }}>
                  <div style={{ overflowX: 'auto' }}>
                    <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '13px' }}>
                      <thead>
                        <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0', color: '#64748b', fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                          <th style={{ padding: '12px 16px' }}>Livreur</th>
                          <th style={{ padding: '12px 16px' }}>Date</th>
                          <th style={{ padding: '12px 16px' }}>Montant</th>
                          <th style={{ padding: '12px 16px' }}>Coordonnées & Moyen</th>
                          <th style={{ padding: '12px 16px' }}>Statut</th>
                          <th style={{ padding: '12px 16px', textAlign: 'center' }}>Capture / Reçu</th>
                          <th style={{ padding: '12px 16px', textAlign: 'right' }}>Actions</th>
                        </tr>
                      </thead>
                      <tbody>
                        {retraitsLivreurs.length === 0 ? (
                          <tr>
                            <td colSpan="7" style={{ textAlign: 'center', padding: '2.5rem', color: '#94a3b8' }}>
                              Aucune demande de retrait de commissions pour le moment.
                            </td>
                          </tr>
                        ) : (
                          retraitsLivreurs.map((r) => (
                            <tr key={r.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                              <td style={{ padding: '12px 16px' }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                  <div style={{ width: '32px', height: '32px', borderRadius: '50%', background: '#e0f2fe', color: '#0284c7', display: 'grid', placeItems: 'center', fontWeight: 800 }}>
                                    <Bike size={16} />
                                  </div>
                                  <div>
                                    <b style={{ color: '#0f172a', display: 'block' }}>{r.livreur?.user?.nom || 'Livreur'}</b>
                                    <small style={{ color: '#64748b' }}>{r.livreur?.telephone || r.livreur?.user?.telephone || 'N/A'}</small>
                                  </div>
                                </div>
                              </td>
                              <td style={{ padding: '12px 16px', color: '#475569' }}>
                                {r.created_at ? new Date(r.created_at).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' }) : 'N/A'}
                                {r.date_validation && <small style={{ display: 'block', color: '#64748b' }}>Validé {new Date(r.date_validation).toLocaleString('fr-FR')}</small>}
                              </td>
                              <td style={{ padding: '12px 16px' }}>
                                <strong style={{ color: '#059669', fontSize: '14px' }}>
                                  {Number(r.montant || 0).toLocaleString('fr-FR')} FCFA
                                </strong>
                                <small style={{ display: 'block', color: '#64748b' }}>Avant {Number(r.solde_avant || 0).toLocaleString('fr-FR')} · Après {Number(r.solde_apres ?? (Number(r.solde_avant || 0) - Number(r.montant || 0))).toLocaleString('fr-FR')} FCFA</small>
                              </td>
                              <td style={{ padding: '12px 16px', color: '#334155' }}>
                                <span style={{ background: '#f8fafc', border: '1px solid #e2e8f0', padding: '4px 8px', borderRadius: '6px', fontSize: '12px' }}>
                                  {r.motif || 'Mobile Money'}
                                </span>
                              </td>
                              <td style={{ padding: '12px 16px' }}>
                                <span
                                  style={{
                                    padding: '4px 10px',
                                    borderRadius: '12px',
                                    fontSize: '11px',
                                    fontWeight: 700,
                                    background: r.statut === 'valide' ? '#dcfce7' : r.statut === 'en_attente' ? '#fef3c7' : '#fee2e2',
                                    color: r.statut === 'valide' ? '#15803d' : r.statut === 'en_attente' ? '#b45309' : '#b91c1c',
                                  }}
                                >
                                  {r.statut === 'valide' ? 'Validé & Débité' : r.statut === 'en_attente' ? 'En attente' : 'Refusé'}
                                </span>
                              </td>
                              <td style={{ padding: '12px 16px', textAlign: 'right' }}>
                                {r.statut === 'en_attente' ? (
                                  <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end' }}>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setModalValiderRetraitLivreur(r);
                                        setRefTransactionLivreur('');
                                        setNoteVirementLivreur('');
                                      }}
                                      style={{
                                        padding: '7px 14px',
                                        borderRadius: '8px',
                                        border: 'none',
                                        background: '#10b981',
                                        color: '#ffffff',
                                        fontWeight: 700,
                                        fontSize: '12px',
                                        cursor: 'pointer',
                                        display: 'flex',
                                        alignItems: 'center',
                                        gap: '5px',
                                        boxShadow: '0 2px 6px rgba(16, 185, 129, 0.3)',
                                      }}
                                    >
                                      <Check size={14} /> Valider virement
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setModalRefuserRetraitLivreur(r);
                                        setMotifRefusRetraitLivreur('');
                                      }}
                                      style={{
                                        padding: '7px 12px',
                                        borderRadius: '8px',
                                        border: '1px solid #cbd5e1',
                                        background: '#ffffff',
                                        color: '#dc2626',
                                        fontWeight: 700,
                                        fontSize: '12px',
                                        cursor: 'pointer',
                                      }}
                                    >
                                      Refuser
                                    </button>
                                  </div>
                                ) : r.statut === 'valide' ? (
                                  <span style={{ fontSize: '11px', color: '#15803d', fontWeight: 600 }}>
                                    Débité du solde livreur
                                  </span>
                                ) : (
                                  <span style={{ fontSize: '11px', color: '#b91c1c', fontStyle: 'italic' }}>
                                    {r.motif_refus || 'Refusé'}
                                  </span>
                                )}
                                
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
                <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 14, padding: '20px', boxShadow: '0 2px 8px rgba(0,0,0,0.03)', marginTop: 20 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
                    <div>
                      <h3 style={{ margin: 0, fontSize: 16, fontWeight: 800, color: '#0f172a' }}>Ajustements et rémunération des livreurs (Primes & Déductions)</h3>
                      <p style={{ margin: '4px 0 0', fontSize: 12, color: '#64748b' }}>Attribuer une prime exceptionnelle ou appliquer une retenue sur le solde de commissions d'un livreur.</p>
                    </div>
                  </div>
                  <div style={{ overflowX: 'auto' }}>
                    <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
                      <thead>
                        <tr style={{ borderBottom: '2px solid #f1f5f9', background: '#f8fafc' }}>
                          <th style={{ padding: '12px 14px', fontSize: 12, fontWeight: 700, color: '#475569' }}>LIVREUR</th>
                          <th style={{ padding: '12px 14px', fontSize: 12, fontWeight: 700, color: '#475569', textAlign: 'right' }}>ACTIONS DE SOLDE</th>
                        </tr>
                      </thead>
                      <tbody>
                        {drivers.map((driver) => (
                          <tr key={driver.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                            <td style={{ padding: '14px', fontSize: 13, fontWeight: 700, color: '#1e293b' }}>
                              {driver.user?.nom || driver.nom || `Livreur #${driver.id}`}
                            </td>
                            <td style={{ padding: '14px', textAlign: 'right' }}>
                              <div style={{ display: 'inline-flex', gap: 8 }}>
                                <button
                                  type="button"
                                  onClick={async () => {
                                    const soldeActuel = (Number(driver.salaire_disponible || 0) + Number(driver.solde_commissions || 0)).toLocaleString('fr-FR');
                                    const montant = Number(await appPrompt(`Solde total disponible (salaire + commissions) : ${soldeActuel} FCFA\nMontant de la prime à créditer (FCFA) :`));
                                    const motif = await appPrompt('Motif explicatif de la prime :');
                                    if (montant > 0 && motif?.trim()) {
                                      await api.post(`/dispatch/chauffeurs/${driver.id}/commission-manuelle`, { montant, sens: 'credit', motif: motif.trim() });
                                      fetchAll();
                                    }
                                  }}
                                  style={{
                                    padding: '8px 14px',
                                    borderRadius: 8,
                                    border: '1px solid #10b981',
                                    background: '#ecfdf5',
                                    color: '#047857',
                                    fontWeight: 700,
                                    fontSize: 12,
                                    cursor: 'pointer',
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: 5
                                  }}
                                >
                                  + Attribuer une prime
                                </button>
                                <button
                                  type="button"
                                  onClick={async () => {
                                    const soldeActuel = (Number(driver.salaire_disponible || 0) + Number(driver.solde_commissions || 0)).toLocaleString('fr-FR');
                                    const montant = Number(await appPrompt(`Solde total disponible (salaire + commissions) : ${soldeActuel} FCFA\nMontant à déduire du solde (FCFA) :`));
                                    const motif = await appPrompt('Motif obligatoire de la déduction :');
                                    if (montant > 0 && motif?.trim()) {
                                      await api.post(`/dispatch/chauffeurs/${driver.id}/commission-manuelle`, { montant, sens: 'debit', motif: motif.trim() });
                                      fetchAll();
                                    }
                                  }}
                                  style={{
                                    padding: '8px 14px',
                                    borderRadius: 8,
                                    border: '1px solid #f87171',
                                    background: '#fef2f2',
                                    color: '#b91c1c',
                                    fontWeight: 700,
                                    fontSize: 12,
                                    cursor: 'pointer',
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: 5
                                  }}
                                >
                                  - Appliquer une déduction
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))}
                        {!drivers.length && (
                          <tr><td colSpan="2" style={{ textAlign: 'center', padding: 24, color: '#94a3b8' }}>Aucun livreur disponible.</td></tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div style={{ marginTop: 24 }}>
                  <JournalFinancierAuditTable
                    endpoint="/dispatch/journal-mouvements-financiers"
                    defaultCategorie="all"
                    title="Audit & Historique des Mouvements Financiers Livreurs"
                  />
                </div>
              </>
            )}
          </div>
        )}

        
        {/* ========================================================================= */}
        {/* ONGLET DÉDIÉ : VERSEMENTS DES CAISSES LIVREURS */}
        {/* ========================================================================= */}
        {activeTab === 'versements' && (
          <div style={{ padding: '1.5rem', display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
            <div style={{ background: '#ffffff', borderRadius: 14, border: '1px solid #e2e8f0', padding: '1.5rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem', boxShadow: '0 2px 8px rgba(0,0,0,0.03)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <div style={{ width: 44, height: 44, borderRadius: 10, background: '#eff6ff', color: '#0284c7', display: 'grid', placeItems: 'center' }}>
                  <Banknote size={24} />
                </div>
                <div>
                  <h2 style={{ margin: 0, fontSize: 18, fontWeight: 800, color: '#0f172a' }}>Versements des caisses livreurs</h2>
                  <p style={{ margin: '3px 0 0', fontSize: 13, color: '#64748b' }}>Validation des dépôts physiques ou virements des fonds COD et frais de transport collectés par les chauffeurs.</p>
                </div>
              </div>
              <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                <span style={{ fontSize: 12, fontWeight: 700, padding: '6px 12px', borderRadius: 20, background: versementsLivreurs.filter(v => v.statut === 'en_attente').length > 0 ? '#fef3c7' : '#ecfdf5', color: versementsLivreurs.filter(v => v.statut === 'en_attente').length > 0 ? '#b45309' : '#047857' }}>
                  {versementsLivreurs.filter(v => v.statut === 'en_attente').length} versement(s) en attente
                </span>
              </div>
            </div>

            <div style={{ background: '#ffffff', borderRadius: 14, border: '1px solid #dbe5f0', overflow: 'hidden', boxShadow: '0 2px 8px rgba(0,0,0,0.03)' }}>
              <div style={{ padding: '16px 20px', borderBottom: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, background: '#f8fafc' }}>
                <div>
                  <h3 style={{ margin: 0, fontSize: 15, color: '#0f172a' }}>Soldes des caisses livreurs</h3>
                  <small style={{ color: '#64748b' }}>Montants restant à remettre, mis à jour automatiquement en direct.</small>
                </div>
                <span style={{ padding: '5px 10px', borderRadius: 20, background: '#ecfdf5', color: '#047857', fontSize: 11, fontWeight: 800 }}>● En direct</span>
              </div>
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', minWidth: 760, borderCollapse: 'collapse', textAlign: 'left', fontSize: 13 }}>
                  <thead>
                    <tr style={{ background: '#f8fafc', borderBottom: '1px solid #dbe5f0' }}>
                      <th style={{ padding: '11px 16px', color: '#475569' }}>LIVREUR</th>
                      <th style={{ padding: '11px 16px', color: '#475569' }}>RECOUVREMENT RESTANT</th>
                      <th style={{ padding: '11px 16px', color: '#475569' }}>FRAIS RESTANTS</th>
                      <th style={{ padding: '11px 16px', color: '#475569' }}>NET À VERSER</th>
                      <th style={{ padding: '11px 16px', color: '#475569' }}>VERSEMENT EN ATTENTE</th>
                    </tr>
                  </thead>
                  <tbody>
                    {drivers.map((driver) => (
                      <tr key={driver.id} style={{ borderBottom: '1px solid #e2e8f0' }}>
                        <td style={{ padding: '12px 16px', fontWeight: 750, color: '#1e293b' }}>
                          {driver.user?.nom || `Livreur #${driver.id}`}
                          <small style={{ display: 'block', color: '#64748b', fontWeight: 500 }}>{driver.telephone || driver.user?.email || driver.zone_affectee || ''}</small>
                        </td>
                        <td style={{ padding: '12px 16px', color: '#047857', fontWeight: 700 }}>{Number(driver.recouvrement_a_verser || 0).toLocaleString('fr-FR')} FCFA</td>
                        <td style={{ padding: '12px 16px', color: '#c2410c', fontWeight: 700 }}>{Number(driver.frais_a_verser || 0).toLocaleString('fr-FR')} FCFA</td>
                        <td style={{ padding: '12px 16px', color: Number(driver.montant_net_a_verser || 0) < 0 ? '#b91c1c' : '#0f172a', fontWeight: 900 }}>{Number(driver.montant_net_a_verser || 0).toLocaleString('fr-FR')} FCFA</td>
                        <td style={{ padding: '12px 16px', color: Number(driver.versement_en_attente || 0) > 0 ? '#b45309' : '#94a3b8', fontWeight: 700 }}>{Number(driver.versement_en_attente || 0).toLocaleString('fr-FR')} FCFA</td>
                      </tr>
                    ))}
                    {!drivers.length && <tr><td colSpan="5" style={{ padding: 24, textAlign: 'center', color: '#64748b' }}>Aucun livreur actif.</td></tr>}
                  </tbody>
                </table>
              </div>
            </div>

            <div style={{ background: '#ffffff', borderRadius: 14, border: '1px solid #e2e8f0', overflow: 'hidden', boxShadow: '0 2px 8px rgba(0,0,0,0.03)' }}>
              <div style={{ padding: '16px 20px', borderBottom: '1px solid #f1f5f9', display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: '#f8fafc' }}>
                <span style={{ fontSize: 13, fontWeight: 800, color: '#334155' }}>HISTORIQUE ET DEMANDES EN ATTENTE</span>
                <span style={{ fontSize: 12, color: '#64748b' }}>Total : {versementsLivreurs.length} enregistrements</span>
              </div>
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: 13 }}>
                  <thead>
                    <tr style={{ background: '#f8fafc', borderBottom: '2px solid #e2e8f0' }}>
                      <th style={{ padding: '12px 16px', color: '#475569', fontWeight: 700 }}>LIVREUR</th>
                      <th style={{ padding: '12px 16px', color: '#475569', fontWeight: 700 }}>DATES & HORAIRES</th>
                      <th style={{ padding: '12px 16px', color: '#475569', fontWeight: 700 }}>RECOUVREMENT (COD)</th>
                      <th style={{ padding: '12px 16px', color: '#475569', fontWeight: 700 }}>FRAIS COLLECTÉS</th>
                      <th style={{ padding: '12px 16px', color: '#475569', fontWeight: 700 }}>MONTANT NET VERSÉ</th>
                      <th style={{ padding: '12px 16px', color: '#475569', fontWeight: 700 }}>REÇU / JUSTIFICATIF</th>
                      <th style={{ padding: '12px 16px', color: '#475569', fontWeight: 700 }}>STATUT</th>
                      <th style={{ padding: '12px 16px', color: '#475569', fontWeight: 700, textAlign: 'right' }}>ACTIONS</th>
                    </tr>
                  </thead>
                  <tbody>
                    {versementsLivreurs.map((v) => (
                      <tr key={v.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                        <td style={{ padding: '14px 16px', fontWeight: 700, color: '#1e293b' }}>
                          {v.livreur?.user?.nom || `Livreur #${v.livreur_id}`}
                          <small style={{ display: 'block', color: '#64748b', fontWeight: 500 }}>{v.livreur?.telephone || v.livreur?.user?.email || ''}</small>
                        </td>
                        <td style={{ padding: '14px 16px', fontSize: 12 }}>
                          <div><span style={{ color: '#64748b' }}>Demande :</span> <b>{new Date(v.date_demande).toLocaleString('fr-FR')}</b></div>
                          {v.date_validation && (
                            <div style={{ marginTop: 3 }}>
                              <span style={{ color: v.statut === 'valide' ? '#15803d' : '#b91c1c' }}>
                                {v.statut === 'valide' ? 'Validé :' : 'Refusé :'}
                              </span> <b>{new Date(v.date_validation).toLocaleString('fr-FR')}</b>
                            </div>
                          )}
                        </td>
                        <td style={{ padding: '14px 16px', fontWeight: 700, color: '#047857' }}>
                          {Number(v.montant_recouvrement || 0).toLocaleString('fr-FR')} FCFA
                        </td>
                        <td style={{ padding: '14px 16px', fontWeight: 700, color: '#0284c7' }}>
                          {Number(v.montant_frais || 0).toLocaleString('fr-FR')} FCFA
                        </td>
                        <td style={{ padding: '14px 16px', fontWeight: 900, color: '#0f172a', fontSize: 14 }}>
                          {Number(v.montant_net || 0).toLocaleString('fr-FR')} FCFA
                        </td>
                        <td style={{ padding: '14px 16px', textAlign: 'center' }}>
                          {v.justificatif_path ? (
                            <button
                              type="button"
                              onClick={() => setLightboxImage(`${getServerOrigin()}${v.justificatif_path}`)}
                              style={{
                                padding: 0,
                                border: '2px solid #0284c7',
                                borderRadius: '8px',
                                overflow: 'hidden',
                                width: '42px',
                                height: '42px',
                                cursor: 'pointer',
                                display: 'inline-block',
                                boxShadow: '0 2px 5px rgba(0,0,0,0.15)',
                                background: '#fff',
                              }}
                              title="Cliquer pour voir la capture agrandie"
                            >
                              <img
                                src={`${getServerOrigin()}${v.justificatif_path}`}
                                alt="Reçu"
                                style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                              />
                            </button>
                          ) : (
                            <span style={{ color: '#cbd5e1', fontSize: '11px', fontStyle: 'italic' }}>Aucun reçu</span>
                          )}
                        </td>
                        <td style={{ padding: '14px 16px' }}>
                          <span style={{
                            display: 'inline-block',
                            padding: '4px 10px',
                            borderRadius: 12,
                            fontSize: 11,
                            fontWeight: 800,
                            background: v.statut === 'valide' ? '#ecfdf5' : v.statut === 'refuse' ? '#fef2f2' : '#fef3c7',
                            color: v.statut === 'valide' ? '#047857' : v.statut === 'refuse' ? '#b91c1c' : '#b45309'
                          }}>
                            {v.statut === 'valide' ? 'Validé / Débité' : v.statut === 'refuse' ? 'Refusé' : 'En attente'}
                          </span>
                          {v.motif_refus && (
                            <small style={{ display: 'block', color: '#b91c1c', marginTop: 3 }}>
                              Motif : {v.motif_refus}
                            </small>
                          )}
                        </td>
                        <td style={{ padding: '14px 16px', textAlign: 'right' }}>
                          {v.statut === 'en_attente' ? (
                            <div style={{ display: 'inline-flex', gap: 6 }}>
                              <button
                                type="button"
                                onClick={async () => {
                                  if (await appConfirm('Confirmer ce versement ? Les caisses du livreur seront vidées de ce montant.')) {
                                    try {
                                      await api.put(`/dispatch/versements-livreurs/${v.id}/valider`);
                                      alert('Versement validé avec succès !');
                                      fetchAll();
                                    } catch (err) {
                                      alert(err.response?.data?.message || 'Erreur validation versement.');
                                    }
                                  }
                                }}
                                style={{
                                  padding: '7px 12px',
                                  borderRadius: 8,
                                  border: 'none',
                                  background: '#10b981',
                                  color: '#ffffff',
                                  fontWeight: 700,
                                  fontSize: 12,
                                  cursor: 'pointer'
                                }}
                              >
                                Valider
                              </button>
                              <button
                                type="button"
                                onClick={async () => {
                                  const motif = await appPrompt('Motif obligatoire du refus de versement :');
                                  if (motif?.trim()) {
                                    try {
                                      await api.put(`/dispatch/versements-livreurs/${v.id}/refuser`, { motif: motif.trim() });
                                      alert('Versement refusé.');
                                      fetchAll();
                                    } catch (err) {
                                      alert(err.response?.data?.message || 'Erreur refus versement.');
                                    }
                                  }
                                }}
                                style={{
                                  padding: '7px 12px',
                                  borderRadius: 8,
                                  border: '1px solid #cbd5e1',
                                  background: '#ffffff',
                                  color: '#dc2626',
                                  fontWeight: 700,
                                  fontSize: 12,
                                  cursor: 'pointer'
                                }}
                              >
                                Refuser
                              </button>
                            </div>
                          ) : (
                            <span style={{ color: '#94a3b8', fontSize: 12 }}>—</span>
                          )}
                        </td>
                      </tr>
                    ))}
                    {!versementsLivreurs.length && (
                      <tr>
                        <td colSpan="8" style={{ padding: 24, textAlign: 'center', color: '#94a3b8' }}>
                          Aucun versement de caisse enregistré pour le moment.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* Section Onglet : Rapport journalier */}
        {activeTab === 'rapport' && (
          <div style={{ padding: '1.5rem', display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
            {/* Bannière titre & Actions d'export */}
            <div style={{ background: '#ffffff', borderRadius: '14px', border: '1px solid #e2e8f0', padding: '1.5rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <div style={{ width: '42px', height: '42px', borderRadius: '10px', background: '#e0f2fe', color: '#0284c7', display: 'grid', placeItems: 'center' }}>
                  <FileSpreadsheet size={22} />
                </div>
                <div>
                  <h2 style={{ fontSize: '18px', fontWeight: '850', color: '#1e293b', margin: 0 }}>
                    Rapport journalier des courses Hub
                  </h2>
                </div>
              </div>

              {/* Contrôles de date & export */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  onClick={() => {
                    const today = localDateInput();
                    setRapportDate(today);
                    fetchRapport(today);
                  }}
                  style={{
                    padding: '8px 12px',
                    borderRadius: '8px',
                    border: '1px solid #cbd5e1',
                    background: rapportDate === localDateInput() ? '#0f172a' : '#ffffff',
                    color: rapportDate === localDateInput() ? '#ffffff' : '#475569',
                    fontSize: '12px',
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  Aujourd'hui
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const y = new Date();
                    y.setDate(y.getDate() - 1);
                    const yd = `${y.getFullYear()}-${String(y.getMonth() + 1).padStart(2, '0')}-${String(y.getDate()).padStart(2, '0')}`;
                    setRapportDate(yd);
                    fetchRapport(yd);
                  }}
                  style={{
                    padding: '8px 12px',
                    borderRadius: '8px',
                    border: '1px solid #cbd5e1',
                    background: '#ffffff',
                    color: '#475569',
                    fontSize: '12px',
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  Hier
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setRapportDate('all');
                    fetchRapport('all');
                  }}
                  style={{
                    padding: '8px 12px',
                    borderRadius: '8px',
                    border: '1px solid #cbd5e1',
                    background: rapportDate === 'all' ? '#0f172a' : '#ffffff',
                    color: rapportDate === 'all' ? '#ffffff' : '#475569',
                    fontSize: '12px',
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  Toutes les dates
                </button>
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', background: '#f8fafc', padding: '6px 10px', borderRadius: '8px', border: '1px solid #cbd5e1' }}>
                  <Calendar size={14} color="#64748b" />
                  <input
                    type="date"
                    value={rapportDate === 'all' ? '' : rapportDate}
                    onChange={(e) => {
                      setRapportDate(e.target.value);
                      fetchRapport(e.target.value);
                    }}
                    style={{ border: 'none', background: 'transparent', fontSize: '12px', fontWeight: 700, color: '#1e293b', outline: 'none' }}
                  />
                </div>
                <button
                  type="button"
                  onClick={() => fetchRapport(rapportDate)}
                  disabled={loadingRapport}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px',
                    padding: '8px 12px',
                    borderRadius: '8px',
                    border: '1px solid #cbd5e1',
                    background: '#ffffff',
                    color: '#475569',
                    fontSize: '12px',
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  <RefreshCw size={14} className={loadingRapport ? 'spin' : ''} />
                  Actualiser
                </button>
                <button
                  type="button"
                  onClick={exporterRapportExcel}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px',
                    padding: '8px 16px',
                    borderRadius: '8px',
                    border: 'none',
                    background: '#16a34a',
                    color: '#ffffff',
                    fontSize: '12px',
                    fontWeight: 800,
                    cursor: 'pointer',
                    boxShadow: '0 2px 8px rgba(22, 163, 74, 0.3)',
                  }}
                >
                  <Download size={14} /> Exporter Excel (.csv)
                </button>
              </div>
            </div>

            {/* 5 KPIs du Rapport Journalier */}
            {(() => {
              const total = rapportCourses.length;
              const livrees = rapportCourses.filter((c) => c.statut === 'livre');
              const enCours = rapportCourses.filter((c) => ['en_cours', 'attribuee'].includes(c.statut));
              const echecs = rapportCourses.filter((c) => ['echec', 'annulee', 'retourne'].includes(c.statut));
              const codTotal = rapportCourses.reduce((sum, c) => sum + Number(c.montant_cod || c.montant || 0), 0);
              const codLivre = livrees.reduce((sum, c) => sum + Number(c.montant_cod || c.montant || 0), 0);
              const pctLivrees = total > 0 ? Math.round((livrees.length / total) * 100) : 0;

              return (
                <div className="dispatch-report-kpis" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '1rem' }}>
                  <div style={{ background: '#ffffff', borderRadius: '12px', border: '1px solid #e2e8f0', padding: '1.25rem', borderLeft: '4px solid #3b82f6' }}>
                    <span style={{ fontSize: '11px', fontWeight: 800, color: '#1d4ed8', textTransform: 'uppercase', display: 'flex', alignItems: 'center', gap: '5px' }}>
                      <Package size={13} color="#3b82f6" /> Total des courses
                    </span>
                    <div style={{ fontSize: '26px', fontWeight: 900, color: '#0f172a', marginTop: '6px' }}>
                      {total}
                    </div>
                    <small style={{ color: '#64748b', fontSize: '12px' }}>
                      Activité {rapportDate === 'all' ? 'globale (Toutes les dates)' : `du ${new Date(rapportDate + 'T00:00:00').toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })}`}
                    </small>
                  </div>

                  <div style={{ background: '#ffffff', borderRadius: '12px', border: '1px solid #dcfce7', padding: '1.25rem', borderLeft: '4px solid #10b981' }}>
                    <span style={{ fontSize: '11px', fontWeight: 800, color: '#15803d', textTransform: 'uppercase', display: 'flex', alignItems: 'center', gap: '5px' }}>
                      <CheckCircle2 size={13} color="#10b981" /> Livrées avec succès
                    </span>
                    <div style={{ fontSize: '26px', fontWeight: 900, color: '#065f46', marginTop: '6px' }}>
                      {livrees.length} <small style={{ fontSize: '13px', fontWeight: 700 }}>({pctLivrees}%)</small>
                    </div>
                    <small style={{ color: '#15803d', fontSize: '12px' }}>
                      Taux de réussite journalier
                    </small>
                  </div>

                  <div style={{ background: '#ffffff', borderRadius: '12px', border: '1px solid #e0f2fe', padding: '1.25rem', borderLeft: '4px solid #0284c7' }}>
                    <span style={{ fontSize: '11px', fontWeight: 800, color: '#0369a1', textTransform: 'uppercase', display: 'flex', alignItems: 'center', gap: '5px' }}>
                      <Bike size={13} color="#0284c7" /> En cours de tournée
                    </span>
                    <div style={{ fontSize: '26px', fontWeight: 900, color: '#0c4a6e', marginTop: '6px' }}>
                      {enCours.length}
                    </div>
                    <small style={{ color: '#0369a1', fontSize: '12px' }}>
                      Courses actuellement sur le terrain
                    </small>
                  </div>

                  <div style={{ background: '#ffffff', borderRadius: '12px', border: '1px solid #fee2e2', padding: '1.25rem', borderLeft: '4px solid #ef4444' }}>
                    <span style={{ fontSize: '11px', fontWeight: 800, color: '#b91c1c', textTransform: 'uppercase', display: 'flex', alignItems: 'center', gap: '5px' }}>
                      <XCircle size={13} color="#ef4444" /> Échecs / Annulées
                    </span>
                    <div style={{ fontSize: '26px', fontWeight: 900, color: '#991b1b', marginTop: '6px' }}>
                      {echecs.length}
                    </div>
                    <small style={{ color: '#b91c1c', fontSize: '12px' }}>
                      Stocks réintégrés / reprogrammés
                    </small>
                  </div>

                  <div style={{ background: '#ffffff', borderRadius: '12px', border: '1px solid #fef3c7', padding: '1.25rem', borderLeft: '4px solid #f59e0b' }}>
                    <span style={{ fontSize: '11px', fontWeight: 800, color: '#b45309', textTransform: 'uppercase', display: 'flex', alignItems: 'center', gap: '5px' }}>
                      <DollarSign size={13} color="#d97706" /> Montant COD Encaissé
                    </span>
                    <div style={{ fontSize: '22px', fontWeight: 900, color: '#92400e', marginTop: '6px' }}>
                      {codLivre.toLocaleString('fr-FR')} <small style={{ fontSize: '12px' }}>/ {codTotal.toLocaleString('fr-FR')} FCFA</small>
                    </div>
                    <small style={{ color: '#b45309', fontSize: '12px' }}>
                      Fonds perçus à la livraison
                    </small>
                  </div>
                </div>
              );
            })()}

            {/* Barre de recherche & Filtres */}
            <div className="dispatch-report-filters" style={{ background: '#ffffff', borderRadius: '12px', border: '1px solid #e2e8f0', padding: '1rem', display: 'flex', gap: '1rem', alignItems: 'center', flexWrap: 'wrap', justifyContent: 'space-between' }}>
              <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                {[
                  { key: 'all', label: 'Toutes les activités', count: rapportCourses.length + reportPickups.length },
                  { key: 'livre', label: 'Livrées', count: rapportCourses.filter((c) => c.statut === 'livre').length },
                  { key: 'en_cours', label: 'En cours', count: rapportCourses.filter((c) => ['en_cours', 'attribuee'].includes(c.statut)).length },
                  { key: 'en_attente', label: 'En attente', count: rapportCourses.filter((c) => c.statut === 'en_attente').length },
                  { key: 'echec', label: 'Échecs', count: rapportCourses.filter((c) => c.statut === 'echec').length },
                  { key: 'annulee', label: 'Annulées', count: rapportCourses.filter((c) => c.statut === 'annulee').length },
                  { key: 'ramassages', label: 'Ramassages', count: reportPickups.length },
                ].map((f) => (
                  <button
                    key={f.key}
                    onClick={() => setRapportFilter(f.key)}
                    style={{
                      padding: '7px 12px',
                      borderRadius: '8px',
                      border: rapportFilter === f.key ? '1px solid #0284c7' : '1px solid #cbd5e1',
                      background: rapportFilter === f.key ? '#e0f2fe' : '#ffffff',
                      color: rapportFilter === f.key ? '#0369a1' : '#475569',
                      fontWeight: 700,
                      fontSize: '12px',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '6px',
                    }}
                  >
                    <span>{f.label}</span>
                    <span style={{ fontSize: '10px', background: rapportFilter === f.key ? '#0284c7' : '#f1f5f9', color: rapportFilter === f.key ? '#fff' : '#64748b', padding: '1px 6px', borderRadius: '10px' }}>
                      {f.count}
                    </span>
                  </button>
                ))}
              </div>

              <div className="dispatch-report-search" style={{ position: 'relative', minWidth: '260px', flex: 1, maxWidth: '380px' }}>
                <Search size={16} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: '#94a3b8' }} />
                <input
                  type="text"
                  placeholder="Rechercher par commande, client, lieu, livreur..."
                  value={rapportSearch}
                  onChange={(e) => setRapportSearch(e.target.value)}
                  style={{ width: '100%', padding: '9px 12px 9px 36px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '12px', boxSizing: 'border-box' }}
                />
              </div>
            </div>

            {/* Tableau détaillé du Rapport Journalier */}
            <div style={{ background: '#ffffff', borderRadius: '12px', border: '1px solid #e2e8f0', overflow: 'hidden' }}>
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '13px' }}>
                  <thead>
                    <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0', color: '#64748b', fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                      <th style={{ padding: '12px 16px' }}>Commande</th>
                      <th style={{ padding: '12px 16px' }}>Horaires</th>
                      <th style={{ padding: '12px 16px' }}>Lieu & Client</th>
                      <th style={{ padding: '12px 16px' }}>Partenaire</th>
                      <th style={{ padding: '12px 16px' }}>Livreur</th>
                      <th style={{ padding: '12px 16px' }}>Résultat / Statut</th>
                      <th style={{ padding: '12px 16px', textAlign: 'right' }}>Montant COD</th>
                      <th style={{ padding: '12px 16px', textAlign: 'right' }}>Frais / Ramassage</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleReportRows.length === 0 ? (
                          <tr>
                            <td colSpan="8" style={{ textAlign: 'center', padding: '3rem', color: '#94a3b8' }}>
                              {loadingRapport ? 'Chargement du rapport...' : 'Aucun résultat pour cette sélection.'}
                            </td>
                          </tr>
                    ) : visibleReportRows.map(({ kind, data: c }) => {
                      if (kind === 'ramassage') {
                        let pickupArticles = c.articles;
                        if (typeof pickupArticles === 'string') { try { pickupArticles = JSON.parse(pickupArticles); } catch (_) { pickupArticles = []; } }
                        const productSummary = Array.isArray(pickupArticles) && pickupArticles.length
                          ? pickupArticles.map((item) => `${item.nom_produit || item.produit_nom || 'Produit'} (x${item.quantite || 0})`).join(', ')
                          : c.nom_produit || 'Produit non renseigné';
                        const pickupDateTime = c.date_ramassage || c.created_at;
                        return (
                          <tr key={`ramassage-${c.id}`} style={{ borderBottom: '1px solid #f1f5f9', background: '#f8fffc' }}>
                            <td style={{ padding: '12px 16px' }}><b style={{ display: 'block', color: '#0f172a' }}>RAM-{c.id}</b><small style={{ color: '#475569' }}>{productSummary}</small></td>
                            <td style={{ padding: '12px 16px', color: '#475569', fontSize: 12 }}><div>Prévu : <b>{pickupDateTime ? new Date(`${String(pickupDateTime).slice(0, 10)}T00:00:00`).toLocaleDateString('fr-FR') : 'À confirmer'}</b></div><small>{c.heure_ramassage || 'Heure à confirmer'}</small></td>
                            <td style={{ padding: '12px 16px' }}><b>{c.ville || 'Ville non renseignée'}</b><small style={{ display: 'block', color: '#64748b' }}>{c.telephone || '—'}</small></td>
                            <td style={{ padding: '12px 16px' }}>{c.partenaire?.raison_sociale || c.partenaire?.user?.nom || 'Partenaire'}</td>
                            <td style={{ padding: '12px 16px' }}>{c.livreur?.user?.nom || 'Non assigné'}</td>
                            <td style={{ padding: '12px 16px' }}><span style={{ padding: '4px 9px', borderRadius: 12, background: c.stock_cree ? '#dcfce7' : c.statut === 'ramasse' ? '#dbeafe' : '#fef3c7', color: c.stock_cree ? '#15803d' : c.statut === 'ramasse' ? '#1d4ed8' : '#b45309', fontSize: 11, fontWeight: 800 }}>{c.stock_cree ? 'Réceptionné' : c.statut === 'ramasse' ? 'Ramassé' : c.statut || 'En attente'}</span></td>
                            <td style={{ padding: '12px 16px', textAlign: 'right' }}>—</td>
                            <td style={{ padding: '12px 16px', textAlign: 'right' }}>{Number(c.frais_ramassage || 0).toLocaleString('fr-FR')} FCFA</td>
                          </tr>
                        );
                      }
                      return (
                        <tr key={c.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                          <td style={{ padding: '12px 16px' }}>
                            <b style={{ color: '#0f172a', display: 'block', fontSize: '13px' }}>
                              {c.numero_suivi || c.reference || `CMD-${c.id}`}
                            </b>
                            <small style={{ display: 'block', marginTop: 3, color: '#475569', fontSize: 11 }}>
                              {c.produit_nom || c.type_colis || c.stock?.nom_produit || 'Produit non renseigné'}
                            </small>
                            <div style={{ display: 'flex', gap: '4px', marginTop: '3px' }}>
                              <span style={{ fontSize: '10px', background: c.stock_id ? '#f3e8ff' : '#e0f2fe', color: c.stock_id ? '#7e22ce' : '#0369a1', padding: '1px 6px', borderRadius: '4px', fontWeight: 700 }}>
                                {c.stock_id ? 'Stock Hub' : 'Expédition'}
                              </span>
                            </div>
                          </td>
                          <td style={{ padding: '12px 16px', color: '#475569', fontSize: '12px' }}>
                            <div>
                              <span style={{ color: '#64748b' }}>Envoi :</span> <b>{c.created_at ? new Date(c.created_at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) : 'N/A'}</b>
                            </div>
                            {c.heure_souhaitee && (
                              <div style={{ display: 'flex', alignItems: 'center', gap: '4px', marginTop: '2px', color: '#b45309', fontSize: '11px', fontWeight: 700 }}>
                                <Clock3 size={11} /> Livraison souhaitée : {c.heure_souhaitee}
                              </div>
                            )}
                            {c.heure_fin && (
                              <div style={{ display: 'flex', alignItems: 'center', gap: '4px', marginTop: '2px', color: '#047857', fontSize: '11px', fontWeight: 700 }}>
                                <CheckCircle2 size={11} /> Livrée à : {new Date(c.heure_fin).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}
                              </div>
                            )}
                          </td>
                          <td style={{ padding: '12px 16px' }}>
                            <b style={{ color: '#0f172a', display: 'block' }}>{c.nom_client || 'Client'}</b>
                            <small style={{ color: '#64748b', display: 'block' }}>
                              {c.commune || 'Abidjan'}{c.adresse_livraison ? ` - ${c.adresse_livraison}` : ''}
                            </small>
                            {c.telephone_client && (
                              <small style={{ color: '#0284c7', fontWeight: 600 }}>{c.telephone_client}</small>
                            )}
                          </td>
                          <td style={{ padding: '12px 16px', color: '#334155', fontWeight: 600 }}>
                            {c.partenaire?.user?.nom || c.partenaire?.nom_boutique || 'Partenaire'}
                          </td>
                          <td style={{ padding: '12px 16px' }}>
                            {c.livreur?.user?.nom ? (
                              <span style={{ display: 'flex', alignItems: 'center', gap: '5px', color: '#0f172a', fontWeight: 700 }}>
                                <Bike size={14} color="#0284c7" />
                                {c.livreur.user.nom}
                              </span>
                            ) : (
                              <span style={{ color: '#94a3b8', fontStyle: 'italic', fontSize: '12px' }}>Non assigné</span>
                            )}
                          </td>
                          <td style={{ padding: '12px 16px' }}>
                            <span
                              style={{
                                padding: '4px 10px',
                                borderRadius: '12px',
                                fontSize: '11px',
                                fontWeight: 800,
                                background:
                                  c.statut === 'livre'
                                    ? '#dcfce7'
                                    : ['en_cours', 'attribuee'].includes(c.statut)
                                    ? '#e0f2fe'
                                    : c.statut === 'en_attente'
                                    ? '#fef3c7'
                                    : '#fee2e2',
                                color:
                                  c.statut === 'livre'
                                    ? '#15803d'
                                    : ['en_cours', 'attribuee'].includes(c.statut)
                                    ? '#0369a1'
                                    : c.statut === 'en_attente'
                                    ? '#b45309'
                                    : '#b91c1c',
                              }}
                            >
                              {c.statut === 'livre'
                                ? 'Livrée'
                                : ['en_cours', 'attribuee'].includes(c.statut)
                                ? 'En cours'
                                : c.statut === 'en_attente'
                                ? 'En attente'
                                : c.statut === 'echec'
                                ? 'Échec'
                                : c.statut === 'annulee'
                                ? 'Annulée'
                                : c.statut}
                            </span>
                          </td>
                          <td style={{ padding: '12px 16px', textAlign: 'right' }}>
                            <strong style={{ color: '#0f172a', fontSize: '13px' }}>
                              {Number(c.montant_cod || c.montant || 0).toLocaleString('fr-FR')} FCFA
                            </strong>
                          </td>
                          <td style={{ padding: '12px 16px', textAlign: 'right', color: '#64748b', fontSize: '12px' }}>
                            {Number(c.frais_livraison || c.tarif_livraison || 0).toLocaleString('fr-FR')} FCFA
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <footer style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', padding: '12px 16px', color: '#64748b', fontSize: 12 }}>
                <span>{reportRows.length ? `Affichage ${(rapportPage - 1) * reportPageSize + 1}–${Math.min(rapportPage * reportPageSize, reportRows.length)} sur ${reportRows.length} activités` : '0 activité'} · 10 par page</span>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <button type="button" onClick={() => setRapportPage((page) => Math.max(1, page - 1))} disabled={rapportPage <= 1} style={{ padding: '7px 11px', border: '1px solid #cbd5e1', borderRadius: 7, background: rapportPage <= 1 ? '#f8fafc' : '#fff', color: '#334155', cursor: rapportPage <= 1 ? 'not-allowed' : 'pointer' }}>Précédent</button>
                  <b style={{ minWidth: 48, textAlign: 'center', color: '#334155' }}>{rapportPage} / {reportTotalPages}</b>
                  <button type="button" onClick={() => setRapportPage((page) => Math.min(reportTotalPages, page + 1))} disabled={rapportPage >= reportTotalPages} style={{ padding: '7px 11px', border: '1px solid #cbd5e1', borderRadius: 7, background: rapportPage >= reportTotalPages ? '#f8fafc' : '#fff', color: '#334155', cursor: rapportPage >= reportTotalPages ? 'not-allowed' : 'pointer' }}>Suivant</button>
                </div>
              </footer>
            </div>
          </div>
        )}

        {/* Section Onglet 4 : Messagerie */}
        {activeTab === 'messages' && (
          <div className="dispatch-messages-section" style={{ padding: '1.5rem', maxWidth: '800px', margin: '0 auto' }}>
            <h2 style={{ fontSize: '20px', fontWeight: '850', color: '#1e293b', marginBottom: '1rem' }}>
              Messagerie & Assistance en temps réel Partenaires
            </h2>

            <div className="dispatch-messenger-layout">
              <aside className="dispatch-conversation-list">
                <strong>Partenaires ({conversations.length})</strong>
                {conversations.length === 0 ? <p>Aucun partenaire inscrit n’est disponible.</p> : conversations.map((conversation) => {
                  const lastMessage = conversation.messages[conversation.messages.length - 1];
                  const partnerName = conversation.partner?.raison_sociale || conversation.partner?.user?.nom || lastMessage?.expediteur?.nom || `Partenaire #${conversation.id}`;
                  const unreadCount = conversation.messages.filter((message) => !message.lu && Number(message.expediteur_id) !== Number(user?.id)).length;
                  return <button type="button" key={conversation.id} className={conversation.id === String(activePartnerId) ? 'active' : ''} onClick={async () => { setActivePartnerId((current) => current === conversation.id ? null : conversation.id); try { const { data } = await api.get('/dispatch/messages', { params: { partenaire_id: conversation.id } }); setMessages((current) => [...current.filter((message) => String(message.partenaire_id || message.partenaire?.id) !== conversation.id), ...(Array.isArray(data) ? data : [])]); } catch (error) { console.error('Chargement de la conversation partenaire:', error); } }}>
                    <b>{partnerName}{unreadCount > 0 && <em className="dispatch-unread-badge">{unreadCount}</em>}</b><small>{lastMessage?.contenu || 'Aucun échange · écrire au partenaire'}</small>
                  </button>;
                })}
              </aside>

            <div className="dispatch-messages-panel" style={{ background: '#ffffff', borderRadius: '14px', border: '1px solid #e2e8f0', height: '500px', display: 'flex', flexDirection: 'column' }}>
              <div className="dispatch-conversation-heading">
                <span>{activeConversation?.partner?.raison_sociale || activeConversation?.partner?.user?.nom || (activeConversation ? `Partenaire #${activeConversation.id}` : 'Choisissez une conversation')}</span>
                {activeConversation && <button type="button" aria-label="Fermer la conversation" title="Fermer la conversation" onClick={() => setActivePartnerId(null)}><X size={16} /></button>}
              </div>
              <div style={{ flex: 1, padding: '1rem', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '10px' }}>
                {!activeConversation ? <div style={{ textAlign: 'center', padding: '3rem', color: '#94a3b8' }}>Sélectionnez un partenaire pour afficher ses messages.</div> : activeConversation.messages.length === 0 ? (
                  <div style={{ textAlign: 'center', padding: '3rem', color: '#94a3b8' }}>Aucun échange enregistré.</div>
                ) : (
                  activeConversation.messages.map((m) => {
                    const isDispatch = m.expediteur?.role === 'dispatch' || m.expediteur?.role === 'admin';
                    return (
                      <div
                        key={m.id}
                        style={{
                          alignSelf: isDispatch ? 'flex-end' : 'flex-start',
                          maxWidth: '80%',
                          padding: '10px 14px',
                          borderRadius: '12px',
                          background: isDispatch ? '#0284c7' : '#f1f5f9',
                          color: isDispatch ? '#ffffff' : '#1e293b',
                          fontSize: '13px',
                        }}
                      >
                        <small style={{ display: 'block', fontSize: '10px', opacity: 0.8, marginBottom: '2px', fontWeight: '700' }}>
                          {['dispatch', 'admin'].includes(m.expediteur?.role) ? 'Dispatch' : (m.expediteur?.nom || 'Utilisateur')}
                        </small>
                        <div>{m.contenu}</div>
                      </div>
                    );
                  })
                )}
              </div>

              <form className="dispatch-message-form" onSubmit={handleSendChat} style={{ padding: '12px', borderTop: '1px solid #e2e8f0', display: 'flex', gap: '8px' }}>
                <input
                  type="text"
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  placeholder={activeConversation ? 'Répondre à ce partenaire...' : 'Sélectionnez un partenaire...'}
                  disabled={!activeConversation}
                  style={{ flex: 1, padding: '10px 14px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '13px' }}
                />
                <button type="submit" disabled={!activeConversation} style={{ padding: '10px 18px', borderRadius: '8px', border: 'none', background: '#0284c7', color: '#fff', cursor: activeConversation ? 'pointer' : 'not-allowed', fontWeight: '700', opacity: activeConversation ? 1 : .55 }}>
                  Envoyer
                </button>
              </form>
            </div>
            </div>
          </div>
        )}

        {activeTab === 'messages-livreurs' && (
          <CourseMessagesPage
            title="Messagerie livreurs"
            subtitle="Consultez les échanges entre livreurs et partenaires, et intervenez sur une course si nécessaire."
          />
        )}
      </main>

      {/* Modal Confirmation de Virement / Validation */}
      {modalValiderRetrait && (
        <div style={{
          position: 'fixed',
          inset: 0,
          background: 'rgba(15, 23, 42, 0.65)',
          backdropFilter: 'blur(4px)',
          zIndex: 2000,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '1rem',
        }}>
          <div style={{
            background: '#ffffff',
            borderRadius: '16px',
            maxWidth: '460px',
            width: '100%',
            padding: '1.75rem',
            boxShadow: '0 20px 25px -5px rgba(0,0,0,0.25)',
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <div style={{ width: '40px', height: '40px', borderRadius: '10px', background: '#dcfce7', color: '#15803d', display: 'grid', placeItems: 'center' }}>
                  <CheckCircle2 size={22} />
                </div>
                <div>
                  <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 800, color: '#0f172a' }}>
                    Valider le virement du retrait
                  </h3>
                  <small style={{ color: '#64748b', fontSize: '11px' }}>Confirmation après envoi Mobile Money</small>
                </div>
              </div>
              <button onClick={() => setModalValiderRetrait(null)} style={{ background: 'none', border: 'none', color: '#94a3b8', cursor: 'pointer' }}>
                <X size={20} />
              </button>
            </div>

            <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '10px', padding: '12px 14px', marginBottom: '1.25rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '6px' }}>
                <span style={{ fontSize: '12px', color: '#64748b' }}>Partenaire :</span>
                <b style={{ fontSize: '12px', color: '#0f172a' }}>
                  {modalValiderRetrait.partenaire?.user?.nom || modalValiderRetrait.partenaire?.raison_sociale}
                </b>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '6px' }}>
                <span style={{ fontSize: '12px', color: '#64748b' }}>Coordonnées de paiement :</span>
                <b style={{ fontSize: '12px', color: '#0369a1' }}>
                  {modalValiderRetrait.motif || 'Mobile Money'}
                </b>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', borderTop: '1px solid #e2e8f0', paddingTop: '8px', marginTop: '4px' }}>
                <span style={{ fontSize: '12px', fontWeight: 700, color: '#334155' }}>Montant à virer :</span>
                <span style={{ fontSize: '18px', fontWeight: 900, color: '#059669' }}>
                  {Number(modalValiderRetrait.montant || 0).toLocaleString('fr-FR')} FCFA
                </span>
              </div>
            </div>

            <form onSubmit={handleValiderRetrait}>
              <div style={{ marginBottom: '1rem' }}>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: '#334155', marginBottom: '4px' }}>
                  Capture du reçu / preuve de dépôt Mobile Money :
                </label>
                <div style={{
                  border: '2px dashed #cbd5e1',
                  borderRadius: '10px',
                  padding: '14px',
                  background: '#f8fafc',
                  textAlign: 'center',
                  cursor: 'pointer',
                  position: 'relative'
                }}>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => {
                      const file = e.target.files?.[0] || null;
                      setJustificatifFile(file);
                      if (file) {
                        const reader = new FileReader();
                        reader.onloadend = () => setJustificatifPreview(reader.result);
                        reader.readAsDataURL(file);
                      } else {
                        setJustificatifPreview(null);
                      }
                    }}
                    style={{ position: 'absolute', inset: 0, opacity: 0, cursor: 'pointer', width: '100%', zIndex: 2 }}
                  />
                  {justificatifPreview ? (
                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '8px' }}>
                      <img src={justificatifPreview} alt="Aperçu reçu" style={{ maxHeight: '160px', maxWidth: '100%', borderRadius: '8px', objectFit: 'contain', border: '1px solid #cbd5e1' }} />
                      <span style={{ fontSize: '12px', fontWeight: 700, color: '#059669' }}>✓ {justificatifFile?.name}</span>
                      <small style={{ fontSize: '11px', color: '#0284c7' }}>Cliquez pour changer d'image</small>
                    </div>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '6px' }}>
                      <Upload size={22} style={{ color: '#0284c7' }} />
                      <span style={{ fontSize: '12px', fontWeight: 600, color: '#334155' }}>
                        Cliquez ou glissez la capture du transfert
                      </span>
                      <small style={{ fontSize: '10px', color: '#64748b' }}>PNG, JPG ou capture d'écran Mobile Money</small>
                    </div>
                  )}
                </div>
              </div>

              <div style={{ marginBottom: '1rem' }}>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: '#334155', marginBottom: '4px' }}>
                  Référence de transaction Mobile Money (Optionnel) :
                </label>
                <input
                  type="text"
                  placeholder="Ex: MP241023.1523.A00123 ou OM123456"
                  value={refTransaction}
                  onChange={(e) => setRefTransaction(e.target.value)}
                  style={{ width: '100%', padding: '10px 12px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '13px', boxSizing: 'border-box' }}
                />
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', background: '#ecfdf5', border: '1px solid #a7f3d0', borderRadius: '8px', padding: '10px 12px', marginBottom: '1.25rem', fontSize: '11px', color: '#065f46' }}>
                <Info size={16} style={{ flexShrink: 0 }} />
                <span>En confirmant, le montant sera <b>automatiquement soustrait de la caisse des gains</b> du marchand, et ce dernier sera notifié en direct de la validation de son paiement.</span>
              </div>

              <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end' }}>
                <button
                  type="button"
                  onClick={() => setModalValiderRetrait(null)}
                  style={{
                    padding: '10px 16px',
                    borderRadius: '8px',
                    border: '1px solid #cbd5e1',
                    background: '#ffffff',
                    color: '#475569',
                    fontWeight: 700,
                    fontSize: '12px',
                    cursor: 'pointer',
                  }}
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={submittingRetrait}
                  style={{
                    padding: '10px 20px',
                    borderRadius: '8px',
                    border: 'none',
                    background: '#10b981',
                    color: '#ffffff',
                    fontWeight: 800,
                    fontSize: '12px',
                    cursor: submittingRetrait ? 'not-allowed' : 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px',
                  }}
                >
                  <Check size={16} />
                  {submittingRetrait ? 'Validation en cours…' : 'Confirmer le virement & Débiter'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Refus de Retrait */}
      {modalRefuserRetrait && (
        <div style={{
          position: 'fixed',
          inset: 0,
          background: 'rgba(15, 23, 42, 0.65)',
          backdropFilter: 'blur(4px)',
          zIndex: 2000,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '1rem',
        }}>
          <div style={{
            background: '#ffffff',
            borderRadius: '16px',
            maxWidth: '440px',
            width: '100%',
            padding: '1.75rem',
            boxShadow: '0 20px 25px -5px rgba(0,0,0,0.25)',
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
              <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 800, color: '#dc2626' }}>
                Refuser la demande de retrait
              </h3>
              <button onClick={() => setModalRefuserRetrait(null)} style={{ background: 'none', border: 'none', color: '#94a3b8', cursor: 'pointer' }}>
                <X size={20} />
              </button>
            </div>

            <p style={{ fontSize: '12px', color: '#64748b', margin: '0 0 1rem' }}>
              Les fonds de <b>{Number(modalRefuserRetrait.montant || 0).toLocaleString('fr-FR')} FCFA</b> seront immédiatement restitués dans le solde disponible du partenaire.
            </p>

            <form onSubmit={handleRefuserRetrait}>
              <div style={{ marginBottom: '1.25rem' }}>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: '#334155', marginBottom: '6px' }}>
                  Motif du refus (Obligatoire) * :
                </label>
                <input
                  type="text"
                  required
                  placeholder="Ex: Coordonnées Mobile Money invalides, compte erroné..."
                  value={motifRefusRetrait}
                  onChange={(e) => setMotifRefusRetrait(e.target.value)}
                  style={{ width: '100%', padding: '10px 12px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '13px', boxSizing: 'border-box' }}
                />
              </div>

              <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end' }}>
                <button
                  type="button"
                  onClick={() => setModalRefuserRetrait(null)}
                  style={{
                    padding: '10px 16px',
                    borderRadius: '8px',
                    border: '1px solid #cbd5e1',
                    background: '#ffffff',
                    color: '#475569',
                    fontWeight: 700,
                    fontSize: '12px',
                    cursor: 'pointer',
                  }}
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={submittingRetrait}
                  style={{
                    padding: '10px 18px',
                    borderRadius: '8px',
                    border: 'none',
                    background: '#dc2626',
                    color: '#ffffff',
                    fontWeight: 800,
                    fontSize: '12px',
                    cursor: submittingRetrait ? 'not-allowed' : 'pointer',
                  }}
                >
                  {submittingRetrait ? 'En cours…' : 'Confirmer le refus'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Validation Retrait Commission Livreur */}
      {modalValiderRetraitLivreur && (
        <div style={{
          position: 'fixed',
          inset: 0,
          background: 'rgba(15, 23, 42, 0.65)',
          backdropFilter: 'blur(4px)',
          zIndex: 2000,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '1rem',
        }}>
          <div style={{
            background: '#ffffff',
            borderRadius: '16px',
            maxWidth: '460px',
            width: '100%',
            padding: '1.75rem',
            boxShadow: '0 20px 25px -5px rgba(0,0,0,0.25)',
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <div style={{ width: '40px', height: '40px', borderRadius: '10px', background: '#dcfce7', color: '#15803d', display: 'grid', placeItems: 'center' }}>
                  <CheckCircle2 size={22} />
                </div>
                <div>
                  <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 800, color: '#0f172a' }}>
                    Valider le virement de commission
                  </h3>
                  <small style={{ color: '#64748b', fontSize: '11px' }}>Virement Mobile Money pour livreur</small>
                </div>
              </div>
              <button onClick={() => setModalValiderRetraitLivreur(null)} style={{ background: 'none', border: 'none', color: '#94a3b8', cursor: 'pointer' }}>
                <X size={20} />
              </button>
            </div>

            <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '10px', padding: '12px 14px', marginBottom: '1.25rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '6px' }}>
                <span style={{ fontSize: '12px', color: '#64748b' }}>Livreur :</span>
                <b style={{ fontSize: '12px', color: '#0f172a' }}>
                  {modalValiderRetraitLivreur.livreur?.user?.nom || 'Livreur'}
                </b>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '6px' }}>
                <span style={{ fontSize: '12px', color: '#64748b' }}>Moyen / Coordonnées :</span>
                <b style={{ fontSize: '12px', color: '#0369a1' }}>
                  {modalValiderRetraitLivreur.motif || 'Mobile Money'}
                </b>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', borderTop: '1px solid #e2e8f0', paddingTop: '8px', marginTop: '4px' }}>
                <span style={{ fontSize: '12px', fontWeight: 700, color: '#334155' }}>Montant à virer :</span>
                <span style={{ fontSize: '18px', fontWeight: 900, color: '#059669' }}>
                  {Number(modalValiderRetraitLivreur.montant || 0).toLocaleString('fr-FR')} FCFA
                </span>
              </div>
            </div>

            <form onSubmit={handleValiderRetraitLivreur}>
              <div style={{ marginBottom: '1rem' }}>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: '#334155', marginBottom: '4px' }}>
                  Capture du reçu / preuve de dépôt Mobile Money :
                </label>
                <div style={{
                  border: '2px dashed #cbd5e1',
                  borderRadius: '10px',
                  padding: '14px',
                  background: '#f8fafc',
                  textAlign: 'center',
                  cursor: 'pointer',
                  position: 'relative'
                }}>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => {
                      const file = e.target.files?.[0] || null;
                      setJustificatifFileLivreur(file);
                      if (file) {
                        const reader = new FileReader();
                        reader.onloadend = () => setJustificatifPreviewLivreur(reader.result);
                        reader.readAsDataURL(file);
                      } else {
                        setJustificatifPreviewLivreur(null);
                      }
                    }}
                    style={{ position: 'absolute', inset: 0, opacity: 0, cursor: 'pointer', width: '100%', zIndex: 2 }}
                  />
                  {justificatifPreviewLivreur ? (
                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '8px' }}>
                      <img src={justificatifPreviewLivreur} alt="Aperçu reçu" style={{ maxHeight: '160px', maxWidth: '100%', borderRadius: '8px', objectFit: 'contain', border: '1px solid #cbd5e1' }} />
                      <span style={{ fontSize: '12px', fontWeight: 700, color: '#059669' }}>✓ {justificatifFileLivreur?.name}</span>
                      <small style={{ fontSize: '11px', color: '#0284c7' }}>Cliquez pour changer d'image</small>
                    </div>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '6px' }}>
                      <Upload size={22} style={{ color: '#0284c7' }} />
                      <span style={{ fontSize: '12px', fontWeight: 600, color: '#334155' }}>
                        Cliquez ou glissez la capture du virement commission
                      </span>
                      <small style={{ fontSize: '10px', color: '#64748b' }}>PNG, JPG ou capture Mobile Money</small>
                    </div>
                  )}
                </div>
              </div>

              <div style={{ marginBottom: '1rem' }}>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: '#334155', marginBottom: '4px' }}>
                  Référence de transaction Mobile Money (Optionnel) :
                </label>
                <input
                  type="text"
                  placeholder="Ex: MP241027.001 ou OM987654"
                  value={refTransactionLivreur}
                  onChange={(e) => setRefTransactionLivreur(e.target.value)}
                  style={{ width: '100%', padding: '10px 12px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '13px', boxSizing: 'border-box' }}
                />
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', background: '#ecfdf5', border: '1px solid #a7f3d0', borderRadius: '8px', padding: '10px 12px', marginBottom: '1.25rem', fontSize: '11px', color: '#065f46' }}>
                <Info size={16} style={{ flexShrink: 0 }} />
                <span>En confirmant, le montant sera <b>automatiquement soustrait du solde de commissions</b> du livreur et ce dernier sera notifié en direct.</span>
              </div>

              <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end' }}>
                <button
                  type="button"
                  onClick={() => setModalValiderRetraitLivreur(null)}
                  style={{
                    padding: '10px 16px',
                    borderRadius: '8px',
                    border: '1px solid #cbd5e1',
                    background: '#ffffff',
                    color: '#475569',
                    fontWeight: 700,
                    fontSize: '12px',
                    cursor: 'pointer',
                  }}
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={submittingRetrait}
                  style={{
                    padding: '10px 18px',
                    borderRadius: '8px',
                    border: 'none',
                    background: '#10b981',
                    color: '#ffffff',
                    fontWeight: 800,
                    fontSize: '12px',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px',
                    boxShadow: '0 2px 8px rgba(16, 185, 129, 0.4)',
                  }}
                >
                  <Check size={16} /> Confirmer le virement
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Refus Retrait Commission Livreur */}
      {modalRefuserRetraitLivreur && (
        <div style={{
          position: 'fixed',
          inset: 0,
          background: 'rgba(15, 23, 42, 0.65)',
          backdropFilter: 'blur(4px)',
          zIndex: 2000,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '1rem',
        }}>
          <div style={{
            background: '#ffffff',
            borderRadius: '16px',
            maxWidth: '440px',
            width: '100%',
            padding: '1.75rem',
            boxShadow: '0 20px 25px -5px rgba(0,0,0,0.25)',
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
              <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 800, color: '#dc2626' }}>
                Refuser le retrait de commissions
              </h3>
              <button onClick={() => setModalRefuserRetraitLivreur(null)} style={{ background: 'none', border: 'none', color: '#94a3b8', cursor: 'pointer' }}>
                <X size={20} />
              </button>
            </div>

            <p style={{ fontSize: '12px', color: '#64748b', margin: '0 0 1rem' }}>
              Les commissions de <b>{Number(modalRefuserRetraitLivreur.montant || 0).toLocaleString('fr-FR')} FCFA</b> resteront intactes dans le solde disponible du livreur.
            </p>

            <form onSubmit={handleRefuserRetraitLivreur}>
              <div style={{ marginBottom: '1.25rem' }}>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: '#334155', marginBottom: '6px' }}>
                  Motif du refus (Obligatoire) * :
                </label>
                <input
                  type="text"
                  required
                  placeholder="Ex: Coordonnées Mobile Money invalides, compte non conforme..."
                  value={motifRefusRetraitLivreur}
                  onChange={(e) => setMotifRefusRetraitLivreur(e.target.value)}
                  style={{ width: '100%', padding: '10px 12px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '13px', boxSizing: 'border-box' }}
                />
              </div>

              <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end' }}>
                <button
                  type="button"
                  onClick={() => setModalRefuserRetraitLivreur(null)}
                  style={{
                    padding: '10px 16px',
                    borderRadius: '8px',
                    border: '1px solid #cbd5e1',
                    background: '#ffffff',
                    color: '#475569',
                    fontWeight: 700,
                    fontSize: '12px',
                    cursor: 'pointer',
                  }}
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={submittingRetrait}
                  style={{
                    padding: '10px 18px',
                    borderRadius: '8px',
                    border: 'none',
                    background: '#dc2626',
                    color: '#ffffff',
                    fontWeight: 800,
                    fontSize: '12px',
                    cursor: 'pointer',
                  }}
                >
                  Confirmer le refus
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Barre de navigation mobile raccourcis en bas */}
      <nav className="dispatch-mobile-bottom-nav">
        <button
          type="button"
          className={activeTab === 'queue' ? 'active' : ''}
          onClick={() => setActiveTab('queue')}
        >
          <div className="icon-wrap">
            <Clock3 size={18} />
            {queue.length > 0 && <span className="nav-badge">{queue.length}</span>}
          </div>
          <span>File</span>
        </button>
        <button
          type="button"
          className={activeTab === 'pickups' ? 'active' : ''}
          onClick={() => setActiveTab('pickups')}
        >
          <div className="icon-wrap">
            <Box size={18} />
            {pickups.filter((p) => p.statut === 'en_attente').length > 0 && (
              <span className="nav-badge red">{pickups.filter((p) => p.statut === 'en_attente').length}</span>
            )}
          </div>
          <span>Ramassages</span>
        </button>
        <button type="button" className={activeTab === 'consommations' ? 'active' : ''} onClick={() => setActiveTab('consommations')}>
          <div className="icon-wrap"><Fuel size={18} /></div><span>Conso</span>
        </button>
        <button
          type="button"
          className={activeTab === 'retraits' ? 'active' : ''}
          onClick={() => setActiveTab('retraits')}
        >
          <div className="icon-wrap">
            <WalletCards size={18} />
            {(retraits.filter((r) => r.statut === 'en_attente').length + retraitsLivreurs.filter((r) => r.statut === 'en_attente').length) > 0 && (
              <span className="nav-badge red">{retraits.filter((r) => r.statut === 'en_attente').length + retraitsLivreurs.filter((r) => r.statut === 'en_attente').length}</span>
            )}
          </div>
          <span>Retraits</span>
        </button>
        <button
          type="button"
          className={activeTab === 'rapport' ? 'active' : ''}
          onClick={() => setActiveTab('rapport')}
        >
          <div className="icon-wrap">
            <FileSpreadsheet size={18} />
          </div>
          <span>Rapport</span>
        </button>
        <button
          type="button"
          className={activeTab === 'messages' ? 'active' : ''}
          onClick={() => setActiveTab('messages')}
        >
          <div className="icon-wrap">
            <MessageSquare size={18} />
            {messages.length > 0 && <span className="nav-badge">{messages.length}</span>}
          </div>
          <span>Messages</span>
        </button>
      </nav>
      {driverDetailsOpen && (
        <div role="presentation" onClick={() => setDriverDetailsOpen(false)} style={{ position: 'fixed', inset: 0, zIndex: 2490, display: 'grid', placeItems: 'center', padding: 14, background: 'rgba(15, 23, 42, .58)', backdropFilter: 'blur(3px)' }}>
          <section role="dialog" aria-modal="true" aria-labelledby="driver-details-title" onClick={(event) => event.stopPropagation()} style={{ width: 'min(760px, 100%)', maxHeight: '88vh', overflow: 'hidden', display: 'flex', flexDirection: 'column', borderRadius: 16, background: '#fff', boxShadow: '0 24px 70px rgba(15,23,42,.28)' }}>
            <header style={{ display: 'flex', alignItems: 'flex-start', gap: 12, padding: '18px 20px', borderBottom: '1px solid #e2e8f0' }}>
              <span style={{ width: 38, height: 38, flexShrink: 0, display: 'grid', placeItems: 'center', borderRadius: 11, background: '#eff6ff', color: '#0284c7' }}><Bike size={19} /></span>
              <div style={{ flex: 1 }}>
                <h2 id="driver-details-title" style={{ margin: '1px 0 4px', fontSize: 17, color: '#0f172a' }}>Détails des livreurs</h2>
                <p style={{ margin: 0, color: '#64748b', fontSize: 12 }}>Courses et ramassages du {new Date(`${queueDate}T00:00:00`).toLocaleDateString('fr-FR')} · stock embarqué et lieux prévus.</p>
              </div>
              <button type="button" onClick={() => setDriverDetailsOpen(false)} aria-label="Fermer" style={{ border: 0, background: 'transparent', color: '#64748b', cursor: 'pointer' }}><X size={19} /></button>
            </header>
            <div style={{ padding: 16, overflowY: 'auto', display: 'grid', gap: 10 }}>
              {drivers.map((driver) => {
                const activeCourses = Array.isArray(driver.courses_actives) ? driver.courses_actives : [];
                const activePickups = Array.isArray(driver.ramassages_actifs) ? driver.ramassages_actifs : [];
                const carriedStock = Array.isArray(driver.stocks_embarques) ? driver.stocks_embarques : [];
                const isSelected = String(selectedDriverId) === String(driver.id);
                const activeZones = [...new Set([...activeCourses, ...activePickups].map((mission) => mission.zone).filter((zone) => zone && zone !== 'Quartier non précisé'))];
                const activitySummary = [
                  activeCourses.length ? `${activeCourses.length} ${activeCourses.length === 1 ? 'livraison non livrée' : 'livraisons non livrées'}` : '',
                  activePickups.length ? `${activePickups.length} ${activePickups.length === 1 ? 'ramassage attribué' : 'ramassages attribués'}` : '',
                ].filter(Boolean).join(' · ');
                return <article key={driver.id} style={{ padding: 13, border: `1px solid ${isSelected ? '#7dd3fc' : '#dbe5f0'}`, borderRadius: 12, background: isSelected ? '#f0f9ff' : '#fff' }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
                    <div>
                      <b style={{ color: '#0f172a', fontSize: 14 }}>{driver.user?.nom || `Livreur #${driver.id}`}</b>
                      <small style={{ display: 'block', color: activitySummary ? '#b45309' : '#059669', fontWeight: 700, marginTop: 2 }}>{activitySummary || (driver.disponible ? 'Disponible' : 'Indisponible')}{activeZones.length ? ` · ${activeZones.join(', ')}` : driver.zone_affectee ? ` · ${driver.zone_affectee}` : ''}</small>
                    </div>
                    <button type="button" onClick={() => { setSelectedDriverId(String(driver.id)); setDriverDetailsOpen(false); }} style={{ padding: '7px 10px', border: '1px solid #bae6fd', borderRadius: 8, background: '#eff6ff', color: '#0369a1', fontSize: 11, fontWeight: 800, cursor: 'pointer' }}>{isSelected ? 'Livreur sélectionné' : 'Choisir ce livreur'}</button>
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 260px), 1fr))', gap: 12, marginTop: 12 }}>
                    <div style={{ minWidth: 0 }}>
                      <b style={{ display: 'block', marginBottom: 5, color: '#334155', fontSize: 11 }}>STOCK EMBARQUÉ</b>
                      {carriedStock.length ? <div style={{ display: 'grid', gap: 4 }}>{carriedStock.map((item) => <small key={item.stock_id} style={{ color: '#475569' }}>{item.produit} <b style={{ color: '#0f172a' }}>× {item.quantite}</b></small>)}</div> : <small style={{ color: '#94a3b8' }}>Aucun article en stock.</small>}
                    </div>
                    <div style={{ minWidth: 0 }}>
                      <b style={{ display: 'block', marginBottom: 5, color: '#334155', fontSize: 11 }}>COURSES NON LIVRÉES ({activeCourses.length})</b>
                      {activeCourses.length ? <div style={{ display: 'grid', gap: 7 }}>{activeCourses.map((course) => <div key={course.id} style={{ padding: '7px 8px', borderRadius: 8, background: '#f8fafc' }}>
                        <b style={{ display: 'block', color: '#0f172a', fontSize: 11 }}>{course.reference} · {course.reception_confirmee_livreur ? 'Réception confirmée' : 'À confirmer'}</b>
                        <small style={{ display: 'block', color: '#475569', marginTop: 2 }}>{course.produits}</small>
                        <small style={{ display: 'block', color: '#0369a1', fontWeight: 700, marginTop: 2 }}>Zone de livraison : {course.zone}</small>
                        {course.date_attribution && <small style={{ display: 'block', color: '#94a3b8', marginTop: 2 }}>Attribuée le {new Date(course.date_attribution).toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })}</small>}
                      </div>)}</div> : <small style={{ color: '#94a3b8' }}>Aucune course active.</small>}
                      <b style={{ display: 'block', margin: '12px 0 5px', color: '#334155', fontSize: 11 }}>RAMASSAGES ATTRIBUÉS ({activePickups.length})</b>
                      {activePickups.length ? <div style={{ display: 'grid', gap: 7 }}>{activePickups.map((pickup) => <div key={`pickup-${pickup.id}`} style={{ padding: '7px 8px', borderRadius: 8, background: '#fff7ed', border: '1px solid #fed7aa' }}>
                        <b style={{ display: 'block', color: '#0f172a', fontSize: 11 }}>{pickup.reference} · {pickup.reception_confirmee_livreur ? 'Ramassage en cours' : 'Réception à confirmer'}</b>
                        <small style={{ display: 'block', color: '#475569', marginTop: 2 }}>{pickup.produits}</small>
                        <small style={{ display: 'block', color: '#c2410c', fontWeight: 800, marginTop: 2 }}>Lieu de ramassage : {pickup.zone}</small>
                        {(pickup.date_ramassage || pickup.heure_ramassage) && <small style={{ display: 'block', color: '#64748b', marginTop: 2 }}>Prévu {pickup.date_ramassage ? new Date(`${String(pickup.date_ramassage).slice(0, 10)}T00:00:00`).toLocaleDateString('fr-FR') : ''} {pickup.heure_ramassage || ''}</small>}
                      </div>)}</div> : <small style={{ color: '#94a3b8' }}>Aucun ramassage attribué.</small>}
                    </div>
                  </div>
                </article>;
              })}
              {!drivers.length && <div style={{ padding: 24, textAlign: 'center', color: '#64748b' }}>Aucun livreur actif.</div>}
            </div>
            <footer style={{ padding: '12px 16px', borderTop: '1px solid #e2e8f0', display: 'flex', justifyContent: 'flex-end' }}><button type="button" onClick={() => setDriverDetailsOpen(false)} style={{ padding: '8px 13px', border: '1px solid #cbd5e1', borderRadius: 8, background: '#fff', color: '#475569', fontWeight: 700, cursor: 'pointer' }}>Fermer</button></footer>
          </section>
        </div>
      )}
      {stockSuggestionModal && (
        <div role="presentation" onClick={() => setStockSuggestionModal(null)} style={{ position: 'fixed', inset: 0, zIndex: 2500, display: 'grid', placeItems: 'center', padding: 16, background: 'rgba(15, 23, 42, .58)', backdropFilter: 'blur(3px)' }}>
          <section role="dialog" aria-modal="true" aria-labelledby="stock-suggestion-title" onClick={(event) => event.stopPropagation()} style={{ width: 'min(480px, 100%)', borderRadius: 16, background: '#fff', padding: 22, boxShadow: '0 24px 70px rgba(15,23,42,.28)' }}>
            <header style={{ display: 'flex', gap: 12, alignItems: 'flex-start', marginBottom: 16 }}>
              <span style={{ width: 42, height: 42, flexShrink: 0, display: 'grid', placeItems: 'center', borderRadius: 12, background: '#fff7ed', color: '#c2410c' }}><Package size={21} /></span>
              <div style={{ flex: 1 }}>
                <h2 id="stock-suggestion-title" style={{ margin: '1px 0 5px', fontSize: 17, color: '#0f172a' }}>Stock insuffisant</h2>
                <p style={{ margin: 0, color: '#64748b', fontSize: 13, lineHeight: 1.5 }}>{stockSuggestionModal.message}</p>
              </div>
              <button type="button" onClick={() => setStockSuggestionModal(null)} aria-label="Fermer" style={{ border: 0, background: 'transparent', color: '#94a3b8', cursor: 'pointer' }}><X size={19} /></button>
            </header>
            {stockSuggestionModal.stock && (
              <div style={{ padding: '10px 12px', marginBottom: 14, borderRadius: 9, background: '#fff7ed', color: '#9a3412', fontSize: 12 }}>
                <b>{stockSuggestionModal.stock.produit || 'Article'}</b> · requis : {stockSuggestionModal.stock.requis} · disponible chez le livreur sélectionné : {stockSuggestionModal.stock.disponible}
              </div>
            )}
            <div style={{ fontSize: 12, fontWeight: 800, color: '#334155', marginBottom: 8 }}>
              {stockSuggestionModal.suggestions.length ? 'Livreurs ayant le stock requis' : 'Aucun livreur avec tout le stock requis n’a été trouvé.'}
            </div>
            <div style={{ display: 'grid', gap: 8, maxHeight: 270, overflowY: 'auto' }}>
              {stockSuggestionModal.suggestions.map((driver) => (
                <button key={driver.id} type="button" onClick={() => handleChooseSuggestedDriver(driver)} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: '11px 12px', border: '1px solid #dbe3ec', borderRadius: 10, background: '#fff', color: '#1e293b', textAlign: 'left', cursor: 'pointer' }}>
                  <span><b style={{ display: 'block', fontSize: 13 }}>{driver.nom}</b><small style={{ color: driver.disponible ? '#059669' : '#b45309' }}>{driver.disponible ? 'Disponible' : 'Déjà en mission · affectation possible'}</small></span>
                  <span style={{ color: '#be123c', fontSize: 12, fontWeight: 800, whiteSpace: 'nowrap' }}>Choisir <ArrowUpRight size={13} style={{ verticalAlign: 'middle' }} /></span>
                </button>
              ))}
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 16 }}>
              <button type="button" onClick={() => setStockSuggestionModal(null)} style={{ padding: '9px 15px', border: '1px solid #cbd5e1', borderRadius: 9, background: '#fff', color: '#475569', fontWeight: 700, cursor: 'pointer' }}>Fermer</button>
            </div>
          </section>
        </div>
      )}
      <ImageLightboxModal
        isOpen={Boolean(lightboxImage)}
        src={lightboxImage}
        onClose={() => setLightboxImage(null)}
      />
    </div>
  );
}
