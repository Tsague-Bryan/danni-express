import React, { useEffect, useMemo, useRef, useState } from 'react';
import { appConfirm, appPrompt } from '../services/appDialog';
import { usePersistentTab } from '../hooks/usePersistentTab';
import { useOutsideClick } from '../hooks/useOutsideClick';
import {
  AlertCircle,
  ArrowDownRight,
  ArrowUpRight,
  Banknote,
  Battery,
  Clock3,
  Bike,
  CheckCircle2,
  ChevronDown,
  CircleDollarSign,
  FileText,
  Fuel,
  LayoutDashboard,
  MapPin,
  Menu,
  MessageCircle,
  MessageSquare,
  Moon,
  Package,
  Phone,
  PlusCircle,
  RefreshCw,
  TrendingDown,
  Truck,
  WalletCards,
  Share2,
  PackageCheck,
  ArrowLeftRight,
  Calendar,
  Send,
  Settings,
  Save,
  X,
  XCircle,
} from 'lucide-react';

const getLocalDateKey = (value) => {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};
const formatElapsed = (milliseconds) => {
  const total = Math.max(0, Math.floor(milliseconds / 1000));
  return `${Math.floor(total / 60)} min ${String(total % 60).padStart(2, '0')} s`;
};
const parseCourseArticles = (articles) => {
  if (typeof articles === 'string') {
    try { articles = JSON.parse(articles); } catch (_) { return []; }
  }
  return Array.isArray(articles) ? articles : [];
};
import { useAuth } from '../context/AuthContext';
import api from '../services/api';
import { DashboardMobileTools } from '../components/DashboardMobileTools';
import { useSocket } from '../context/SocketContext';
import { useNotificationSound } from '../hooks/useNotificationSound';
import { UserNotificationsBell } from '../components/UserNotificationsBell';
import { formatOrderRef } from '../utils/formatters';
import { getServerOrigin } from '../services/urls';
import '../styles/driver-dashboard.css';
import '../styles/driver-settings.css';
import '../styles/mobile-dashboards.css';
import '../styles/driver-drawer.css';
import { ProductImage } from '../components/ProductImage';
import { SeasonalLogo } from '../components/SeasonalLogo';
import ConsommationsTable from '../components/ConsommationsTable';
import CourseChatModal from '../components/CourseChatModal';
import CourseMessagesPage from '../components/CourseMessagesPage';
import ImageLightboxModal from '../components/ImageLightboxModal';
import { safeDate } from '../utils/formatters';

const menuItems = [
  { id: 'accueil', label: 'Accueil', icon: LayoutDashboard },
  { id: 'stock', label: 'Mon stock', icon: Package },
  { id: 'courses', label: 'Mes courses', icon: Bike },
  { id: 'messages', label: 'Messagerie', icon: MessageSquare },
  { id: 'consommations', label: 'Consommation', icon: Fuel },
  { id: 'depenses', label: 'Mes dépenses', icon: CircleDollarSign },
  { id: 'relance', label: 'Relance et suivi', icon: RefreshCw, badge: true },
  { id: 'releve', label: 'Relevé de compte', icon: FileText },
  { id: 'versements', label: 'Versement', icon: Banknote },
  { id: 'salaire', label: 'Mon salaire', icon: WalletCards },
  { id: 'commissions', label: 'Mes commissions', icon: CircleDollarSign },
  { id: 'parametres', label: 'Paramètres', icon: Settings },
];

export function DriverDashboard({ theme = 'light', toggleTheme, onLogout }) {
  const { user, setUser, profil, setProfil } = useAuth();
  const { socket } = useSocket();
  const { enabled: soundEnabled, toggle: toggleSound } = useNotificationSound(socket, [
    'nouvelle_livraison_disponible',
    'livraison_attribuee',
    'mission_attribuee',
    'nouvelle_course',
    'stock_attribue',
    'statut_livraison_change',
    'finances_livreur_mises_a_jour',
    'depense_refusee',
    'salaire_mis_a_jour',
    'nouvelle_notification',
  ]);

  // Navigation
  const [activeTab, setActiveTab] = usePersistentTab('danni-active-tab-driver', 'accueil', ['accueil','stock','courses','messages','consommations','depenses','relance','releve','versements','salaire','commissions','parametres']);
  const [activeCourseChatId, setActiveCourseChatId] = useState(null);
  const [drawer, setDrawer] = useState(false);
  const [previewImage, setPreviewImage] = useState(null);
  const [profileOpen, setProfileOpen] = useState(false);
  const profileMenuRef = useOutsideClick(profileOpen, () => setProfileOpen(false));
  const [loading, setLoading] = useState(true);
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileFeedback, setProfileFeedback] = useState(null);
  const [profileForm, setProfileForm] = useState({
    nom: user?.nom || '',
    email: user?.email || '',
    telephone: profil?.telephone || '',
    type_vehicule: profil?.type_vehicule || 'moto',
    numero_permis: profil?.numero_permis || '',
    zones_couverture: profil?.zones_couverture || '',
  });
  const [passwordForm, setPasswordForm] = useState({
    mot_de_passe_actuel: '',
    nouveau_mot_de_passe: '',
    confirmer_mot_de_passe: '',
  });

  // Données principales
  const [dashboardData, setDashboardData] = useState(null);
  const [commandes, setCommandes] = useState([]);
  const [timerNow, setTimerNow] = useState(Date.now());
  const [timerWarnings, setTimerWarnings] = useState([]);
  const [ramassages, setRamassages] = useState([]);
  const [attributionsEnAttente, setAttributionsEnAttente] = useState([]);
  const [invoiceLoadingId, setInvoiceLoadingId] = useState(null);
  const [stockMouvements, setStockMouvements] = useState([]);
  const [depenses, setDepenses] = useState([]);
  const [salaireData, setSalaireData] = useState({ salaire_fixe: 0, salaire_disponible: 0, total_verse: 0, versements: [] });
  const [salaireLoadError, setSalaireLoadError] = useState(false);
  const [commissionsData, setCommissionsData] = useState({ commission_fixe_par_course: 500, total_commissions: 0, commissions: [] });
  const [relancesData, setRelancesData] = useState({ total_rappels: 0, urgents_count: 0, rappels: [] });

  useEffect(() => {
    const interval = window.setInterval(() => setTimerNow(Date.now()), 1000);
    return () => window.clearInterval(interval);
  }, []);

  useEffect(() => {
    const warnings = [];
    commandes.forEach((course) => {
      if (!['attribuee', 'en_cours'].includes(course.statut)) return;
      const confirmed = Boolean(course.reception_confirmee_livreur);
      const startedAt = confirmed ? course.reception_date_livreur : course.date_attribution;
      if (!startedAt) return;
      const stage = confirmed ? 'livraison' : 'confirmation';
      const limitMinutes = Number(confirmed ? course.delai_livraison_minutes : course.delai_confirmation_minutes) || (confirmed ? 60 : 2);
      const elapsed = timerNow - new Date(startedAt).getTime();
      const warningKey = `danni-course-timer-ack-${course.id}-${stage}`;
      if (elapsed >= limitMinutes * 60000 && localStorage.getItem(warningKey) !== '1') {
        warnings.push({ id: course.id, reference: course.numero_suivi || course.reference, stage, elapsed, limitMinutes, warningKey, courseType: 'course' });
      }
    });
    ramassages.forEach((pickup) => {
      if (pickup.transfert_recu) return;
      const confirmed = Boolean(pickup.reception_confirmee_livreur);
      const startedAt = confirmed
        ? pickup.reception_date_livreur
        : pickup.date_attribution_ramassage || pickup.updated_at || pickup.created_at;
      if (!startedAt) return;
      const stage = confirmed ? 'ramassage' : 'confirmation';
      const limitMinutes = Number(confirmed ? pickup.delai_livraison_minutes : pickup.delai_confirmation_minutes) || (confirmed ? 60 : 2);
      const elapsed = timerNow - new Date(startedAt).getTime();
      const warningKey = `danni-pickup-timer-ack-${pickup.id}-${stage}`;
      if (elapsed >= limitMinutes * 60000 && localStorage.getItem(warningKey) !== '1') {
        warnings.push({ id: pickup.id, reference: pickup.reference || pickup.numero_suivi || `RAM-${pickup.id}`, stage, elapsed, limitMinutes, warningKey, courseType: 'ramassage' });
      }
    });
    setTimerWarnings(warnings);
  }, [commandes, ramassages, timerNow]);

  const acknowledgeTimerWarnings = () => {
    timerWarnings.forEach((warning) => localStorage.setItem(warning.warningKey, '1'));
    setTimerWarnings([]);
  };
  const [stockEmbarque, setStockEmbarque] = useState([]);
  const [transfertsStock, setTransfertsStock] = useState([]);
  const [retraitsCommissions, setRetraitsCommissions] = useState([]);
  const [commissionDateFilter, setCommissionDateFilter] = useState(getLocalDateKey(new Date()));
  const [stockPartnerFilter, setStockPartnerFilter] = useState('');
  const [stockHistoryPartnerFilter, setStockHistoryPartnerFilter] = useState('');
  const [stockMovementSearch, setStockMovementSearch] = useState('');
  const [versementsCaisse, setVersementsCaisse] = useState([]);
  const [releveCompte, setReleveCompte] = useState({ operations: [], versements_caisse: [], versements_salaire: [], commissions: [], compensations_commissions: [], commission_solde_reference: null, total_solde_reference: null });
  const [relevePeriod, setRelevePeriod] = useState('month');
  const [releveStartDate, setReleveStartDate] = useState('');
  const [releveEndDate, setReleveEndDate] = useState('');
  const [releveSearch, setReleveSearch] = useState('');
  const releveSummaryScrollRef = useRef(null);
  const [versementForm, setVersementForm] = useState({ montant_recouvrement: '', montant_frais: '' });
  const [versementSubmitting, setVersementSubmitting] = useState(false);
  const [versementCapture, setVersementCapture] = useState(null);
  const [selectedCourseDate, setSelectedCourseDate] = useState(
    getLocalDateKey(new Date())
  );
  const [homeOrdersDate, setHomeOrdersDate] = useState(getLocalDateKey(new Date()));

  // Modales
  const [modalConsommation, setModalConsommation] = useState(false);
  const [modalDepense, setModalDepense] = useState(false);
  const [modalConfirmer, setModalConfirmer] = useState(null); // commande
  const [confirmingDelivery, setConfirmingDelivery] = useState(false);
  const [modalNonLivree, setModalNonLivree] = useState(null); // commande
  const [modalModifierFrais, setModalModifierFrais] = useState(null); // commande
  const [modalTransmettre, setModalTransmettre] = useState(null); // commande à transmettre
  const [consommationRefresh, setConsommationRefresh] = useState(0);
  const [currentDriverDayKey, setCurrentDriverDayKey] = useState(() => getLocalDateKey(new Date()));
  const [modalTransfertStock, setModalTransfertStock] = useState(false);
  const [formTransfertStock, setFormTransfertStock] = useState({
    destinataire_livreur_id: '',
    stock_id: '',
    quantite: 1,
    motif: 'Dépannage en cours de mission',
  });
  const [modalRetraitCommission, setModalRetraitCommission] = useState(false);
  const [retraitCommissionError, setRetraitCommissionError] = useState('');
  const [retraitCommissionSubmitting, setRetraitCommissionSubmitting] = useState(false);
  const [formRetraitCommission, setFormRetraitCommission] = useState({
    montant: '',
    moyen_paiement: 'Orange Money',
    telephone_paiement: '',
    notes: '',
  });
  const [collegues, setCollegues] = useState([]);
  const [colleguesError, setColleguesError] = useState('');
  const [loadingCollegues, setLoadingCollegues] = useState(false);
  const [formTransmettre, setFormTransmettre] = useState({
    nouveau_livreur_id: '',
    motif: 'Panne de moto / véhicule',
    motif_custom: '',
  });
  const [submittingTransmettre, setSubmittingTransmettre] = useState(false);

  // Formulaires
  const [formConso, setFormConso] = useState({
    km_depart: '',
    km_arrivee: '',
    bat_depart: '92',
    bat_arrivee: '80',
    recharge: false,
    montant_recharge: '',
    notes: '',
  });

  const [formDepense, setFormDepense] = useState({
    montant: '',
    motif: '',
    justificatif: null,
  });

  const [fraisAjustes, setFraisAjustes] = useState('');
  const [motifNonLivraison, setMotifNonLivraison] = useState('Client absent au rendez-vous');
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    setProfileForm({
      nom: user?.nom || '',
      email: user?.email || '',
      telephone: profil?.telephone || '',
      type_vehicule: profil?.type_vehicule || 'moto',
      numero_permis: profil?.numero_permis || '',
      zones_couverture: profil?.zones_couverture || '',
    });
  }, [user, profil]);

  // Pagination (à partir de 5 éléments)
  const [pageCommandes, setPageCommandes] = useState(1);
  const [pageStockMouvements, setPageStockMouvements] = useState(1);
  const [pageCourses, setPageCourses] = useState(1);
  const ITEMS_PER_PAGE = 5;

  const homeOrders = useMemo(() => {
    if (!homeOrdersDate) return commandes;
    // Une commande peut avoir été créée avant le jour où le Dispatch l'attribue.
    // Dans ce cas, la date d'affectation doit déterminer le jour affiché.
    return commandes.filter((commande) => getLocalDateKey(
      commande.date_souhaitee || commande.date_attribution || commande.created_at
    ) === homeOrdersDate);
  }, [commandes, homeOrdersDate]);

  useEffect(() => { setPageCommandes(1); }, [homeOrdersDate]);

  const totalCommandesPages = Math.max(1, Math.ceil(homeOrders.length / ITEMS_PER_PAGE));
  const visibleCommandes = useMemo(() => {
    const start = (pageCommandes - 1) * ITEMS_PER_PAGE;
    return homeOrders.slice(start, start + ITEMS_PER_PAGE);
  }, [homeOrders, pageCommandes]);

  const totalStockMouvementsPages = Math.max(1, Math.ceil(stockMouvements.length / ITEMS_PER_PAGE));
  const visibleStockMouvements = useMemo(() => {
    const start = (pageStockMouvements - 1) * ITEMS_PER_PAGE;
    return stockMouvements.slice(start, start + ITEMS_PER_PAGE);
  }, [stockMouvements, pageStockMouvements]);

  const coursesDuJour = useMemo(() => {
    if (!selectedCourseDate) return commandes;
    return commandes.filter((c) => {
      const dateCourse = getLocalDateKey(c.date_attribution || c.created_at);
      return dateCourse === selectedCourseDate;
    });
  }, [commandes, selectedCourseDate]);

  const kpisCoursesDuJour = useMemo(() => {
    const list = coursesDuJour;
    const total = list.length;
    const livrees = list.filter((c) => c.statut === 'livre').length;
    const enCours = list.filter((c) => c.statut === 'en_cours' || c.statut === 'attribuee').length;
    const echecs = list.filter((c) => c.statut === 'echec' || c.statut === 'retourne' || c.statut === 'annulee').length;
    const codTotal = list
      .filter((c) => c.statut === 'livre')
      .reduce((sum, c) => sum + Number(c.montant_recuperer || 0), 0);
    return { total, livrees, enCours, echecs, codTotal };
  }, [coursesDuJour]);

  const totalCoursesPages = Math.max(1, Math.ceil(coursesDuJour.length / ITEMS_PER_PAGE));
  const visibleCourses = useMemo(() => {
    const start = (pageCourses - 1) * ITEMS_PER_PAGE;
    return coursesDuJour.slice(start, start + ITEMS_PER_PAGE);
  }, [coursesDuJour, pageCourses]);

  // Chargement global
  const loadTransfertsStock = async () => {
    try {
      const res = await api.get('/livreur/stock-transferts');
      if (Array.isArray(res.data)) setTransfertsStock(res.data);
    } catch (_) {}
  };

  const loadStockEmbarque = async () => {
    try {
      const res = await api.get('/livreur/stock-embarque');
      if (Array.isArray(res.data)) setStockEmbarque(res.data);
    } catch (_) {}
  };

  const loadRetraitsCommissions = async () => {
    try {
      const res = await api.get('/livreur/commissions/retraits');
      if (Array.isArray(res.data)) setRetraitsCommissions(res.data);
    } catch (_) {}
  };

  const loadAll = async ({ silent = false } = {}) => {
    try {
      if (!silent) setLoading(true);
      const [dashRes, cmdRes, pickupRes, stockRes, relancesRes, attributionsRes] = await Promise.all([
        api.get('/livreur/dashboard').catch(() => ({ data: null })),
        api.get('/livreur/commandes').catch(() => ({ data: [] })),
        api.get('/livreur/ramassages').catch(() => ({ data: [] })),
        api.get('/livreur/stock-mouvements').catch(() => ({ data: [] })),
        api.get('/livreur/relances').catch(() => ({ data: { total_rappels: 0, rappels: [] } })),
        api.get('/livreur/attributions-en-attente').catch(() => ({ data: [] })),
      ]);

      if (dashRes.data) setDashboardData(dashRes.data);
      if (Array.isArray(cmdRes.data)) setCommandes(cmdRes.data);
      if (Array.isArray(pickupRes.data)) setRamassages(pickupRes.data);
      if (Array.isArray(stockRes.data)) setStockMouvements(stockRes.data);
      if (relancesRes.data) setRelancesData(relancesRes.data);
      if (Array.isArray(attributionsRes.data)) setAttributionsEnAttente(attributionsRes.data);

      loadStockEmbarque();
      loadTransfertsStock();
      loadRetraitsCommissions();
      loadCommissions();
      loadSalaire();

      // Charger les données de l'onglet actif si différent de l'accueil
      if (activeTab === 'depenses') loadDepenses();
      if (activeTab === 'salaire') loadSalaire();
      if (activeTab === 'commissions') loadCommissions();
      if (activeTab === 'releve') loadReleveCompte();
    } catch (err) {
      console.error('Erreur chargement données chauffeur:', err);
    } finally {
      if (!silent) setLoading(false);
    }
  };

  const handleConfirmerReception = async (cmd) => {
    try {
      const res = await api.put(`/livreur/commandes/${cmd.id}/confirmer-reception`);
      setCommandes((current) => current.map((item) => item.id === cmd.id
        ? { ...item, reception_confirmee_livreur: true, reception_date_livreur: new Date().toISOString() }
        : item));
      alert(res.data?.message || 'Réception du colis confirmée avec succès !');
      loadAll({ silent: true });
    } catch (err) {
      alert(err.response?.data?.message || 'Erreur lors de la confirmation de réception.');
    }
  };

  const handleRefuserReceptionCourse = async (cmd) => {
    const motif = await appPrompt(`Pourquoi refusez-vous la course #${cmd.numero_suivi || cmd.reference} ?`);
    if (motif === null || !motif.trim()) return;
    try {
      const { data } = await api.put(`/livreur/commandes/${cmd.id}/refuser-reception`, { motif: motif.trim() });
      setCommandes((current) => current.filter((item) => item.id !== cmd.id));
      window.alert(data?.message || 'Course refusée et renvoyée au Dispatch.');
      await loadAll({ silent: true });
    } catch (err) {
      if (err.response?.status === 404) {
        // La course peut avoir été retirée ou réattribuée par le Dispatch
        // pendant que cette page était ouverte : elle ne doit plus rester ici.
        setCommandes((current) => current.filter((item) => item.id !== cmd.id));
      }
      window.alert(err.response?.data?.message || 'Erreur lors du refus de la course.');
    }
  };

  const handleRepondreTransfertCourse = async (cmd, action) => {
    const actionLabel = action === 'accepter' ? 'accepter' : 'refuser';
    if (!await appConfirm(`Confirmez-vous vouloir ${actionLabel} le transfert de cette course ?`)) return;
    try {
      const res = await api.put(`/livreur/commandes/${cmd.id}/repondre-transfert`, { action });
      alert(res.data?.message || (action === 'accepter' ? 'Course acceptée avec succès !' : 'Demande de transfert refusée.'));
      loadAll({ silent: true });
    } catch (err) {
      alert(err.response?.data?.message || 'Erreur lors du traitement de la demande.');
    }
  };

  const handleRepondreTransfertStock = async (transfert, action) => {
    const actionLabel = action === 'accepter' ? 'accepter' : 'refuser';
    if (!await appConfirm(`Confirmez-vous vouloir ${actionLabel} ce transfert de ${transfert.quantite} unité(s) ?`)) return;
    try {
      const res = await api.put(`/livreur/stock-transferts/${transfert.id}/repondre`, { action });
      alert(res.data?.message || 'Traitement du transfert effectué avec succès.');
      loadTransfertsStock();
      loadStockEmbarque();
      loadAll({ silent: true });
    } catch (err) {
      alert(err.response?.data?.message || 'Erreur lors du traitement du transfert de stock.');
    }
  };

  const handleDemandeTransfertStock = async (e) => {
    e.preventDefault();
    if (!formTransfertStock.destinataire_livreur_id || !formTransfertStock.stock_id) {
      alert('Veuillez sélectionner un collègue et un article de votre stock.');
      return;
    }
    try {
      const res = await api.post('/livreur/stock-transferts', formTransfertStock);
      alert(res.data?.message || 'Demande de transfert de stock transmise au collègue.');
      setModalTransfertStock(false);
      loadTransfertsStock();
      loadAll({ silent: true });
    } catch (err) {
      alert(err.response?.data?.message || 'Erreur transfert de stock.');
    }
  };

  const handleDemandeRetraitCommission = async (e) => {
    e.preventDefault();
    const montant = parseFloat(formRetraitCommission.montant);
    if (!montant || montant <= 0) {
      setRetraitCommissionError('Saisissez un montant supérieur à zéro.');
      return;
    }
    setRetraitCommissionError('');
    setRetraitCommissionSubmitting(true);
    try {
      const res = await api.post('/livreur/commissions/retraits', formRetraitCommission);
      alert(res.data?.message || 'Demande de retrait enregistrée.');
      setRetraitCommissionError('');
      setModalRetraitCommission(false);
      setFormRetraitCommission({ montant: '', moyen_paiement: 'Orange Money', telephone_paiement: '', notes: '' });
      loadCommissions();
      loadRetraitsCommissions();
    } catch (err) {
      console.error('Échec demande retrait commissions:', err.response?.data || err.message);
      if (err.response?.status === 400) {
        setRetraitCommissionError(err.response.data?.message || 'Le montant demandé dépasse votre solde disponible.');
      } else if (err.response?.status >= 500) {
        setRetraitCommissionError('La demande n’a pas pu être enregistrée pour le moment. Aucun montant n’a été retiré. Réessayez plus tard ou contactez le Dispatch.');
      } else {
        setRetraitCommissionError('Connexion impossible. Vérifiez votre réseau puis réessayez.');
      }
    } finally {
      setRetraitCommissionSubmitting(false);
    }
  };

  const handleConfirmAttribution = async (attrId) => {
    try {
      const res = await api.put(`/livreur/attributions/${attrId}/confirmer`);
      alert(res.data?.message || 'Entrée en stock confirmée !');
      loadAll({ silent: true });
    } catch (err) {
      alert(err.response?.data?.message || 'Erreur lors de la confirmation de la dotation.');
    }
  };

  const handleRefuseAttribution = async (attrId) => {
    const motif = await appPrompt("Motif du refus de la dotation (ex: non reçu, quantité erronée) :", "Non reçu");
    if (motif === null) return;
    try {
      const res = await api.put(`/livreur/attributions/${attrId}/refuser`, { motif });
      alert(res.data?.message || 'Dotation refusée et retournée au magasinier.');
      loadAll({ silent: true });
    } catch (err) {
      alert(err.response?.data?.message || 'Erreur lors du refus de la dotation.');
    }
  };

  const loadDepenses = async () => {
    try {
      const res = await api.get('/livreur/depenses');
      if (Array.isArray(res.data)) setDepenses(res.data);
    } catch (e) {
      console.error(e);
    }
  };

  const loadSalaire = async () => {
    try {
      const res = await api.get('/livreur/salaire');
      if (res.data) {
        setSalaireData(res.data);
        setSalaireLoadError(false);
      }
    } catch (e) {
      setSalaireLoadError(true);
      console.error(e);
    }
  };

  const loadCommissions = async () => {
    try {
      const res = await api.get('/livreur/commissions');
      if (res.data) setCommissionsData(res.data);
    } catch (e) {
      console.error(e);
    }
  };

  const loadVersementsCaisse = async () => {
    try {
      const res = await api.get('/livreur/versements');
      if (Array.isArray(res.data)) setVersementsCaisse(res.data);
    } catch (e) { console.error(e); }
  };

  const loadReleveCompte = async () => {
    try {
      const [res, commissionsRes] = await Promise.all([api.get('/livreur/releve-compte'), api.get('/livreur/commissions')]);
      if (res.data) setReleveCompte({
        operations: [], versements_caisse: [], versements_salaire: [], commissions: [], ...res.data,
        commission_solde_reference: commissionsRes.data?.total_commissions ?? res.data.commission_solde_reference ?? null,
        total_solde_reference: res.data.total_solde_reference ?? null,
        compensations_commissions: res.data.compensations_commissions || commissionsRes.data?.compensations_commissions || [],
      });
    } catch (error) {
      console.error('Erreur chargement relevé financier livreur:', error.response?.data || error.message);
    }
  };

  const handleDemandeVersementCaisse = async (event) => {
    event.preventDefault();
    setVersementSubmitting(true);
    try {
      await api.post('/livreur/versements', {
        montant_recouvrement: Number(versementForm.montant_recouvrement || 0),
        montant_frais: 0,
      });
      setVersementForm({ montant_recouvrement: '', montant_frais: '' });
      await Promise.all([loadVersementsCaisse(), loadAll({ silent: true })]);
      alert('Demande transmise. Les caisses seront débitées après validation.');
    } catch (error) {
      alert(error.response?.data?.message || 'Impossible de demander ce versement.');
    } finally { setVersementSubmitting(false); }
  };

  useEffect(() => {
    loadAll();
  }, []);

  useEffect(() => {
    const interval = window.setInterval(() => setCurrentDriverDayKey(getLocalDateKey(new Date())), 60_000);
    return () => window.clearInterval(interval);
  }, []);

  useEffect(() => {
    if (activeTab === 'depenses') loadDepenses();
    if (activeTab === 'salaire') loadSalaire();
    if (activeTab === 'commissions') loadCommissions();
    if (activeTab === 'releve') loadReleveCompte();
    if (activeTab === 'versements') loadVersementsCaisse();
    if (activeTab === 'stock') loadAll();
    if (activeTab === 'relance') loadAll();
  }, [activeTab]);

  useEffect(() => {
    if (activeTab !== 'releve') return;
    if (releveSummaryScrollRef.current) releveSummaryScrollRef.current.scrollLeft = 0;
  }, [activeTab, relevePeriod, releveStartDate, releveEndDate]);

  // Synchronisation temps réel Socket.IO (actualisation automatique et instantanée sans F5)
  useEffect(() => {
    if (!socket) return;
    const handleRefresh = () => {
      loadAll({ silent: true });
    };
    const events = [
      'nouvelle_livraison_disponible',
      'livraison_attribuee',
      'mission_attribuee',
      'nouvelle_course',
      'course_transmise',
      'livraisons_mises_a_jour',
      'livraison_mise_a_jour',
      'statut_livraison_change',
      'stock_attribue',
      'stock_mis_a_jour',
      'nouvelle_attribution_stock',
      'commande_modifiee',
      'colis_pret',
      'ramassage_attribue',
      'transfert_ramassage_recu',
      'statut_ramassage_change',
      'finances_livreur_mises_a_jour',
      'versements_livreur_mis_a_jour',
      'depense_refusee',
      'salaire_mis_a_jour',
      'demande_transfert_course',
      'transfert_course_accepte',
      'transfert_course_refuse',
      'transfert_stock_recu',
      'transfert_stock_accepte',
      'transfert_stock_refuse',
      'transferts_stock_mis_a_jour',
      'commissions_mises_a_jour',
      'commission_attribuee',
      'retrait_commission_valide',
      'retrait_commission_refuse',
      'retraits_commissions_mis_a_jour',
      'nouvelle_notification',
    ];
    events.forEach((ev) => socket.on(ev, handleRefresh));
    return () => {
      events.forEach((ev) => socket.off(ev, handleRefresh));
    };
  }, [socket]);

  const handleConfirmPickupReceipt = async (pickup) => {
    try {
      const response = await api.put('/livreur/ramassages/' + pickup.id + '/confirmer-reception');
      window.alert(response.data?.message || 'Réception du ramassage confirmée.');
      await loadAll({ silent: true });
    } catch (err) {
      setErrorMsg(err.response?.data?.message || 'Erreur lors de la confirmation de réception du ramassage.');
    }
  };

  const handleRefuserReceptionRamassage = async (pickup) => {
    const motif = await appPrompt(`Pourquoi refusez-vous le ramassage de ${pickup.nom_produit} ?`);
    if (motif === null || !motif.trim()) return;
    try {
      const { data } = await api.put(`/livreur/ramassages/${pickup.id}/refuser-reception`, { motif: motif.trim() });
      window.alert(data?.message || 'Ramassage refusé et renvoyé au Dispatch.');
      await loadAll({ silent: true });
    } catch (err) {
      window.alert(err.response?.data?.message || 'Erreur lors du refus du ramassage.');
    }
  };

  const handleRepondreTransfertRamassage = async (pickup, action) => {
    try {
      const response = await api.put('/livreur/ramassages/' + pickup.id + '/repondre-transfert', { action });
      window.alert(response.data?.message || (action === 'accepter' ? 'Ramassage accepté.' : 'Transfert refusé.'));
      await loadAll({ silent: true });
    } catch (err) {
      setErrorMsg(err.response?.data?.message || 'Erreur lors de la réponse au transfert.');
    }
  };

  const handleConfirmPickup = async (pickup) => {
    const tarif = Number(pickup.frais_ramassage || 0);
    const confirmationPaiement = await appConfirm(`Confirmez-vous que le ramassage de « ${pickup.nom_produit} » a été effectué et que le montant de ${tarif.toLocaleString('fr-FR')} FCFA a bien été encaissé ? Cette confirmation transmettra la demande au magasinier.`);
    if (!confirmationPaiement) return;
    try {
      const { data } = await api.put('/livreur/ramassages/' + pickup.id + '/confirmer', { confirmation_paiement: true });
      window.alert(data?.message || 'Ramassage et paiement confirmés. Le magasinier va contrôler la réception.');
      await loadAll({ silent: true });
    } catch (err) {
      setErrorMsg(err.response?.data?.message || 'Erreur lors de la confirmation du ramassage.');
    }
  };

  const handleDownloadInvoice = async (order) => {
    setInvoiceLoadingId(order.id);
    try {
      const response = await api.get('/livreur/commandes/' + order.id + '/facture', { responseType: 'blob' });
      const url = URL.createObjectURL(response.data);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'facture-' + (order.numero_suivi || order.reference || order.id) + '.pdf';
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setErrorMsg(err.response?.data?.message || 'Impossible de télécharger la facture.');
    } finally {
      setInvoiceLoadingId(null);
    }
  };

  // Actions métier
  const handleValiderLivraison = async (e) => {
    e.preventDefault();
    if (!modalConfirmer || confirmingDelivery) return;
    setConfirmingDelivery(true);
    setErrorMsg('');
    try {
      await api.put(`/livreur/commandes/${modalConfirmer.id}/confirmer`, {});
      setModalConfirmer(null);
      setFraisAjustes('');
      loadAll();
    } catch (err) {
      setErrorMsg(err.response?.data?.message || 'Erreur lors de la validation.');
    } finally {
      setConfirmingDelivery(false);
    }
  };

  const handleDeclarerNonLivree = async (e) => {
    e.preventDefault();
    if (!modalNonLivree) return;
    if (!motifNonLivraison?.trim()) {
      setErrorMsg('Veuillez renseigner un motif obligatoire.');
      return;
    }
    setErrorMsg('');
    try {
      await api.put(`/livreur/commandes/${modalNonLivree.id}/echec`, {
        motif: motifNonLivraison.trim(),
      });
      setModalNonLivree(null);
      setMotifNonLivraison('Client absent au rendez-vous');
      loadAll();
    } catch (err) {
      setErrorMsg(err.response?.data?.message || 'Erreur lors de la déclaration.');
    }
  };

  const handleModifierFrais = async (e) => {
    e.preventDefault();
    if (!modalModifierFrais) return;
    const mnt = parseFloat(fraisAjustes);
    if (isNaN(mnt) || mnt < 0) {
      setErrorMsg('Veuillez saisir un montant positif.');
      return;
    }
    setErrorMsg('');
    try {
      await api.put(`/livreur/commandes/${modalModifierFrais.id}/frais`, {
        frais_livraison: mnt,
      });
      setModalModifierFrais(null);
      setFraisAjustes('');
      loadAll();
    } catch (err) {
      setErrorMsg(err.response?.data?.message || 'Erreur lors de la modification des frais.');
    }
  };

  const fetchCollegues = async () => {
    setLoadingCollegues(true);
    setColleguesError('');
    try {
      const res = await api.get('/livreur/collegues-disponibles');
      if (Array.isArray(res.data)) {
        setCollegues(res.data);
        if (res.data.length > 0) {
          const firstDispo = res.data.find((c) => c.disponible);
          setFormTransmettre((prev) => ({
            ...prev,
            nouveau_livreur_id: firstDispo ? String(firstDispo.id) : String(res.data[0].id),
          }));
        } else {
          setFormTransmettre((prev) => ({
            ...prev,
            nouveau_livreur_id: '',
          }));
        }
      }
    } catch (err) {
      console.error('Erreur chargement collègues:', err);
      setColleguesError(err.code === 'ECONNABORTED'
        ? 'Le chargement des livreurs prend trop de temps. Réessayez.'
        : (err.response?.data?.message || 'Impossible de charger les autres livreurs. Réessayez.'));
    } finally {
      setLoadingCollegues(false);
    }
  };

  const handleOpenTransmettre = (cmd) => {
    setModalTransmettre(cmd);
    setErrorMsg('');
    setColleguesError('');
    setFormTransmettre({
      nouveau_livreur_id: '',
      motif: 'Panne de moto / véhicule',
      motif_custom: '',
    });
    fetchCollegues();
  };

  const handleOpenTransmettreRamassage = (pickup) => {
    setModalTransmettre({ ...pickup, _type: 'ramassage' });
    setErrorMsg('');
    setColleguesError('');
    setFormTransmettre({ nouveau_livreur_id: '', motif: 'Panne de moto / véhicule', motif_custom: '' });
    fetchCollegues();
  };

  const handleConfirmTransmettre = async (e) => {
    e.preventDefault();
    if (!modalTransmettre) return;
    if (!formTransmettre.nouveau_livreur_id) {
      setErrorMsg('Veuillez sélectionner un livreur destinataire ou le Dispatch.');
      return;
    }

    const motifFinal = formTransmettre.motif === 'Autre motif'
      ? (formTransmettre.motif_custom.trim() || 'Empêchement imprévu')
      : formTransmettre.motif;

    setSubmittingTransmettre(true);
    setErrorMsg('');
    try {
      const transferUrl = modalTransmettre._type === 'ramassage'
        ? `/livreur/ramassages/${modalTransmettre.id}/transmettre`
        : `/livreur/commandes/${modalTransmettre.id}/transmettre`;
      const res = await api.put(transferUrl, {
        nouveau_livreur_id: formTransmettre.nouveau_livreur_id,
        motif: motifFinal,
      });

      alert(res.data?.message || 'Commande transmise avec succès !');
      setModalTransmettre(null);
      await loadAll({ silent: true });
    } catch (err) {
      setErrorMsg(err.response?.data?.message || 'Erreur lors de la transmission de la commande.');
    } finally {
      setSubmittingTransmettre(false);
    }
  };

  const handleSaveConsommation = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    try {
      await api.post('/livreur/consommations', {
        kilometrage_depart: formConso.km_depart,
        kilometrage_arrivee: formConso.km_arrivee,
        batterie_depart: formConso.bat_depart,
        batterie_arrivee: formConso.bat_arrivee,
        recharge_effectuee: formConso.recharge,
        recharge_montant: formConso.montant_recharge,
        notes: formConso.notes,
      });
      setModalConsommation(false);
      setConsommationRefresh((value) => value + 1);
      setFormConso({
        km_depart: '',
        km_arrivee: '',
        bat_depart: '92',
        bat_arrivee: '80',
        recharge: false,
        montant_recharge: '',
        notes: '',
      });
      loadAll();
      alert('Consignation enregistrée avec succès.');
    } catch (err) {
      setErrorMsg(err.response?.data?.message || 'Erreur lors de l’enregistrement de la consommation.');
    }
  };

  const handleSaveDepense = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    if (!formDepense.montant || !formDepense.motif?.trim() || !formDepense.justificatif) {
      setErrorMsg('Veuillez renseigner le montant, le motif et joindre une photo justificative.');
      return;
    }
    const payload = new FormData();
    payload.append('montant', formDepense.montant);
    payload.append('motif', formDepense.motif.trim());
    payload.append('justificatif', formDepense.justificatif);

    try {
      await api.post('/livreur/depenses', payload);
      setModalDepense(false);
      setFormDepense({ montant: '', motif: '', justificatif: null });
      loadAll();
      alert('Dépense enregistrée et comptabilisée immédiatement.');
    } catch (err) {
      setErrorMsg(err.response?.data?.message || 'Erreur lors de l’enregistrement de la dépense.');
    }
  };

  // Valeurs KPIs calculées serveur
  const kpis = dashboardData?.kpis || {
    recouvrement_encaisse: 0,
    frais_livraison_percus: 0,
    total_depenses: 0,
    montant_a_verser: 0,
  };

  const releveRows = useMemo(() => {
    const events = [];
    const addEvent = (event) => events.push({ ...event, montant: Number(event.montant || 0), delta: Number(event.delta || 0), movementDelta: Number(event.movementDelta ?? event.delta ?? 0) });
    const salaireParRetrait = new Map((releveCompte.versements_salaire || []).map((v) => [String(v.reference_paiement || ''), v]));
    const retraitParId = new Map((releveCompte.operations || []).filter((o) => o.type === 'retrait_commission_livreur').map((o) => [String(o.id), o]));
    const manualCommissionKeys = new Set((releveCompte.operations || []).filter((o) => o.type === 'commission_livreur').map((o) => `${o.livraison_id || 0}|${o.sens === 'debit' ? -Number(o.montant) : Number(o.montant)}|${o.motif || ''}`));
    (releveCompte.operations || []).forEach((operation) => {
      const amount = Number(operation.montant || 0);
      const reference = operation.livraison?.numero_suivi || operation.livraison?.reference || `OP-${operation.id}`;
      if (operation.type === 'cod_collecte') {
        addEvent({ id: `cod-${operation.id}`, date: operation.created_at, label: 'Recouvrement client (COD)', reference, detail: [operation.motif, operation.livraison?.produit_nom].filter(Boolean).join(' · '), category: 'cod', account: 'Caisse de recouvrement', balanceType: 'recouvrement', delta: operation.statut === 'valide' && operation.sens === 'credit' ? amount : 0, status: operation.statut });
      } else if (operation.type === 'frais_livraison') {
        addEvent({ id: `fee-${operation.id}`, date: operation.created_at, label: 'Frais de livraison perçus', reference, detail: [operation.motif, operation.livraison?.produit_nom].filter(Boolean).join(' · '), category: 'fees', account: 'Caisse des frais', balanceType: 'fees', delta: operation.statut === 'valide' ? amount : 0, status: operation.statut });
      } else if (operation.type === 'depense_livreur') {
        addEvent({ id: `expense-${operation.id}`, date: operation.created_at, label: 'Dépense déclarée', reference, detail: operation.motif, category: 'expense', account: 'Dépenses', movementDelta: operation.statut === 'valide' ? -amount : 0, status: operation.statut });
      } else if (operation.type === 'ajustement_livreur') {
        const isCredit = operation.sens === 'credit';
        const signedAmount = operation.statut === 'valide' ? (isCredit ? amount : -amount) : 0;
        addEvent({ id: `adjustment-${operation.id}`, date: operation.created_at, label: `Ajustement de gains (${isCredit ? 'Crédit +' : 'Débit −'})`, reference, detail: operation.motif, category: 'gainAdjustment', account: 'Compte gains', balanceType: 'gains', delta: signedAmount, status: operation.statut });
      } else if (operation.type === 'retrait_commission_livreur') {
        const linkedSalary = salaireParRetrait.get(`retrait-global:${operation.id}`);
        const salaryPart = operation.statut === 'valide' && linkedSalary?.statut === 'paye' ? Number(linkedSalary.montant || 0) : 0;
        const gainPart = Math.max(0, amount - salaryPart);
        const date = operation.statut === 'valide' ? operation.date_validation || operation.updated_at || operation.created_at : operation.created_at;
        if (gainPart > 0 || salaryPart > 0 || operation.statut !== 'valide') addEvent({ id: `gain-${operation.id}`, date, label: operation.statut === 'valide' ? 'Retrait de gains' : 'Demande de retrait de gains', reference: `RET-${operation.id}`, detail: [operation.motif, salaryPart > 0 ? `Salaire inclus : ${salaryPart.toLocaleString('fr-FR')} FCFA` : null].filter(Boolean).join(' · '), category: operation.statut === 'valide' ? 'gainWithdrawal' : 'pending', account: salaryPart > 0 ? 'Gains et salaire' : 'Compte gains', balanceType: gainPart > 0 ? 'gains' : 'salary', extraBalanceChanges: gainPart > 0 && salaryPart > 0 ? [{ type: 'salary', delta: -salaryPart }] : [], entryAmount: operation.statut === 'valide' ? salaryPart : 0, exitAmount: operation.statut === 'valide' ? gainPart : 0, montant: amount, delta: operation.statut === 'valide' ? (gainPart > 0 ? -gainPart : -salaryPart) : 0, status: operation.statut });
      }
    });

    (releveCompte.commissions || []).forEach((commission) => {
      const signedAmount = Number(commission.montant || 0);
      const isAdjustment = !commission.livraison_id || manualCommissionKeys.has(`${commission.livraison_id || 0}|${signedAmount}|${commission.notes || ''}`);
      addEvent({ id: `commission-${commission.id}`, date: commission.date, label: isAdjustment ? `Ajustement de gains (${signedAmount >= 0 ? 'Crédit +' : 'Débit −'})` : 'Commission de course', reference: commission.livraison?.numero_suivi || commission.livraison?.reference || `GAIN-${commission.id}`, detail: [commission.notes, commission.livraison?.produit_nom].filter(Boolean).join(' · '), category: isAdjustment ? 'gainAdjustment' : 'gainCommission', account: 'Compte gains', balanceType: 'gains', montant: Math.abs(signedAmount), delta: signedAmount, status: commission.statut });
    });

    (releveCompte.versements_caisse || []).forEach((versement) => {
      const cod = Number(versement.montant_recouvrement || 0);
      const fees = Number(versement.montant_frais || 0);
      const date = versement.statut === 'valide' ? versement.date_validation || versement.date_demande : versement.date_demande;
      addEvent({ id: `remise-${versement.id}`, date, label: versement.statut === 'valide' ? 'Remise des caisses au Dispatch' : 'Demande de remise des caisses', reference: `REM-${versement.id}`, detail: `Recouvrement : ${cod.toLocaleString('fr-FR')} FCFA · Frais : ${fees.toLocaleString('fr-FR')} FCFA${versement.motif_refus ? ` · Refus : ${versement.motif_refus}` : ''}`, category: 'remittance', account: 'Caisse recouvrement + frais', balanceType: 'recouvrement', extraBalanceChanges: [{ type: 'fees', delta: versement.statut === 'valide' ? -fees : 0 }], montant: cod + fees, movementDelta: versement.statut === 'valide' ? -(cod + fees) : 0, delta: versement.statut === 'valide' ? -cod : 0, status: versement.statut });
    });

    (releveCompte.versements_salaire || []).forEach((versement) => {
      const globalMatch = String(versement.reference_paiement || '').match(/^retrait-global:(\d+)$/);
      if (globalMatch) return;
      const date = versement.date_versement;
      addEvent({ id: `salary-${versement.id}`, date, label: 'Salaire versé', reference: versement.reference_paiement || `SAL-${versement.id}`, detail: [versement.periode, versement.mode_paiement].filter(Boolean).join(' · '), category: 'salary', account: 'Compte salaires versés', balanceType: 'salary', montant: Number(versement.montant || 0), delta: versement.statut === 'paye' ? Number(versement.montant || 0) : 0, status: versement.statut === 'paye' ? 'valide' : versement.statut });
    });

    const compensationsParMouvement = new Map();
    (releveCompte.compensations_commissions || []).forEach((compensation) => {
      const triggerId = compensation.afterEventId;
      if (!triggerId) return;
      if (!compensationsParMouvement.has(triggerId)) compensationsParMouvement.set(triggerId, []);
      compensationsParMouvement.get(triggerId).push(compensation);
    });
    const orderedEvents = events
      .sort((a, b) => {
        const dateOrder = new Date(a.date) - new Date(b.date);
        if (dateOrder) return dateOrder;
        const cashOrder = (id) => String(id).startsWith('commission-') ? 0 : String(id).startsWith('salary-') ? 1 : String(id).startsWith('gain-') ? 2 : 3;
        return cashOrder(a.id) - cashOrder(b.id) || String(a.id).localeCompare(String(b.id));
      })
      .flatMap((event) => [event, ...(compensationsParMouvement.get(event.id) || []).map((compensation, index) => addEvent({
        id: `salary-compensation-${event.id}-${index}`,
        date: compensation.date,
        label: 'Compensation du déficit de commissions par le salaire',
        detail: 'Cette part du salaire a couvert un solde de commissions négatif.',
        category: 'gainAdjustment',
        account: 'Comptes gains et salaire',
        balanceType: 'gains',
        delta: Number(compensation.montant || 0),
        extraBalanceChanges: [{ type: 'salary', delta: -Number(compensation.montant || 0) }],
        status: 'valide',
      }))]);
    const mouvementsSoldeTotal = orderedEvents.reduce((sum, event) => sum + (event.balanceType ? Number(event.delta || 0) : 0) + (event.extraBalanceChanges || []).reduce((subSum, change) => subSum + Number(change.delta || 0), 0), 0);
    const soldeOuvertureGains = releveCompte.total_solde_reference == null
      ? (releveCompte.commission_solde_reference == null ? 0 : Number(releveCompte.commission_solde_reference) - mouvementsSoldeTotal)
      : Number(releveCompte.total_solde_reference) - mouvementsSoldeTotal;
    const balances = { recouvrement: 0, fees: 0, gains: Number(releveCompte.commission_solde_reference || 0) - (orderedEvents.reduce((sum, event) => sum + (event.balanceType === 'gains' ? Number(event.delta || 0) : 0) + (event.extraBalanceChanges || []).filter((change) => change.type === 'gains').reduce((subSum, change) => subSum + Number(change.delta || 0), 0), 0)), salary: 0, totalCash: soldeOuvertureGains };
    return orderedEvents.map((event) => {
      const before = {};
      const after = {};
      const changes = event.balanceType ? [{ type: event.balanceType, delta: event.delta }, ...(event.extraBalanceChanges || [])] : [];
      if (changes.length) before.totalCash = balances.totalCash;
      changes.forEach(({ type, delta }) => {
        if (before[type] === undefined) before[type] = balances[type];
        balances[type] += Number(delta || 0);
        after[type] = balances[type];
      });
      if (changes.length) {
        balances.totalCash += changes.reduce((sum, change) => sum + Number(change.delta || 0), 0);
        after.totalCash = balances.totalCash;
      }
      return { ...event, balanceBefore: before, balanceAfter: after, soldeAvant: event.balanceType ? before[event.balanceType] : null, soldeApres: event.balanceType ? after[event.balanceType] : null, soldeRecouvrementAvant: before.recouvrement ?? balances.recouvrement, soldeRecouvrementApres: after.recouvrement ?? balances.recouvrement };
    });
  }, [releveCompte]);
  const soldeCaisseActuel = releveRows.length ? releveRows[releveRows.length - 1].soldeRecouvrementApres : 0;

  const matchesRelevePeriod = (value) => {
    const date = safeDate(value);
    if (!date) return false;
    const now = new Date();
    let start = relevePeriod === 'month' ? new Date(now.getFullYear(), now.getMonth(), 1) : relevePeriod === '7' ? new Date(now.getTime() - 7 * 86400000) : relevePeriod === '30' ? new Date(now.getTime() - 30 * 86400000) : null;
    if (releveStartDate) start = new Date(`${releveStartDate}T00:00:00`);
    const end = releveEndDate ? new Date(`${releveEndDate}T23:59:59.999`) : null;
    return (!start || date >= start) && (!end || date <= end);
  };

  const periodReleveRows = useMemo(() => releveRows.filter((event) => matchesRelevePeriod(event.date)), [releveRows, relevePeriod, releveStartDate, releveEndDate, matchesRelevePeriod]);
  const filteredReleveRows = useMemo(() => {
    const query = releveSearch.trim().toLocaleLowerCase('fr-FR');
    return periodReleveRows.filter((event) => !query || [event.label, event.reference, event.detail, event.account, event.status, event.montant].filter(Boolean).join(' ').toLocaleLowerCase('fr-FR').includes(query));
  }, [periodReleveRows, releveSearch]);
  const releveDailyRows = useMemo(() => {
    const days = new Map();
    const periodBalancesByDay = new Map();
    [...periodReleveRows].sort((a, b) => new Date(a.date) - new Date(b.date)).forEach((event) => {
      const date = safeDate(event.date);
      if (!date) return;
      const key = getLocalDateKey(date);
      if (!periodBalancesByDay.has(key)) periodBalancesByDay.set(key, { opening: event.soldeRecouvrementAvant, closing: event.soldeRecouvrementApres });
      periodBalancesByDay.get(key).closing = event.soldeRecouvrementApres;
    });
    [...filteredReleveRows].sort((a, b) => new Date(a.date) - new Date(b.date)).forEach((event) => {
      const date = safeDate(event.date);
      if (!date) return;
      const key = getLocalDateKey(date);
      if (!days.has(key)) days.set(key, { key, date, cod: 0, fees: 0, expenses: 0, remises: 0, commissions: [], ajustementsCredit: [], ajustementsDebit: [], retraits: [], salaires: [], events: [], soldeOuverture: periodBalancesByDay.get(key)?.opening ?? event.soldeRecouvrementAvant, soldeCloture: periodBalancesByDay.get(key)?.closing ?? event.soldeRecouvrementApres, count: 0 });
      const day = days.get(key);
      day.count += 1;
      day.events.push(event);
      day.soldeCloture = event.soldeRecouvrementApres;
      if (event.category === 'cod') day.cod += event.movementDelta;
      if (event.category === 'fees') day.fees += event.movementDelta;
      if (event.category === 'expense') day.expenses += Math.abs(event.movementDelta);
      if (event.category === 'remittance') day.remises += Math.abs(event.movementDelta);
      if (event.category === 'gainCommission') day.commissions.push({ id: event.id, movementDelta: event.movementDelta, soldeAvant: event.balanceBefore.gains, soldeApres: event.balanceAfter.gains });
      if (event.category === 'gainAdjustment') {
        const movement = { id: event.id, movementDelta: event.movementDelta, soldeAvant: event.balanceBefore.gains, soldeApres: event.balanceAfter.gains };
        if (event.movementDelta > 0) day.ajustementsCredit.push(movement);
        if (event.movementDelta < 0) day.ajustementsDebit.push(movement);
      }
      if (event.category === 'gainWithdrawal' && event.exitAmount > 0) day.retraits.push({ id: event.id, movementDelta: -event.exitAmount, soldeAvant: event.balanceBefore.gains, soldeApres: event.balanceAfter.gains });
      if (event.category === 'salary' && event.delta > 0) day.salaires.push({ id: event.id, movementDelta: event.delta, soldeAvant: event.balanceBefore.salary, soldeApres: event.balanceAfter.salary });
      if (event.category === 'gainWithdrawal' && event.entryAmount > 0 && event.balanceType === 'salary') day.salaires.push({ id: `${event.id}-salary`, movementDelta: -event.entryAmount, soldeAvant: event.balanceBefore.salary, soldeApres: event.balanceAfter.salary });
      const salaryChange = (event.extraBalanceChanges || []).find((change) => change.type === 'salary' && change.delta !== 0);
      if (salaryChange) day.salaires.push({ id: `${event.id}-salary`, movementDelta: salaryChange.delta, soldeAvant: event.balanceBefore.salary, soldeApres: event.balanceAfter.salary });
    });
    return [...days.values()].sort((a, b) => b.date - a.date);
  }, [periodReleveRows, filteredReleveRows]);
  const releveTotals = useMemo(() => {
    const totals = releveDailyRows.reduce((sum, day) => ({
      cod: sum.cod + day.cod,
      fees: sum.fees + day.fees,
      expenses: sum.expenses + day.expenses,
      remises: sum.remises + day.remises,
      commissions: sum.commissions + day.commissions.reduce((value, move) => value + move.movementDelta, 0),
      ajustementsCredit: sum.ajustementsCredit + day.ajustementsCredit.reduce((value, move) => value + move.movementDelta, 0),
      ajustementsDebit: sum.ajustementsDebit + Math.abs(day.ajustementsDebit.reduce((value, move) => value + move.movementDelta, 0)),
      retraits: sum.retraits + Math.abs(day.retraits.reduce((value, move) => value + move.movementDelta, 0)),
      salaires: sum.salaires + day.salaires.reduce((value, move) => value + move.movementDelta, 0),
    }), { cod: 0, fees: 0, expenses: 0, remises: 0, commissions: 0, ajustementsCredit: 0, ajustementsDebit: 0, retraits: 0, salaires: 0 });
    return { ...totals, soldeOuverture: releveDailyRows[releveDailyRows.length - 1]?.soldeOuverture || 0, soldeCloture: releveDailyRows[0]?.soldeCloture || 0 };
  }, [releveDailyRows]);
  const renderReleveDailyAmount = (event, amount, balanceType) => {
    if (!amount) return '—';
    const before = balanceType ? event.balanceBefore?.[balanceType] : null;
    const after = balanceType ? event.balanceAfter?.[balanceType] : null;
    return <span style={{ whiteSpace: 'nowrap' }}><b style={{ color: amount < 0 ? '#b91c1c' : '#047857' }}>{amount < 0 ? '−' : '+'}{Math.abs(amount).toLocaleString('fr-FR')}</b>{before != null && after != null && <small style={{ display: 'block', color: '#64748b', fontWeight: 400 }}>{Number(before).toLocaleString('fr-FR')} → {Number(after).toLocaleString('fr-FR')} FCFA</small>}</span>;
  };
  const releveDateInput = (date) => date ? getLocalDateKey(date) : '';
  const releveToday = new Date();
  const releveDefaultStart = relevePeriod === 'month' ? new Date(releveToday.getFullYear(), releveToday.getMonth(), 1)
    : relevePeriod === '7' ? new Date(releveToday.getTime() - 7 * 86400000)
      : relevePeriod === '30' ? new Date(releveToday.getTime() - 30 * 86400000)
        : relevePeriod === 'all' ? safeDate(releveRows[0]?.date) : null;
  const releveDefaultEnd = relevePeriod === 'all' ? safeDate(releveRows[releveRows.length - 1]?.date) : releveToday;
  const displayedReleveStart = releveStartDate || releveDateInput(releveDefaultStart);
  const displayedReleveEnd = releveEndDate || releveDateInput(releveDefaultEnd);

  const saveProfileSettings = async (event) => {
    event.preventDefault();
    setProfileFeedback(null);
    if (passwordForm.nouveau_mot_de_passe !== passwordForm.confirmer_mot_de_passe) {
      setProfileFeedback({ type: 'error', message: 'La confirmation du nouveau mot de passe ne correspond pas.' });
      return;
    }
    setProfileSaving(true);
    try {
      const { data } = await api.put('/livreur/mon-profil', {
        ...profileForm,
        telephone: profileForm.telephone.replace(/\D/g, ''),
        mot_de_passe_actuel: passwordForm.mot_de_passe_actuel,
        nouveau_mot_de_passe: passwordForm.nouveau_mot_de_passe,
      });
      setUser(data.user);
      setProfil(data.profil);
      setPasswordForm({ mot_de_passe_actuel: '', nouveau_mot_de_passe: '', confirmer_mot_de_passe: '' });
      setProfileFeedback({ type: 'success', message: data.message || 'Vos paramètres ont été enregistrés.' });
    } catch (err) {
      setProfileFeedback({
        type: 'error',
        message: err.response?.data?.message || 'Impossible d’enregistrer vos paramètres.',
      });
    } finally {
      setProfileSaving(false);
    }
  };

  const chauffeur = dashboardData?.chauffeur || {
    nom: user?.nom || 'Chauffeur',
    moto_matricule: 'Moto #04',
    batterie_pct: 92,
    zone_affectee: 'Zone Douala Nord',
    nb_livraisons: 0,
  };
  const commissionsNet = Number(commissionsData?.total_commissions ?? chauffeur.solde_commissions ?? dashboardData?.chauffeur?.solde_commissions ?? 0);
  const salaireDisponible = Number(salaireData.salaire_disponible || 0);
  const totalAPayerCeMois = salaireDisponible + commissionsNet;
  const commissionsJour = (commissionsData?.commissions || []).reduce((total, commission) => {
    const rawDate = String(commission.date || '');
    const commissionDate = /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : getLocalDateKey(rawDate);
    const montant = Number(commission.montant || 0);
    return commissionDate === currentDriverDayKey && commission.livraison_id && montant > 0 ? total + montant : total;
  }, 0);
  const debitsGainsJour = (commissionsData?.historique_solde || []).reduce((total, mouvement) => {
    const rawDate = String(mouvement.date || '');
    const mouvementDate = /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : getLocalDateKey(rawDate);
    const montant = mouvement.type === 'Retrait validé' ? -Math.abs(Number(mouvement.montant_total ?? mouvement.montant ?? 0)) : Number(mouvement.montant || 0);
    return mouvementDate === currentDriverDayKey && montant < 0 && ['Déduction', 'Retrait validé'].includes(mouvement.type) ? total + montant : total;
  }, 0);
  const creditsGainsJour = (commissionsData?.historique_solde || []).reduce((total, mouvement) => {
    const rawDate = String(mouvement.date || '');
    const mouvementDate = /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : getLocalDateKey(rawDate);
    const montant = Number(mouvement.montant || 0);
    return mouvementDate === currentDriverDayKey && mouvement.type === 'Prime' && montant > 0 ? total + montant : total;
  }, 0);

  const coursesActives = commandes.filter(
    (c) => c.statut === 'en_cours' || c.statut === 'attribuee'
  );

  const initiales = user?.nom
    ? user.nom.split(' ').map((n) => n[0]).join('').substring(0, 2).toUpperCase()
    : 'CH';

  return (
    <div className="driver-page">
      {timerWarnings.length > 0 && <div role="alertdialog" aria-modal="true" aria-labelledby="driver-timer-warning-title" style={{ position: 'fixed', inset: 0, zIndex: 10000, background: 'rgba(15, 23, 42, .62)', display: 'grid', placeItems: 'center', padding: 18 }}>
        <section style={{ width: 'min(100%, 470px)', background: '#fff', borderRadius: 18, padding: 24, boxShadow: '0 24px 70px rgba(15,23,42,.35)', borderTop: '5px solid #f59e0b' }}>
          <div style={{ width: 44, height: 44, borderRadius: 14, display: 'grid', placeItems: 'center', background: '#fef3c7', color: '#b45309', marginBottom: 12 }}><Clock3 size={22} /></div>
          <h2 id="driver-timer-warning-title" style={{ margin: '0 0 8px', fontSize: 19, color: '#0f172a' }}>Délai dépassé</h2>
          <p style={{ margin: '0 0 14px', color: '#475569', lineHeight: 1.5 }}>Le délai est dépassé pour {timerWarnings.length === 1 ? 'cette mission' : `${timerWarnings.length} missions`}. Le chronomètre continue et les délais sont visibles par l’administration. Des retards répétés peuvent entraîner des sanctions.</p>
          <div style={{ display: 'grid', gap: 7, maxHeight: 170, overflow: 'auto', marginBottom: 17 }}>{timerWarnings.map((warning) => <div key={`${warning.courseType || 'course'}-${warning.id}-${warning.stage}`} style={{ padding: '9px 11px', background: '#fffbeb', border: '1px solid #fde68a', borderRadius: 9, fontSize: 13 }}><b>#{warning.reference}</b> · {warning.courseType === 'ramassage' ? (warning.stage === 'confirmation' ? 'confirmation du ramassage attendue' : 'ramassage en cours') : (warning.stage === 'confirmation' ? 'confirmation attendue' : 'livraison en cours')} · <span style={{ color: '#b45309', fontWeight: 800 }}>{formatElapsed(warning.elapsed)}</span> (délai {warning.limitMinutes} min)</div>)}</div>
          <button type="button" onClick={acknowledgeTimerWarnings} style={{ width: '100%', border: 0, borderRadius: 10, padding: 12, background: '#f59e0b', color: '#fff', fontWeight: 800, cursor: 'pointer' }}>J’ai compris</button>
        </section>
      </div>}
      {/* 1. Barre latérale Chauffeur */}
      {drawer && <button type="button" className="driver-drawer-backdrop" aria-label="Fermer le menu" onClick={() => setDrawer(false)} />}
      <aside className={`driver-sidebar ${drawer ? 'driver-mobile-drawer' : ''}`}>
        <div>
          <SeasonalLogo alt="Danni Express" />
          <b>Danni Express</b>
          <small>VOUS CONFIEZ, NOUS LIVRONS.</small>
          {drawer && (
            <button className="driver-drawer-close" onClick={() => setDrawer(false)}>
              <X />
            </button>
          )}
        </div>
        <p>ESPACE CHAUFFEUR</p>
        {menuItems.map(({ id, label, icon: Icon, badge }) => (
          <button
            key={id}
            className={activeTab === id ? 'active' : ''}
            onClick={() => {
              setActiveTab(id);
              setDrawer(false);
            }}
          >
            <Icon />
            {label}
            {badge && relancesData.urgents_count > 0 && (
              <i>{relancesData.urgents_count}</i>
            )}
          </button>
        ))}

        <footer>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '4px' }}>
            <span style={{ width: 8, height: 8, borderRadius: '50%', background: '#10b981' }} />
            <strong style={{ fontSize: '11px', color: '#fff' }}>Tournée en cours</strong>
          </div>
          <small style={{ color: '#94a3b8' }}>
            {chauffeur.moto_matricule} · {chauffeur.batterie_pct}% batterie
          </small>
        </footer>
      </aside>

      {/* 2. En-tête / Navbar */}
      <header className="driver-header">
        <button className="driver-mobile-menu" onClick={() => setDrawer(true)} aria-label="Menu">
          <Menu />
        </button>
        <div className="driver-header-title">
          <b>Espace chauffeur</b>
        </div>

        <div className="driver-profile">
          <button
            onClick={() => setActiveTab('relance')}
            title="Rappels de relance"
            style={{ position: 'relative' }}
          >
            <Clock3 size={18} />
            {relancesData.urgents_count > 0 && <i>{relancesData.urgents_count}</i>}
          </button>
          <UserNotificationsBell label="Notifications livreur" />

          <div className="driver-profile-menu-wrap" ref={profileMenuRef}>
            <button
              className="driver-profile-button"
              onClick={() => setProfileOpen((o) => !o)}
            >
              <b>{initiales}</b>
              <ChevronDown size={14} />
            </button>
            {profileOpen && (
              <div className="driver-profile-popover">
                <strong>{chauffeur.nom}</strong>
                <small>{user?.email}</small>
                <hr style={{ margin: '8px 0', border: 'none', borderTop: '1px solid #e2e8f0' }} />
                <button
                  type="button"
                  onClick={() => {
                    toggleSound();
                  }}
                  style={{ display: 'flex', alignItems: 'center', gap: '8px', width: '100%' }}
                >
                  <span aria-hidden="true" style={{ display: 'inline-flex', alignItems: 'center', fontSize: 16 }}>
                    {soundEnabled ? '🔊' : '🔇'}
                  </span>
                  <span>Sonnerie : {soundEnabled ? 'Activée' : 'Coupée'}</span>
                </button>
                <button onClick={() => { toggleTheme?.(); setProfileOpen(false); }}>
                  <Moon size={16} /> Mode {theme === 'light' ? 'sombre' : 'clair'}
                </button>
                <button className="logout" onClick={onLogout}>
                  Déconnexion
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* 3. Contenu principal */}
      <main className="driver-main">
        {/* CONTENU SELON ONGLET SÉLECTIONNÉ */}
        {activeTab === 'accueil' && (
          <>
            {/* BANNIÈRE HERO ROUGE */}
            <section className="driver-welcome">
              <div>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
                  TOURNÉE ACTIVE
                </span>
                <h1>Bonjour {user?.nom ? user.nom.split(' ')[0] : 'Chauffeur'}, bonne tournée !</h1>
              </div>
            </section>

            <section className="driver-cash-kpis" aria-label="Soldes financiers du livreur">
              <div className="driver-cash-kpi driver-cash-salary">
                <span>Salaire</span>
                <strong>{salaireDisponible.toLocaleString('fr-FR')} <small>FCFA</small></strong>
              </div>
              <div className="driver-cash-kpi driver-cash-commission">
                <span>Commissions</span>
                <strong>{commissionsJour.toLocaleString('fr-FR')} <small>FCFA</small></strong>
              </div>
              <div className="driver-cash-kpi driver-cash-monthly">
                <span>Total</span>
                {(creditsGainsJour > 0 || debitsGainsJour < 0) && <div className="driver-cash-movements">
                  {creditsGainsJour > 0 && <small className="positive">+{creditsGainsJour.toLocaleString('fr-FR')} FCFA</small>}
                  {debitsGainsJour < 0 && <small className="negative">{debitsGainsJour.toLocaleString('fr-FR')} FCFA</small>}
                </div>}
                <strong>{totalAPayerCeMois.toLocaleString('fr-FR')} <small>FCFA</small></strong>
              </div>
            </section>

            {/* 4 CARTES KPI */}
            <section className="driver-kpis">
              <Kpi
                label="Total recouvrement"
                value={kpis.recouvrement_encaisse}
                icon={<WalletCards />}
                kind="dark"
              />
              <Kpi
                label="Total des dépenses"
                value={kpis.total_depenses}
                icon={<TrendingDown />}
                kind="dark"
              />
              <Kpi
                label="Montant à verser"
                value={kpis.montant_a_verser}
                icon={<Banknote />}
                kind="dark"
              />
            </section>
            {attributionsEnAttente.length > 0 && (
              <section className='driver-table-section' style={{ marginBottom: 16, border: '2px solid #3b82f6', background: '#f8fafc' }}>
                <header style={{ background: '#eff6ff' }}>
                  <div>
                    <h2 style={{ color: '#1d4ed8' }}>Dotations de stock attribuées (à confirmer)</h2>
                    <p style={{ color: '#3b82f6' }}>Le magasinier vous a transmis ces marchandises. Confirmez pour les intégrer à votre stock embarqué.</p>
                  </div>
                  <span style={{ background: '#2563eb', color: '#fff', padding: '4px 10px', borderRadius: '12px', fontWeight: 'bold' }}>
                    ● {attributionsEnAttente.length} en attente
                  </span>
                </header>
                <div style={{ padding: 16, display: 'grid', gap: 10 }}>
                  {attributionsEnAttente.map((attr) => (
                    <div key={attr.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, padding: 14, background: '#fff', border: '1px solid #bfdbfe', borderRadius: 10, flexWrap: 'wrap' }}>
                      <div>
                        <b style={{ fontSize: '15px', color: '#0f172a' }}>{attr.stock?.nom_produit || 'Produit'}</b>
                        <div style={{ fontSize: '12px', color: '#475569', marginTop: '2px' }}>
                          Quantité : <b style={{ color: '#2563eb' }}>+{attr.quantite} unité(s)</b> · {attr.stock?.partenaire?.raison_sociale ? `Partenaire : ${attr.stock.partenaire.raison_sociale}` : ''}
                        </div>
                        {attr.motif && <small style={{ color: '#64748b', display: 'block', marginTop: '2px' }}>Motif : {attr.motif}</small>}
                      </div>
                      <div style={{ display: 'flex', gap: '8px' }}>
                        <button
                          type="button"
                          className="deliver-btn"
                          style={{ background: '#10b981', borderColor: '#10b981', color: '#fff', padding: '8px 14px', borderRadius: '8px', fontWeight: '700', cursor: 'pointer' }}
                          onClick={() => handleConfirmAttribution(attr.id)}
                        >
                          ✓ Confirmer l'entrée en stock
                        </button>
                        <button
                          type="button"
                          style={{ background: '#fee2e2', color: '#dc2626', border: '1px solid #fecdd3', padding: '8px 12px', borderRadius: '8px', fontWeight: '600', cursor: 'pointer' }}
                          onClick={() => handleRefuseAttribution(attr.id)}
                        >
                          ✕ Refuser
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {ramassages.length > 0 && <section className='driver-table-section' style={{ marginBottom: 16 }}>
              <header><div><h2>Ramassages attribués</h2><p>Après confirmation, le magasinier validera l’entrée dans le stock partenaire.</p></div><span>● {ramassages.length} en attente</span></header>
              <div style={{ padding: 16, display: 'grid', gap: 10 }}>
                {ramassages.map((pickup) => {
                  const pickupArticles = parseCourseArticles(pickup.articles);
                  const pickupConfirmed = Boolean(pickup.reception_confirmee_livreur);
                  const pickupTimerStart = pickupConfirmed ? pickup.reception_date_livreur : pickup.date_attribution_ramassage || pickup.updated_at || pickup.created_at;
                  const pickupElapsed = pickupTimerStart ? timerNow - new Date(pickupTimerStart).getTime() : null;
                  const pickupLimit = Number(pickupConfirmed ? pickup.delai_livraison_minutes : pickup.delai_confirmation_minutes) || (pickupConfirmed ? 60 : 2);
                  return <div key={pickup.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, padding: 12, border: '1px solid #e2e8f0', borderRadius: 10 }}>
                  <div><b>{pickup.nom_produit}</b>{pickupArticles.length > 0 && <small style={{ display: 'block', color: '#0f172a', fontWeight: 700, marginTop: 3 }}>À ramasser : {pickupArticles.map((article) => `${article.nom_produit || article.produit_nom || 'Produit'} × ${Number(article.quantite || 0)}`).join(' · ')}</small>}<small style={{ display: 'block', color: '#334155', fontWeight: 700 }}>Partenaire : {pickup.partenaire?.raison_sociale || pickup.partenaire?.user?.nom || `Partenaire #${pickup.partenaire_id}`}</small><small style={{ display: 'block', color: '#64748b' }}>Quantité totale : {pickup.quantite} unité(s) · {pickup.ville} · {pickup.telephone} · {pickup.date_ramassage || 'Date à confirmer'} {pickup.heure_ramassage || ''}</small><small style={{ display: 'block', color: '#0f766e', fontWeight: 700 }}>Tarif à encaisser : {Number(pickup.frais_ramassage || 0).toLocaleString('fr-FR')} FCFA</small>{!pickup.transfert_recu && pickupTimerStart && <small style={{ display: 'inline-flex', alignItems: 'center', gap: 5, marginTop: 6, padding: '4px 8px', borderRadius: 8, background: pickupElapsed >= pickupLimit * 60000 ? '#fee2e2' : '#fef3c7', color: pickupElapsed >= pickupLimit * 60000 ? '#b91c1c' : '#92400e', fontSize: 11, fontWeight: 800 }}><Clock3 size={12} />{pickupConfirmed ? 'Ramassage en cours' : 'Confirmation attendue'} · {formatElapsed(pickupElapsed)}{pickupElapsed >= pickupLimit * 60000 ? ' · Délai dépassé' : ''}</small>}</div>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <button type="button" onClick={() => setActiveCourseChatId(`ramassage:${pickup.id}`)} title="Échanger avec le partenaire au sujet de ce ramassage" aria-label={`Messages du ramassage ${pickup.id}`} style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: 36, height: 34, borderRadius: 8, border: '1px solid #bfdbfe', background: '#eff6ff', color: '#0369a1', cursor: 'pointer' }}><MessageSquare size={16} /></button>
                    {pickup.transfert_recu ? <>
                      <button className='deliver-btn' onClick={() => handleRepondreTransfertRamassage(pickup, 'accepter')}>Accepter le ramassage</button>
                      <button className='driver-fail-btn' onClick={() => handleRepondreTransfertRamassage(pickup, 'refuser')}>Refuser</button>
                    </> : pickup.transfert_statut === 'en_attente' ? <span>Transfert en attente d’acceptation</span> : <>
                      {!pickup.reception_confirmee_livreur && <button className='deliver-btn' onClick={() => handleConfirmPickupReceipt(pickup)}>Confirmer la réception</button>}
                      {pickup.reception_confirmee_livreur && <button className='deliver-btn' onClick={() => handleConfirmPickup(pickup)}>Confirmer le ramassage et le paiement reçu</button>}
                      <button type="button" className="driver-fail-btn" onClick={() => handleRefuserReceptionRamassage(pickup)}>Refuser le ramassage</button>
                      <button className='deliver-btn' onClick={() => handleOpenTransmettreRamassage(pickup)}>Transmettre</button>
                    </>}
                  </div>
                </div>;
                })}
              </div>
            </section>}

            {/* TABLEAU DES COMMANDES À LIVRER (Capture 1) */}
            <section className="driver-table-section">
              <header>
                <div>
                  <h2>Mes commandes à livrer ({homeOrders.length})</h2>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                  <label className="driver-mobile-hide-date" style={{ alignItems: 'center', gap: 6, fontSize: 12 }}>Date <input type="date" aria-label="Afficher les commandes assignées à cette date" value={homeOrdersDate} onChange={(e) => setHomeOrdersDate(e.target.value)} /></label>
                </div>
              </header>

              <div className="driver-scroll">
                <table className="driver-orders-table">
                  <thead>
                    <tr>
                      <th>PRODUIT & CLIENT</th>
                      <th>MONTANT À RÉCUPÉRER</th>
                      <th>RÉCEPTION</th>
                      <th>LIVRAISON PRÉVUE</th>
                      <th>IMAGE PRODUIT</th>
                      <th>STATUT DISPATCH</th>
                      <th>ACTION LIVRAISON</th>
                    </tr>
                  </thead>
                  <tbody>
                    {homeOrders.length === 0 ? (
                      <tr>
                        <td colSpan="7" style={{ textAlign: 'center', padding: '2.5rem', color: '#64748b' }}>
                          {loading ? 'Chargement des commandes…' : `Aucune commande prévue pour le ${homeOrdersDate ? new Date(`${homeOrdersDate}T00:00:00`).toLocaleDateString('fr-FR') : 'la période'}.`}
                        </td>
                      </tr>
                    ) : (
                      visibleCommandes.map((cmd) => {
                        const fee = Number(cmd.frais_livraison || 0);
                        const isDelivered = cmd.statut === 'livre';
                        const isFailed = cmd.statut === 'echec' || cmd.statut === 'retourne';
                        const isCancelled = cmd.statut === 'annulee';
                        const courseArticles = parseCourseArticles(cmd.articles);
                        const deliveryPlace = [cmd.adresse_livraison, cmd.ville_destination || cmd.commune]
                          .filter((value, index, values) => value && values.indexOf(value) === index)
                          .join(' · ');

                        return (
                          <tr key={cmd.id}>
                            <td>
                              <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                                <b>{cmd.produit_nom || 'Colis Danni Express'}</b>
                                {!cmd.reception_confirmee_livreur && !isDelivered && !isFailed && cmd.statut !== 'annulee' && (
                                  <span className="driver-new-course-badge" role="status" aria-label="Nouvelle course à traiter">NEW</span>
                                )}
                              </div>
                              <div style={{ fontSize: 11, color: '#0f766e', fontWeight: 800, marginTop: 3 }}>
                                {courseArticles.length > 0
                                  ? `Quantité : ${courseArticles.map((article) => `${article.produit_nom || article.nom_produit || 'Produit'} × ${Number(article.quantite || 0)}`).join(' · ')}`
                                  : `Quantité : ${Number(cmd.quantite || 1)} unité(s)`}
                              </div>
                              <div style={{ fontSize: '12px', color: '#334155', marginTop: '3px' }}>
                                <span>Client : <b>{cmd.nom_destinataire}</b> · </span>
                                <a
                                  href={`tel:${cmd.telephone_destinataire}`}
                                  style={{ color: '#ed174d', fontWeight: 'bold', textDecoration: 'none' }}
                                >
                                  <Phone size={11} style={{ verticalAlign: 'middle', marginRight: 2 }} />
                                  {cmd.telephone_destinataire || 'Téléphone non précisé'}
                                </a>
                              </div>
                              <div style={{ fontSize: '11px', color: '#0369a1', marginTop: '4px', display: 'flex', alignItems: 'center', gap: '4px', flexWrap: 'wrap' }}>
                                <span style={{ fontWeight: '600' }}>Partenaire : {cmd.nom_partenaire || 'Vendeur'}</span>
                                {cmd.telephone_partenaire ? (
                                  <a
                                    href={`tel:${cmd.telephone_partenaire}`}
                                    style={{ color: '#0284c7', background: '#e0f2fe', padding: '2px 8px', borderRadius: '12px', fontWeight: 'bold', textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: '3px' }}
                                    title="Appelez le partenaire si le client conteste le prix"
                                  >
                                    <Phone size={11} /> {cmd.telephone_partenaire}
                                  </a>
                                ) : (
                                  <span style={{ color: '#94a3b8' }}>(Tél non renseigné)</span>
                                )}
                              </div>
                              <div className="driver-delivery-place">
                                <MapPin size={12} aria-hidden="true" />
                                <span>Lieu de livraison : <b>{deliveryPlace || 'Non renseigné'}</b></span>
                              </div>
                              {['attribuee', 'en_cours'].includes(cmd.statut) && (cmd.reception_confirmee_livreur ? cmd.reception_date_livreur : cmd.date_attribution) && <div style={{ display: 'inline-flex', alignItems: 'center', gap: 5, marginTop: 6, padding: '4px 8px', borderRadius: 8, background: '#fef3c7', color: '#92400e', fontSize: 10, fontWeight: 800 }}><Clock3 size={12} />{cmd.reception_confirmee_livreur ? 'Livraison en cours' : 'Confirmation attendue'} · {formatElapsed(timerNow - new Date(cmd.reception_confirmee_livreur ? cmd.reception_date_livreur : cmd.date_attribution).getTime())}</div>}
                            </td>

                            <td>
                              <strong style={{ fontSize: '14px', color: '#1e293b' }}>{Number(cmd.montant_recuperer || 0).toLocaleString('fr-FR')} FCFA</strong>
                              {!isDelivered && (
                                <div style={{ fontSize: '10px', color: '#64748b', marginTop: '3px', lineHeight: '1.2' }}>
                                  Litige sur le prix ? Joignez le partenaire ci-contre pour mise à jour.
                                </div>
                              )}
                            </td>

                            <td>
                              {cmd.heure_reception
                                ? new Date(cmd.heure_reception).toLocaleTimeString('fr-FR', {
                                    hour: '2-digit',
                                    minute: '2-digit',
                                  })
                                : '—'}
                            </td>

                            <td>
                              <span style={{ fontWeight: 600, color: '#334155' }}>
                                {cmd.heure_livraison_prevue}
                              </span>
                            </td>

                            <td>
                              {Array.isArray(cmd.articles) && cmd.articles.length > 1 ? (
                                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, maxWidth: 120 }}>
                                  {cmd.articles.map((article, articleIndex) => article.photo_path ? <ProductImage key={`${article.stock_id}-${articleIndex}`} className="driver-product-image" src={article.photo_path} alt={article.produit_nom || 'Article'} onClick={(url) => setPreviewImage({ url, alt: article.produit_nom || 'Article' })} fallback={<Package size={16} />} /> : <span key={`${article.stock_id}-${articleIndex}`} title={article.produit_nom} style={{ width: 36, height: 36, borderRadius: 7, background: '#f1f5f9', display: 'grid', placeItems: 'center', color: '#64748b', fontSize: 9 }}>{article.produit_nom?.slice(0, 8) || 'Article'}</span>)}
                                </div>
                              ) : cmd.photo_produit ? (
                                <ProductImage
                                  className="driver-product-image"
                                  src={cmd.photo_produit}
                                  alt={cmd.produit_nom || 'Colis'}
                                  onClick={(url) => setPreviewImage({ url, alt: cmd.produit_nom || 'Colis' })}
                                  fallback={<Package size={20} />}
                                />
                              ) : (
                                <div style={{ width: 42, height: 42, borderRadius: 8, background: '#f1f5f9', display: 'grid', placeItems: 'center', color: '#94a3b8' }}>
                                  <Package size={20} />
                                </div>
                              )}
                            </td>

                            <td>
                              <span className={`status-pill ${cmd.statut}`}>
                                {isCancelled ? 'Commande annulée' : cmd.statut_dispatch}
                              </span>
                            </td>

                            <td>
                              {isCancelled ? (
                                <span style={{ color: '#b91c1c', fontSize: 11, fontWeight: 800 }}>Commande annulée par le Dispatch</span>
                              ) : <>
                              <button type="button" onClick={() => setActiveCourseChatId(cmd.id)} title="Échanger avec le partenaire au sujet de cette course" aria-label={`Messages de la course ${cmd.numero_suivi || cmd.id}`} style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: 34, height: 32, marginBottom: 6, borderRadius: 8, border: '1px solid #bfdbfe', background: '#eff6ff', color: '#0369a1', cursor: 'pointer' }}><MessageSquare size={16} /></button>
                              {isDelivered ? (
                                <div className="delivery-ok">
                                  <div style={{ display: 'flex', alignItems: 'center', gap: '4px', color: '#059669', fontWeight: 800 }}>
                                    <CheckCircle2 size={16} /> Livré
                                  </div>
                                  <small style={{ display: 'block', color: '#64748b', fontSize: 10 }}>Livré à {safeDate(cmd.heure_fin)?.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) || 'heure inconnue'}</small>
                                  <small style={{ color: '#64748b' }}>Frais : {fee.toLocaleString('fr-FR')} FCFA</small>
                                  <button
                                    className="driver-edit-fee"
                                    onClick={() => {
                                      setModalModifierFrais(cmd);
                                      setFraisAjustes(String(fee));
                                    }}
                                  >
                                    Modifier
                                  </button>
                                </div>
                              ) : isFailed ? (
                                <span style={{ color: '#dc2626', fontWeight: 700, fontSize: '11px' }}>
                                  ✕ Non livrée
                                  <small style={{ display: 'block', color: '#64748b' }}>{cmd.motif_refus}</small>
                                </span>
                              ) : cmd.transfert_vers_livreur_id === Number(chauffeur.id) && cmd.transfert_statut === 'en_attente' ? (
                                <div style={{ background: '#f0fdf4', border: '1px solid #bbf7d0', padding: '8px', borderRadius: '8px' }}>
                                  <div style={{ fontSize: '11px', color: '#166534', fontWeight: 800, marginBottom: '4px' }}>
                                    Demande de transfert reçue de {cmd.transfertDepuisLivreur?.user?.nom || 'un collègue'}
                                  </div>
                                  <div style={{ fontSize: '10px', color: '#15803d', marginBottom: '6px' }}>
                                    Motif : {cmd.transfert_motif || 'Passation de course'}
                                  </div>
                                  <div style={{ display: 'flex', gap: '6px' }}>
                                    <button
                                      type="button"
                                      onClick={() => handleRepondreTransfertCourse(cmd, 'accepter')}
                                      style={{
                                        background: '#10b981',
                                        color: '#fff',
                                        border: 'none',
                                        borderRadius: '6px',
                                        padding: '5px 10px',
                                        fontSize: '11px',
                                        fontWeight: 800,
                                        cursor: 'pointer',
                                      }}
                                    >
                                      Accepter
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleRepondreTransfertCourse(cmd, 'refuser')}
                                      style={{
                                        background: '#fee2e2',
                                        color: '#dc2626',
                                        border: 'none',
                                        borderRadius: '6px',
                                        padding: '5px 10px',
                                        fontSize: '11px',
                                        fontWeight: 800,
                                        cursor: 'pointer',
                                      }}
                                    >
                                      Refuser
                                    </button>
                                  </div>
                                </div>
                              ) : !cmd.reception_confirmee_livreur ? (
                                <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center' }}>
                                  <button
                                    type="button"
                                    onClick={() => handleConfirmerReception(cmd)}
                                    style={{
                                      background: '#0284c7',
                                      color: '#ffffff',
                                      border: 'none',
                                      borderRadius: '8px',
                                      padding: '7px 12px',
                                      fontSize: '11px',
                                      fontWeight: 800,
                                      cursor: 'pointer',
                                      display: 'inline-flex',
                                      alignItems: 'center',
                                      gap: '5px',
                                      boxShadow: '0 2px 4px rgba(2, 132, 199, 0.25)',
                                    }}
                                  >
                                    <PackageCheck size={14} /> Confirmer réception colis
                                  </button>
                                  <button type="button" className="driver-fail-btn" onClick={() => handleRefuserReceptionCourse(cmd)}>
                                    Refuser la course
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleOpenTransmettre(cmd)}
                                    style={{
                                      background: '#f0f9ff',
                                      color: '#0284c7',
                                      border: '1px solid #bae6fd',
                                      borderRadius: '8px',
                                      padding: '6px 10px',
                                      fontSize: '11px',
                                      fontWeight: '700',
                                      display: 'inline-flex',
                                      alignItems: 'center',
                                      gap: '4px',
                                      cursor: 'pointer',
                                    }}
                                    title="Transmettre cette commande à un collègue disponible"
                                  >
                                    <Share2 size={12} /> Transmettre
                                  </button>
                                </div>
                              ) : (
                                <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                                  <button
                                    className="deliver-btn"
                                    onClick={() => {
                                      setModalConfirmer(cmd);
                                      setFraisAjustes(String(cmd.frais_livraison || 2500));
                                    }}
                                  >
                                    Confirmer livraison
                                  </button>
                                  <button
                                    className="driver-fail-btn"
                                    onClick={() => {
                                      setModalNonLivree(cmd);
                                      setMotifNonLivraison('Client absent au rendez-vous');
                                    }}
                                  >
                                    Non livrée
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleOpenTransmettre(cmd)}
                                    style={{
                                      background: '#f0f9ff',
                                      color: '#0284c7',
                                      border: '1px solid #bae6fd',
                                      borderRadius: '8px',
                                      padding: '7px 11px',
                                      fontSize: '12px',
                                      fontWeight: '700',
                                      display: 'inline-flex',
                                      alignItems: 'center',
                                      gap: '5px',
                                      cursor: 'pointer',
                                    }}
                                    title="Transmettre cette commande à un collègue disponible"
                                  >
                                    <Share2 size={13} /> Transmettre
                                  </button>
                                </div>
                              )}
                              </>}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
              {commandes.length > 5 && (
                <div
                  className="driver-pagination"
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '12px 14px',
                    marginTop: '12px',
                    borderRadius: '8px',
                    background: theme === 'dark' ? '#0f172a' : '#f8fafc',
                    border: theme === 'dark' ? '1px solid #334155' : '1px solid #e2e8f0',
                    flexWrap: 'wrap',
                    gap: '8px',
                  }}
                >
                  <span style={{ fontSize: '12px', color: theme === 'dark' ? '#94a3b8' : '#64748b' }}>
                    {Math.min(pageCommandes * ITEMS_PER_PAGE, commandes.length)}/{commandes.length}
                  </span>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <button
                      type="button"
                      disabled={pageCommandes <= 1}
                      onClick={() => setPageCommandes((p) => p - 1)}
                      style={{
                        padding: '6px 12px',
                        borderRadius: '6px',
                        border: theme === 'dark' ? '1px solid #334155' : '1px solid #cbd5e1',
                        background: theme === 'dark' ? '#1e293b' : '#ffffff',
                        color: theme === 'dark' ? '#f1f5f9' : '#1e293b',
                        cursor: pageCommandes > 1 ? 'pointer' : 'not-allowed',
                        fontSize: '12px',
                        fontWeight: '600',
                        opacity: pageCommandes <= 1 ? 0.5 : 1,
                      }}
                    >
                      &lt;
                    </button>
                    <span style={{ fontSize: '12px', fontWeight: '700', color: theme === 'dark' ? '#f1f5f9' : '#1e293b', padding: '0 6px' }}>
                      {pageCommandes}/{totalCommandesPages}
                    </span>
                    <button
                      type="button"
                      disabled={pageCommandes >= totalCommandesPages}
                      onClick={() => setPageCommandes((p) => p + 1)}
                      style={{
                        padding: '6px 12px',
                        borderRadius: '6px',
                        border: theme === 'dark' ? '1px solid #334155' : '1px solid #cbd5e1',
                        background: theme === 'dark' ? '#1e293b' : '#ffffff',
                        color: theme === 'dark' ? '#f1f5f9' : '#1e293b',
                        cursor: pageCommandes < totalCommandesPages ? 'pointer' : 'not-allowed',
                        fontSize: '12px',
                        fontWeight: '600',
                        opacity: pageCommandes >= totalCommandesPages ? 0.5 : 1,
                      }}
                    >
                      &gt;
                    </button>
                  </div>
                </div>
              )}
            </section>

            {/* TABLEAU DES MOUVEMENTS DE STOCK DU CHAUFFEUR (Capture 2) */}
            <section className="driver-stock">
              <header>
                <div>
                  <h2>Mouvements de stock effectués</h2>
                </div>
                <span style={{ display: 'flex', alignItems: 'center', gap: '4px', background: '#ecfdf5', color: '#059669' }}>
                  <Package size={14} /> Stock embarqué
                </span>
              </header>

              <div className="driver-scroll">
                <table className="driver-stock-table">
                  <thead>
                    <tr>
                      <th>PRODUIT</th>
                      <th>QUANTITÉ</th>
                      <th>DATE</th>
                      <th>HEURE</th>
                      <th>MOUVEMENT</th>
                      <th>IMAGE</th>
                      <th>RESTE EN STOCK</th>
                    </tr>
                  </thead>
                  <tbody>
                    {stockMouvements.length === 0 ? (
                      <tr>
                        <td colSpan="7" style={{ textAlign: 'center', padding: '2rem', color: '#64748b' }}>
                          Aucun mouvement de stock enregistré pendant cette tournée.
                        </td>
                      </tr>
                    ) : (
                      visibleStockMouvements.map((m) => (
                        <tr key={m.id}>
                          <td><b>{m.produit_nom}</b></td>
                          <td><strong>{m.quantite} unités</strong></td>
                          <td>{m.date}</td>
                          <td>{m.heure}</td>
                          <td>
                            <span className={m.type === 'Entrée' ? 'stock-in' : m.type === 'Retour' ? 'stock-return' : 'stock-out'}>
                              {m.type}
                            </span>
                          </td>
                          <td>
                            {m.photo_produit ? (
                              <ProductImage
                                className="driver-product-image"
                                src={m.photo_produit}
                                alt={m.produit_nom}
                                fallback="—"
                              />
                            ) : (
                              '—'
                            )}
                          </td>
                          <td>
                            <b>{m.reste_en_stock} unités</b>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
              {stockMouvements.length > 5 && (
                <div
                  className="driver-pagination"
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '12px 14px',
                    marginTop: '12px',
                    borderRadius: '8px',
                    background: theme === 'dark' ? '#0f172a' : '#f8fafc',
                    border: theme === 'dark' ? '1px solid #334155' : '1px solid #e2e8f0',
                    flexWrap: 'wrap',
                    gap: '8px',
                  }}
                >
                  <span style={{ fontSize: '12px', color: theme === 'dark' ? '#94a3b8' : '#64748b' }}>
                    {Math.min(pageStockMouvements * ITEMS_PER_PAGE, stockMouvements.length)}/{stockMouvements.length}
                  </span>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <button
                      type="button"
                      disabled={pageStockMouvements <= 1}
                      onClick={() => setPageStockMouvements((p) => p - 1)}
                      style={{
                        padding: '6px 12px',
                        borderRadius: '6px',
                        border: theme === 'dark' ? '1px solid #334155' : '1px solid #cbd5e1',
                        background: theme === 'dark' ? '#1e293b' : '#ffffff',
                        color: theme === 'dark' ? '#f1f5f9' : '#1e293b',
                        cursor: pageStockMouvements > 1 ? 'pointer' : 'not-allowed',
                        fontSize: '12px',
                        fontWeight: '600',
                        opacity: pageStockMouvements <= 1 ? 0.5 : 1,
                      }}
                    >
                      &lt;
                    </button>
                    <span style={{ fontSize: '12px', fontWeight: '700', color: theme === 'dark' ? '#f1f5f9' : '#1e293b', padding: '0 6px' }}>
                      {pageStockMouvements}/{totalStockMouvementsPages}
                    </span>
                    <button
                      type="button"
                      disabled={pageStockMouvements >= totalStockMouvementsPages}
                      onClick={() => setPageStockMouvements((p) => p + 1)}
                      style={{
                        padding: '6px 12px',
                        borderRadius: '6px',
                        border: theme === 'dark' ? '1px solid #334155' : '1px solid #cbd5e1',
                        background: theme === 'dark' ? '#1e293b' : '#ffffff',
                        color: theme === 'dark' ? '#f1f5f9' : '#1e293b',
                        cursor: pageStockMouvements < totalStockMouvementsPages ? 'pointer' : 'not-allowed',
                        fontSize: '12px',
                        fontWeight: '600',
                        opacity: pageStockMouvements >= totalStockMouvementsPages ? 0.5 : 1,
                      }}
                    >
                      &gt;
                    </button>
                  </div>
                </div>
              )}
            </section>

            {/* BOUTONS D'ACTION SUR LA MÊME LIGNE (Capture 2) */}
            <section className="driver-actions" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '14px', marginTop: '22px' }}>
              <button
                type="button"
                onClick={() => setModalConsommation(true)}
                style={{ cursor: 'pointer' }}
              >
                <Fuel size={26} style={{ color: '#ed174d' }} />
                <div>
                  <b>Mes consommations</b>
                  <small>Consignation journalière moto électrique</small>
                </div>
                <PlusCircle size={20} style={{ marginLeft: 'auto', color: '#94a3b8' }} />
              </button>

              <button
                type="button"
                onClick={() => setModalDepense(true)}
                style={{ cursor: 'pointer' }}
              >
                <CircleDollarSign size={26} style={{ color: '#ed174d' }} />
                <div>
                  <b>Mes dépenses</b>
                  <small>Ajouter une dépense justifiée</small>
                </div>
                <PlusCircle size={20} style={{ marginLeft: 'auto', color: '#94a3b8' }} />
              </button>
            </section>

            {/* CARTE ASSISTANCE WHATSAPP DIRECTE (Capture 2) */}
            <section className="driver-whatsapp" style={{ marginTop: '14px' }}>
              <MessageCircle size={28} />
              <div>
                <b>Besoin d'aide pendant votre tournée ?</b>
                <small>Le dispatch Danni Express reste disponible pour vous assister.</small>
              </div>
              <a
                href="https://wa.me/237693542013?text=Bonjour%20Dispatch%20Danni%20Express,%20je%20suis%20en%20tourn%C3%A9e%20et%20j'ai%20besoin%20d'assistance."
                target="_blank"
                rel="noreferrer"
                style={{ textDecoration: 'none' }}
              >
                <button type="button">
                  Assistance WhatsApp directe
                </button>
              </a>
            </section>
          </>
        )}

        {/* ONGLET 2 : MON STOCK */}
        {activeTab === 'stock' && (
          <div style={{ marginTop: '16px' }}>
            {/* 1. Demandes de transfert reçues de collègues */}
            {transfertsStock.filter((t) => t.destinataire_livreur_id === Number(chauffeur.id) && t.statut === 'en_attente').length > 0 && (
              <section className="driver-table-section" style={{ marginBottom: 16, border: '2px solid #10b981', background: '#f0fdf4' }}>
                <header style={{ background: '#dcfce7' }}>
                  <div>
                    <h2 style={{ color: '#166534' }}>Demandes de stock reçues d'un collègue</h2>
                    <p style={{ color: '#15803d' }}>Un collègue souhaite vous dépanner ou transférer du stock en tournée. Acceptez pour l'ajouter à votre stock embarqué.</p>
                  </div>
                  <span style={{ background: '#10b981', color: '#fff', padding: '4px 10px', borderRadius: '12px', fontWeight: 'bold' }}>
                    ● En attente de votre accord
                  </span>
                </header>
                <div style={{ padding: 16, display: 'grid', gap: 10 }}>
                  {transfertsStock
                    .filter((t) => t.destinataire_livreur_id === Number(chauffeur.id) && t.statut === 'en_attente')
                    .map((t) => (
                      <div key={t.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, padding: 14, background: '#fff', border: '1px solid #bbf7d0', borderRadius: 10, flexWrap: 'wrap' }}>
                        <div>
                          <b style={{ fontSize: '15px', color: '#0f172a' }}>{t.stock?.nom_article || t.stock?.nom_produit || 'Article'}</b>
                          <div style={{ fontSize: '12px', color: '#475569', marginTop: '2px' }}>
                            De : <b>{t.expediteur?.user?.nom || `Livreur #${t.expediteur_livreur_id}`}</b> · Quantité : <b style={{ color: '#10b981' }}>+{t.quantite} unité(s)</b>
                          </div>
                          {t.motif && <small style={{ color: '#64748b' }}>Motif : {t.motif}</small>}
                        </div>
                        <div style={{ display: 'flex', gap: '8px' }}>
                          <button
                            type="button"
                            onClick={() => handleRepondreTransfertStock(t, 'accepter')}
                            style={{ background: '#10b981', color: '#fff', border: 'none', borderRadius: '8px', padding: '8px 14px', fontWeight: '700', fontSize: '12px', cursor: 'pointer' }}
                          >
                            ✓ Accepter le stock
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRepondreTransfertStock(t, 'refuser')}
                            style={{ background: '#fee2e2', color: '#dc2626', border: 'none', borderRadius: '8px', padding: '8px 14px', fontWeight: '700', fontSize: '12px', cursor: 'pointer' }}
                          >
                            ✕ Refuser
                          </button>
                        </div>
                      </div>
                    ))}
                </div>
              </section>
            )}

            {/* 2. Dotations en attente du magasinier */}
            {attributionsEnAttente.length > 0 && (
              <section className="driver-table-section" style={{ marginBottom: 16, border: '2px solid #3b82f6', background: '#f8fafc' }}>
                <header style={{ background: '#eff6ff' }}>
                  <div>
                    <h2 style={{ color: '#1d4ed8' }}>Dotations de stock à confirmer</h2>
                    <p style={{ color: '#3b82f6' }}>Confirmez la dotation pour ajouter les produits à votre stock embarqué.</p>
                  </div>
                  <span style={{ background: '#2563eb', color: '#fff', padding: '4px 10px', borderRadius: '12px', fontWeight: 'bold' }}>
                    ● {attributionsEnAttente.length} en attente
                  </span>
                </header>
                <div style={{ padding: 16, display: 'grid', gap: 10 }}>
                  {attributionsEnAttente.map((attr) => (
                    <div key={attr.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, padding: 14, background: '#fff', border: '1px solid #bfdbfe', borderRadius: 10, flexWrap: 'wrap' }}>
                      <div>
                        <b style={{ fontSize: '15px', color: '#0f172a' }}>{attr.stock?.nom_produit || 'Produit'}</b>
                        <div style={{ fontSize: '12px', color: '#475569', marginTop: '2px' }}>
                          Quantité : <b style={{ color: '#2563eb' }}>+{attr.quantite} unité(s)</b>
                        </div>
                      </div>
                      <div style={{ display: 'flex', gap: '8px' }}>
                        <button
                          type="button"
                          className="deliver-btn"
                          style={{ background: '#10b981', borderColor: '#10b981', color: '#fff', padding: '8px 14px', borderRadius: '8px', fontWeight: '700', cursor: 'pointer' }}
                          onClick={() => handleConfirmAttribution(attr.id)}
                        >
                          ✓ Confirmer l'entrée
                        </button>
                        <button
                          type="button"
                          style={{ background: '#fee2e2', color: '#dc2626', border: '1px solid #fecdd3', padding: '8px 12px', borderRadius: '8px', fontWeight: '600', cursor: 'pointer' }}
                          onClick={() => handleRefuseAttribution(attr.id)}
                        >
                          ✕ Refuser
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* 3. Mon stock embarqué actuel */}
            <section className="driver-table-section" style={{ marginBottom: '16px' }}>
              <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
                <div>
                  <h2>Mon stock embarqué ({stockEmbarque.length})</h2>
                  <p>Articles actuellement disponibles dans votre sacoche ou coffre moto.</p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    fetchCollegues();
                    setModalTransfertStock(true);
                  }}
                  style={{
                    background: '#0284c7',
                    color: '#ffffff',
                    border: 'none',
                    borderRadius: '8px',
                    padding: '8px 14px',
                    fontWeight: '700',
                    fontSize: '12px',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '6px',
                    cursor: 'pointer',
                  }}
                >
                  <ArrowLeftRight size={15} /> Dépanner un collègue (Transférer stock)
                </button>
              </header>
              <div style={{ padding: '0 16px 12px' }}><label>Filtrer par partenaire <select value={stockPartnerFilter} onChange={(e) => setStockPartnerFilter(e.target.value)}><option value="">Tous les partenaires</option>{[...new Map(stockEmbarque.filter((item) => item.stock?.partenaire).map((item) => [item.stock.partenaire.id, item.stock.partenaire])).values()].map((partner) => <option key={partner.id} value={partner.id}>{partner.raison_sociale}</option>)}</select></label></div>
              <div className="driver-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>ARTICLE</th>
                      <th>QUANTITÉ À BORD</th>
                      <th>CUMUL ALLOUÉ</th>
                      <th>QUANTITÉ LIVRÉE</th>
                      <th>DERNIÈRE RECHARGE</th>
                    </tr>
                  </thead>
                  <tbody>
                    {stockEmbarque.length === 0 ? (
                      <tr>
                        <td colSpan="5" style={{ textAlign: 'center', padding: '2rem', color: '#64748b' }}>
                          Aucun article actuellement embarqué dans votre véhicule.
                        </td>
                      </tr>
                    ) : (
                      stockEmbarque.filter((se) => !stockPartnerFilter || String(se.stock?.partenaire?.id) === stockPartnerFilter).map((se) => (
                        <tr key={se.id}>
                          <td><b>{se.stock?.nom_article || se.stock?.nom_produit || 'Article'}</b></td>
                          <td><strong style={{ color: '#0284c7', fontSize: '14px' }}>{se.quantite} unité(s)</strong></td>
                          <td>{se.quantite_allouee_cumul || se.quantite} unités</td>
                          <td><span style={{ color: '#059669', fontWeight: 'bold' }}>{se.quantite_livree || 0} livrées</span></td>
                          <td>{se.derniere_attribution ? new Date(se.derniere_attribution).toLocaleDateString('fr-FR') : '—'}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </section>

            {/* 4. Historique des mouvements */}
            <section className="driver-stock">
              <header>
                <div>
                  <h2>Historique des mouvements de stock</h2>
                  <p>Traçabilité de vos chargements, déchargements et passations de stock.</p>
                </div>
              </header>
              <div style={{ padding: '0 16px 12px', display: 'flex', gap: 8, flexWrap: 'wrap' }}><input type="search" placeholder="Rechercher un produit dans les mouvements…" value={stockMovementSearch} onChange={(e) => setStockMovementSearch(e.target.value)} /><select aria-label="Filtrer les mouvements par partenaire" value={stockHistoryPartnerFilter} onChange={(e) => setStockHistoryPartnerFilter(e.target.value)}><option value="">Tous les partenaires</option>{[...new Map(stockMouvements.filter((m) => m.partenaire_id).map((m) => [m.partenaire_id, { id: m.partenaire_id, nom: m.partenaire_nom }])).values()].map((partner) => <option key={partner.id} value={partner.id}>{partner.nom}</option>)}</select></div>
              <div className="driver-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>PRODUIT</th>
                      <th>QUANTITÉ</th>
                      <th>DATE</th>
                      <th>HEURE</th>
                      <th>MOUVEMENT</th>
                      <th>RESTE</th>
                      <th>MOTIF</th>
                    </tr>
                  </thead>
                  <tbody>
                    {stockMouvements.filter((m) => (!stockHistoryPartnerFilter || String(m.partenaire_id) === stockHistoryPartnerFilter) && `${m.produit_nom || ''} ${m.motif || ''} ${m.livraison_reference || ''}`.toLowerCase().includes(stockMovementSearch.toLowerCase())).map((m) => (
                      <tr key={m.id}>
                        <td><b>{m.produit_nom}</b></td>
                        <td><strong>{m.quantite} unités</strong></td>
                        <td>{m.date}</td>
                        <td>{m.heure}</td>
                        <td><span className={m.type === 'Entrée' ? 'stock-in' : m.type === 'Retour' ? 'stock-return' : 'stock-out'}>{m.type}</span></td>
                        <td><b>{m.reste_en_stock} unités</b></td>
                        <td><small>{m.motif || '—'}</small></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        )}

        {/* ONGLET 3 : MES COURSES (Classées par jour avec KPIs de courses) */}
        {activeTab === 'courses' && (
          <section className="driver-table-section" style={{ marginTop: '16px' }}>
            <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
              <div>
                <h2>Mes courses journalières ({coursesDuJour.length})</h2>
                <p>Suivi de vos missions avec indicateurs de performance quotidiens.</p>
              </div>

              {/* Filtre par date */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  onClick={() => setSelectedCourseDate(getLocalDateKey(new Date()))}
                  style={{
                    padding: '6px 12px',
                    borderRadius: '6px',
                    border: '1px solid #cbd5e1',
                    background: selectedCourseDate === getLocalDateKey(new Date()) ? '#0284c7' : '#fff',
                    color: selectedCourseDate === getLocalDateKey(new Date()) ? '#fff' : '#334155',
                    fontWeight: '700',
                    fontSize: '12px',
                    cursor: 'pointer',
                  }}
                >
                  Aujourd'hui
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const hier = new Date();
                    hier.setDate(hier.getDate() - 1);
                    setSelectedCourseDate(getLocalDateKey(hier));
                  }}
                  style={{
                    padding: '6px 12px',
                    borderRadius: '6px',
                    border: '1px solid #cbd5e1',
                    background: '#fff',
                    color: '#334155',
                    fontWeight: '700',
                    fontSize: '12px',
                    cursor: 'pointer',
                  }}
                >
                  Hier
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedCourseDate('')}
                  style={{
                    padding: '6px 12px',
                    borderRadius: '6px',
                    border: '1px solid #cbd5e1',
                    background: !selectedCourseDate ? '#0284c7' : '#fff',
                    color: !selectedCourseDate ? '#fff' : '#334155',
                    fontWeight: '700',
                    fontSize: '12px',
                    cursor: 'pointer',
                  }}
                >
                  Toutes les dates
                </button>
                <div style={{ display: 'flex', alignItems: 'center', gap: '4px', background: '#fff', border: '1px solid #cbd5e1', borderRadius: '6px', padding: '4px 8px' }}>
                  <Calendar size={14} style={{ color: '#64748b' }} />
                  <input
                    type="date"
                    value={selectedCourseDate}
                    onChange={(e) => setSelectedCourseDate(e.target.value)}
                    style={{ border: 'none', fontSize: '12px', color: '#1e293b', outline: 'none' }}
                  />
                </div>
              </div>
            </header>

            {/* 5 KPIs SPÉCIFIQUES AUX COURSES DE LA JOURNÉE */}
            <div className="driver-course-kpis" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '12px', padding: '16px' }}>
              <div style={{ background: '#f8fafc', padding: '14px', borderRadius: '10px', border: '1px solid #e2e8f0' }}>
                <span style={{ fontSize: '11px', color: '#64748b', fontWeight: '700', textTransform: 'uppercase' }}>Courses du jour</span>
                <strong style={{ display: 'block', fontSize: '22px', color: '#0f172a', marginTop: '4px' }}>
                  {kpisCoursesDuJour.total}
                </strong>
                <small style={{ color: '#94a3b8' }}>Missions attribuées</small>
              </div>

              <div style={{ background: '#ecfdf5', padding: '14px', borderRadius: '10px', border: '1px solid #a7f3d0' }}>
                <span style={{ fontSize: '11px', color: '#065f46', fontWeight: '700', textTransform: 'uppercase' }}>Livrées avec succès</span>
                <strong style={{ display: 'block', fontSize: '22px', color: '#059669', marginTop: '4px' }}>
                  {kpisCoursesDuJour.livrees}
                </strong>
                <small style={{ color: '#10b981' }}>Courses terminées</small>
              </div>

              <div style={{ background: '#eff6ff', padding: '14px', borderRadius: '10px', border: '1px solid #bfdbfe' }}>
                <span style={{ fontSize: '11px', color: '#1e40af', fontWeight: '700', textTransform: 'uppercase' }}>En cours de tournée</span>
                <strong style={{ display: 'block', fontSize: '22px', color: '#2563eb', marginTop: '4px' }}>
                  {kpisCoursesDuJour.enCours}
                </strong>
                <small style={{ color: '#3b82f6' }}>À distribuer</small>
              </div>

              <div style={{ background: '#fef2f2', padding: '14px', borderRadius: '10px', border: '1px solid #fecaca' }}>
                <span style={{ fontSize: '11px', color: '#991b1b', fontWeight: '700', textTransform: 'uppercase' }}>Non livrées / Échecs</span>
                <strong style={{ display: 'block', fontSize: '22px', color: '#dc2626', marginTop: '4px' }}>
                  {kpisCoursesDuJour.echecs}
                </strong>
                <small style={{ color: '#ef4444' }}>Retours / Annulations</small>
              </div>

              <div style={{ background: '#fdf4ff', padding: '14px', borderRadius: '10px', border: '1px solid #f5d0fe' }}>
                <span style={{ fontSize: '11px', color: '#86198f', fontWeight: '700', textTransform: 'uppercase' }}>COD Encaissé</span>
                <strong style={{ display: 'block', fontSize: '20px', color: '#a21caf', marginTop: '4px' }}>
                  {kpisCoursesDuJour.codTotal.toLocaleString('fr-FR')} FCFA
                </strong>
                <small style={{ color: '#c026d3' }}>Recouvrements espèces</small>
              </div>
            </div>

            <div className="driver-scroll">
              <table>
                <thead>
                  <tr>
                    <th>Nº COURSE</th>
                    <th>PRODUIT & CLIENT</th>
                    <th>MONTANT COD</th>
                    <th>FRAIS LIVRAISON</th>
                    <th>HEURE SOUHAITÉE</th>
                    <th>STATUT</th>
                    <th>ACTION LIVRAISON</th>
                  </tr>
                </thead>
                <tbody>
                  {coursesDuJour.length === 0 ? (
                    <tr>
                      <td colSpan="7" style={{ textAlign: 'center', padding: '2rem', color: '#64748b' }}>
                        Aucune course enregistrée pour cette sélection ({selectedCourseDate || 'toutes les dates'}).
                      </td>
                    </tr>
                  ) : (
                    visibleCourses.map((c) => {
                      const fee = Number(c.frais_livraison || 0);
                      const isDelivered = c.statut === 'livre';
                      const isFailed = c.statut === 'echec' || c.statut === 'retourne';
                      const isCancelled = c.statut === 'annulee';
                      const isPendingTransfer = c.transfert_vers_livreur_id === Number(chauffeur.id) && c.transfert_statut === 'en_attente';

                      return (
                        <tr key={c.id}>
                          <td><b>#{formatOrderRef(c.numero_suivi)}</b></td>
                          <td>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                              <strong>{c.produit_nom}</strong>
                              {!c.reception_confirmee_livreur && !isDelivered && !isFailed && c.statut !== 'annulee' && (
                                <span className="driver-new-course-badge" role="status" aria-label="Nouvelle course à traiter">NEW</span>
                              )}
                            </div>
                            <small>{c.nom_destinataire} ({c.telephone_destinataire})</small>
                            <small style={{ display: 'block', color: '#64748b' }}>Partenaire : {c.nom_partenaire || c.partenaire?.raison_sociale || '—'} · Zone : {c.commune || c.ville_destination || c.adresse_livraison || '—'}</small>
                            {['attribuee', 'en_cours'].includes(c.statut) && (c.reception_confirmee_livreur ? c.reception_date_livreur : c.date_attribution) && <small style={{ display: 'inline-flex', alignItems: 'center', gap: 4, marginTop: 4, padding: '3px 7px', borderRadius: 7, background: '#fef3c7', color: '#92400e', fontWeight: 800 }}><Clock3 size={11} />{c.reception_confirmee_livreur ? 'Depuis confirmation' : 'En attente de confirmation'} · {formatElapsed(timerNow - new Date(c.reception_confirmee_livreur ? c.reception_date_livreur : c.date_attribution).getTime())}</small>}
                          </td>
                          <td><strong>{Number(c.montant_recuperer || 0).toLocaleString('fr-FR')} FCFA</strong></td>
                          <td>{fee.toLocaleString('fr-FR')} FCFA</td>
                          <td>
                            <span style={{ fontWeight: 600, color: '#334155' }}>
                              {c.heure_souhaitee || c.heure_livraison_prevue || '14:00'}
                            </span>
                            <small style={{ display: 'block', color: '#64748b' }}>Reçu {safeDate(c.reception_date_livreur || c.heure_reception || c.created_at)?.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) || '—'}</small>
                            {isDelivered && <small style={{ display: 'block', color: '#059669' }}>Livré {safeDate(c.heure_fin)?.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) || '—'}</small>}
                          </td>
                          <td><span className={`status-pill ${c.statut}`}>{isCancelled ? 'Commande annulée' : c.statut_dispatch}</span></td>
                          <td>
                            {isCancelled ? (
                              <span style={{ color: '#b91c1c', fontSize: 11, fontWeight: 800 }}>Commande annulée par le Dispatch</span>
                            ) : <>
                            <button
                              type="button"
                              onClick={() => setActiveCourseChatId(c.id)}
                              title="Échanger avec le partenaire au sujet de cette course"
                              aria-label={`Messages de la course ${c.numero_suivi || c.id}`}
                              style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: 34, height: 32, marginBottom: 6, borderRadius: 8, border: '1px solid #bfdbfe', background: '#eff6ff', color: '#0369a1', cursor: 'pointer' }}
                            ><MessageSquare size={16} /></button>
                            {isDelivered ? (
                              <div className="delivery-ok">
                                <div style={{ display: 'flex', alignItems: 'center', gap: '4px', color: '#059669', fontWeight: 800 }}>
                                  <CheckCircle2 size={16} /> Livré
                                </div>
                              </div>
                            ) : isFailed ? (
                              <span style={{ color: '#dc2626', fontWeight: 700, fontSize: '11px' }}>
                                ✕ Non livrée
                                <small style={{ display: 'block', color: '#64748b' }}>{c.motif_refus}</small>
                              </span>
                            ) : isPendingTransfer ? (
                              <div style={{ display: 'flex', gap: '6px' }}>
                                <button
                                  type="button"
                                  onClick={() => handleRepondreTransfertCourse(c, 'accepter')}
                                  style={{ background: '#10b981', color: '#fff', border: 'none', borderRadius: '6px', padding: '6px 10px', fontSize: '11px', fontWeight: '800', cursor: 'pointer' }}
                                >
                                  Accepter
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleRepondreTransfertCourse(c, 'refuser')}
                                  style={{ background: '#fee2e2', color: '#dc2626', border: 'none', borderRadius: '6px', padding: '6px 10px', fontSize: '11px', fontWeight: '800', cursor: 'pointer' }}
                                >
                                  Refuser
                                </button>
                              </div>
                            ) : !c.reception_confirmee_livreur ? (
                              <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center' }}>
                                <button
                                  type="button"
                                  onClick={() => handleConfirmerReception(c)}
                                  style={{
                                    background: '#0284c7',
                                    color: '#ffffff',
                                    border: 'none',
                                    borderRadius: '8px',
                                    padding: '7px 12px',
                                    fontSize: '11px',
                                    fontWeight: 800,
                                    cursor: 'pointer',
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: '5px',
                                    boxShadow: '0 2px 4px rgba(2, 132, 199, 0.25)',
                                  }}
                                >
                                  <PackageCheck size={14} /> Confirmer réception
                                </button>
                                <button type="button" className="driver-fail-btn" onClick={() => handleRefuserReceptionCourse(c)}>
                                  Refuser la course
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleOpenTransmettre(c)}
                                  style={{
                                    background: '#f0f9ff',
                                    color: '#0284c7',
                                    border: '1px solid #bae6fd',
                                    borderRadius: '8px',
                                    padding: '6px 10px',
                                    fontSize: '11px',
                                    fontWeight: '700',
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: '4px',
                                    cursor: 'pointer',
                                  }}
                                  title="Transmettre la course à un collègue disponible"
                                >
                                  <Share2 size={12} /> Transmettre
                                </button>
                              </div>
                            ) : (
                              <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                                <button
                                  className="deliver-btn"
                                  onClick={() => {
                                    setModalConfirmer(c);
                                    setFraisAjustes(String(c.frais_livraison || 2500));
                                  }}
                                >
                                  Confirmer livraison
                                </button>
                                <button
                                  className="driver-fail-btn"
                                  onClick={() => {
                                    setModalNonLivree(c);
                                    setMotifNonLivraison('Client absent au rendez-vous');
                                  }}
                                >
                                  Non livrée
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleOpenTransmettre(c)}
                                  style={{
                                    background: '#f0f9ff',
                                    color: '#0284c7',
                                    border: '1px solid #bae6fd',
                                    borderRadius: '8px',
                                    padding: '7px 11px',
                                    fontSize: '12px',
                                    fontWeight: '700',
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: '5px',
                                    cursor: 'pointer',
                                  }}
                                  title="Transmettre la course à un collègue disponible"
                                >
                                  <Share2 size={12} /> Transmettre
                                </button>
                              </div>
                            )}
                            </>}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
            {coursesDuJour.length > 5 && (
              <div
                className="driver-pagination"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '12px 14px',
                  marginTop: '12px',
                  borderRadius: '8px',
                  background: theme === 'dark' ? '#0f172a' : '#f8fafc',
                  border: theme === 'dark' ? '1px solid #334155' : '1px solid #e2e8f0',
                  flexWrap: 'wrap',
                  gap: '8px',
                }}
              >
                <span style={{ fontSize: '12px', color: theme === 'dark' ? '#94a3b8' : '#64748b' }}>
                  {Math.min(pageCourses * ITEMS_PER_PAGE, coursesDuJour.length)}/{coursesDuJour.length}
                </span>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <button
                    type="button"
                    disabled={pageCourses <= 1}
                    onClick={() => setPageCourses((p) => p - 1)}
                    style={{
                      padding: '6px 12px',
                      borderRadius: '6px',
                      border: theme === 'dark' ? '1px solid #334155' : '1px solid #cbd5e1',
                      background: theme === 'dark' ? '#1e293b' : '#ffffff',
                      color: theme === 'dark' ? '#f1f5f9' : '#1e293b',
                      cursor: pageCourses > 1 ? 'pointer' : 'not-allowed',
                      fontSize: '12px',
                      fontWeight: '600',
                      opacity: pageCourses <= 1 ? 0.5 : 1,
                    }}
                  >
                    &lt;
                  </button>
                  <span style={{ fontSize: '12px', fontWeight: '700', color: theme === 'dark' ? '#f1f5f9' : '#1e293b', padding: '0 6px' }}>
                    {pageCourses}/{totalCoursesPages}
                  </span>
                  <button
                    type="button"
                    disabled={pageCourses >= totalCoursesPages}
                    onClick={() => setPageCourses((p) => p + 1)}
                    style={{
                      padding: '6px 12px',
                      borderRadius: '6px',
                      border: theme === 'dark' ? '1px solid #334155' : '1px solid #cbd5e1',
                      background: theme === 'dark' ? '#1e293b' : '#ffffff',
                      color: theme === 'dark' ? '#f1f5f9' : '#1e293b',
                      cursor: pageCourses < totalCoursesPages ? 'pointer' : 'not-allowed',
                      fontSize: '12px',
                      fontWeight: '600',
                      opacity: pageCourses >= totalCoursesPages ? 0.5 : 1,
                    }}
                  >
                    &gt;
                  </button>
                </div>
              </div>
            )}
          </section>
        )}

        {/* ONGLET 4 : MES DÉPENSES */}
        {activeTab === 'depenses' && (
          <section className="driver-table-section" style={{ marginTop: '16px' }}>
            <header>
              <div>
                <h2>Mes dépenses déclarées ({depenses.length})</h2>
                <p>Comptabilisées immédiatement dès saisie. Les dépenses refusées par l'admin sont déduites du total.</p>
              </div>
              <button className="deliver-btn" onClick={() => setModalDepense(true)}>
                + Ajouter une dépense
              </button>
            </header>
            <div className="driver-scroll">
              <table>
                <thead>
                  <tr>
                    <th>DATE & HEURE</th>
                    <th>MONTANT</th>
                    <th>MOTIF</th>
                    <th>JUSTIFICATIF</th>
                    <th>STATUT ADMIN</th>
                  </tr>
                </thead>
                <tbody>
                  {depenses.length === 0 ? (
                    <tr>
                      <td colSpan="5" style={{ textAlign: 'center', padding: '2rem', color: '#64748b' }}>
                        Aucune dépense enregistrée.
                      </td>
                    </tr>
                  ) : (
                    depenses.map((d) => (
                      <tr key={d.id}>
                        <td>{new Date(d.date).toLocaleString('fr-FR')}</td>
                        <td><strong>{d.montant.toLocaleString('fr-FR')} FCFA</strong></td>
                        <td>{d.motif}</td>
                        <td>
                          {d.justificatif_path ? (
                            <a
                              href={`${getServerOrigin()}${d.justificatif_path}`}
                              target="_blank"
                              rel="noreferrer"
                              style={{ color: '#ed174d', fontWeight: 600, fontSize: '11px' }}
                            >
                              Voir la photo
                            </a>
                          ) : (
                            '—'
                          )}
                        </td>
                        <td>
                          {d.statut === 'Comptée' ? (
                            <span style={{ background: '#ecfdf5', color: '#059669', padding: '4px 8px', borderRadius: 8, fontWeight: 700, fontSize: '11px' }}>
                              ✓ Comptée
                            </span>
                          ) : (
                            <span style={{ background: '#fef2f2', color: '#dc2626', padding: '4px 8px', borderRadius: 8, fontWeight: 700, fontSize: '11px' }}>
                              ✕ Refusée ({d.motif_refus || 'Non conforme'})
                            </span>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {activeTab === 'consommations' && <ConsommationsTable endpoint="/livreur/consommations" title="Mes consommations" driverScoped theme={theme} onAdd={() => setModalConsommation(true)} refreshKey={consommationRefresh} />}

        {/* ONGLET 5 : RELANCE ET SUIVI */}
        {activeTab === 'relance' && (
          <section className="driver-table-section" style={{ marginTop: '16px' }}>
            <header>
              <div>
                <h2>Module de relance & suivi des livraisons</h2>
                <p>Rappels automatisés pour les commandes du jour avant l'heure prévue et en cas de dépassement.</p>
              </div>
              <span style={{ background: '#fef2f2', color: '#dc2626', fontWeight: 700 }}>
                {relancesData.total_rappels} à relancer
              </span>
            </header>
            <div style={{ display: 'grid', gap: '12px', marginTop: '16px' }}>
              {relancesData.rappels.length === 0 ? (
                <div style={{ padding: '2rem', textAlign: 'center', background: '#f8fafc', borderRadius: '8px', color: '#64748b' }}>
                  Toutes vos livraisons sont à jour ! Aucun rappel en attente.
                </div>
              ) : (
                relancesData.rappels.map((r) => (
                  <div
                    key={r.id}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      padding: '14px 18px',
                      background: r.urgent ? '#fff5f6' : '#fff',
                      border: `1px solid ${r.urgent ? '#fecdd3' : '#e2e8f0'}`,
                      borderRadius: '10px',
                    }}
                  >
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <Clock3 size={16} color={r.urgent ? '#e11d48' : '#64748b'} />
                        <strong style={{ fontSize: '13px' }}>Commande #{r.reference} — {r.produit_nom}</strong>
                      </div>
                      <small style={{ color: '#475569', display: 'block', marginTop: '4px' }}>
                        Client : {r.destinataire_nom} · {r.adresse_livraison} · Prévue à <b>{r.heure_prevue}</b>
                      </small>
                      <span style={{ color: r.urgent ? '#e11d48' : '#059669', fontWeight: 700, fontSize: '11px' }}>
                        {r.message}
                      </span>
                    </div>

                    <div style={{ display: 'flex', gap: '8px' }}>
                      <a
                        href={`tel:${r.telephone_destinataire}`}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '6px',
                          background: '#ed174d',
                          color: '#fff',
                          padding: '8px 12px',
                          borderRadius: '8px',
                          textDecoration: 'none',
                          fontWeight: 700,
                          fontSize: '11px',
                        }}
                      >
                        <Phone size={14} /> Appeler le client
                      </a>
                    </div>
                  </div>
                ))
              )}
            </div>
          </section>
        )}

        {/* ONGLET 6 : RELEVÉ DE COMPTE */}
        {activeTab === 'messages' && (
          <CourseMessagesPage
            title="Messagerie"
            subtitle="Retrouvez vos échanges avec les partenaires au sujet de vos courses."
          />
        )}

        {activeTab === 'parametres' && (
          <section className="driver-table-section driver-settings-section" style={{ marginTop: '16px' }}>
            <header>
              <div>
                <h2>Paramètres du compte</h2>
                <p>Modifiez vos coordonnées et les informations de votre profil livreur.</p>
              </div>
            </header>
            {profileFeedback && (
              <div className={`driver-settings-feedback ${profileFeedback.type}`} role="status">
                {profileFeedback.message}
              </div>
            )}
            <form className="driver-settings-form" onSubmit={saveProfileSettings}>
              <div className="driver-settings-grid">
                <label>Nom complet
                  <input required maxLength={150} value={profileForm.nom} onChange={(e) => setProfileForm((f) => ({ ...f, nom: e.target.value }))} />
                </label>
                <label>Adresse e-mail
                  <input required type="email" value={profileForm.email} onChange={(e) => setProfileForm((f) => ({ ...f, email: e.target.value }))} />
                </label>
                <label>Téléphone (9 chiffres)
                  <input required inputMode="numeric" maxLength={14} value={profileForm.telephone} onChange={(e) => setProfileForm((f) => ({ ...f, telephone: e.target.value }))} />
                </label>
                <label>Type de véhicule
                  <select value={profileForm.type_vehicule} onChange={(e) => setProfileForm((f) => ({ ...f, type_vehicule: e.target.value }))}>
                    <option value="moto">Moto</option>
                    <option value="voiture">Voiture</option>
                    <option value="camionnette">Camionnette</option>
                    <option value="velo">Vélo</option>
                  </select>
                </label>
                <label>Numéro de permis
                  <input maxLength={100} value={profileForm.numero_permis} onChange={(e) => setProfileForm((f) => ({ ...f, numero_permis: e.target.value }))} />
                </label>
                <label>Zones de couverture
                  <input maxLength={255} placeholder="Ex. Douala Nord, Bonamoussadi" value={profileForm.zones_couverture} onChange={(e) => setProfileForm((f) => ({ ...f, zones_couverture: e.target.value }))} />
                </label>
              </div>
              <h3>Changer le mot de passe</h3>
              <p className="driver-settings-password-hint">Laissez ces champs vides si vous ne souhaitez pas le modifier.</p>
              <div className="driver-settings-grid">
                <label>Mot de passe actuel
                  <input type="password" autoComplete="current-password" value={passwordForm.mot_de_passe_actuel} onChange={(e) => setPasswordForm((f) => ({ ...f, mot_de_passe_actuel: e.target.value }))} />
                </label>
                <label>Nouveau mot de passe
                  <input type="password" autoComplete="new-password" value={passwordForm.nouveau_mot_de_passe} onChange={(e) => setPasswordForm((f) => ({ ...f, nouveau_mot_de_passe: e.target.value }))} />
                </label>
                <label>Confirmer le nouveau mot de passe
                  <input type="password" autoComplete="new-password" value={passwordForm.confirmer_mot_de_passe} onChange={(e) => setPasswordForm((f) => ({ ...f, confirmer_mot_de_passe: e.target.value }))} />
                </label>
              </div>
              <button className="driver-settings-save" type="submit" disabled={profileSaving}>
                <Save size={16} /> {profileSaving ? 'Enregistrement…' : 'Enregistrer les paramètres'}
              </button>
            </form>
          </section>
        )}

        {activeTab === 'releve' && (
          <section className="driver-table-section" style={{ marginTop: '16px' }}>
            <header>
              <div>
                <h2>Relevé de compte financier</h2>
                <p>Suivez les sommes encaissées, les dépenses, les remises et les gains réellement versés.</p>
              </div>
            </header>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '14px', margin: '16px 0' }}>
              <div style={{ padding: '16px', background: '#f8fafc', borderRadius: '10px' }}>
                <span style={{ fontSize: '11px', color: '#64748b' }}>Recouvrement encaissé</span>
                <strong style={{ display: 'block', fontSize: '20px', marginTop: '6px' }}>
                  {kpis.recouvrement_encaisse.toLocaleString('fr-FR')} FCFA
                </strong>
              </div>
              <div style={{ padding: '16px', background: '#1e293b', color: '#fff', borderRadius: '10px' }}>
                <span style={{ fontSize: '11px', color: '#cbd5e1' }}>Solde net à verser</span>
                <strong style={{ display: 'block', fontSize: '20px', marginTop: '6px', color: '#34d399' }}>
                  {kpis.montant_a_verser.toLocaleString('fr-FR')} FCFA
                </strong>
              </div>
              <div style={{ padding: '16px', background: '#ecfdf5', borderRadius: '10px', border: '1px solid #a7f3d0' }}>
                <span style={{ fontSize: '11px', color: '#047857' }}>Solde recouvrement actuel</span>
                <strong style={{ display: 'block', fontSize: '20px', marginTop: '6px', color: '#047857' }}>
                  {soldeCaisseActuel.toLocaleString('fr-FR')} FCFA
                </strong>
              </div>
            </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 9, alignItems: 'center', margin: '20px 0 12px' }}>
                <select aria-label="Période du relevé livreur" value={relevePeriod} onChange={(e) => { setRelevePeriod(e.target.value); setReleveStartDate(''); setReleveEndDate(''); }} style={{ padding: '9px 11px', border: '1px solid #cbd5e1', borderRadius: 8, background: '#fff', fontWeight: 700 }}>
                  <option value="month">Ce mois</option><option value="all">Tout l’historique</option><option value="30">30 derniers jours</option><option value="7">7 derniers jours</option><option value="custom">Période personnalisée</option>
                </select>
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: 7, padding: '5px 8px', border: '1px solid #dbe3ed', borderRadius: 8, background: '#f8fafc' }}>
                  <span style={{ fontSize: 11, fontWeight: 800, color: '#64748b' }}>Du</span>
                  <input type="date" aria-label="Début de période du relevé livreur" value={displayedReleveStart} onChange={(e) => { setRelevePeriod('custom'); setReleveStartDate(e.target.value); setReleveEndDate((current) => current || displayedReleveEnd); }} style={{ minWidth: 0, padding: 5, border: '1px solid #cbd5e1', borderRadius: 6, background: '#fff' }} />
                  <span style={{ fontSize: 11, fontWeight: 800, color: '#64748b' }}>Au</span>
                  <input type="date" aria-label="Fin de période du relevé livreur" value={displayedReleveEnd} onChange={(e) => { setRelevePeriod('custom'); setReleveStartDate((current) => current || displayedReleveStart); setReleveEndDate(e.target.value); }} style={{ minWidth: 0, padding: 5, border: '1px solid #cbd5e1', borderRadius: 6, background: '#fff' }} />
                </div>
                <input type="search" aria-label="Rechercher dans le relevé livreur" placeholder="Rechercher un mouvement, un motif..." value={releveSearch} onChange={(e) => setReleveSearch(e.target.value)} style={{ flex: '1 1 230px', minWidth: 180, padding: '9px 11px', border: '1px solid #cbd5e1', borderRadius: 8 }} />
              </div>

              <section style={{ marginTop: 16, padding: '20px', background: '#fff', borderRadius: 12, border: '1px solid #e2e8f0' }}>
                <h3 style={{ margin: '0 0 12px', fontSize: 16 }}>Récapitulatif journalier</h3>
                <p style={{ margin: '-5px 0 12px', color: '#64748b', fontSize: 11 }}>Les mouvements de chaque journée sont listés sous sa date. La recherche filtre ces lignes et les totaux du récapitulatif.</p>
                <div ref={releveSummaryScrollRef} className="driver-scroll driver-statement-scroll" style={{ margin: '0 -20px -20px' }}><table className="driver-statement-table driver-statement-summary" style={{ minWidth: 1540 }}><thead><tr><th>Date</th><th>Manœuvre</th><th>Recouvrement COD</th><th>Frais perçus</th><th>Dépenses</th><th>Remises de caisse</th><th>Commissions de courses</th><th>Gains retirés</th><th>Ajust. gains +</th><th>Ajust. gains −</th><th>Salaires versés</th><th>Solde début recouvrement</th><th>Solde fin recouvrement</th></tr></thead><tbody>
                  {releveDailyRows.length ? releveDailyRows.map((day) => day.events.map((event, index) => {
                    const salaryChange = (event.extraBalanceChanges || []).find((change) => change.type === 'salary' && change.delta !== 0);
                    const salaryEntry = event.category === 'salary' ? event.delta : salaryChange?.delta || (event.category === 'gainWithdrawal' && event.balanceType === 'salary' ? -Number(event.entryAmount || 0) : 0);
                    const isAdjustment = event.category === 'gainAdjustment';
                    const adjustmentAmount = isAdjustment ? event.movementDelta : 0;
                    const gainWithdrawal = event.category === 'gainWithdrawal' ? -(event.exitAmount || 0) : 0;
                    const commission = event.category === 'gainCommission' ? event.movementDelta : 0;
                    const recouvrement = event.category === 'cod' ? event.movementDelta : 0;
                    const frais = event.category === 'fees' ? event.movementDelta : 0;
                    const expense = event.category === 'expense' ? event.movementDelta : 0;
                    const remittance = event.category === 'remittance' ? event.movementDelta : 0;
                    const eventTime = new Date(event.date).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
                    const rowCells = <><td><small className="driver-statement-event-time">{eventTime}</small><b>{event.label}</b>{event.detail && <small>{event.detail}</small>}</td><td>{renderReleveDailyAmount(event, recouvrement, 'recouvrement')}</td><td>{renderReleveDailyAmount(event, frais, 'fees')}</td><td>{renderReleveDailyAmount(event, expense, null)}</td><td>{renderReleveDailyAmount(event, remittance, 'recouvrement')}{event.category === 'remittance' && event.balanceBefore?.fees != null && <small style={{ display: 'block', color: '#64748b' }}>Frais : {event.balanceBefore.fees.toLocaleString('fr-FR')} → {event.balanceAfter.fees.toLocaleString('fr-FR')}</small>}</td><td>{renderReleveDailyAmount(event, commission, null)}</td><td>{renderReleveDailyAmount(event, gainWithdrawal, 'totalCash')}</td><td>{renderReleveDailyAmount(event, adjustmentAmount > 0 ? adjustmentAmount : 0, 'totalCash')}</td><td>{renderReleveDailyAmount(event, adjustmentAmount < 0 ? adjustmentAmount : 0, 'totalCash')}</td><td>{renderReleveDailyAmount(event, salaryEntry, 'salary')}</td></>;
                    return <tr key={event.id} style={{ borderBottom: '1px solid #dbe3ed' }}>
                      {index === 0 && <td rowSpan={day.events.length} style={{ verticalAlign: 'top', fontWeight: 800, whiteSpace: 'nowrap', borderRight: '1px solid #e2e8f0' }}>{day.date.toLocaleDateString('fr-FR')}<small>{day.count} mouvement(s)</small></td>}
                      {rowCells}
                      {index === 0 && <td rowSpan={day.events.length} style={{ verticalAlign: 'top', whiteSpace: 'nowrap', borderLeft: '1px solid #e2e8f0' }}>{day.soldeOuverture.toLocaleString('fr-FR')} FCFA</td>}
                      {index === 0 && <td rowSpan={day.events.length} style={{ verticalAlign: 'top', fontWeight: 800, whiteSpace: 'nowrap' }}>{day.soldeCloture.toLocaleString('fr-FR')} FCFA</td>}
                    </tr>;
                  })) : <tr><td colSpan="13" style={{ textAlign: 'center' }}>Aucun mouvement pour cette période.</td></tr>}
                </tbody>{releveDailyRows.length > 0 && <tfoot><tr style={{ background: '#f1f5f9', fontWeight: 800, borderTop: '2px solid #cbd5e1' }}><td colSpan="2">Total période</td><td className="driver-money-in">+{releveTotals.cod.toLocaleString('fr-FR')}</td><td className="driver-money-in">+{releveTotals.fees.toLocaleString('fr-FR')}</td><td className="driver-money-out">−{releveTotals.expenses.toLocaleString('fr-FR')}</td><td className="driver-money-out">−{releveTotals.remises.toLocaleString('fr-FR')}</td><td>{releveTotals.commissions.toLocaleString('fr-FR')}</td><td className="driver-money-out">−{releveTotals.retraits.toLocaleString('fr-FR')}</td><td className="driver-money-in">+{releveTotals.ajustementsCredit.toLocaleString('fr-FR')}</td><td className="driver-money-out">−{releveTotals.ajustementsDebit.toLocaleString('fr-FR')}</td><td className="driver-money-in">+{releveTotals.salaires.toLocaleString('fr-FR')}</td><td>{releveTotals.soldeOuverture.toLocaleString('fr-FR')} FCFA</td><td>{releveTotals.soldeCloture.toLocaleString('fr-FR')} FCFA</td></tr></tfoot>}</table></div>
              </section>

          </section>
        )}

        {activeTab === 'versements' && (
          <section className="driver-table-section" style={{ marginTop: 16 }}>
            <header><div><h2>Versements de mes caisses</h2><p>Demandez le dépôt du montant à verser après déduction des dépenses validées.</p></div></header>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(170px,1fr))', gap: 12, margin: '16px 0' }}>
              <div style={{ padding: 14, background: '#eff6ff', borderRadius: 10 }}><small>Montant à verser</small><b style={{ display: 'block', fontSize: 20 }}>{Number(kpis.montant_a_verser).toLocaleString('fr-FR')} FCFA</b></div>
              <div style={{ padding: 14, background: '#ecfdf5', borderRadius: 10 }}><small>Dépenses validées</small><b style={{ display: 'block', fontSize: 20 }}>{Number(kpis.total_depenses).toLocaleString('fr-FR')} FCFA</b></div>
            </div>
            <form onSubmit={handleDemandeVersementCaisse} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(190px,1fr))', gap: 12, padding: 16, border: '1px solid #e2e8f0', borderRadius: 10 }}>
              <label>Somme remise (FCFA)<input type="number" min="0" max={Math.max(0, Number(kpis.montant_a_verser))} value={versementForm.montant_recouvrement} onChange={(e) => setVersementForm((form) => ({ ...form, montant_recouvrement: e.target.value }))} placeholder={String(Math.max(0, Number(kpis.montant_a_verser)))} style={{ display: 'block', width: '100%', padding: 10, marginTop: 5, border: '1px solid #cbd5e1', borderRadius: 8 }} /></label>
              <button disabled={versementSubmitting || Number(kpis.montant_a_verser) <= 0} style={{ alignSelf: 'end', padding: 11, border: 0, borderRadius: 8, background: '#0284c7', color: '#fff', fontWeight: 800 }}>{versementSubmitting ? 'Envoi…' : 'Demander le versement'}</button>
            </form>
            <div className="driver-scroll" style={{ marginTop: 18 }}><table><thead><tr><th>DEMANDE</th><th>RECOUVREMENT</th><th>FRAIS</th><th>NET VERSÉ</th><th>VALIDATION</th><th>STATUT / MOTIF</th></tr></thead><tbody>
              {versementsCaisse.map((versement) => <tr key={versement.id}><td>{new Date(versement.date_demande).toLocaleString('fr-FR')}</td><td>{Number(versement.montant_recouvrement).toLocaleString('fr-FR')} FCFA</td><td>{Number(versement.montant_frais).toLocaleString('fr-FR')} FCFA</td><td>{Number(versement.montant_net).toLocaleString('fr-FR')} FCFA</td><td>{versement.date_validation ? new Date(versement.date_validation).toLocaleString('fr-FR') : '—'}</td><td>{versement.statut === 'valide' ? 'Validé' : versement.statut === 'refuse' ? `Refusé : ${versement.motif_refus || ''}` : 'En attente'}</td></tr>)}
              {!versementsCaisse.length && <tr><td colSpan="6">Aucune demande de versement enregistrée.</td></tr>}
            </tbody></table></div>
          </section>
        )}

        {/* ONGLET 7 : MON SALAIRE */}
        {activeTab === 'salaire' && (
          <section className="driver-table-section" style={{ marginTop: '16px' }}>
            <ImageLightboxModal isOpen={Boolean(versementCapture)} src={versementCapture} onClose={() => setVersementCapture(null)} />
            <header>
              <div>
                <h2>Mon salaire & Historique des versements</h2>
                <p>La caisse salaire augmente lorsqu’un versement est payé par l’administration.</p>
              </div>
            </header>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(190px,1fr))', gap: 12, margin: '16px 0' }}>
              <div style={{ padding: 18, background: '#ecfdf5', borderRadius: 10, border: '1px solid #a7f3d0' }}><span style={{ fontSize: 11, color: '#065f46', fontWeight: 700 }}>CAISSE SALAIRE DISPONIBLE</span><strong style={{ display: 'block', fontSize: 24, color: '#047857', marginTop: 4 }}>{Number(salaireData.salaire_disponible || 0).toLocaleString('fr-FR')} FCFA</strong></div>
              <div style={{ padding: 18, background: '#eff6ff', borderRadius: 10, border: '1px solid #bfdbfe' }}><span style={{ fontSize: 11, color: '#1d4ed8', fontWeight: 700 }}>SOLDE CUMULÉ NET DES COMMISSIONS</span><strong style={{ display: 'block', fontSize: 24, color: Number(commissionsData?.total_commissions ?? chauffeur.solde_commissions ?? dashboardData?.chauffeur?.solde_commissions ?? 0) < 0 ? '#dc2626' : '#1d4ed8', marginTop: 4 }}>{Number(commissionsData?.total_commissions ?? chauffeur.solde_commissions ?? dashboardData?.chauffeur?.solde_commissions ?? 0).toLocaleString('fr-FR')} FCFA</strong></div>
              <div style={{ padding: 18, background: '#fff7ed', border: '1px solid #fed7aa', borderRadius: 10 }}><span style={{ fontSize: 11, color: '#c2410c', fontWeight: 700 }}>TOTAL À PAYER CE MOIS</span><strong style={{ display: 'block', fontSize: 24, color: '#c2410c', marginTop: 4 }}>{Math.max(0, Number(salaireData.salaire_disponible || 0) + Number(commissionsData?.total_commissions ?? chauffeur.solde_commissions ?? dashboardData?.chauffeur?.solde_commissions ?? 0)).toLocaleString('fr-FR')} FCFA</strong><button
  type="button"
              onClick={() => { setRetraitCommissionError(''); setModalRetraitCommission(true); }}
  style={{
    marginTop: 10,
    width: '100%',
    padding: '9px 14px',
    background: 'linear-gradient(135deg, #ea580c 0%, #c2410c 100%)',
    color: '#ffffff',
    border: 'none',
    borderRadius: '8px',
    fontWeight: 800,
    fontSize: '12px',
    cursor: 'pointer',
    boxShadow: '0 2px 6px rgba(194, 65, 12, 0.25)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: '6px',
    transition: 'transform 0.15s, box-shadow 0.15s'
  }}
>
  <WalletCards size={15} /> Demander un retrait global
</button></div>
            </div>
            <small style={{ color: '#059669' }}>Total salaire déjà perçu : {Number(salaireData.total_verse || 0).toLocaleString('fr-FR')} FCFA</small>

            <h3>Historique des versements</h3>
            {salaireLoadError && <div role="alert" style={{ margin: '8px 0 12px', padding: '10px 12px', borderRadius: 8, background: '#fff7ed', border: '1px solid #fed7aa', color: '#9a3412', fontSize: 12, lineHeight: 1.45 }}>Impossible de charger l’historique des versements. La base doit être mise à jour pour prendre en charge les reçus; relancez la migration du backend puis rechargez la page.</div>}
            <div className="driver-scroll">
              <table>
                <thead>
                  <tr>
                    <th>DATE DE VERSEMENT</th>
                    <th>MONTANT</th>
                    <th>PÉRIODE</th>
                    <th>MODE DE PAIEMENT</th>
                    <th>CAPTURE / REÇU</th>
                    <th>STATUT</th>
                  </tr>
                </thead>
                <tbody>
                  {salaireData.versements.length === 0 ? (
                    <tr>
                      <td colSpan="6" style={{ textAlign: 'center', padding: '1.5rem', color: '#64748b' }}>
                        Aucun versement enregistré pour le moment.
                      </td>
                    </tr>
                  ) : (
                    salaireData.versements.map((v) => (
                      <tr key={v.id}>
                        <td>{new Date(v.date_versement).toLocaleDateString('fr-FR')}</td>
                        <td><strong>{Number(v.montant).toLocaleString('fr-FR')} FCFA</strong></td>
                        <td>{v.periode || 'Mois en cours'}</td>
                        <td>{v.mode_paiement}</td>
                        <td>{v.justificatif_path ? <ProductImage src={v.justificatif_path} alt="Capture du reçu de salaire" onClick={setVersementCapture} style={{ display: 'block', width: 52, height: 52, objectFit: 'cover', borderRadius: 6, border: '1px solid #cbd5e1' }} /> : <span style={{ color: '#94a3b8' }}>Aucun reçu</span>}</td>
                        <td>
                          <span style={{ background: '#ecfdf5', color: '#059669', padding: '4px 8px', borderRadius: 8, fontWeight: 700 }}>
                            {v.statut}
                          </span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* ONGLET 8 : MES COMMISSIONS */}
        {activeTab === 'commissions' && (
          <section className="driver-table-section" style={{ marginTop: '16px' }}>
            <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
              <div>
                <h2>Mes commissions & Retraits de gains</h2>
                <p>Commissions acquises sur vos livraisons réussies et historique des virements demandés.</p>
              </div>
              <button
                type="button"
                onClick={() => { loadSalaire(); setRetraitCommissionError(''); setModalRetraitCommission(true); }}
                style={{
                  background: '#059669',
                  color: '#ffffff',
                  border: 'none',
                  borderRadius: '8px',
                  padding: '9px 16px',
                  fontWeight: '700',
                  fontSize: '13px',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  cursor: 'pointer',
                  boxShadow: '0 2px 6px rgba(5, 150, 105, 0.3)',
                }}
              >
                <Banknote size={16} /> Demander un retrait
              </button>
            </header>

            {/* 2 CARTES COMMISSIONS */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '14px', padding: '16px' }}>
              <div style={{ padding: '18px', background: '#eff6ff', borderRadius: '10px', border: '1px solid #bfdbfe' }}>
                <span style={{ fontSize: '11px', color: '#1e40af', fontWeight: 700, textTransform: 'uppercase' }}>
                  Commission par course livrée
                </span>
                <strong style={{ display: 'block', fontSize: '24px', color: '#1d4ed8', marginTop: '4px' }}>
                  {Number(commissionsData.commission_fixe_par_course || chauffeur.commission_fixe || 500).toLocaleString('fr-FR')} FCFA
                </strong>
                <small style={{ color: '#2563eb' }}>
                  Option commission : <b>{chauffeur.commission_active !== false ? '🟢 Active' : '⚪ Inactive'}</b>
                </small>
              </div>

              <div style={{ padding: '18px', background: '#ecfdf5', borderRadius: '10px', border: '1px solid #a7f3d0' }}>
                <span style={{ fontSize: '11px', color: '#065f46', fontWeight: 700, textTransform: 'uppercase' }}>
                  Solde de commissions disponible
                </span>
                <strong style={{ display: 'block', fontSize: '24px', color: '#059669', marginTop: '4px' }}>
                  {Number(commissionsData?.total_commissions ?? chauffeur.solde_commissions ?? dashboardData?.chauffeur?.solde_commissions ?? 0).toLocaleString('fr-FR')} FCFA
                </strong>
                <small style={{ color: '#047857' }}>
                  Total commissions cumulées : {commissionsData.total_commissions.toLocaleString('fr-FR')} FCFA
                </small>
              </div>
            </div>

            {/* HISTORIQUE DES RETRAITS DEMANDÉS */}
            <div style={{ padding: '0 16px 16px' }}>
              <h3 style={{ fontSize: '15px', color: '#0f172a', marginBottom: '10px' }}>Historique de mes demandes de retraits</h3>
              <div className="driver-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>DEMANDE / VALIDATION</th>
                      <th>MONTANT</th>
                      <th>SOLDE AVANT / APRÈS</th>
                      <th>CANAL DE PAIEMENT</th>
                      <th>STATUT</th>
                      <th>RÉFÉRENCE / MOTIF</th>
                    </tr>
                  </thead>
                  <tbody>
                    {retraitsCommissions.length === 0 ? (
                      <tr>
                        <td colSpan="6" style={{ textAlign: 'center', padding: '1.5rem', color: '#64748b' }}>
                          Aucune demande de retrait effectuée pour le moment.
                        </td>
                      </tr>
                    ) : (
                      retraitsCommissions.map((r) => (
                        <tr key={r.id}>
                          <td>{new Date(r.created_at).toLocaleString('fr-FR')}<small style={{ display: 'block', color: '#64748b' }}>Demandé</small>{r.date_validation && <small style={{ display: 'block', color: '#059669' }}>Validé {new Date(r.date_validation).toLocaleString('fr-FR')}</small>}</td>
                          <td><strong style={{ color: '#059669' }}>{Number(r.montant).toLocaleString('fr-FR')} FCFA</strong></td>
                          <td>{r.solde_avant == null ? '—' : `${Number(r.solde_avant).toLocaleString('fr-FR')} FCFA`}<small style={{ display: 'block', color: '#64748b' }}>Après : {r.solde_apres == null ? '—' : `${Number(r.solde_apres).toLocaleString('fr-FR')} FCFA`}</small></td>
                          <td>{r.motif || 'Mobile Money'}</td>
                          <td>
                            {r.statut === 'valide' ? (
                              <span style={{ background: '#ecfdf5', color: '#059669', padding: '4px 8px', borderRadius: 6, fontWeight: 700, fontSize: '11px' }}>
                                ✓ Validé & Envoyé
                              </span>
                            ) : r.statut === 'en_attente' ? (
                              <span style={{ background: '#fef3c7', color: '#d97706', padding: '4px 8px', borderRadius: 6, fontWeight: 700, fontSize: '11px' }}>
                                ● En attente Dispatch
                              </span>
                            ) : (
                              <span style={{ background: '#fee2e2', color: '#dc2626', padding: '4px 8px', borderRadius: 6, fontWeight: 700, fontSize: '11px' }}>
                                ✕ Refusé ({r.motif_refus || 'Non précisé'})
                              </span>
                            )}
                          </td>
                          <td><small>{r.motif_refus ? `Motif refus : ${r.motif_refus}` : 'Traité par le service financier'}</small></td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* DÉTAIL DES COMMISSIONS GAGNÉES PAR LIVRAISON */}
            {commissionsData.commissions && commissionsData.commissions.length > 0 && (
              <div style={{ padding: '0 16px 16px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}><h3 style={{ fontSize: '15px', color: '#0f172a', marginBottom: '10px' }}>Détail des commissions par course</h3><label className="driver-mobile-hide-date driver-commission-date-filter" style={{ alignItems: "center", gap: 6, fontSize: 13, color: "#475569", fontWeight: 600 }}>Jour <input type="date" value={commissionDateFilter} onChange={(e) => setCommissionDateFilter(e.target.value)} style={{ padding: '4px 8px', borderRadius: 6, border: '1px solid #cbd5e1', fontSize: 12 }} /></label></div>
                <div className="driver-scroll">
                  <table>
                    <thead>
                      <tr>
                        <th>DATE</th>
                        <th>COMMANDE / PRODUIT / NOTES</th>
                        <th>MONTANT COMMISSION</th>
                        <th>STATUT</th>
                      </tr>
                    </thead>
                    <tbody>
                      {commissionsData.commissions.filter((comm) => !commissionDateFilter || getLocalDateKey(new Date(comm.date)) === commissionDateFilter).map((comm) => (
                        <tr key={comm.id}>
                          <td>{new Date(comm.date).toLocaleString('fr-FR')}</td>
                          <td><b>{comm.livraison?.numero_suivi || (comm.livraison?.reference ? formatOrderRef(comm.livraison.reference) : '—')}</b><small style={{ display: 'block' }}>{comm.livraison?.produit_nom || 'Produit non renseigné'} · {comm.notes || 'Commission course'}</small></td>
                          <td><strong style={{ color: Number(comm.montant) < 0 ? '#dc2626' : '#0284c7' }}>{Number(comm.montant) > 0 ? '+' : ''}{Number(comm.montant).toLocaleString('fr-FR')} FCFA</strong></td>
                          <td>
                            <span style={{ background: '#ecfdf5', color: '#059669', padding: '3px 7px', borderRadius: 6, fontWeight: 700, fontSize: '11px' }}>
                              {Number(comm.montant) < 0 ? 'Déduit' : 'Crédité'}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
            <div style={{ padding: '0 16px 16px' }}>
              <h3 style={{ fontSize: 15, color: '#0f172a' }}>Primes, déductions et retraits · soldes avant/après</h3>
              <div className="driver-scroll"><table><thead><tr><th>DATE / HEURE</th><th>OPÉRATION / MOTIF</th><th>AVANT</th><th>MONTANT</th><th>APRÈS</th></tr></thead><tbody>
                {(commissionsData.historique_solde || []).filter((item) => !commissionDateFilter || getLocalDateKey(new Date(item.date)) === commissionDateFilter).map((item) => <tr key={item.id}><td>{new Date(item.date).toLocaleString('fr-FR')}</td><td>{item.type}{item.reference ? ` · #${item.reference}` : ''}{item.produit ? ` · ${item.produit}` : ''}<small style={{ display: 'block' }}>{item.motif || '—'}</small></td><td>{Number(item.avant).toLocaleString('fr-FR')} FCFA</td><td style={{ color: item.montant < 0 ? '#dc2626' : '#059669', fontWeight: 800 }}>{item.montant > 0 ? '+' : ''}{Number(item.montant).toLocaleString('fr-FR')} FCFA</td><td>{Number(item.apres).toLocaleString('fr-FR')} FCFA</td></tr>)}
                {!(commissionsData.historique_solde || []).some((item) => !commissionDateFilter || getLocalDateKey(new Date(item.date)) === commissionDateFilter) && <tr><td colSpan="5" style={{ textAlign: 'center', padding: 16 }}>Aucune opération sur cette date.</td></tr>}
              </tbody></table></div>
            </div>
          </section>
        )}

        {previewImage && (
          <div className="driver-image-lightbox" role="dialog" aria-modal="true" aria-label="Photo agrandie" onClick={() => setPreviewImage(null)}>
            <button type="button" className="driver-image-lightbox-close" onClick={() => setPreviewImage(null)} aria-label="Fermer la photo"><X size={24} /></button>
            <img src={previewImage.url} crossOrigin="anonymous" alt={previewImage.alt} onClick={(event) => event.stopPropagation()} />
          </div>
        )}

        {/* Barre d'outils mobile */}
        <DashboardMobileTools
          showSupport={false}
          items={[
            {
              icon: LayoutDashboard,
              label: 'Accueil',
              active: activeTab === 'accueil',
              onClick: () => setActiveTab('accueil'),
            },
            {
              icon: Bike,
              label: 'Courses',
              active: activeTab === 'courses',
              onClick: () => setActiveTab('courses'),
            },
            {
              icon: WalletCards,
              label: 'Mon salaire',
              active: activeTab === 'salaire',
              onClick: () => setActiveTab('salaire'),
            },
            {
              icon: Settings,
              label: 'Paramètres',
              active: activeTab === 'parametres',
              onClick: () => setActiveTab('parametres'),
            },
            {
              icon: Menu,
              label: 'Menu',
              onClick: () => setDrawer(true),
            },
          ]}
        />
      </main>

      {/* MODALE 1 : CONFIRMER LIVRAISON */}
      {modalConfirmer && (
        <div className="driver-expense-overlay">
          <form className="driver-expense-form" onSubmit={handleValiderLivraison}>
            <button type="button" className="driver-expense-close" onClick={() => setModalConfirmer(null)}>
              <X />
            </button>
            <h2>Confirmer la livraison</h2>
            <p>Commande #{modalConfirmer.numero_suivi} · {modalConfirmer.produit_nom}</p>
            {errorMsg && <div className="driver-expense-error">{errorMsg}</div>}

            <label>
              Montant COD encaissé chez le client
              <input
                type="text"
                disabled
                value={`${Number(modalConfirmer.montant_recuperer || 0).toLocaleString('fr-FR')} FCFA`}
              />
            </label>

            <button className="deliver-btn" type="submit" disabled={confirmingDelivery} style={{ padding: '12px', justifyContent: 'center', opacity: confirmingDelivery ? .65 : 1 }}>
              {confirmingDelivery ? 'Confirmation en cours…' : 'Confirmer la livraison'}
            </button>
          </form>
        </div>
      )}

      {/* MODALE 2 : DÉCLARER NON LIVRÉE */}
      {modalNonLivree && (
        <div className="driver-expense-overlay">
          <form className="driver-expense-form" onSubmit={handleDeclarerNonLivree}>
            <button type="button" className="driver-expense-close" onClick={() => setModalNonLivree(null)}>
              <X />
            </button>
            <h2 style={{ color: '#dc2626' }}>Déclarer non livrée</h2>
            <p>Commande #{modalNonLivree.numero_suivi}</p>
            {errorMsg && <div className="driver-expense-error">{errorMsg}</div>}

            <label>
              Motif obligatoire du refus ou de l'échec *
              <select
                required
                value={motifNonLivraison}
                onChange={(e) => setMotifNonLivraison(e.target.value)}
                style={{ padding: '10px', borderRadius: '8px', border: '1px solid #d1d5db', fontFamily: 'inherit' }}
              >
                <option value="Client absent au rendez-vous">Client absent au rendez-vous</option>
                <option value="Client injoignable après plusieurs appels">Client injoignable après plusieurs appels</option>
                <option value="Adresse introuvable ou incorrecte">Adresse introuvable ou incorrecte</option>
                <option value="Client refuse le produit ou le prix">Client refuse le produit ou le prix</option>
                <option value="Client demande de reporter la livraison">Client demande de reporter la livraison</option>
              </select>
            </label>

            <button
              type="submit"
              style={{
                background: '#dc2626',
                color: '#fff',
                padding: '12px',
                borderRadius: '8px',
                border: 0,
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              Confirmer l'échec & notifier le partenaire
            </button>
          </form>
        </div>
      )}

      {/* MODALE 3 : MODIFIER LES FRAIS */}
      {modalModifierFrais && (
        <div className="driver-expense-overlay">
          <form className="driver-expense-form" onSubmit={handleModifierFrais}>
            <button type="button" className="driver-expense-close" onClick={() => setModalModifierFrais(null)}>
              <X />
            </button>
            <h2>Modifier les frais de livraison</h2>
            <p>Course #{modalModifierFrais.numero_suivi}. Modification tracée en historique.</p>
            {errorMsg && <div className="driver-expense-error">{errorMsg}</div>}

            <label>
              Nouveau montant des frais (FCFA) *
              <input
                type="number"
                min="0"
                required
                value={fraisAjustes}
                onChange={(e) => setFraisAjustes(e.target.value)}
              />
            </label>

            <button className="deliver-btn" type="submit" style={{ padding: '12px', justifyContent: 'center' }}>
              Enregistrer la modification
            </button>
          </form>
        </div>
      )}

      {/* MODALE 4 : MES CONSOMMATIONS */}
      {modalConsommation && (
        <div className="driver-expense-overlay">
          <form className="driver-expense-form driver-consumption-form" onSubmit={handleSaveConsommation}>
            <button type="button" className="driver-expense-close" onClick={() => setModalConsommation(false)}>
              <X />
            </button>
            <h2>Consignation journalière moto</h2>
            <p>Moto électrique #{chauffeur.moto_matricule} · Date et heure automatiques.</p>
            {errorMsg && <div className="driver-expense-error">{errorMsg}</div>}

            <div className="driver-consumption-fields">
              <label>
                Km Départ
                <input
                  type="number"
                  placeholder="Ex. 1420"
                  value={formConso.km_depart}
                  onChange={(e) => setFormConso({ ...formConso, km_depart: e.target.value })}
                />
              </label>
              <label>
                Km Arrivée
                <input
                  type="number"
                  placeholder="Ex. 1485"
                  value={formConso.km_arrivee}
                  onChange={(e) => setFormConso({ ...formConso, km_arrivee: e.target.value })}
                />
              </label>
            </div>

            <div className="driver-consumption-fields">
              <label>
                Batterie Départ (%)
                <input
                  type="number"
                  max="100"
                  min="0"
                  value={formConso.bat_depart}
                  onChange={(e) => setFormConso({ ...formConso, bat_depart: e.target.value })}
                />
              </label>
              <label>
                Batterie Arrivée (%)
                <input
                  type="number"
                  max="100"
                  min="0"
                  value={formConso.bat_arrivee}
                  onChange={(e) => setFormConso({ ...formConso, bat_arrivee: e.target.value })}
                />
              </label>
            </div>

            <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={formConso.recharge}
                onChange={(e) => setFormConso({ ...formConso, recharge: e.target.checked })}
              />
              Recharge effectuée pendant la tournée
            </label>

            {formConso.recharge && (
              <label>
                Coût de la recharge (FCFA)
                <input
                  type="number"
                  placeholder="Ex. 1500"
                  value={formConso.montant_recharge}
                  onChange={(e) => setFormConso({ ...formConso, montant_recharge: e.target.value })}
                />
              </label>
            )}

            <button className="deliver-btn" type="submit" style={{ padding: '12px', justifyContent: 'center' }}>
              Enregistrer la consommation
            </button>
          </form>
        </div>
      )}

      {/* MODALE 5 : MES DÉPENSES */}
      {modalDepense && (
        <div className="driver-expense-overlay">
          <form className="driver-expense-form" onSubmit={handleSaveDepense}>
            <button type="button" className="driver-expense-close" onClick={() => setModalDepense(false)}>
              <X />
            </button>
            <h2>Ajouter une dépense justifiée</h2>
            <p>Comptabilisée immédiatement dans vos dépenses.</p>
            {errorMsg && <div className="driver-expense-error">{errorMsg}</div>}

            <label>
              Montant (FCFA) *
              <input
                type="number"
                min="1"
                required
                placeholder="Ex. 1200"
                value={formDepense.montant}
                onChange={(e) => setFormDepense({ ...formDepense, montant: e.target.value })}
              />
            </label>

            <label>
              Motif de la dépense *
              <input
                required
                placeholder="Ex. Recharge moto, stationnement marché Bonamoussadi"
                value={formDepense.motif}
                onChange={(e) => setFormDepense({ ...formDepense, motif: e.target.value })}
              />
            </label>

            <label>
              Photo justificative *
              <input
                type="file"
                required
                accept="image/*"
                onChange={(e) => setFormDepense({ ...formDepense, justificatif: e.target.files?.[0] || null })}
              />
            </label>

            <button className="deliver-btn" type="submit" style={{ padding: '12px', justifyContent: 'center' }}>
              Enregistrer la dépense
            </button>
          </form>
        </div>
      )}

      {/* MODALE 6 : TRANSMETTRE COMMANDE À UN AUTRE LIVREUR */}
      {modalTransmettre && (
        <div className="driver-expense-overlay">
          <form className="driver-expense-form" onSubmit={handleConfirmTransmettre} style={{ maxWidth: '540px', width: '92%' }}>
            <button type="button" className="driver-expense-close" onClick={() => setModalTransmettre(null)}>
              <X />
            </button>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '8px' }}>
              <div style={{ width: 38, height: 38, borderRadius: '50%', background: '#e0f2fe', color: '#0284c7', display: 'grid', placeItems: 'center' }}>
                <Share2 size={20} />
              </div>
              <div>
                <h2 style={{ margin: 0, fontSize: '18px', color: '#0f172a' }}>Transmettre la commande</h2>
                <p style={{ margin: 0, fontSize: '12px', color: '#64748b' }}>
                  Passation de course #{formatOrderRef(modalTransmettre.numero_suivi)} · {modalTransmettre.produit_nom}
                </p>
              </div>
            </div>

            {errorMsg && <div className="driver-expense-error">{errorMsg}</div>}

            {/* Récap commande */}
            <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '10px', padding: '12px', margin: '10px 0', fontSize: '13px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '4px' }}>
                <span style={{ color: '#64748b' }}>Client destinataire :</span>
                <b style={{ color: '#1e293b' }}>{modalTransmettre.nom_destinataire} ({modalTransmettre.telephone_destinataire})</b>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '4px' }}>
                <span style={{ color: '#64748b' }}>Montant COD à encaisser :</span>
                <b style={{ color: '#059669' }}>{Number(modalTransmettre.montant_recuperer || 0).toLocaleString('fr-FR')} FCFA</b>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: '#64748b' }}>Destination :</span>
                <span style={{ color: '#334155' }}>{modalTransmettre.adresse_livraison || modalTransmettre.ville_destination || 'Douala'}</span>
              </div>
            </div>

            {/* Choix du livreur destinataire */}
            <label style={{ fontWeight: '700', fontSize: '13px', color: '#334155', display: 'block', marginTop: '10px' }}>
              Sélectionner le livreur qui prend le relais *
              {loadingCollegues ? (
                <div style={{ padding: '10px', color: '#64748b', fontSize: '12px' }}>Chargement des collègues disponibles…</div>
              ) : (
                <select
                  required
                  value={formTransmettre.nouveau_livreur_id}
                  onChange={(e) => setFormTransmettre({ ...formTransmettre, nouveau_livreur_id: e.target.value })}
                  style={{
                    width: '100%',
                    padding: '11px',
                    borderRadius: '8px',
                    border: '2px solid #0284c7',
                    marginTop: '6px',
                    fontFamily: 'inherit',
                    fontSize: '13px',
                    background: '#ffffff',
                  }}
                >
                  <option value="">-- Choisir un livreur disponible --</option>
                  <option value="dispatch" style={{ fontWeight: 'bold', color: '#d97706' }}>
                    🏢 Remettre au Dispatch central (en attente de réattribution)
                  </option>
                  {collegues.map((col) => (
                    <option key={col.id} value={col.id}>
                      {col.disponible ? '🟢' : '⚪'} {col.nom} — {col.zone_affectee || 'Douala'} {col.telephone ? `(${col.telephone})` : ''} {col.moto_matricule ? `[${col.moto_matricule}]` : ''}
                    </option>
                  ))}
                </select>
              )}
              {!loadingCollegues && colleguesError && (
                <span role="alert" style={{ display: 'block', marginTop: '7px', color: '#b91c1c', fontSize: '12px', fontWeight: 500 }}>
                  {colleguesError}{' '}
                  <button type="button" onClick={fetchCollegues} style={{ border: 0, padding: 0, background: 'none', color: '#0369a1', font: 'inherit', fontWeight: 700, textDecoration: 'underline', cursor: 'pointer' }}>
                    Réessayer
                  </button>
                </span>
              )}
              {!loadingCollegues && !colleguesError && collegues.length === 0 && (
                <span style={{ display: 'block', marginTop: '5px', color: '#64748b', fontSize: '12px', fontWeight: 500 }}>
                  Aucun autre livreur actif n’est disponible pour le moment.
                </span>
              )}
            </label>

            {/* Motif du transfert */}
            <label style={{ fontWeight: '700', fontSize: '13px', color: '#334155', display: 'block', marginTop: '12px' }}>
              Motif de la transmission *
              <select
                required
                value={formTransmettre.motif}
                onChange={(e) => setFormTransmettre({ ...formTransmettre, motif: e.target.value })}
                style={{
                  width: '100%',
                  padding: '10px',
                  borderRadius: '8px',
                  border: '1px solid #cbd5e1',
                  marginTop: '6px',
                  fontFamily: 'inherit',
                  fontSize: '13px',
                }}
              >
                <option value="Panne de moto / véhicule">Panne de moto / véhicule</option>
                <option value="Empêchement personnel / Urgence">Empêchement personnel / Urgence</option>
                <option value="Hors de ma zone de livraison">Hors de ma zone de livraison</option>
                <option value="Surcharge de livraisons sur ma tournée">Surcharge de livraisons sur ma tournée</option>
                <option value="Batterie / Carburant insuffisant">Batterie / Carburant insuffisant</option>
                <option value="Autre motif">Autre motif (préciser ci-dessous)</option>
              </select>
            </label>

            {formTransmettre.motif === 'Autre motif' && (
              <label style={{ display: 'block', marginTop: '8px' }}>
                Précisez le motif :
                <input
                  type="text"
                  required
                  placeholder="Ex: Crevaison roue arrière à Akwa"
                  value={formTransmettre.motif_custom}
                  onChange={(e) => setFormTransmettre({ ...formTransmettre, motif_custom: e.target.value })}
                  style={{
                    width: '100%',
                    padding: '9px 12px',
                    borderRadius: '8px',
                    border: '1px solid #cbd5e1',
                    marginTop: '4px',
                    fontSize: '13px',
                  }}
                />
              </label>
            )}

            <div style={{ background: '#ecfdf5', border: '1px solid #a7f3d0', borderRadius: '8px', padding: '10px 12px', margin: '14px 0 6px', fontSize: '12px', color: '#065f46' }}>
              ℹ️ Dès la validation, la course et le colis seront immédiatement transférés au livreur choisi. Le Dispatch et le Partenaire seront notifiés en temps réel.
            </div>

            <div style={{ display: 'flex', gap: '10px', marginTop: '16px' }}>
              <button
                type="button"
                onClick={() => setModalTransmettre(null)}
                style={{
                  flex: 1,
                  padding: '11px',
                  borderRadius: '8px',
                  border: '1px solid #cbd5e1',
                  background: '#ffffff',
                  color: '#475569',
                  fontWeight: '700',
                  cursor: 'pointer',
                }}
              >
                Annuler
              </button>
              <button
                type="submit"
                disabled={submittingTransmettre}
                style={{
                  flex: 2,
                  padding: '11px',
                  borderRadius: '8px',
                  border: 'none',
                  background: '#0284c7',
                  color: '#ffffff',
                  fontWeight: '700',
                  cursor: submittingTransmettre ? 'not-allowed' : 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '6px',
                }}
              >
                <Share2 size={16} />
                {submittingTransmettre ? 'Transmission en cours…' : 'Confirmer la transmission'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODALE 7 : DÉPANNER UN COLLÈGUE (TRANSFERT DE STOCK EMBARQUÉ) */}
      {modalTransfertStock && (
        <div className="driver-expense-overlay">
          <form className="driver-expense-form" onSubmit={handleDemandeTransfertStock} style={{ maxWidth: '500px', width: '92%' }}>
            <button type="button" className="driver-expense-close" onClick={() => setModalTransfertStock(false)}>
              <X />
            </button>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '8px' }}>
              <div style={{ width: 38, height: 38, borderRadius: '50%', background: '#e0f2fe', color: '#0284c7', display: 'grid', placeItems: 'center' }}>
                <ArrowLeftRight size={20} />
              </div>
              <div>
                <h2 style={{ margin: 0, fontSize: '18px', color: '#0f172a' }}>Transférer du stock à un collègue</h2>
                <p style={{ margin: 0, fontSize: '12px', color: '#64748b' }}>Dépannage d'un collègue avec vos articles en stock embarqué</p>
              </div>
            </div>

            <label style={{ fontWeight: '700', fontSize: '13px', color: '#334155', display: 'block', marginTop: '12px' }}>
              Choisir le collègue destinataire *
              <select
                required
                value={formTransfertStock.destinataire_livreur_id}
                onChange={(e) => setFormTransfertStock({ ...formTransfertStock, destinataire_livreur_id: e.target.value })}
                style={{ width: '100%', padding: '10px', borderRadius: '8px', border: '1px solid #cbd5e1', marginTop: '6px', fontSize: '13px' }}
              >
                <option value="">-- Sélectionner un collègue --</option>
                {collegues
                  .filter((c) => Number(c.id) !== Number(chauffeur.id))
                  .map((col) => (
                    <option key={col.id} value={col.id}>
                      {col.nom} ({col.zone_affectee || 'Douala'}) {col.telephone ? `· ${col.telephone}` : ''}
                    </option>
                  ))}
              </select>
            </label>

            <label style={{ fontWeight: '700', fontSize: '13px', color: '#334155', display: 'block', marginTop: '10px' }}>
              Choisir l'article à transférer *
              <select
                required
                value={formTransfertStock.stock_id}
                onChange={(e) => setFormTransfertStock({ ...formTransfertStock, stock_id: e.target.value })}
                style={{ width: '100%', padding: '10px', borderRadius: '8px', border: '1px solid #cbd5e1', marginTop: '6px', fontSize: '13px' }}
              >
                <option value="">-- Sélectionner dans mon stock embarqué --</option>
                {stockEmbarque.map((se) => (
                  <option key={se.id} value={se.stock_id}>
                    {se.stock?.nom_article || se.stock?.nom_produit || 'Article'} (Dispo : {se.quantite} unité(s))
                  </option>
                ))}
              </select>
            </label>

            <label style={{ fontWeight: '700', fontSize: '13px', color: '#334155', display: 'block', marginTop: '10px' }}>
              Quantité à transférer *
              <input
                type="number"
                min="1"
                required
                value={formTransfertStock.quantite}
                onChange={(e) => setFormTransfertStock({ ...formTransfertStock, quantite: parseInt(e.target.value, 10) || 1 })}
                style={{ width: '100%', padding: '10px', borderRadius: '8px', border: '1px solid #cbd5e1', marginTop: '6px', fontSize: '13px' }}
              />
            </label>

            <label style={{ fontWeight: '700', fontSize: '13px', color: '#334155', display: 'block', marginTop: '10px' }}>
              Motif du transfert (facultatif)
              <input
                type="text"
                placeholder="Ex. Dépannage urgent course Akwa"
                value={formTransfertStock.motif}
                onChange={(e) => setFormTransfertStock({ ...formTransfertStock, motif: e.target.value })}
                style={{ width: '100%', padding: '10px', borderRadius: '8px', border: '1px solid #cbd5e1', marginTop: '6px', fontSize: '13px' }}
              />
            </label>

            <div style={{ background: '#eff6ff', border: '1px solid #bfdbfe', borderRadius: '8px', padding: '10px', margin: '12px 0 6px', fontSize: '12px', color: '#1e40af' }}>
              ℹ️ Le stock sera débité de votre véhicule et ajouté à celui du collègue dès qu'il aura accepté la demande.
            </div>

            <div style={{ display: 'flex', gap: '10px', marginTop: '14px' }}>
              <button
                type="button"
                onClick={() => setModalTransfertStock(false)}
                style={{ flex: 1, padding: '10px', borderRadius: '8px', border: '1px solid #cbd5e1', background: '#fff', color: '#475569', fontWeight: '700', cursor: 'pointer' }}
              >
                Annuler
              </button>
              <button
                type="submit"
                style={{ flex: 2, padding: '10px', borderRadius: '8px', border: 'none', background: '#0284c7', color: '#fff', fontWeight: '700', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}
              >
                <Send size={15} /> Envoyer la demande
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODALE 8 : DEMANDER UN RETRAIT DE COMMISSIONS */}
      {modalRetraitCommission && (
        <div className="driver-expense-overlay">
          <form className="driver-expense-form" onSubmit={handleDemandeRetraitCommission} style={{ maxWidth: '480px', width: '92%' }}>
            <button type="button" className="driver-expense-close" onClick={() => setModalRetraitCommission(false)}>
              <X />
            </button>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '8px' }}>
              <div style={{ width: 38, height: 38, borderRadius: '50%', background: '#ecfdf5', color: '#059669', display: 'grid', placeItems: 'center' }}>
                <Banknote size={20} />
              </div>
              <div>
                <h2 style={{ margin: 0, fontSize: '18px', color: '#0f172a' }}>Retrait global</h2>
                <p style={{ margin: 0, fontSize: '12px', color: '#64748b' }}>Le retrait peut utiliser votre caisse salaire et vos commissions disponibles.</p>
              </div>
            </div>

            <div style={{ background: '#f8fafc', padding: '12px', borderRadius: '8px', border: '1px solid #e2e8f0', margin: '10px 0' }}>
              <span style={{ fontSize: '11px', color: '#64748b' }}>Solde total disponible (caisse salaire + commissions nettes) :</span>
              <strong style={{ display: 'block', fontSize: '20px', color: '#059669', marginTop: '2px' }}>
                {Math.max(0, Number(commissionsData?.total_commissions ?? chauffeur.solde_commissions ?? dashboardData?.chauffeur?.solde_commissions ?? 0) + Number(salaireData.salaire_disponible || 0)).toLocaleString('fr-FR')} FCFA
              </strong>
            </div>

            <label style={{ fontWeight: '700', fontSize: '13px', color: '#334155', display: 'block', marginTop: '10px' }}>
              Montant à retirer (FCFA) *
              <input
                type="number"
                min="500"
                required
                placeholder="Ex. 5000"
                value={formRetraitCommission.montant}
                onChange={(e) => { setFormRetraitCommission({ ...formRetraitCommission, montant: e.target.value }); setRetraitCommissionError(''); }}
                style={{ width: '100%', padding: '10px', borderRadius: '8px', border: '1px solid #cbd5e1', marginTop: '6px', fontSize: '14px', fontWeight: 'bold' }}
              />
            </label>

            <label style={{ fontWeight: '700', fontSize: '13px', color: '#334155', display: 'block', marginTop: '10px' }}>
              Mode de paiement *
              <select
                required
                value={formRetraitCommission.moyen_paiement}
                onChange={(e) => setFormRetraitCommission({ ...formRetraitCommission, moyen_paiement: e.target.value })}
                style={{ width: '100%', padding: '10px', borderRadius: '8px', border: '1px solid #cbd5e1', marginTop: '6px', fontSize: '13px' }}
              >
                <option value="Orange Money">Orange Money</option>
                <option value="MTN Mobile Money">MTN Mobile Money</option>
                <option value="Wave">Wave</option>
                <option value="Virement bancaire">Virement bancaire</option>
                <option value="Espèces à l'agence">Espèces à l'agence</option>
              </select>
            </label>

            <label style={{ fontWeight: '700', fontSize: '13px', color: '#334155', display: 'block', marginTop: '10px' }}>
              Numéro de téléphone / Coordonnées de paiement *
              <input
                type="tel"
                required
                placeholder="Ex. 699123456"
                value={formRetraitCommission.telephone_paiement}
                onChange={(e) => setFormRetraitCommission({ ...formRetraitCommission, telephone_paiement: e.target.value.replace(/\D/g, '').slice(0, 9) })}
                style={{ width: '100%', padding: '10px', borderRadius: '8px', border: '1px solid #cbd5e1', marginTop: '6px', fontSize: '13px' }}
              />
            </label>

            <label style={{ fontWeight: '700', fontSize: '13px', color: '#334155', display: 'block', marginTop: '10px' }}>
              Notes supplémentaires (facultatif)
              <input
                type="text"
                placeholder="Ex. Paiement sur le numéro Orange Money"
                value={formRetraitCommission.notes}
                onChange={(e) => setFormRetraitCommission({ ...formRetraitCommission, notes: e.target.value })}
                style={{ width: '100%', padding: '10px', borderRadius: '8px', border: '1px solid #cbd5e1', marginTop: '6px', fontSize: '13px' }}
              />
            </label>

            {retraitCommissionError && <div role="alert" style={{ marginTop: 12, padding: '10px 12px', borderRadius: 8, background: '#fff7ed', border: '1px solid #fed7aa', color: '#9a3412', fontSize: 12, lineHeight: 1.45 }}>{retraitCommissionError}</div>}
            <div style={{ display: 'flex', gap: '10px', marginTop: '16px' }}>
              <button
                type="button"
                onClick={() => setModalRetraitCommission(false)}
                style={{ flex: 1, padding: '11px', borderRadius: '8px', border: '1px solid #cbd5e1', background: '#fff', color: '#475569', fontWeight: '700', cursor: 'pointer' }}
              >
                Annuler
              </button>
              <button
                type="submit"
                disabled={retraitCommissionSubmitting}
                style={{ flex: 2, padding: '11px', borderRadius: '8px', border: 'none', background: '#059669', color: '#fff', fontWeight: '700', cursor: retraitCommissionSubmitting ? 'wait' : 'pointer', opacity: retraitCommissionSubmitting ? 0.7 : 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}
              >
                <Banknote size={16} /> {retraitCommissionSubmitting ? 'Envoi en cours…' : 'Envoyer la demande'}
              </button>
            </div>
          </form>
        </div>
      )}
      {activeCourseChatId && (
        <CourseChatModal
          livraisonId={String(activeCourseChatId).startsWith('ramassage:') ? undefined : activeCourseChatId}
          demandeRamassageId={String(activeCourseChatId).startsWith('ramassage:') ? String(activeCourseChatId).split(':')[1] : undefined}
          onClose={() => setActiveCourseChatId(null)}
        />
      )}
    </div>
  );
}

function Kpi({ label, value, icon, kind }) {
  return (
    <article className={`driver-kpi ${kind}`}>
      <div>
        <span>{label}</span>
        <b>
          {Number(value || 0).toLocaleString('fr-FR')} <small>FCFA</small>
        </b>
      </div>
      <i>{icon}</i>
    </article>
  );
}
