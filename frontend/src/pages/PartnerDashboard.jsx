import React, { useEffect, useMemo, useState } from "react";
import { useOutsideClick } from "../hooks/useOutsideClick";
import { usePersistentTab } from "../hooks/usePersistentTab";
import {
  Bell,
  Bike,
  Box,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock3,
  CreditCard,
  Download,
  FileText,
  HelpCircle,
  LayoutDashboard,
  Lock,
  MapPin,
  Menu,
  MessageCircle,
  MessageSquare,
  Moon,
  Package,
  PackageCheck,
  Phone,
  Printer,
  ReceiptText,
  RefreshCw,
  Search,
  Settings,
  ShieldCheck,
  Sun,
  TrendingUp,
  Truck,
  User,
  Volume2,
  VolumeX,
  WalletCards,
  X,
  XCircle,
  AlertCircle,
  AlertTriangle,
  ArrowUpRight,
  ArrowDownLeft,
  Save,
  Edit2,
} from "lucide-react";
import { PartnerSidebar } from "../components/PartnerSidebar";
import { SeasonalLogo } from "../components/SeasonalLogo";
import { useAuth } from "../context/AuthContext";
import api from "../services/api";
import { getServerOrigin } from "../services/urls";
import { DashboardMobileTools } from "../components/DashboardMobileTools";
import ImageLightboxModal from "../components/ImageLightboxModal";
import { useSocket } from "../context/SocketContext";
import { useNotificationSound } from "../hooks/useNotificationSound";
import { PartnerAlertModal } from "../components/PartnerAlertModal";
import { PartnerMessagesAndNotifsModal } from "../components/PartnerMessagesAndNotifsModal";
import { PartnerWithdrawalModal } from "../components/PartnerWithdrawalModal";
import { ensurePushSubscription } from "../services/pushNotifications";
import { PartnerOrders } from "./PartnerOrders";
import { PartnerStock } from "./PartnerStock";
import { formatOrderRef, safeDate } from "../utils/formatters";
import { getEditableOrderArticles, getEditedOrderQuantity } from "../utils/orderEdit";
import CourseMessagesPage from "../components/CourseMessagesPage";
import "../styles/partner-dashboard.css";
import "../styles/mobile-dashboards.css";

const PARTNER_TABS = ['dashboard', 'orders', 'stock', 'statistics', 'collection', 'transport', 'earnings', 'follow-up', 'statement', 'courses', 'sms', 'settings'];
const getLocalDayKey = (date = new Date()) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

const NOTIFICATION_EVENTS = [
  'statut_livraison_change',
  'livraison_attribuee',
  'livraison_creee',
  'livraison_mise_a_jour',
  'commande_modifiee',
  'finances_partenaire_mises_a_jour',
  'retrait_valide',
  'nouveau_message',
  'nouvelle_notification',
  'stock_mis_a_jour',
  'nouvelle_demande_ramassage',
  'ramassage_attribue',
  'statut_ramassage_change',
];

const TAB_TITLES = {
  dashboard: "Accueil & Suivi en direct",
  orders: "Mes opérations & Commandes",
  stock: "Mon stock & Ramassages",
  statistics: "Statistiques & Performances",
  collection: "Caisse de recouvrement (COD)",
  transport: "Caisse frais de transport",
  earnings: "Caisse des gains & Retraits",
  "follow-up": "Suivi & Relance client",
  statement: "Relevé de compte complet",
  courses: "Courses & Tournées en direct",
  sms: "SMS & Messages des courses",
  settings: "Paramètres & Profil partenaire",
};

export function PartnerDashboard({
  initialTab = "dashboard",
  onLogout,
  theme,
  onToggleTheme,
}) {
  const { user } = useAuth();
  const { socket } = useSocket();
  const { enabled: soundEnabled, toggle: toggleSound } = useNotificationSound(socket, NOTIFICATION_EVENTS);

  const partnerTabKey = 'danni-partner-active-tab-' + (user?.id || 'default');
  const [lightboxImage, setLightboxImage] = useState(null);
  const [activeTab, setActiveTab] = usePersistentTab(partnerTabKey, initialTab || 'dashboard', PARTNER_TABS);
  const [visitedTabs, setVisitedTabs] = useState(() => new Set(['dashboard', 'orders', 'earnings', 'settings', initialTab, activeTab].filter(Boolean)));

  const handleSelectTab = (dest) => {
    if (!dest) return;
    setVisitedTabs((prev) => {
      if (prev.has(dest)) return prev;
      const next = new Set(prev);
      next.add(dest);
      return next;
    });
    setActiveTab(dest);
    try { sessionStorage.setItem(partnerTabKey, dest); } catch (_) {}
    window.scrollTo({ top: 0, behavior: 'instant' });
  };
  const [openMenu, setOpenMenu] = useState(false);
  const profileMenuRef = useOutsideClick(openMenu, () => setOpenMenu(false));
  const [mobileOpen, setMobileOpen] = useState(false);

  const [orders, setOrders] = useState([]);
  const [ramassages, setRamassages] = useState([]);
  const [stocks, setStocks] = useState([]);
  const [currentLocalDay, setCurrentLocalDay] = useState(getLocalDayKey);
  const [lowStockAcknowledged, setLowStockAcknowledged] = useState(false);
  const [plannedOrderReminderDismissal, setPlannedOrderReminderDismissal] = useState({ day: '', ids: new Set() });
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [unreadMessagesCount, setUnreadMessagesCount] = useState(0);
  const [blockingAlert, setBlockingAlert] = useState(null);
  const [modalNotifOpen, setModalNotifOpen] = useState(false);
  const [modalNotifTab, setModalNotifTab] = useState("notifications");
  const [modalWithdrawalOpen, setModalWithdrawalOpen] = useState(false);

  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [orderDateFilter, setOrderDateFilter] = useState(() => {
    const today = new Date();
    return `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  });
  const [cashDateFilter, setCashDateFilter] = useState(() => {
    const today = new Date();
    return `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  });
  const [transportPeriod, setTransportPeriod] = useState('day');
  const [transportAnchorDate, setTransportAnchorDate] = useState(() => {
    const today = new Date();
    return `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  });
  const [statusFilter, setStatusFilter] = useState("all");
  const [finances, setFinances] = useState({
    caisse_recouvrement: 0,
    caisse_frais_transport: 0,
    caisse_gains: 0,
    solde_disponible_retrait: 0,
    operations: [],
  });
  const [page, setPage] = useState(1);
  const [lastRefreshed, setLastRefreshed] = useState("à l’instant");
  const [editingOrder, setEditingOrder] = useState(null);
  const [selectedDriverModal, setSelectedDriverModal] = useState(null);
  const [submittingEdit, setSubmittingEdit] = useState(false);

  useEffect(() => {
    const timer = window.setInterval(() => setCurrentLocalDay(getLocalDayKey()), 60 * 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!user?.id) return;
    try {
      setLowStockAcknowledged(localStorage.getItem(`danni-low-stock-ack:${user.id}:${currentLocalDay}`) === '1');
    } catch (_) {
      setLowStockAcknowledged(false);
    }
  }, [user?.id, currentLocalDay]);

  const plannedOrderReminderKey = `danni-planned-order-reminder:${user?.id || 'default'}:${currentLocalDay}`;
  useEffect(() => {
    try {
      const ids = JSON.parse(localStorage.getItem(plannedOrderReminderKey) || '[]');
      setPlannedOrderReminderDismissal({ day: currentLocalDay, ids: new Set(ids.map(String)) });
    } catch (_) {
      setPlannedOrderReminderDismissal({ day: currentLocalDay, ids: new Set() });
    }
  }, [plannedOrderReminderKey, currentLocalDay]);

  const lowStockItems = useMemo(() => stocks
    .map((stock) => ({ ...stock, remaining: Number(stock.reste ?? stock.quantite_disponible ?? 0) }))
    .filter((stock) => stock.remaining < 5)
    .sort((a, b) => a.remaining - b.remaining), [stocks]);

  const plannedOrdersToday = useMemo(() => orders.filter((order) =>
    order.date_souhaitee === currentLocalDay && ['en_attente', 'attribuee', 'en_cours'].includes(order.statut)
  ), [orders, currentLocalDay]);

  const unviewedPlannedOrdersToday = useMemo(() => {
    if (plannedOrderReminderDismissal.day !== currentLocalDay) return plannedOrdersToday;
    return plannedOrdersToday.filter((order) => !plannedOrderReminderDismissal.ids.has(String(order.id)));
  }, [plannedOrdersToday, plannedOrderReminderDismissal, currentLocalDay]);

  const viewPlannedOrdersReminder = () => {
    const ids = new Set(plannedOrderReminderDismissal.day === currentLocalDay ? plannedOrderReminderDismissal.ids : []);
    plannedOrdersToday.forEach((order) => ids.add(String(order.id)));
    setPlannedOrderReminderDismissal({ day: currentLocalDay, ids });
    try { localStorage.setItem(plannedOrderReminderKey, JSON.stringify([...ids])); } catch (_) {}
    handleSelectTab('orders');
  };

  const acknowledgeLowStock = () => {
    if (user?.id) {
      try { localStorage.setItem(`danni-low-stock-ack:${user.id}:${currentLocalDay}`, '1'); } catch (_) {}
    }
    setLowStockAcknowledged(true);
  };

  const handleSaveOrderEdit = async (e) => {
    e.preventDefault();
    if (!editingOrder) return;
    try {
      setSubmittingEdit(true);
      const res = await api.put(`/partenaire/livraisons/${editingOrder.id}`, {
        montant: editingOrder.montant,
        articles: editingOrder.articles,
        quantite: getEditedOrderQuantity(editingOrder.articles),
        nom_destinataire: editingOrder.nom_destinataire,
        telephone_destinataire: editingOrder.telephone_destinataire,
        adresse_livraison: editingOrder.adresse_livraison,
        ville_destination: editingOrder.ville_destination,
        heure_souhaitee: editingOrder.heure_souhaitee,
      });
      alert(res.data?.message || 'Commande modifiée avec succès.');
      setEditingOrder(null);
      fetchData();
    } catch (err) {
      alert(err.response?.data?.message || 'Erreur lors de la modification de la commande.');
    } finally {
      setSubmittingEdit(false);
    }
  };

  // Relevé comptable - Filtre période
  const [statementPeriod, setStatementPeriod] = useState("month");
  const [statementStartDate, setStatementStartDate] = useState('');
  const [statementEndDate, setStatementEndDate] = useState('');
  const [statementSearch, setStatementSearch] = useState('');

  // Formulaire Paramètres
  const [profileForm, setProfileForm] = useState({
    raison_sociale: user?.partenaire?.raison_sociale || "",
    nom: user?.nom || "",
    telephone: user?.partenaire?.telephone || user?.telephone || "",
    whatsapp: user?.partenaire?.telephone || user?.telephone || "",
    adresse: user?.partenaire?.adresse || "",
    ville: user?.partenaire?.ville || "Douala",
    type_activite: user?.partenaire?.type_activite || "Commerce / E-commerce",
    mode_retrait: "Orange Money",
    numero_retrait: user?.partenaire?.telephone || user?.telephone || "",
    nom_titulaire_retrait: user?.nom || "",
  });
  const [passwordForm, setPasswordForm] = useState({
    ancien_mot_de_passe: "",
    nouveau_mot_de_passe: "",
    confirmer_mot_de_passe: "",
  });
  const [settingsStatus, setSettingsStatus] = useState({ type: "", text: "" });
  const [passwordStatus, setPasswordStatus] = useState({ type: "", text: "" });
  const [savingSettings, setSavingSettings] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);

  // Synchroniser le formulaire paramètres si le profil charge
  useEffect(() => {
    if (user) {
      setProfileForm((prev) => ({
        ...prev,
        raison_sociale: user?.partenaire?.raison_sociale || prev.raison_sociale,
        nom: user?.nom || prev.nom,
        telephone: user?.partenaire?.telephone || user?.telephone || prev.telephone,
        whatsapp: user?.partenaire?.telephone || user?.telephone || prev.whatsapp,
        adresse: user?.partenaire?.adresse || prev.adresse,
        ville: user?.partenaire?.ville || prev.ville,
        type_activite: user?.partenaire?.type_activite || prev.type_activite,
        nom_titulaire_retrait: user?.nom || prev.nom_titulaire_retrait,
      }));
    }
  }, [user]);

  // Charger les données du partenaire
  const fetchData = async () => {
    setLoading(true);
    try {
      const [ordersRes, stocksRes, financesRes, notifsRes, pickupsRes, messagesRes] = await Promise.all([
        api.get('/partenaire/livraisons'),
        api.get('/partenaire/stocks'),
        api.get('/partenaire/finances'),
        api.get('/partenaire/notifications'),
        api.get('/partenaire/ramassages'),
        api.get('/partenaire/messages'),
      ]);

      if (Array.isArray(ordersRes.data)) setOrders(ordersRes.data);
      if (Array.isArray(pickupsRes.data)) setRamassages(pickupsRes.data);
      if (Array.isArray(messagesRes.data)) {
        setUnreadMessagesCount(messagesRes.data.filter((message) => !message.lu && ['dispatch', 'admin'].includes(message.expediteur?.role)).length);
      }
      if (Array.isArray(stocksRes.data?.stocks)) setStocks(stocksRes.data.stocks);
      if (financesRes.data) setFinances(financesRes.data);

      if (Array.isArray(notifsRes.data)) {
        setNotifications(notifsRes.data);
        const unread = notifsRes.data.filter((n) => !n.lu);
        setUnreadCount(unread.length);

        const urgentAlert = unread.find((n) => n.urgent || n.type === 'alerte');
        if (urgentAlert) {
          setBlockingAlert(urgentAlert);
        } else {
          setBlockingAlert(null);
        }
      }
      setLastRefreshed("à l’instant");
    } catch (err) {
      console.error("Erreur chargement partenaire:", err);
    } finally {
      setLoading(false);
    }
  };

  const ouvrirNotificationsPartenaire = () => {
    ensurePushSubscription({ requestPermission: true }).catch((err) => console.error('Activation Push partenaire:', err.response?.data || err.message));
    setModalNotifTab('notifications');
    setModalNotifOpen(true);
  };

  useEffect(() => {
    fetchData();
  }, []);

  useEffect(() => {
    if (typeof Notification !== 'undefined' && Notification.permission === 'granted') ensurePushSubscription().catch((err) => console.error('Réabonnement Push partenaire:', err.response?.data || err.message));
  }, []);

  // Temps réel Socket.IO
  useEffect(() => {
    if (!socket) return undefined;
    const refresh = () => fetchData();
    NOTIFICATION_EVENTS.forEach((event) => socket.on(event, refresh));
    return () => NOTIFICATION_EVENTS.forEach((event) => socket.off(event, refresh));
  }, [socket]);

  // Commandes filtrées pour le suivi en direct
  const filteredOrders = useMemo(() => {
    return orders
      .filter((o) => {
        if (o.statut === 'annulee') return false;
        const query = search.toLowerCase();
        const matchesQuery =
          `${o.numero_suivi || o.reference || ''} ${o.nom_destinataire || ''} ${o.adresse_livraison || ''} ${o.produit_nom || ''}`
            .toLowerCase()
            .includes(query);

        if (!matchesQuery) return false;

        if (orderDateFilter) {
          const plannedDate = o.date_souhaitee || o.created_at;
          const createdAt = safeDate(plannedDate);
          if (!createdAt) return false;
          const localDate = `${createdAt.getFullYear()}-${String(createdAt.getMonth() + 1).padStart(2, '0')}-${String(createdAt.getDate()).padStart(2, '0')}`;
          if (localDate !== orderDateFilter) return false;
        }

        if (statusFilter === 'all') return true;
        if (statusFilter === 'livre') return o.statut === 'livre';
        if (statusFilter === 'en_cours') return o.statut === 'en_cours' || o.statut === 'attribuee';
        if (statusFilter === 'echec') return o.statut === 'echec' || o.statut === 'retourne' || o.statut === 'annulee';
        if (statusFilter === 'en_attente') return o.statut === 'en_attente';
        return true;
      })
      .sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
  }, [orders, search, statusFilter, orderDateFilter]);

  const collectedOrders = useMemo(() => orders.filter((order) => {
    if (order.statut !== 'livre') return false;
    if (!cashDateFilter) return true;
    const deliveredAt = safeDate(order.heure_fin || order.updated_at || order.created_at);
    return deliveredAt && `${deliveredAt.getFullYear()}-${String(deliveredAt.getMonth() + 1).padStart(2, '0')}-${String(deliveredAt.getDate()).padStart(2, '0')}` === cashDateFilter;
  }), [orders, cashDateFilter]);

  const collectionDeposits = useMemo(() => (finances.operations || []).filter((operation) => {
    if (operation.type !== 'versement_recouvrement' || operation.statut !== 'valide' || operation.sens !== 'credit') return false;
    if (!cashDateFilter) return true;
    const date = safeDate(operation.created_at);
    return date && `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}` === cashDateFilter;
  }), [finances.operations, cashDateFilter]);

  const transportOrders = useMemo(() => orders.filter((order) => {
    if (Number(order.frais_livraison || 0) <= 0) return false;
    if (transportPeriod === 'all' || !transportAnchorDate) return true;
    const when = safeDate(order.heure_fin || order.updated_at || order.created_at);
    if (!when) return false;
    const anchor = new Date(`${transportAnchorDate}T00:00:00`);
    if (transportPeriod === 'day') return when.toDateString() === anchor.toDateString();
    if (transportPeriod === 'month') return when.getFullYear() === anchor.getFullYear() && when.getMonth() === anchor.getMonth();
    const start = new Date(anchor);
    start.setDate(anchor.getDate() - ((anchor.getDay() + 6) % 7));
    const end = new Date(start);
    end.setDate(start.getDate() + 7);
    return when >= start && when < end;
  }), [orders, transportPeriod, transportAnchorDate]);

  const itemsPerPage = 5;
  const pageCount = Math.max(1, Math.ceil(filteredOrders.length / itemsPerPage));
  const visibleOrders = filteredOrders.slice((page - 1) * itemsPerPage, page * itemsPerPage);

  useEffect(() => {
    setPage(1);
  }, [search, statusFilter, orderDateFilter]);

  const partnerName = user?.partenaire?.raison_sociale || user?.nom || "Partenaire";
  const partnerInitials = partnerName
    .split(' ')
    .map((n) => n[0])
    .join('')
    .substring(0, 2)
    .toUpperCase();

  const handleResolveAlert = () => {
    setBlockingAlert(null);
    fetchData();
  };

  const handleSaveSettings = async (e) => {
    e.preventDefault();
    setSavingSettings(true);
    setSettingsStatus({ type: "", text: "" });
    try {
      await api.put('/partenaire/profil', {
        raison_sociale: profileForm.raison_sociale,
        nom: profileForm.nom,
        telephone: profileForm.telephone,
        adresse: profileForm.adresse,
        ville: profileForm.ville,
        type_activite: profileForm.type_activite,
      });
      setSettingsStatus({ type: "success", text: "Profil et coordonnées mis à jour avec succès !" });
    } catch (err) {
      setSettingsStatus({
        type: "error",
        text: err?.response?.data?.message || "Erreur lors de l'enregistrement des paramètres.",
      });
    } finally {
      setSavingSettings(false);
    }
  };

  const handleSavePassword = async (e) => {
    e.preventDefault();
    if (passwordForm.nouveau_mot_de_passe !== passwordForm.confirmer_mot_de_passe) {
      setPasswordStatus({ type: "error", text: "Les mots de passe ne correspondent pas." });
      return;
    }
    if (passwordForm.nouveau_mot_de_passe.length < 6) {
      setPasswordStatus({ type: "error", text: "Le mot de passe doit comporter au moins 6 caractères." });
      return;
    }
    setSavingPassword(true);
    setPasswordStatus({ type: "", text: "" });
    try {
      await api.put('/partenaire/mot-de-passe', {
        ancien_mot_de_passe: passwordForm.ancien_mot_de_passe,
        nouveau_mot_de_passe: passwordForm.nouveau_mot_de_passe,
      });
      setPasswordStatus({ type: "success", text: "Mot de passe modifié avec succès !" });
      setPasswordForm({ ancien_mot_de_passe: "", nouveau_mot_de_passe: "", confirmer_mot_de_passe: "" });
    } catch (err) {
      setPasswordStatus({
        type: "error",
        text: err?.response?.data?.message || "Erreur lors du changement de mot de passe.",
      });
    } finally {
      setSavingPassword(false);
    }
  };

  // Statistiques calculées
  const totalOrdersCount = orders.length;
  const deliveredOrdersCount = orders.filter((o) => o.statut === 'livre').length;
  const inProgressOrdersCount = orders.filter((o) => o.statut === 'en_cours' || o.statut === 'attribuee').length;
  const failedOrdersCount = orders.filter((o) => o.statut === 'echec' || o.statut === 'retourne' || o.statut === 'annulee').length;
  const pendingOrdersCount = orders.filter((o) => o.statut === 'en_attente').length;
  const successRate = totalOrdersCount > 0 ? Math.round((deliveredOrdersCount / totalOrdersCount) * 100) : 100;

  // Commandes nécessitant une relance
  const ordersNeedingFollowUp = useMemo(() => {
    return orders.filter((o) =>
      o.statut === 'echec' ||
      o.statut === 'retourne' ||
      o.statut === 'en_attente' ||
      o.client_joignable === false ||
      o.incident
    );
  }, [orders]);

  // Courses actives
  const activeCourses = useMemo(() => {
    return orders.filter((o) => o.statut === 'en_cours' || o.statut === 'attribuee');
  }, [orders]);

  const withdrawalBalanceMap = useMemo(() => {
    const operations = [...(finances.operations || [])].sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
    let balance = 0;
    const map = {};
    operations.forEach((op) => {
      const before = balance;
      if (op.statut === 'valide') {
        if (['cod_collecte', 'versement_recouvrement'].includes(op.type) && op.sens === 'credit') balance += Number(op.montant || 0);
        else if (['frais_expedition', 'frais_livraison', 'reversement_partenaire'].includes(op.type)) balance -= Number(op.montant || 0);
        else if (op.type === 'ajustement_partenaire') balance += (op.sens === 'credit' ? 1 : -1) * Number(op.montant || 0);
      }
      if (op.type === 'reversement_partenaire') map[op.id] = { before, after: balance };
    });
    return map;
  }, [finances.operations]);

  const matchesStatementPeriod = (value) => {
    const date = safeDate(value);
    if (!date) return false;
    const now = new Date();
    let start = statementPeriod === 'month' ? new Date(now.getFullYear(), now.getMonth(), 1) : statementPeriod === '7' ? new Date(now.getTime() - 7 * 86400000) : statementPeriod === '30' ? new Date(now.getTime() - 30 * 86400000) : null;
    if (statementStartDate) start = new Date(`${statementStartDate}T00:00:00`);
    const end = statementEndDate ? new Date(`${statementEndDate}T23:59:59.999`) : null;
    return (!start || date >= start) && (!end || date <= end);
  };
  const statementLedgerRows = useMemo(() => {
    let sourceOperations = Array.isArray(finances.operations) ? [...finances.operations] : [];
    if (!sourceOperations.length) {
      sourceOperations = orders.filter((order) => order.statut === 'livre').flatMap((order) => {
        const date = order.heure_fin || order.updated_at || order.created_at;
        const reference = order.numero_suivi || order.reference;
        const operations = [{ id: `liv-${order.id}`, created_at: date, reference, type: 'cod_collecte', montant: Number(order.montant || 0), sens: 'credit', statut: 'valide', motif: `Recouvrement client · ${order.produit_nom || 'Colis'}` }];
        if (Number(order.frais_livraison || 0) > 0) operations.push({ id: `frais-${order.id}`, created_at: date, reference: `FR-${reference}`, type: 'frais_livraison', montant: Number(order.frais_livraison), sens: 'credit', statut: 'valide', motif: `Frais de transport · ${order.produit_nom || 'Colis'}` });
        return operations;
      });
    }
    let balance = 0;
    return [...sourceOperations]
      .sort((a, b) => new Date(a.created_at) - new Date(b.created_at) || Number(a.id || 0) - Number(b.id || 0))
      .map((operation) => {
        const amount = Number(operation.montant || 0);
        let delta = 0;
        if (operation.type === 'reversement_partenaire') {
          if (operation.statut !== 'annule') delta = -amount;
        } else if (operation.statut === 'valide') {
          if (['cod_collecte', 'versement_recouvrement'].includes(operation.type) && operation.sens === 'credit') delta = amount;
          else if (['frais_expedition', 'frais_livraison'].includes(operation.type)) delta = -amount;
          else if (operation.type === 'ajustement_partenaire') delta = operation.sens === 'credit' ? amount : -amount;
        }
        const soldeAvant = balance;
        balance += delta;
        const operationLabel = operation.type === 'cod_collecte' ? 'Recouvrement client (COD)'
          : operation.type === 'versement_recouvrement' ? 'Versement dans la caisse de recouvrement'
            : operation.type === 'frais_livraison' ? 'Frais de transport'
              : operation.type === 'frais_expedition' ? 'Frais d’expédition'
                : operation.type === 'reversement_partenaire' ? 'Retrait de gains'
                  : operation.type === 'ajustement_partenaire' ? `Ajustement des gains (${operation.sens === 'credit' ? 'crédit' : 'débit'})`
                    : operation.description || operation.type || 'Opération financière';
        return { ...operation, montantNet: amount, delta, soldeAvant, soldeApres: balance, operationLabel };
      });
  }, [finances.operations, orders]);
  const periodStatementLedger = useMemo(() => statementLedgerRows.filter((operation) => matchesStatementPeriod(operation.created_at)), [statementLedgerRows, statementPeriod, statementStartDate, statementEndDate, matchesStatementPeriod]);
  const filteredStatementLedger = useMemo(() => {
    const query = statementSearch.trim().toLocaleLowerCase('fr-FR');
    return periodStatementLedger.filter((operation) => {
      if (!query) return true;
      const searchable = [operation.operationLabel, operation.reference, operation.motif, operation.description, operation.livraison?.numero_suivi, operation.livraison?.produit_nom, operation.statut, operation.montant]
        .filter(Boolean).join(' ').toLocaleLowerCase('fr-FR');
      return searchable.includes(query);
    });
  }, [periodStatementLedger, statementSearch]);
  const statementDailyRows = useMemo(() => {
    const days = new Map();
    [...periodStatementLedger].sort((a, b) => new Date(a.created_at) - new Date(b.created_at)).forEach((operation) => {
      const date = safeDate(operation.created_at);
      if (!date) return;
      const dateKey = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
      if (!days.has(dateKey)) days.set(dateKey, {
        dateKey, date, recouvrement: 0, versements: 0, transport: 0, retraits: 0, ajustementsCredit: 0, ajustementsDebit: 0,
        entrees: 0, sorties: 0, soldeOuverture: operation.soldeAvant, soldeCloture: operation.soldeApres, count: 0,
      });
      const day = days.get(dateKey);
      day.count += 1;
      day.soldeCloture = operation.soldeApres;
      if (operation.type === 'cod_collecte') day.recouvrement += operation.delta;
      if (operation.type === 'versement_recouvrement') day.versements += operation.delta;
      if (operation.type === 'frais_livraison' || operation.type === 'frais_expedition') day.transport += Math.abs(operation.delta);
      if (operation.type === 'reversement_partenaire') day.retraits += Math.abs(operation.delta);
      if (operation.type === 'ajustement_partenaire') {
        if (operation.delta > 0) day.ajustementsCredit += operation.delta;
        if (operation.delta < 0) day.ajustementsDebit += Math.abs(operation.delta);
      }
      if (operation.delta > 0) day.entrees += operation.delta;
      if (operation.delta < 0) day.sorties += Math.abs(operation.delta);
    });
    return [...days.values()].sort((a, b) => b.date - a.date);
  }, [periodStatementLedger]);
  const statementTotals = useMemo(() => {
    const totals = statementDailyRows.reduce((sum, day) => ({
      recouvrement: sum.recouvrement + day.recouvrement,
      versements: sum.versements + day.versements,
      transport: sum.transport + day.transport,
      retraits: sum.retraits + day.retraits,
      ajustementsCredit: sum.ajustementsCredit + day.ajustementsCredit,
      ajustementsDebit: sum.ajustementsDebit + day.ajustementsDebit,
    }), { recouvrement: 0, versements: 0, transport: 0, retraits: 0, ajustementsCredit: 0, ajustementsDebit: 0 });
    return {
      ...totals,
      soldeOuverture: statementDailyRows[statementDailyRows.length - 1]?.soldeOuverture || 0,
      soldeCloture: statementDailyRows[0]?.soldeCloture || 0,
    };
  }, [statementDailyRows]);
  const statementOrders = orders.filter((order) => matchesStatementPeriod(order.heure_fin || order.created_at));
  const statementPickups = ramassages.filter((pickup) => matchesStatementPeriod(pickup.updated_at || pickup.created_at));
  const statementStockMoves = stocks.flatMap((stock) => (stock.mouvements || []).map((movement) => ({ ...movement, produit_nom: stock.nom_produit }))).filter((movement) => matchesStatementPeriod(movement.created_at));
  const formatDateInput = (date) => date ? `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}` : '';
  const periodToday = new Date();
  const periodStart = statementPeriod === 'month' ? new Date(periodToday.getFullYear(), periodToday.getMonth(), 1)
    : statementPeriod === '7' ? new Date(periodToday.getTime() - 7 * 86400000)
      : statementPeriod === '30' ? new Date(periodToday.getTime() - 30 * 86400000)
        : statementPeriod === 'all' ? safeDate(statementLedgerRows[0]?.created_at) : null;
  const periodEnd = statementPeriod === 'all' ? safeDate(statementLedgerRows[statementLedgerRows.length - 1]?.created_at) : periodToday;
  const displayedStatementStart = statementStartDate || formatDateInput(periodStart);
  const displayedStatementEnd = statementEndDate || formatDateInput(periodEnd);
  const dailyGainDeductions = Number(finances.retraits_et_debits_jour || 0);
  const availableGains = Number(finances.solde_disponible_retrait ?? finances.caisse_gains ?? 0);

  return (
    <div className="partner-app" data-active-tab={activeTab}>
      {/* Alerte bloquante si message urgent non lu */}
      <PartnerAlertModal alertItem={blockingAlert} onResolved={handleResolveAlert} />

      {/* Modal Notifications & Messagerie temps réel */}
      <PartnerMessagesAndNotifsModal
        isOpen={modalNotifOpen}
        onClose={() => setModalNotifOpen(false)}
        initialTab={modalNotifTab}
        notifications={notifications}
        onRefreshNotifications={fetchData}
        unreadMessagesCount={unreadMessagesCount}
        onMessagesRead={() => setUnreadMessagesCount(0)}
      />

      {/* Modal de demande de retrait caisse des gains */}
      <PartnerWithdrawalModal
        isOpen={modalWithdrawalOpen}
        onClose={() => setModalWithdrawalOpen(false)}
        soldeDisponible={Number(finances.solde_disponible_retrait !== undefined ? finances.solde_disponible_retrait : finances.caisse_gains || 0)}
        onSuccess={fetchData}
      />

      {/* Barre latérale desktop permanente */}
      <PartnerSidebar
        active={activeTab}
        unreadCount={unreadCount}
        onNavigate={(dest) => {
          if (dest === "notifications") {
            setModalNotifTab("notifications");
            setModalNotifOpen(true);
          } else {
            handleSelectTab(dest);
          }
        }}
      />

      {/* Sidebar Mobile Tiroir */}
      {mobileOpen && (
        <>
          <button className="side-backdrop" onClick={() => setMobileOpen(false)} aria-label="Fermer le menu" />
          <aside className="partner-sidebar open">
            <div className="side-brand">
              <SeasonalLogo alt="Danni Express" />
              <div>
                <b>Danni Express</b>
                <span>VOUS CONFIEZ, NOUS LIVRONS.</span>
              </div>
              <button className="side-close" onClick={() => setMobileOpen(false)}>
                <X />
              </button>
            </div>
            <nav>
              <div className="side-group">
                <p>PILOTAGE PARTENAIRE</p>
                <button className={activeTab === "dashboard" ? "active" : ""} onClick={() => { handleSelectTab("dashboard"); setMobileOpen(false); }}>
                  <LayoutDashboard size={16} /> <span>Accueil</span>
                </button>
                <button className={activeTab === "orders" ? "active" : ""} onClick={() => { handleSelectTab("orders"); setMobileOpen(false); }}>
                  <Truck size={16} /> <span>Mes opérations</span>
                </button>
                <button className={activeTab === "stock" ? "active" : ""} onClick={() => { handleSelectTab("stock"); setMobileOpen(false); }}>
                  <Box size={16} /> <span>Mon stock</span>
                </button>
                <button onClick={() => { ouvrirNotificationsPartenaire(); setMobileOpen(false); }}>
                  <Bell size={16} /> <span>Notifications</span>
                  {unreadCount > 0 && <i>{unreadCount}</i>}
                </button>
                <button className={activeTab === "statistics" ? "active" : ""} onClick={() => { handleSelectTab("statistics"); setMobileOpen(false); }}>
                  <TrendingUp size={16} /> <span>Statistiques</span>
                </button>
              </div>

              <div className="side-group">
                <p>FINANCES & TRÉSORERIE</p>
                <button className={activeTab === "collection" ? "active" : ""} onClick={() => { handleSelectTab("collection"); setMobileOpen(false); }}>
                  <WalletCards size={16} /> <span>Caisse de recouvrement</span>
                </button>
                <button className={activeTab === "transport" ? "active" : ""} onClick={() => { handleSelectTab("transport"); setMobileOpen(false); }}>
                  <Truck size={16} /> <span>Caisse frais de transport</span>
                </button>
                <button className={activeTab === "earnings" ? "active" : ""} onClick={() => { handleSelectTab("earnings"); setMobileOpen(false); }}>
                  <WalletCards size={16} /> <span>Caisse des gains</span>
                </button>
                <button className={activeTab === "follow-up" ? "active" : ""} onClick={() => { handleSelectTab("follow-up"); setMobileOpen(false); }}>
                  <RefreshCw size={16} /> <span>Suivi et relance</span>
                </button>
                <button className={activeTab === "statement" ? "active" : ""} onClick={() => { handleSelectTab("statement"); setMobileOpen(false); }}>
                  <FileText size={16} /> <span>Relevé de compte complet</span>
                </button>
                <button className={activeTab === "sms" ? "active" : ""} onClick={() => { handleSelectTab("sms"); setMobileOpen(false); }}>
                  <MessageSquare size={16} /> <span>SMS</span>
                </button>
              </div>

              <div className="side-group">
                <p>GESTION COMMERCIALE</p>
                <button className={activeTab === "courses" ? "active" : ""} onClick={() => { handleSelectTab("courses"); setMobileOpen(false); }}>
                  <Bike size={16} /> <span>Courses</span>
                </button>
                <button className={activeTab === "settings" ? "active" : ""} onClick={() => { handleSelectTab("settings"); setMobileOpen(false); }}>
                  <Settings size={16} /> <span>Paramètres</span>
                </button>
              </div>
            </nav>
          </aside>
        </>
      )}

      {/* Contenu Principal */}
      <main className="partner-main">
        {/* En-tête Unique et Débarrassé des boutons superflus */}
        <header className="partner-header" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          {/* Mobile hamburger */}
          <button className="hamburger" onClick={() => setMobileOpen((open) => !open)} aria-label={mobileOpen ? "Fermer le menu" : "Ouvrir le menu"} aria-expanded={mobileOpen} style={{ border: 'none', background: 'none', cursor: 'pointer' }}>
            {mobileOpen ? <X /> : <Menu />}
          </button>

          {/* Titre / Espace partenaire gauche */}
          <div className="header-title" style={{ display: 'flex', alignItems: 'center' }}>
            <b>Espace partenaire</b>
            <span style={{ margin: '0 12px', height: '18px', borderLeft: '1px solid #cbd5e1' }} />
            <small style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', background: '#f1f5f9', padding: '4px 10px', borderRadius: '20px', fontSize: '11px', color: '#475569', fontWeight: '700' }}>
              <i style={{ width: '6px', height: '6px', borderRadius: '50%', background: '#10b981', display: 'inline-block' }} /> {TAB_TITLES[activeTab] || 'Opérations Directes'}
            </small>
          </div>

          {/* Logo Danni Express AU CENTRE */}
          <div className="center-logo" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
            <SeasonalLogo alt="Danni Express" style={{ height: '32px', objectFit: 'contain' }} />
            <span className="mobile-brand-caption" style={{ fontSize: '9px', fontWeight: '800', letterSpacing: '0.08em', color: '#64748b', marginTop: '2px' }}>
              Danni Express
            </span>
          </div>

          {/* Actions Droite : Cloche & Menu Profil (Volume et Thème sont rangés à l'intérieur) */}
          <div className="header-actions" style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
            <div className="notification-wrap" style={{ position: 'relative' }}>
              <button
                className="round-icon"
                onClick={ouvrirNotificationsPartenaire}
                style={{ position: 'relative', background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '50%', width: '38px', height: '38px', display: 'grid', placeItems: 'center', cursor: 'pointer' }}
                title="Notifications & Alertes"
              >
                <Bell size={18} color="#334155" />
                {unreadCount > 0 && (
                  <i style={{
                    position: 'absolute',
                    top: '-3px',
                    right: '-3px',
                    background: '#ed174d',
                    color: '#fff',
                    borderRadius: '50%',
                    minWidth: '16px',
                    height: '16px',
                    fontSize: '10px',
                    fontWeight: '800',
                    display: 'grid',
                    placeItems: 'center',
                    fontStyle: 'normal',
                  }}>
                    {unreadCount}
                  </i>
                )}
              </button>
            </div>

            <div className="partner-profile-menu-wrap" ref={profileMenuRef}>
            <button className="profile" onClick={() => setOpenMenu(!openMenu)} style={{ border: 'none', background: 'none', display: 'flex', alignItems: 'center', gap: '10px', cursor: 'pointer' }}>
              <span style={{ width: '34px', height: '34px', borderRadius: '50%', background: '#ed174d', color: '#fff', fontWeight: '800', fontSize: '12px', display: 'grid', placeItems: 'center' }}>
                {partnerInitials}
              </span>
              <div style={{ textAlign: 'left' }}>
                <b style={{ fontSize: '13px', color: '#1e293b' }}>{partnerName}</b>
                <small style={{ color: '#64748b', fontSize: '11px', display: 'block' }}>Partenaire Affilié</small>
              </div>
              <ChevronDown size={14} color="#64748b" />
            </button>

            {openMenu && (
              <div className="profile-menu">
                <b>{partnerName}</b>
                <small>{user?.email}</small>

                {/* Toggles volume et theme dans la liste déroulante comme demandé */}
                <button onClick={toggleSound}>
                  {soundEnabled ? <Volume2 size={14} color="#10b981" /> : <VolumeX size={14} color="#ef4444" />}
                  <span>{soundEnabled ? "Notifications sonores : Activées" : "Notifications sonores : Coupées"}</span>
                </button>

                <button onClick={onToggleTheme}>
                  {theme === "light" ? <Moon size={14} /> : <Sun size={14} />}
                  <span>{theme === "light" ? "Passer au thème sombre" : "Passer au thème clair"}</span>
                </button>

                <button onClick={() => { setModalNotifTab("messages"); setModalNotifOpen(true); setOpenMenu(false); }}>
                  <MessageSquare size={14} /> Messagerie Hub Dispatch
                  {unreadMessagesCount > 0 && <i style={{ marginLeft: 'auto', minWidth: 18, height: 18, padding: '0 5px', borderRadius: 999, display: 'grid', placeItems: 'center', background: '#ed174d', color: '#fff', fontSize: 10, fontStyle: 'normal', fontWeight: 800 }}>{unreadMessagesCount}</i>}
                </button>

                <button onClick={() => { setActiveTab("settings"); setOpenMenu(false); }}>
                  <Settings size={14} /> Paramètres du compte
                </button>

                <button className="danger" onClick={onLogout}>
                  Déconnexion
                </button>
              </div>
            )}
            </div>
          </div>
        </header>

        {/* CONTENU SELON L'ONGLET ACTIF */}
        <section className="content-wrap" style={{ maxWidth: '1200px', margin: '0 auto', padding: '1.5rem 1.5rem 4rem' }}>
          
          {/* 1. ACCUEIL DASHBOARD */}
          <div style={{ display: activeTab === "dashboard" ? "block" : "none" }}>
            <div>
              {/* Bannière Bienvenue */}
              <section className="welcome">
                <div>
                  <span>BIENVENUE <b>◉ Partenaire Certifié Danni Express</b></span>
                  <h1>Bienvenue, {partnerName}</h1>
                  <p>Supervisez vos commandes en direct, votre stock consigné et vos encaissements en temps réel.</p>
                </div>
                <div className="welcome-actions">
                  <button onClick={fetchData}>
                    <RefreshCw size={14} style={{ display: 'inline', marginRight: '6px' }} /> Actualiser en direct
                  </button>
                  <button onClick={() => { setModalNotifTab("messages"); setModalNotifOpen(true); }}>
                    <MessageCircle size={14} style={{ display: 'inline', marginRight: '6px' }} /> Messagerie Dispatch
                    {unreadMessagesCount > 0 && <i style={{ marginLeft: 7, minWidth: 18, height: 18, padding: '0 5px', borderRadius: 999, display: 'inline-grid', placeItems: 'center', background: '#fff', color: '#ed174d', fontSize: 10, fontStyle: 'normal', fontWeight: 800 }}>{unreadMessagesCount}</i>}
                  </button>
                </div>
              </section>

              {unviewedPlannedOrdersToday.length > 0 && (
                <section role="status" style={{ marginTop: 16, padding: '14px 16px', borderRadius: 12, border: '1px solid #bfdbfe', background: '#eff6ff', color: '#1e3a8a', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 14, flexWrap: 'wrap' }}>
                  <div>
                    <b style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 14 }}><Bell size={16} /> Rappel : commande(s) à superviser aujourd’hui</b>
                    <div style={{ marginTop: 5, fontSize: 12 }}>{unviewedPlannedOrdersToday.map((order) => `${order.numero_suivi || order.reference} · ${order.produit_nom || order.nom_destinataire || 'Commande'}`).join('  |  ')}</div>
                  </div>
                  <button type="button" onClick={viewPlannedOrdersReminder} style={{ border: 0, borderRadius: 8, background: '#2563eb', color: '#fff', padding: '8px 12px', fontWeight: 800, cursor: 'pointer' }}>Voir mes opérations</button>
                </section>
              )}

              {lowStockItems.length > 0 && !lowStockAcknowledged && (
                <section role="alert" style={{ marginTop: 12, padding: '14px 16px', borderRadius: 12, border: '1px solid #fed7aa', background: '#fff7ed', color: '#9a3412', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 14, flexWrap: 'wrap' }}>
                  <div style={{ minWidth: 0 }}>
                    <b style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 14 }}><AlertTriangle size={16} /> Stock faible : réapprovisionnement conseillé</b>
                    <div style={{ marginTop: 5, fontSize: 12, lineHeight: 1.6 }}>
                      {lowStockItems.map((stock) => `${stock.nom_produit} : ${stock.remaining} unité(s)`).join(' · ')}
                    </div>
                  </div>
                  <button type="button" onClick={acknowledgeLowStock} style={{ flexShrink: 0, border: 0, borderRadius: 8, background: '#c2410c', color: '#fff', padding: '8px 14px', fontWeight: 800, cursor: 'pointer' }}>J’ai compris</button>
                </section>
              )}

              {/* TABLEAU DE SUIVI DES COMMANDES EN DIRECT */}
              <section className="orders-panel" style={{ marginTop: '1.75rem', background: '#ffffff', borderRadius: '16px', padding: '1.5rem', boxShadow: '0 4px 6px -1px rgba(0,0,0,0.05), 0 2px 4px -2px rgba(0,0,0,0.05)' }}>
                <div className="panel-head" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '1rem', marginBottom: '1.25rem' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                    <h2 style={{ fontSize: '18px', fontWeight: '800', color: '#1e293b', margin: 0 }}>
                      Suivi des commandes
                    </h2>
                    <span className="status live" style={{ background: '#dcfce7', color: '#15803d', padding: '4px 10px', borderRadius: '20px', fontWeight: '700', fontSize: '12px' }}>
                      ● En direct
                    </span>
                    <small style={{ color: '#94a3b8', fontSize: '12px' }}>Actualisé {lastRefreshed}</small>
                  </div>

                  <div className="order-tools" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <input
                      type="date"
                      aria-label="Afficher les commandes du jour choisi"
                      value={orderDateFilter}
                      onChange={(e) => setOrderDateFilter(e.target.value)}
                      style={{ padding: '8px 10px', border: '1px solid #e2e8f0', borderRadius: 8, color: '#475569', background: '#fff', fontSize: 12 }}
                    />
                    <label style={{ display: 'flex', alignItems: 'center', background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '8px', padding: '6px 12px', width: '220px' }}>
                      <Search size={16} color="#94a3b8" />
                      <input
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        placeholder="Rechercher N° ou client..."
                        style={{ border: 'none', background: 'transparent', outline: 'none', marginLeft: '6px', fontSize: '12px', width: '100%' }}
                      />
                    </label>

                    <select
                      value={statusFilter}
                      onChange={(e) => setStatusFilter(e.target.value)}
                      style={{
                        padding: '8px 12px',
                        borderRadius: '8px',
                        border: '1px solid #e2e8f0',
                        background: '#ffffff',
                        fontSize: '12px',
                        fontWeight: '600',
                        color: '#475569',
                        cursor: 'pointer',
                      }}
                    >
                      <option value="all">Tous les statuts</option>
                      <option value="livre">Livré</option>
                      <option value="en_cours">En cours</option>
                      <option value="echec">Échoué / Annulé</option>
                      <option value="en_attente">En attente</option>
                    </select>

                    <button
                      onClick={fetchData}
                      style={{
                        background: '#f8fafc',
                        border: '1px solid #e2e8f0',
                        borderRadius: '8px',
                        padding: '8px',
                        cursor: 'pointer',
                        display: 'grid',
                        placeItems: 'center',
                      }}
                      title="Actualiser"
                    >
                      <RefreshCw size={15} color="#475569" />
                    </button>
                  </div>
                </div>

                <div className="table-scroll" style={{ overflowX: 'auto' }}>
                  <table className="partner-tracking-table" style={{ width: '100%', borderCollapse: 'separate', borderSpacing: '0 8px' }}>
                    <thead>
                      <tr style={{ color: '#64748b', fontSize: '11px', fontWeight: '800', textAlign: 'left', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                        <th style={{ padding: '8px 16px' }}>COMMANDE & PRODUIT</th>
                        <th style={{ padding: '8px 16px' }}>APPEL CLIENT</th>
                        <th style={{ padding: '8px 16px' }}>AVIS DISPATCH</th>
                        <th style={{ padding: '8px 16px' }}>HEURE SOUHAITÉE</th>
                        <th style={{ padding: '8px 16px' }}>COURSE / LIVREUR</th>
                        <th style={{ padding: '8px 16px' }}>RÉSULTAT</th>
                        <th style={{ padding: '8px 16px', textAlign: 'right' }}>MONTANT</th>
                        <th style={{ padding: '8px 16px', textAlign: 'center' }}>ACTIONS</th>
                      </tr>
                    </thead>
                    <tbody>
                      {visibleOrders.length === 0 ? (
                        <tr>
                          <td colSpan="8" style={{ textAlign: 'center', padding: '3rem 1rem', color: '#94a3b8' }}>
                            {loading ? 'Chargement des commandes en direct...' : 'Aucune commande enregistrée pour le moment.'}
                          </td>
                        </tr>
                      ) : (
                        visibleOrders.map((order) => {
                          const isClientJoignable = order.client_joignable === true;
                          const isClientInjoignable = order.client_joignable === false;
                          const isOrderCancelled = order.statut === 'annulee';
                          const isOrderDelivered = order.statut === 'livre';
                          const isOrderFailed = order.statut === 'echec' || order.statut === 'retourne';
                          const dispatchValidated = order.avis_dispatch === 'valide' || order.commande_confirmee;
                          const hasDriver = !!order.livreur;
                          const driverName = order.livreur?.user
                            ? `${order.livreur.user.prenom || ''} ${order.livreur.user.nom || ''}`.trim()
                            : (order.livreur?.nom || 'Livreur assigné');

                          return (
                            <tr
                              key={order.id}
                              className={isOrderDelivered ? 'partner-order-delivered' : isOrderCancelled || isOrderFailed ? 'partner-order-failed' : ''}
                              style={{
                                background: '#ffffff',
                                boxShadow: '0 1px 3px rgba(0,0,0,0.04)',
                                borderBottom: '1px solid #f1f5f9',
                                fontSize: '13px',
                              }}
                            >
                              <td style={{ padding: '14px 16px' }}>
                                <div style={{ fontWeight: '800', color: '#1e293b' }}>
                                  #LIV- {order.produit_nom || order.articles?.map((article) => article.nom_produit || article.nom || article.produit_nom).filter(Boolean).join(', ') || 'Colis'}
                                </div>
                                <div style={{ fontSize: '10px', color: '#94a3b8', marginTop: '2px' }}>
                                  {safeDate(order.created_at)?.toLocaleDateString('fr-FR') || 'Date indisponible'} · {safeDate(order.created_at)?.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) || '—'}
                                </div>
                                <div style={{ fontSize: '10px', color: '#64748b', marginTop: '3px' }}>
                                  { [order.adresse_livraison, order.ville_destination].filter(Boolean).join(' · ') || 'Lieu non renseigné' }
                                </div>
                              </td>

                              <td className={`partner-stage-cell ${isClientJoignable ? 'stage-complete' : isClientInjoignable ? 'stage-cancelled' : ''}`} style={{ padding: '14px 16px' }}>
                                {isClientJoignable ? (
                                  <span className="order-status-joignable" style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', padding: '4px 10px', borderRadius: '20px', background: '#e6fcf5', color: '#0ca678', fontSize: '12px', fontWeight: '700' }}>
                                    <Check className="stage-signal-icon" size={12} /> Joignable
                                  </span>
                                ) : isClientInjoignable ? (
                                  <span className="order-status-injoignable" style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', padding: '4px 10px', borderRadius: '20px', background: '#fee2e2', color: '#dc2626', fontSize: '12px', fontWeight: '700' }}>
                                    <X className="stage-signal-icon stage-signal-cancel" size={12} /> Injoignable
                                  </span>
                                ) : (
                                  <span style={{ display: 'inline-flex', alignItems: 'center', padding: '4px 10px', borderRadius: '20px', background: '#f1f5f9', color: '#64748b', fontSize: '12px', fontWeight: '600' }}>
                                    En attente
                                  </span>
                                )}
                              </td>

                              <td className={`partner-stage-cell ${isOrderCancelled ? 'stage-cancelled' : dispatchValidated ? 'stage-complete' : ''}`} style={{ padding: '14px 16px' }}>
                                {isOrderCancelled ? (
                                  <span className="order-status-annule" style={{ color: '#ef4444', fontWeight: '700', display: 'inline-flex', alignItems: 'center', gap: 4 }}><XCircle className="stage-signal-icon stage-signal-cancel" size={14} /> Annulé</span>
                                ) : isClientInjoignable ? (
                                  <span style={{ color: '#94a3b8', fontWeight: '700' }}>----</span>
                                ) : order.avis_dispatch === 'valide' || order.commande_confirmee ? (
                                  <span className="order-status-valide" style={{ color: '#10b981', fontWeight: '700', display: 'inline-flex', alignItems: 'center', gap: 4 }}><CheckCircle2 className="stage-signal-icon" size={14} /> Validé</span>
                                ) : order.avis_dispatch === 'annule' ? (
                                  <span className="order-status-annule" style={{ color: '#ef4444', fontWeight: '700', display: 'inline-flex', alignItems: 'center', gap: 4 }}><XCircle className="stage-signal-icon stage-signal-cancel" size={14} /> Annulé</span>
                                ) : (
                                  <span style={{ color: '#94a3b8' }}>----</span>
                                )}
                              </td>

                              <td className="partner-time-cell" style={{ padding: '14px 16px' }}>
                                {order.date_souhaitee && <small style={{ display: 'block', color: '#64748b', marginBottom: 4 }}>Le {safeDate(order.date_souhaitee)?.toLocaleDateString('fr-FR') || order.date_souhaitee}</small>}
                                <span className="partner-time-pill"><Clock3 size={13} />{order.heure_souhaitee || order.creneau_livraison || '14:30'}</span>
                              </td>

                              <td
                                className={`partner-stage-cell ${isOrderCancelled ? 'stage-cancelled' : hasDriver || isOrderDelivered ? 'stage-complete' : ''}`}
                                style={{
                                  padding: '14px 16px',
                                  cursor: hasDriver ? 'pointer' : 'default',
                                }}
                                onClick={() => {
                                  if (hasDriver) {
                                    setSelectedDriverModal({
                                      driverName,
                                      driverPhone: order.livreur?.user?.telephone || order.livreur?.telephone || '',
                                      driverMoto: order.livreur?.moto_matricule || 'Moto #04',
                                      zone_affectee: order.livreur?.zone_affectee || 'Douala',
                                      type_vehicule: order.livreur?.type_vehicule || 'moto',
                                    });
                                  }
                                }}
                                title={hasDriver ? "Cliquer pour voir les détails et contacter le livreur" : ""}
                              >
                                {isOrderCancelled ? (
                                  <span className="order-status-annule" style={{ color: '#ef4444', fontWeight: '600', display: 'inline-flex', alignItems: 'center', gap: 4 }}><XCircle className="stage-signal-icon stage-signal-cancel" size={14} /> Annulé</span>
                                ) : isClientInjoignable ? (
                                  <span style={{ color: '#b45309', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 4 }}><AlertTriangle size={14} /> À recontacter</span>
                                ) : order.statut === 'en_cours' ? (
                                  <span className="order-status-driver" style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '4px 12px', borderRadius: '20px', background: '#e0f2fe', color: '#0369a1', fontSize: '12px', fontWeight: '700', textDecoration: hasDriver ? 'underline' : 'none' }}>
                                    <Bike size={14} /> En cours • {driverName} <CheckCircle2 className="stage-signal-icon" size={14} />
                                  </span>
                                ) : hasDriver ? (
                                  <span className="order-status-driver" style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '4px 12px', borderRadius: '20px', background: '#f0fdf4', color: '#166534', fontSize: '12px', fontWeight: '700', textDecoration: 'underline' }}>
                                    <Bike size={14} /> {driverName} <CheckCircle2 className="stage-signal-icon" size={14} />
                                  </span>
                                ) : order.statut === 'livre' ? (
                                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, padding: '4px 10px', borderRadius: '20px', background: '#dcfce7', color: '#15803d', fontSize: '12px', fontWeight: '700' }}>
                                    <CheckCircle2 className="stage-signal-icon" size={14} /> Terminé
                                  </span>
                                ) : order.statut === 'annulee' ? (
                                  <span className="order-status-annule" style={{ color: '#ef4444', fontWeight: '600', display: 'inline-flex', alignItems: 'center', gap: 4 }}><XCircle className="stage-signal-icon stage-signal-cancel" size={14} /> Annulé</span>
                                ) : (
                                  <span style={{ color: '#94a3b8' }}>Non assigné</span>
                                )}
                              </td>

                              <td className={`partner-stage-cell ${isOrderDelivered ? 'stage-complete' : isOrderCancelled || order.statut === 'echec' || order.statut === 'retourne' ? 'stage-cancelled' : ''}`} style={{ padding: '14px 16px' }}>
                                {order.statut === 'livre' ? (
                                  <>
                                    <span className="order-status-livre" style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', padding: '4px 12px', borderRadius: '20px', background: '#10b981', color: '#ffffff', fontSize: '12px', fontWeight: '800' }}>
                                      <CheckCircle2 className="stage-signal-icon" size={13} /> Livré
                                    </span>
                                    <small style={{ display: 'block', marginTop: 4, color: '#64748b', fontSize: 10 }}>Livré à {safeDate(order.heure_fin)?.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) || 'heure inconnue'}</small>
                                  </>
                                ) : order.statut === 'echec' || order.statut === 'retourne' ? (
                                  <span className="order-status-echec" style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', padding: '4px 12px', borderRadius: '20px', background: '#fee2e2', color: '#dc2626', fontSize: '12px', fontWeight: '800' }}>
                                    <XCircle className="stage-signal-icon stage-signal-cancel" size={13} /> Échoué
                                  </span>
                                ) : isOrderCancelled ? (
                                  <span className="order-status-annule" style={{ display: 'inline-flex', alignItems: 'center', padding: '4px 10px', borderRadius: '20px', background: '#fef2f2', color: '#ef4444', fontSize: '12px', fontWeight: '700' }}>
                                    <><XCircle className="stage-signal-icon stage-signal-cancel" size={14} /> Annulée</>
                                  </span>
                                ) : (
                                  <span className="order-status-pending" style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', padding: '4px 12px', borderRadius: '20px', background: '#fef3c7', color: '#b45309', fontSize: '12px', fontWeight: '700' }}>
                                    <span style={{ width: '6px', height: '6px', borderRadius: '50%', background: '#d97706' }} /> En attente
                                  </span>
                                )}
                              </td>

                              <td style={{ padding: '14px 16px', textAlign: 'right' }}>
                                <div style={{ fontWeight: '850', fontSize: '14px', color: '#1e293b' }}>
                                  {(Number(order.montant || 0)).toLocaleString('fr-FR')}
                                </div>
                                <div style={{ fontSize: '10px', color: '#94a3b8', fontWeight: '700' }}>FCFA</div>
                                <div style={{ marginTop: 4, fontSize: 11, color: '#64748b' }}>Livraison : <b style={{ color: '#334155' }}>{Number(order.frais_livraison || 0).toLocaleString('fr-FR')} FCFA</b></div>
                              </td>

                              <td style={{ padding: '14px 16px', textAlign: 'center' }}>
                                {order.statut !== 'livre' && order.statut !== 'annulee' ? (
                                  <button
                                    type="button"
                                    onClick={() => setEditingOrder({ ...order, articles: getEditableOrderArticles(order) })}
                                    style={{
                                      border: '1px solid #cbd5e1',
                                      background: '#f8fafc',
                                      color: '#0284c7',
                                      padding: '5px 10px',
                                      borderRadius: '6px',
                                      cursor: 'pointer',
                                      display: 'inline-flex',
                                      alignItems: 'center',
                                      gap: '4px',
                                      fontSize: '12px',
                                      fontWeight: '700',
                                    }}
                                    title="Modifier la commande (prix, adresse, destinataire)"
                                  >
                                    <Edit2 size={13} /> Modifier
                                  </button>
                                ) : (
                                  <span style={{ color: '#cbd5e1', fontSize: '12px' }}>—</span>
                                )}
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>

                <div className="partner-table-pagination" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: '1.25rem', paddingTop: '1rem', borderTop: '1px solid #f1f5f9' }}>
                  <span style={{ fontSize: '12px', color: '#64748b' }}>
                    {Math.min(page * itemsPerPage, filteredOrders.length)}/{filteredOrders.length}
                  </span>

                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <button
                      disabled={page <= 1}
                      onClick={() => setPage((p) => p - 1)}
                      style={{ padding: '6px 14px', borderRadius: '8px', border: '1px solid #e2e8f0', background: '#ffffff', cursor: page > 1 ? 'pointer' : 'not-allowed', fontSize: '12px', fontWeight: '600' }}
                    >
                      &lt;&lt;
                    </button>
                    <span style={{ padding: '6px 12px', background: '#f8fafc', borderRadius: '8px', fontSize: '12px', fontWeight: '700', color: '#334155' }}>
                      {page}/{pageCount}
                    </span>
                    <button
                      disabled={page >= pageCount}
                      onClick={() => setPage((p) => p + 1)}
                      style={{ padding: '6px 14px', borderRadius: '8px', border: '1px solid #e2e8f0', background: '#ffffff', cursor: page < pageCount ? 'pointer' : 'not-allowed', fontSize: '12px', fontWeight: '600' }}
                    >
                      &gt;&gt;
                    </button>
                  </div>
                </div>
              </section>

              {/* SITUATION DES CAISSES & TRÉSORERIE */}
              <section className="treasury-section" style={{ marginTop: '2rem' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '1rem' }}>
                  <h3 style={{ margin: 0, fontSize: '16px', fontWeight: '800', color: '#1e293b' }}>
                    Situation des caisses & Trésorerie
                  </h3>
                  <small style={{ color: '#10b981', fontWeight: '700', fontSize: '12px' }}>● Calculé côté serveur</small>
                </div>

                <div className="cash-grid">
                  {/* Caisse 1 : Recouvrement */}
                  <article className="cash-card cash-card-collection" style={{ background: '#141c2b', borderRadius: '14px', padding: '1.25rem', color: '#ffffff', position: 'relative' }}>
                    <div className="card-head" style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                      <div style={{ width: '36px', height: '36px', borderRadius: '8px', background: '#2e3544', display: 'grid', placeItems: 'center' }}>
                        <WalletCards size={18} color="#ffffff" />
                      </div>
                      <div>
                        <span style={{ fontSize: '11px', color: '#94a3b8', fontWeight: '700' }}>Recouvrement</span>
                        <small style={{ display: 'block', fontSize: '10px', color: '#64748b' }}>Montant récupéré chez les clients</small>
                      </div>
                    </div>
                    <div className="cash-amount" style={{ fontSize: '28px', fontWeight: '850', color: '#ffffff', margin: '14px 0 4px' }}>
                      {(Number(finances.caisse_recouvrement || 0)).toLocaleString('fr-FR')} <small style={{ fontSize: '13px' }}>FCFA</small>
                    </div>
                    {dailyGainDeductions > 0 && <span className="partner-cash-daily-debit" aria-label={`Débits et retraits du jour : moins ${dailyGainDeductions.toLocaleString('fr-FR')} FCFA`}>−{dailyGainDeductions.toLocaleString('fr-FR')}</span>}
                    <button
                      onClick={() => handleSelectTab("collection")}
                      style={{ width: '100%', marginTop: '10px', padding: '7px', borderRadius: '8px', border: '1px solid #334155', background: 'transparent', color: '#cbd5e1', fontSize: '11px', fontWeight: '700', cursor: 'pointer' }}
                    >
                      Voir le détail des recouvrements →
                    </button>
                  </article>

                  {/* Caisse 2 : Frais de transport */}
                  <article className="cash-card orange" style={{ background: '#141c2b', borderRadius: '14px', padding: '1.25rem', color: '#ffffff' }}>
                    <div className="card-head" style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                      <div style={{ width: '36px', height: '36px', borderRadius: '8px', background: '#2e3544', display: 'grid', placeItems: 'center' }}>
                        <Truck size={18} color="#fb923c" />
                      </div>
                      <div>
                        <span style={{ fontSize: '11px', color: '#94a3b8', fontWeight: '700' }}>Frais transport</span>
                        <small style={{ display: 'block', fontSize: '10px', color: '#64748b' }}>Frais des courses effectuées</small>
                      </div>
                    </div>
                    <div className="cash-amount" style={{ fontSize: '28px', fontWeight: '850', color: '#fb923c', margin: '14px 0 4px' }}>
                      −{Math.abs(Number(finances.caisse_frais_transport || 0)).toLocaleString('fr-FR')} <small style={{ fontSize: '13px' }}>FCFA</small>
                    </div>
                    <button
                      onClick={() => handleSelectTab("transport")}
                      style={{ width: '100%', marginTop: '10px', padding: '7px', borderRadius: '8px', border: '1px solid #334155', background: 'transparent', color: '#cbd5e1', fontSize: '11px', fontWeight: '700', cursor: 'pointer' }}
                    >
                      Voir le détail des frais de transport →
                    </button>
                  </article>

                  {/* Caisse 3 : Caisse des gains */}
                  <article className="cash-card green" style={{ background: '#141c2b', borderRadius: '14px', padding: '1.25rem', color: '#ffffff', position: 'relative' }}>
                    <div className="partner-cash-cumulative" title="Solde total disponible pour un retrait">
                      <strong>{availableGains.toLocaleString('fr-FR')} FCFA</strong>
                    </div>
                    <div className="card-head" style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                      <div style={{ width: '36px', height: '36px', borderRadius: '8px', background: '#2e3544', display: 'grid', placeItems: 'center' }}>
                        <TrendingUp size={18} color="#34d399" />
                      </div>
                      <div>
                        <span style={{ fontSize: '11px', color: '#94a3b8', fontWeight: '700' }}>Gains</span>
                        <small style={{ display: 'block', fontSize: '10px', color: '#64748b' }}>Gains réalisés aujourd’hui</small>
                      </div>
                    </div>
                    <div className="cash-amount" style={{ fontSize: '28px', fontWeight: '850', color: Number(finances.caisse_gains_jour || 0) < 0 ? '#ef4444' : '#34d399', margin: '14px 0 6px' }}>
                      {(Number(finances.caisse_gains_jour || 0)).toLocaleString('fr-FR')} <small style={{ fontSize: '13px' }}>FCFA</small>
                    </div>
                    {Number(finances.reversements_en_attente || 0) > 0 && (
                      <span
                        className="payout-pending-indicator"
                        title={`${Number(finances.reversements_en_attente).toLocaleString('fr-FR')} FCFA en attente de virement`}
                        aria-label={`${Number(finances.reversements_en_attente).toLocaleString('fr-FR')} FCFA en attente de virement`}
                      />
                    )}
                    <button
                      onClick={() => setModalWithdrawalOpen(true)}
                      style={{
                        width: '100%',
                        padding: '8px',
                        borderRadius: '8px',
                        border: 'none',
                        background: '#ed174d',
                        color: '#ffffff',
                        fontWeight: '700',
                        fontSize: '11px',
                        cursor: 'pointer',
                      }}
                    >
                      Envoyer une demande de retrait
                    </button>
                  </article>
                </div>
              </section>

              {/* BOUTONS ACCÈS RAPIDES : MES COMMANDES & MES STOCKS */}
              <section className="quick-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '1rem', marginTop: '1.75rem' }}>
                <button
                  className="quick primary"
                  onClick={() => handleSelectTab("orders")}
                  style={{
                    background: '#ed174d',
                    color: '#ffffff',
                    border: 'none',
                    borderRadius: '14px',
                    padding: '1.25rem',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '1rem',
                    cursor: 'pointer',
                    textAlign: 'left',
                  }}
                >
                  <div style={{ width: '48px', height: '48px', borderRadius: '12px', background: 'rgba(255,255,255,0.2)', display: 'grid', placeItems: 'center' }}>
                    <Truck size={24} color="#ffffff" />
                  </div>
                  <div style={{ flex: 1 }}>
                    <b style={{ fontSize: '16px', display: 'block' }}>Mes commandes & expéditions</b>
                    <small style={{ fontSize: '12px', opacity: 0.9 }}>Créer des commandes, expéditions fret et consulter les factures</small>
                  </div>
                  <span style={{ fontSize: '20px', fontWeight: '800' }}>›</span>
                </button>

                <button
                  className="quick"
                  onClick={() => handleSelectTab("stock")}
                  style={{
                    background: '#ffffff',
                    color: '#1e293b',
                    border: '1px solid #e2e8f0',
                    borderRadius: '14px',
                    padding: '1.25rem',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '1rem',
                    cursor: 'pointer',
                    textAlign: 'left',
                    boxShadow: '0 2px 4px rgba(0,0,0,0.03)',
                  }}
                >
                  <div style={{ width: '48px', height: '48px', borderRadius: '12px', background: '#f1f5f9', display: 'grid', placeItems: 'center' }}>
                    <Box size={24} color="#334155" />
                  </div>
                  <div style={{ flex: 1 }}>
                    <b style={{ fontSize: '16px', display: 'block' }}>Mes stocks & ramassages</b>
                    <small style={{ fontSize: '12px', color: '#64748b' }}>Suivi des entrées, sorties et déclarer un nouveau stock</small>
                  </div>
                  <span style={{ fontSize: '20px', fontWeight: '800', color: '#94a3b8' }}>›</span>
                </button>
              </section>

              {/* ASSISTANCE WHATSAPP (Mobile : positionné proprement sous les boutons d'action) */}
              <section className="partner-whatsapp-card">
                <a
                  href="https://wa.me/237693542013"
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="Contacter l'assistance sur WhatsApp"
                >
                  <MessageCircle size={19} /> Assistance WhatsApp
                </a>
              </section>
            </div>
          </div>

          {/* 2. MES OPÉRATIONS / COMMANDES (EMBEDDED) */}
          {visitedTabs.has("orders") && (
            <div style={{ display: activeTab === "orders" ? "block" : "none" }}>
              <PartnerOrders
                embedded={true}
                theme={theme}
                onToggleTheme={onToggleTheme}
                onLogout={onLogout}
                onNavigate={handleSelectTab}
              />
            </div>
          )}

          {/* 3. MON STOCK / RAMASSAGES (EMBEDDED) */}
          {visitedTabs.has("stock") && (
            <div style={{ display: activeTab === "stock" ? "block" : "none" }}>
              <PartnerStock
                embedded={true}
                theme={theme}
                onToggleTheme={onToggleTheme}
                onLogout={onLogout}
                onNavigate={handleSelectTab}
              />
            </div>
          )}

          {/* 4. STATISTIQUES */}
          {visitedTabs.has("statistics") && (
            <div style={{ display: activeTab === "statistics" ? "block" : "none" }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '1rem' }}>
                <div>
                  <h1 style={{ margin: 0, fontSize: '24px', fontWeight: '850', color: theme === 'dark' ? '#f1f5f9' : '#1e293b' }}>
                    Statistiques de performance
                  </h1>
                  <p style={{ margin: '4px 0 0 0', color: theme === 'dark' ? '#94a3b8' : '#64748b', fontSize: '13px' }}>
                  </p>
                </div>
              </div>

              {/* 6 Cartes KPI Statistiques */}
              <div className="partner-statistics-kpis" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '1rem' }}>
                <div className="partner-stat-card" style={{ background: theme === 'dark' ? '#1e293b' : '#fff', padding: '1.25rem', borderRadius: '12px', border: theme === 'dark' ? '1px solid #334155' : '1px solid #e2e8f0', boxShadow: '0 2px 4px rgba(0,0,0,0.02)' }}>
                  <span style={{ fontSize: '11px', color: theme === 'dark' ? '#94a3b8' : '#64748b', fontWeight: '700' }}>Taux de réussite</span>
                  <div style={{ fontSize: '26px', fontWeight: '850', color: '#10b981', margin: '4px 0' }}>{successRate}%</div>
                  <small style={{ color: theme === 'dark' ? '#94a3b8' : '#64748b', fontSize: '11px' }}>Objectif : &gt; 90%</small>
                </div>

                <div className="partner-stat-card" style={{ background: theme === 'dark' ? '#1e293b' : '#fff', padding: '1.25rem', borderRadius: '12px', border: theme === 'dark' ? '1px solid #334155' : '1px solid #e2e8f0', boxShadow: '0 2px 4px rgba(0,0,0,0.02)' }}>
                  <span style={{ fontSize: '11px', color: theme === 'dark' ? '#94a3b8' : '#64748b', fontWeight: '700' }}>Total commandes</span>
                  <div style={{ fontSize: '26px', fontWeight: '850', color: theme === 'dark' ? '#f1f5f9' : '#1e293b', margin: '4px 0' }}>{totalOrdersCount}</div>
                  <small style={{ color: theme === 'dark' ? '#94a3b8' : '#64748b', fontSize: '11px' }}>Toutes périodes</small>
                </div>

                <div className="partner-stat-card" style={{ background: theme === 'dark' ? '#1e293b' : '#fff', padding: '1.25rem', borderRadius: '12px', border: theme === 'dark' ? '1px solid #334155' : '1px solid #e2e8f0', boxShadow: '0 2px 4px rgba(0,0,0,0.02)' }}>
                  <span style={{ fontSize: '11px', color: theme === 'dark' ? '#94a3b8' : '#64748b', fontWeight: '700' }}>Livrées avec succès</span>
                  <div style={{ fontSize: '26px', fontWeight: '850', color: '#16a34a', margin: '4px 0' }}>{deliveredOrdersCount}</div>
                  <small style={{ color: '#16a34a', fontSize: '11px', fontWeight: '700' }}>Colis remis au client</small>
                </div>

                <div className="partner-stat-card" style={{ background: theme === 'dark' ? '#1e293b' : '#fff', padding: '1.25rem', borderRadius: '12px', border: theme === 'dark' ? '1px solid #334155' : '1px solid #e2e8f0', boxShadow: '0 2px 4px rgba(0,0,0,0.02)' }}>
                  <span style={{ fontSize: '11px', color: theme === 'dark' ? '#94a3b8' : '#64748b', fontWeight: '700' }}>En cours de course</span>
                  <div style={{ fontSize: '26px', fontWeight: '850', color: '#0284c7', margin: '4px 0' }}>{inProgressOrdersCount}</div>
                  <small style={{ color: '#0284c7', fontSize: '11px', fontWeight: '700' }}>Livreurs en mission</small>
                </div>

                <div className="partner-stat-card" style={{ background: theme === 'dark' ? '#1e293b' : '#fff', padding: '1.25rem', borderRadius: '12px', border: theme === 'dark' ? '1px solid #334155' : '1px solid #e2e8f0', boxShadow: '0 2px 4px rgba(0,0,0,0.02)' }}>
                  <span style={{ fontSize: '11px', color: theme === 'dark' ? '#94a3b8' : '#64748b', fontWeight: '700' }}>Échecs & Annulations</span>
                  <div style={{ fontSize: '26px', fontWeight: '850', color: '#ef4444', margin: '4px 0' }}>{failedOrdersCount}</div>
                  <small style={{ color: '#ef4444', fontSize: '11px' }}>Injoignables / Rejets</small>
                </div>

                <div className="partner-stat-card" style={{ background: theme === 'dark' ? '#1e293b' : '#fff', padding: '1.25rem', borderRadius: '12px', border: theme === 'dark' ? '1px solid #334155' : '1px solid #e2e8f0', boxShadow: '0 2px 4px rgba(0,0,0,0.02)' }}>
                  <span style={{ fontSize: '11px', color: theme === 'dark' ? '#94a3b8' : '#64748b', fontWeight: '700' }}>Articles référencés</span>
                  <div style={{ fontSize: '26px', fontWeight: '850', color: '#a855f7', margin: '4px 0' }}>{stocks.length}</div>
                  <small style={{ color: theme === 'dark' ? '#94a3b8' : '#64748b', fontSize: '11px' }}>En magasin Akwa</small>
                </div>
              </div>

              {/* Barres visuelles de répartition */}
              <div className="partner-stat-distribution" style={{ background: theme === 'dark' ? '#1e293b' : '#fff', padding: '1.5rem', borderRadius: '14px', border: theme === 'dark' ? '1px solid #334155' : '1px solid #e2e8f0' }}>
                <h3 style={{ margin: '0 0 1rem 0', fontSize: '16px', fontWeight: '800', color: theme === 'dark' ? '#f1f5f9' : '#1e293b' }}>
                  Répartition des statuts de livraison
                </h3>
                <div style={{ height: '20px', borderRadius: '10px', background: theme === 'dark' ? '#0f172a' : '#f1f5f9', display: 'flex', overflow: 'hidden' }}>
                  <div style={{ width: `${totalOrdersCount > 0 ? (deliveredOrdersCount / totalOrdersCount) * 100 : 0}%`, background: '#10b981' }} title={`Livrées: ${deliveredOrdersCount}`} />
                  <div style={{ width: `${totalOrdersCount > 0 ? (inProgressOrdersCount / totalOrdersCount) * 100 : 0}%`, background: '#0284c7' }} title={`En cours: ${inProgressOrdersCount}`} />
                  <div style={{ width: `${totalOrdersCount > 0 ? (pendingOrdersCount / totalOrdersCount) * 100 : 0}%`, background: '#f59e0b' }} title={`En attente: ${pendingOrdersCount}`} />
                  <div style={{ width: `${totalOrdersCount > 0 ? (failedOrdersCount / totalOrdersCount) * 100 : 0}%`, background: '#ef4444' }} title={`Échecs: ${failedOrdersCount}`} />
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '1.5rem', marginTop: '1rem', fontSize: '12px', color: theme === 'dark' ? '#94a3b8' : '#64748b' }}>
                  <span style={{ display: 'flex', alignItems: 'center', gap: '6px' }}><i style={{ width: '10px', height: '10px', borderRadius: '50%', background: '#10b981', display: 'inline-block' }} /> Livrées ({deliveredOrdersCount})</span>
                  <span style={{ display: 'flex', alignItems: 'center', gap: '6px' }}><i style={{ width: '10px', height: '10px', borderRadius: '50%', background: '#0284c7', display: 'inline-block' }} /> En cours ({inProgressOrdersCount})</span>
                  <span style={{ display: 'flex', alignItems: 'center', gap: '6px' }}><i style={{ width: '10px', height: '10px', borderRadius: '50%', background: '#f59e0b', display: 'inline-block' }} /> En attente ({pendingOrdersCount})</span>
                  <span style={{ display: 'flex', alignItems: 'center', gap: '6px' }}><i style={{ width: '10px', height: '10px', borderRadius: '50%', background: '#ef4444', display: 'inline-block' }} /> Échecs / Annulées ({failedOrdersCount})</span>
                </div>
              </div>
            </div>
          </div>
        )}

          {/* 5. CAISSE DE RECOUVREMENT */}
          {visitedTabs.has("collection") && (
            <div style={{ display: activeTab === "collection" ? "block" : "none" }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
              <div style={{ background: 'linear-gradient(135deg, #1e293b, #0f172a)', padding: '2rem', borderRadius: '16px', color: '#fff', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
                <div>
                  <span style={{ fontSize: '12px', color: '#94a3b8', fontWeight: '700', letterSpacing: '0.05em' }}>CAISSE DE RECOUVREMENT</span>
                  <h1 style={{ margin: '6px 0', fontSize: '34px', fontWeight: '850', color: '#fff' }}>
                    {(collectedOrders.reduce((sum, order) => sum + Number(order.montant || 0), 0) + collectionDeposits.reduce((sum, operation) => sum + Number(operation.montant || 0), 0)).toLocaleString('fr-FR')} <small style={{ fontSize: '16px' }}>FCFA</small>
                  </h1>
                  <p style={{ margin: 0, fontSize: '12px', color: '#94a3b8' }}>
                    Encaissements clients et versements reçus dans la caisse de recouvrement.
                  </p>
                </div>
                <button
                  onClick={() => setActiveTab("earnings")}
                  style={{ padding: '10px 20px', borderRadius: '10px', border: 'none', background: '#ed174d', color: '#fff', fontWeight: '700', fontSize: '13px', cursor: 'pointer' }}
                >
                  Accéder à la caisse des gains →
                </button>
              </div>

              {/* Tableau détaillé des encaissements COD et versements de recouvrement */}
              <div style={{ background: '#fff', borderRadius: '14px', padding: '1.5rem', border: '1px solid #e2e8f0' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem', flexWrap: 'wrap', gap: '1rem' }}>
                  <h3 style={{ margin: 0, fontSize: '16px', fontWeight: '800', color: '#1e293b' }}>
                    Historique des encaissements et versements reçus
                  </h3>
                  <small style={{ color: '#64748b' }}>{collectedOrders.length} livraison(s) · {collectionDeposits.length} versement(s)</small>
                  <input type="date" aria-label="Filtrer les encaissements par date" value={cashDateFilter} onChange={(e) => setCashDateFilter(e.target.value)} style={{ padding: '7px 9px', border: '1px solid #e2e8f0', borderRadius: 8, color: '#475569' }} />
                </div>

                <div className="table-scroll" style={{ overflowX: 'auto' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px' }}>
                    <thead>
                      <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0', textAlign: 'left', color: '#64748b', fontSize: '11px', textTransform: 'uppercase' }}>
                        <th style={{ padding: '10px 14px' }}>Date</th>
                        <th style={{ padding: '10px 14px' }}>N° Suivi / Commande</th>
                        <th style={{ padding: '10px 14px' }}>Client</th>
                        <th style={{ padding: '10px 14px' }}>Livreur</th>
                        <th style={{ padding: '10px 14px' }}>Statut Encaissement</th>
                        <th style={{ padding: '10px 14px', textAlign: 'right' }}>Montant perçu</th>
                      </tr>
                    </thead>
                    <tbody>
                      {collectedOrders.length === 0 && collectionDeposits.length === 0 ? (
                        <tr>
                          <td colSpan="6" style={{ textAlign: 'center', padding: '2.5rem', color: '#94a3b8' }}>
                            Aucun encaissement ni versement reçu pour le moment.
                          </td>
                        </tr>
                      ) : (
                        collectedOrders.map((o) => (
                          <tr key={o.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                            <td style={{ padding: '12px 14px', color: '#64748b', fontSize: '12px' }}>
                              {new Date(o.updated_at || o.created_at).toLocaleDateString('fr-FR')} {new Date(o.updated_at || o.created_at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}
                            </td>
                            <td style={{ padding: '12px 14px', fontWeight: '700', color: '#1e293b' }}>
                              #{formatOrderRef(o.numero_suivi || o.reference)}
                            </td>
                            <td style={{ padding: '12px 14px' }}>
                              <b style={{ display: 'block', color: '#334155' }}>{o.nom_destinataire}</b>
                              <small style={{ color: '#64748b' }}>{o.adresse_livraison || o.ville_destination}</small>
                            </td>
                            <td style={{ padding: '12px 14px', color: '#0369a1', fontWeight: '600' }}>
                              {o.livreur?.user?.nom || 'Livreur Danni'}
                            </td>
                            <td style={{ padding: '12px 14px' }}>
                              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', background: '#dcfce7', color: '#15803d', padding: '3px 10px', borderRadius: '20px', fontSize: '11px', fontWeight: '700' }}>
                                <CheckCircle2 size={12} /> Encaissé en agence
                              </span>
                            </td>
                            <td style={{ padding: '12px 14px', textAlign: 'right', fontWeight: '800', color: '#1e293b' }}>
                              {(Number(o.montant || 0)).toLocaleString('fr-FR')} FCFA
                            </td>
                          </tr>
                        ))
                      )}
                      {collectionDeposits.map((operation) => (
                        <tr key={`versement-${operation.id}`} style={{ borderBottom: '1px solid #f1f5f9', background: '#f0fdf4' }}>
                          <td style={{ padding: '12px 14px', color: '#64748b', fontSize: '12px' }}>
                            {safeDate(operation.created_at)?.toLocaleDateString('fr-FR') || '—'} {safeDate(operation.created_at)?.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) || ''}
                          </td>
                          <td style={{ padding: '12px 14px', fontWeight: '700', color: '#15803d' }}>Versement recouvrement</td>
                          <td style={{ padding: '12px 14px' }}><b style={{ display: 'block', color: '#334155' }}>Apport en caisse</b><small style={{ color: '#64748b' }}>{operation.motif || 'Versement reçu'}</small></td>
                          <td style={{ padding: '12px 14px', color: '#0369a1', fontWeight: '600' }}>Administration</td>
                          <td style={{ padding: '12px 14px' }}><span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, background: '#dcfce7', color: '#15803d', padding: '3px 10px', borderRadius: 20, fontSize: 11, fontWeight: 700 }}><CheckCircle2 size={12} /> Versement reçu</span></td>
                          <td style={{ padding: '12px 14px', textAlign: 'right', fontWeight: '800', color: '#15803d' }}>+{Number(operation.montant || 0).toLocaleString('fr-FR')} FCFA</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* 6. CAISSE FRAIS DE TRANSPORT */}
        {visitedTabs.has("transport") && (
          <div style={{ display: activeTab === "transport" ? "block" : "none" }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
              <div style={{ background: 'linear-gradient(135deg, #431407, #270d03)', padding: '2rem', borderRadius: '16px', color: '#fff', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
                <div>
                  <span style={{ fontSize: '12px', color: '#fdba74', fontWeight: '700', letterSpacing: '0.05em' }}>CAISSE FRAIS DE TRANSPORT</span>
                  <h1 style={{ margin: '6px 0', fontSize: '34px', fontWeight: '850', color: '#ffedd5' }}>
                    {transportOrders.reduce((sum, order) => sum + Number(order.frais_livraison || 0), 0).toLocaleString('fr-FR')} <small style={{ fontSize: '16px' }}>FCFA</small>
                  </h1>
                  <p style={{ margin: 0, fontSize: '12px', color: '#fed7aa' }}>
                    Total des frais de courses et acheminements logistiques facturés par Danni Express.
                  </p>
                </div>
                <button
                  onClick={() => setActiveTab("orders")}
                  style={{ padding: '10px 20px', borderRadius: '10px', border: 'none', background: '#f97316', color: '#fff', fontWeight: '700', fontSize: '13px', cursor: 'pointer' }}
                >
                  Créer une nouvelle course →
                </button>
              </div>

              <div style={{ background: '#fff', borderRadius: '14px', padding: '1.5rem', border: '1px solid #e2e8f0' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10, marginBottom: '1.25rem' }}>
                  <h3 style={{ margin: 0, fontSize: '16px', fontWeight: '800', color: '#1e293b' }}>Détail des frais logistiques par course</h3>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <select aria-label="Période des courses" value={transportPeriod} onChange={(e) => setTransportPeriod(e.target.value)} style={{ padding: '8px 10px', border: '1px solid #e2e8f0', borderRadius: 8 }}>
                      <option value="day">Par jour</option><option value="week">Par semaine</option><option value="month">Par mois</option><option value="all">Tout l’historique</option>
                    </select>
                    <input type="date" aria-label="Date de référence" value={transportAnchorDate} onChange={(e) => setTransportAnchorDate(e.target.value)} style={{ padding: '8px 10px', border: '1px solid #e2e8f0', borderRadius: 8 }} />
                  </div>
                </div>

                <div className="table-scroll" style={{ overflowX: 'auto' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px' }}>
                    <thead>
                      <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0', textAlign: 'left', color: '#64748b', fontSize: '11px', textTransform: 'uppercase' }}>
                        <th style={{ padding: '10px 14px' }}>Date</th>
                        <th style={{ padding: '10px 14px' }}>Course / N° Suivi</th>
                        <th style={{ padding: '10px 14px' }}>Destination</th>
                        <th style={{ padding: '10px 14px' }}>Type de transport</th>
                        <th style={{ padding: '10px 14px' }}>Statut</th>
                        <th style={{ padding: '10px 14px', textAlign: 'right' }}>Frais transport</th>
                      </tr>
                    </thead>
                    <tbody>
                      {transportOrders.length === 0 ? (
                        <tr>
                          <td colSpan="6" style={{ textAlign: 'center', padding: '2.5rem', color: '#94a3b8' }}>
                            Aucune course répertoriée.
                          </td>
                        </tr>
                      ) : (
                        transportOrders.map((o) => (
                          <tr key={o.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                            <td style={{ padding: '12px 14px', color: '#64748b', fontSize: '12px' }}>
                              {safeDate(o.heure_fin || o.created_at)?.toLocaleDateString('fr-FR') || '—'}
                              <small style={{ display: 'block' }}>{safeDate(o.heure_fin || o.created_at)?.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) || '—'}</small>
                            </td>
                            <td style={{ padding: '12px 14px', fontWeight: '700', color: '#1e293b' }}>
                              #{o.numero_suivi || o.reference}
                              <small style={{ display: 'block', color: '#64748b', fontWeight: 500 }}>{o.produit_nom || 'Colis'}</small>
                            </td>
                            <td style={{ padding: '12px 14px', color: '#334155' }}>
                              {o.adresse_livraison || o.ville_destination || 'Douala'}
                            </td>
                            <td style={{ padding: '12px 14px' }}>
                              <span style={{ background: '#f1f5f9', color: '#475569', padding: '3px 8px', borderRadius: '12px', fontSize: '11px', fontWeight: '600' }}>
                                {o.type_livraison === 'expedition' ? 'Expédition Régionale' : 'Course Express Moto'}
                              </span>
                            </td>
                            <td style={{ padding: '12px 14px' }}>
                              <span style={{ color: o.statut === 'livre' ? '#16a34a' : '#64748b', fontWeight: '700', fontSize: '12px' }}>
                                {o.statut === 'livre' ? 'Clôturée' : 'En traitement'}
                              </span>
                            </td>
                            <td style={{ padding: '12px 14px', textAlign: 'right', fontWeight: '800', color: '#ea580c' }}>
                              {(Number(o.frais_livraison || 1500)).toLocaleString('fr-FR')} FCFA
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* 7. CAISSE DES GAINS */}
        {visitedTabs.has("earnings") && (
          <div style={{ display: activeTab === "earnings" ? "block" : "none" }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
              <div className="partner-earnings-banner" style={{ background: 'linear-gradient(135deg, #064e3b, #022c22)', padding: '2.25rem', borderRadius: '16px', color: '#fff', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1.5rem' }}>
                <div>
                  <span style={{ fontSize: '12px', color: '#6ee7b7', fontWeight: '800', letterSpacing: '0.05em' }}>CAISSE DES GAINS PARTENAIRE</span>
                  <h1 style={{ margin: '8px 0', fontSize: '38px', fontWeight: '900', color: Number(finances.caisse_gains || 0) < 0 ? '#fca5a5' : '#a7f3d0' }}>
                    {(Number(finances.caisse_gains || 0)).toLocaleString('fr-FR')} <small style={{ fontSize: '18px' }}>FCFA</small>
                  </h1>
                  <p style={{ margin: 0, fontSize: '13px', color: '#6ee7b7' }}>
                    Solde net disponible pour virement vers votre compte Orange Money ou MTN Mobile Money.
                  </p>
                </div>
                <button
                  onClick={() => setModalWithdrawalOpen(true)}
                  style={{
                    padding: '12px 24px',
                    borderRadius: '12px',
                    border: 'none',
                    background: '#10b981',
                    color: '#ffffff',
                    fontWeight: '800',
                    fontSize: '14px',
                    cursor: 'pointer',
                    boxShadow: '0 4px 12px rgba(16, 185, 129, 0.4)',
                  }}
                >
                  Demander un virement / retrait immédiat
                </button>
              </div>

              {/* Historique des retraits (Tableau 3 colonnes responsive qui s'affiche entièrement) */}
              <div className="partner-withdrawals-card" style={{ background: '#fff', borderRadius: '14px', padding: '1.5rem', border: '1px solid #e2e8f0' }}>
                <h3 style={{ margin: '0 0 1.25rem 0', fontSize: '16px', fontWeight: '800', color: '#1e293b' }}>
                  Historique des demandes de reversements & retraits
                </h3>

                <div className="table-responsive-withdrawals" style={{ width: '100%', overflowX: 'auto' }}>
                  <table className="partner-withdrawals-table" style={{ width: '100%', borderCollapse: 'separate', borderSpacing: '0 6px', fontSize: '13px', tableLayout: 'fixed' }}>
                    <thead>
                      <tr style={{ background: '#f8fafc', color: '#64748b', fontSize: '11px', fontWeight: '800', textAlign: 'left', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                        <th style={{ padding: '8px 10px', minWidth: 220 }}>DATE & RÉFÉRENCE</th>
                        <th style={{ padding: '8px 6px', minWidth: 110, textAlign: 'center' }}>STATUT</th>
                        <th style={{ padding: '8px 6px', minWidth: 90, textAlign: 'center' }}>CAPTURE / REÇU</th>
                        <th style={{ padding: '8px 10px', minWidth: 180, textAlign: 'right' }}>MONTANT & SOLDES</th>
                      </tr>
                    </thead>
                    <tbody>
                      {Array.isArray(finances.operations) && finances.operations.filter(o => o.type === 'reversement_partenaire').length > 0 ? (
                        finances.operations.filter(o => o.type === 'reversement_partenaire').map((op) => (
                          <tr
                            key={op.id}
                            style={{
                              background: '#ffffff',
                              boxShadow: '0 1px 2px rgba(0,0,0,0.03)',
                              borderBottom: '1px solid #f1f5f9',
                            }}
                          >
                            {/* 1. DATE & RÉFÉRENCE */}
                            <td style={{ padding: '10px 10px' }}>
                              <div style={{ fontWeight: '800', color: '#1e293b', fontSize: '12px' }}>
                                {new Date(op.created_at).toLocaleDateString('fr-FR')} <span style={{ fontSize: '11px', color: '#94a3b8', fontWeight: '600' }}>{new Date(op.created_at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}</span>
                              </div>
                              <div style={{ fontSize: '11px', color: '#64748b', marginTop: '2px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                <span style={{ fontWeight: '700', color: '#0f766e' }}>#{op.reference || `RET-${op.id}`}</span> • {op.methode_paiement || 'Mobile Money'}
                              </div>
                            </td>

                            {/* 2. STATUT */}
                            <td style={{ padding: '10px 6px', textAlign: 'center' }}>
                              <span style={{
                                padding: '3px 8px',
                                borderRadius: '20px',
                                fontSize: '11px',
                                fontWeight: '700',
                                background: op.statut === 'valide' ? '#dcfce7' : op.statut === 'annule' ? '#fee2e2' : '#fef3c7',
                                color: op.statut === 'valide' ? '#15803d' : op.statut === 'annule' ? '#b91c1c' : '#b45309',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '4px',
                                whiteSpace: 'nowrap',
                              }}>
                                {op.statut === 'valide' ? <><CheckCircle2 size={12} /> Effectué</> : op.statut === 'annule' ? 'Refusé' : 'En cours'}
                              </span>
                              {op.statut !== 'en_attente' && <small style={{ display: 'block', marginTop: 4, color: '#64748b', fontSize: 10 }}>Traité le {safeDate(op.date_validation || op.updated_at)?.toLocaleString('fr-FR') || '—'}</small>}
                            </td>

                            {/* 3. CAPTURE / REÇU DÉDIÉ */}
                            <td style={{ padding: '10px 6px', textAlign: 'center' }}>
                              {op.justificatif_path ? (
                                <div style={{ display: 'inline-flex', flexDirection: 'column', alignItems: 'center' }}>
                                  <button
                                    type="button"
                                    onClick={() => setLightboxImage(`${getServerOrigin()}${op.justificatif_path}`)}
                                    style={{
                                      padding: 0,
                                      border: '2px solid #0284c7',
                                      borderRadius: '8px',
                                      overflow: 'hidden',
                                      width: '42px',
                                      height: '42px',
                                      cursor: 'pointer',
                                      display: 'block',
                                      boxShadow: '0 2px 5px rgba(0,0,0,0.15)',
                                      background: '#fff',
                                    }}
                                    title="Cliquer pour voir la capture agrandie"
                                  >
                                    <img
                                      src={`${getServerOrigin()}${op.justificatif_path}`}
                                      alt="Reçu"
                                      style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                                    />
                                  </button>
                                  
                                </div>
                              ) : (
                                <span style={{ color: '#94a3b8', fontSize: 11 }}>—</span>
                              )}
                            </td>

                            {/* 3. MONTANT */}
                            <td style={{ padding: '10px 10px', textAlign: 'right' }}>
                              <div style={{ fontWeight: '850', color: '#047857', fontSize: '13px', whiteSpace: 'nowrap' }}>
                                -{(Number(op.montant || 0)).toLocaleString('fr-FR')} <small style={{ fontSize: '10px' }}>FCFA</small>
                              </div>
                              <small style={{ display: 'block', color: '#64748b', whiteSpace: 'nowrap' }}>Avant {Number(op.solde_avant !== null && op.solde_avant !== undefined ? op.solde_avant : withdrawalBalanceMap[op.id]?.before || 0).toLocaleString('fr-FR')} · Après {Number(op.solde_apres !== null && op.solde_apres !== undefined ? op.solde_apres : (Number(op.solde_avant || withdrawalBalanceMap[op.id]?.before || 0) - Number(op.montant || 0))).toLocaleString('fr-FR')} FCFA</small>
                            </td>
                          </tr>
                        ))
                      ) : (
                        <tr>
                          <td colSpan="4" style={{ textAlign: 'center', padding: '2.5rem 1rem', color: '#94a3b8' }}>
                            Aucune demande de retrait effectuée pour le moment.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* 8. SUIVI ET RELANCE */}
        {visitedTabs.has("follow-up") && (
          <div style={{ display: activeTab === "follow-up" ? "block" : "none" }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
              <div>
                <h1 style={{ margin: 0, fontSize: '24px', fontWeight: '850', color: '#1e293b' }}>
                  Suivi et relance des commandes
                </h1>
                <p style={{ margin: '4px 0 0 0', color: '#64748b', fontSize: '13px' }}>
                  Commandes nécessitant une attention particulière : clients injoignables, rendez-vous reportés ou échecs de livraison.
                </p>
              </div>

              {ordersNeedingFollowUp.length === 0 ? (
                <div style={{ background: '#fff', borderRadius: '16px', padding: '3rem', textAlign: 'center', border: '1px solid #e2e8f0' }}>
                  <CheckCircle2 size={48} color="#10b981" style={{ margin: '0 auto 1rem' }} />
                  <h3 style={{ margin: '0 0 8px 0', fontSize: '18px', color: '#1e293b' }}>Toutes les commandes sont à jour</h3>
                  <p style={{ margin: 0, color: '#64748b', fontSize: '13px' }}>
                    Aucun colis n’est en attente de relance ou en difficulté en ce moment.
                  </p>
                </div>
              ) : (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '1rem' }}>
                  {ordersNeedingFollowUp.map((order) => {
                    const isClientInjoignable = order.client_joignable === false;
                    const phone = order.telephone_destinataire || '';

                    return (
                      <div key={order.id} style={{ background: '#fff', borderRadius: '14px', padding: '1.5rem', border: '1px solid #fecaca', boxShadow: '0 2px 4px rgba(239, 68, 68, 0.05)' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '10px' }}>
                          <span style={{ background: '#fee2e2', color: '#dc2626', padding: '3px 10px', borderRadius: '20px', fontSize: '11px', fontWeight: '800' }}>
                            {isClientInjoignable ? 'Client Injoignable' : order.statut === 'echec' ? 'Échec de remise' : 'En attente validation'}
                          </span>
                          <span style={{ fontSize: '12px', fontWeight: '700', color: '#64748b' }}>
                            #{order.numero_suivi || order.reference}
                          </span>
                        </div>

                        <h4 style={{ margin: '0 0 4px 0', fontSize: '16px', color: '#1e293b' }}>
                          {order.nom_destinataire}
                        </h4>
                        <p style={{ margin: '0 0 12px 0', fontSize: '12px', color: '#64748b' }}>
                          {order.adresse_livraison || order.ville_destination} • Produit : <b>{order.produit_nom || 'Colis'}</b>
                        </p>

                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '8px 12px', background: '#f8fafc', borderRadius: '8px', marginBottom: '14px', fontSize: '12px' }}>
                          <span style={{ color: '#64748b' }}>Montant à récupérer :</span>
                          <b style={{ color: '#1e293b' }}>{(Number(order.montant || 0)).toLocaleString('fr-FR')} FCFA</b>
                        </div>

                        <div style={{ display: 'flex', gap: '8px' }}>
                          {phone && (
                            <a
                              href={`tel:${phone}`}
                              style={{
                                flex: 1,
                                display: 'inline-flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                gap: '6px',
                                padding: '9px 12px',
                                borderRadius: '8px',
                                background: '#10b981',
                                color: '#fff',
                                textDecoration: 'none',
                                fontWeight: '700',
                                fontSize: '12px',
                              }}
                            >
                              <Phone size={14} /> Appeler le client
                            </a>
                          )}

                          <button
                            onClick={() => {
                              setModalNotifTab("messages");
                              setModalNotifOpen(true);
                            }}
                            style={{
                              flex: 1,
                              display: 'inline-flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              gap: '6px',
                              padding: '9px 12px',
                              borderRadius: '8px',
                              border: '1px solid #cbd5e1',
                              background: '#fff',
                              color: '#334155',
                              fontWeight: '700',
                              fontSize: '12px',
                              cursor: 'pointer',
                            }}
                          >
                            <MessageCircle size={14} /> Aviser le Dispatch
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {/* 9. RELEVÉ DE COMPTE COMPLET (GRAND LIVRE) */}
        {visitedTabs.has("statement") && (
          <div style={{ display: activeTab === "statement" ? "block" : "none" }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '1rem' }}>
                <div>
                  <h1 style={{ margin: 0, fontSize: '24px', fontWeight: '850', color: '#1e293b' }}>
                    Relevé de compte financier complet
                  </h1>
                  <p style={{ margin: '4px 0 0 0', color: '#64748b', fontSize: '13px' }}>
                    Suivez chaque entrée et sortie, avec le solde avant et après chaque opération.
                  </p>
                </div>

                <div className="partner-statement-toolbar" style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                  <select
                    value={statementPeriod}
                    onChange={(e) => { setStatementPeriod(e.target.value); setStatementStartDate(''); setStatementEndDate(''); }}
                    style={{ padding: '8px 12px', borderRadius: '8px', border: '1px solid #cbd5e1', background: '#fff', fontSize: '12px', fontWeight: '600' }}
                  >
                    <option value="month">Ce mois</option>
                    <option value="all">Tout l'historique</option>
                    <option value="30">30 derniers jours</option>
                    <option value="7">7 derniers jours</option>
                    <option value="custom">Période personnalisée</option>
                  </select>
                  <div className="partner-statement-date-range" style={{ display: 'inline-flex', alignItems: 'center', gap: 7, padding: '5px 9px', border: '1px solid #dbe3ed', borderRadius: 9, background: '#f8fafc' }}>
                    <span style={{ color: '#64748b', fontSize: 11, fontWeight: 700 }}>Du</span>
                    <input type="date" aria-label="Début de période du relevé" value={displayedStatementStart} onChange={(e) => { setStatementPeriod('custom'); setStatementStartDate(e.target.value); setStatementEndDate((current) => current || displayedStatementEnd); }} style={{ padding: '4px', border: '1px solid #cbd5e1', borderRadius: 6, background: '#fff' }} />
                    <span style={{ color: '#64748b', fontSize: 11, fontWeight: 700 }}>Au</span>
                    <input type="date" aria-label="Fin de période du relevé" value={displayedStatementEnd} onChange={(e) => { setStatementPeriod('custom'); setStatementStartDate((current) => current || displayedStatementStart); setStatementEndDate(e.target.value); }} style={{ padding: '4px', border: '1px solid #cbd5e1', borderRadius: 6, background: '#fff' }} />
                  </div>
                  <input type="search" aria-label="Rechercher dans le relevé" placeholder="Rechercher une opération, un motif..." value={statementSearch} onChange={(e) => setStatementSearch(e.target.value)} style={{ minWidth: 220, padding: '8px 12px', border: '1px solid #cbd5e1', borderRadius: 8, background: '#fff', fontSize: 12 }} />

                  <button
                    onClick={() => window.print()}
                    style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '8px 16px', borderRadius: '8px', border: '1px solid #0f172a', background: '#0f172a', color: '#fff', fontSize: '12px', fontWeight: '700', cursor: 'pointer' }}
                  >
                    <Printer size={14} /> Imprimer le relevé
                  </button>
                </div>
              </div>

              <div style={{ background: '#fff', borderRadius: '14px', padding: '1.5rem', border: '1px solid #e2e8f0' }}>
                <h2 style={{ margin: '0 0 1rem', fontSize: 17, color: '#1e293b' }}>Récapitulatif journalier</h2>
                <p style={{ margin: '-8px 0 12px', color: '#64748b', fontSize: 12 }}>Le récapitulatif couvre toute la période choisie. La recherche filtre le détail chronologique des opérations.</p>
                <div className="table-scroll partner-statement-scroll" style={{ overflowX: 'auto' }}>
                  <table className="partner-statement-table partner-statement-summary-table" style={{ width: '100%', minWidth: 920, borderCollapse: 'collapse', fontSize: 12 }}>
                    <thead><tr style={{ background: '#f8fafc', color: '#64748b', textAlign: 'left', fontSize: 10, textTransform: 'uppercase' }}>
                      <th style={{ padding: '10px' }}>Date</th><th style={{ padding: '10px', textAlign: 'right' }}>Recouvrement COD</th><th style={{ padding: '10px', textAlign: 'right' }}>Versements reçus</th><th style={{ padding: '10px', textAlign: 'right' }}>Frais transport / fret</th><th style={{ padding: '10px', textAlign: 'right' }}>Retraits de gains</th><th style={{ padding: '10px', textAlign: 'right' }}>Ajustements + / −</th><th style={{ padding: '10px', textAlign: 'right' }}>Solde début</th><th style={{ padding: '10px', textAlign: 'right' }}>Solde fin</th>
                    </tr></thead>
                    <tbody>
                      {statementDailyRows.length ? statementDailyRows.map((day) => (
                        <tr key={day.dateKey} style={{ borderBottom: '1px solid #edf1f5' }}>
                          <td data-label="Date" style={{ padding: 10, fontWeight: 800, whiteSpace: 'nowrap' }}>{day.date.toLocaleDateString('fr-FR')} <small style={{ display: 'block', color: '#94a3b8', fontWeight: 500 }}>{day.count} opération(s)</small></td>
                          <td data-label="Recouvrement COD" style={{ padding: 10, textAlign: 'right', color: '#047857' }}>{day.recouvrement ? `+${day.recouvrement.toLocaleString('fr-FR')}` : '—'}</td>
                          <td data-label="Versements reçus" style={{ padding: 10, textAlign: 'right', color: '#047857' }}>{day.versements ? `+${day.versements.toLocaleString('fr-FR')}` : '—'}</td>
                          <td data-label="Frais transport / fret" style={{ padding: 10, textAlign: 'right', color: '#b91c1c' }}>{day.transport ? `−${day.transport.toLocaleString('fr-FR')}` : '—'}</td>
                          <td data-label="Retraits de gains" style={{ padding: 10, textAlign: 'right', color: '#b91c1c' }}>{day.retraits ? `−${day.retraits.toLocaleString('fr-FR')}` : '—'}</td>
                          <td data-label="Ajustements + / −" style={{ padding: 10, textAlign: 'right' }}><span style={{ color: '#047857' }}>{day.ajustementsCredit ? `+${day.ajustementsCredit.toLocaleString('fr-FR')}` : '—'}</span>{day.ajustementsDebit ? <span style={{ display: 'block', color: '#b91c1c' }}>−{day.ajustementsDebit.toLocaleString('fr-FR')}</span> : null}</td>
                          <td data-label="Solde début" style={{ padding: 10, textAlign: 'right', whiteSpace: 'nowrap' }}>{day.soldeOuverture.toLocaleString('fr-FR')} FCFA</td><td data-label="Solde fin" style={{ padding: 10, textAlign: 'right', fontWeight: 800, whiteSpace: 'nowrap' }}>{day.soldeCloture.toLocaleString('fr-FR')} FCFA</td>
                        </tr>
                      )) : <tr><td colSpan="8" style={{ padding: '2rem', textAlign: 'center', color: '#94a3b8' }}>Aucune opération trouvée pour cette période ou cette recherche.</td></tr>}
                    </tbody>
                    {statementDailyRows.length > 0 && <tfoot><tr style={{ background: '#f1f5f9', fontWeight: 800, borderTop: '2px solid #cbd5e1' }}>
                      <td data-label="Date" style={{ padding: 10 }}>Total période</td>
                      <td data-label="Recouvrement COD" style={{ padding: 10, textAlign: 'right', color: '#047857' }}>{statementTotals.recouvrement.toLocaleString('fr-FR')}</td>
                      <td data-label="Versements reçus" style={{ padding: 10, textAlign: 'right', color: '#047857' }}>{statementTotals.versements.toLocaleString('fr-FR')}</td>
                      <td data-label="Frais transport / fret" style={{ padding: 10, textAlign: 'right', color: '#b91c1c' }}>−{statementTotals.transport.toLocaleString('fr-FR')}</td>
                      <td data-label="Retraits de gains" style={{ padding: 10, textAlign: 'right', color: '#b91c1c' }}>−{statementTotals.retraits.toLocaleString('fr-FR')}</td>
                      <td data-label="Ajustements + / −" style={{ padding: 10, textAlign: 'right' }}><span style={{ color: '#047857' }}>+{statementTotals.ajustementsCredit.toLocaleString('fr-FR')}</span><span style={{ display: 'block', color: '#b91c1c' }}>−{statementTotals.ajustementsDebit.toLocaleString('fr-FR')}</span></td>
                      <td data-label="Solde début" style={{ padding: 10, textAlign: 'right', whiteSpace: 'nowrap' }}>{statementTotals.soldeOuverture.toLocaleString('fr-FR')} FCFA</td><td data-label="Solde fin" style={{ padding: 10, textAlign: 'right', whiteSpace: 'nowrap' }}>{statementTotals.soldeCloture.toLocaleString('fr-FR')} FCFA</td>
                    </tr></tfoot>}
                  </table>
                </div>

                <h2 style={{ margin: '1.75rem 0 1rem', fontSize: 17, color: '#1e293b' }}>Détail chronologique des mouvements</h2>
                <div className="table-scroll partner-statement-scroll" style={{ overflowX: 'auto' }}>
                  <table className="partner-statement-table partner-statement-detail-table" style={{ width: '100%', minWidth: 980, borderCollapse: 'collapse', fontSize: 12 }}>
                    <thead><tr style={{ background: '#f8fafc', color: '#64748b', textAlign: 'left', fontSize: 10, textTransform: 'uppercase' }}>
                      <th style={{ padding: '10px' }}>Date & heure</th><th style={{ padding: '10px' }}>Opération / motif</th><th style={{ padding: '10px' }}>Référence</th><th style={{ padding: '10px', textAlign: 'right' }}>Entrée</th><th style={{ padding: '10px', textAlign: 'right' }}>Sortie</th><th style={{ padding: '10px', textAlign: 'right' }}>Montant avant</th><th style={{ padding: '10px', textAlign: 'right' }}>Montant après</th><th style={{ padding: '10px' }}>État</th>
                    </tr></thead>
                    <tbody>
                      {filteredStatementLedger.length ? [...filteredStatementLedger].reverse().map((operation, index) => {
                        const date = safeDate(operation.created_at);
                        const reference = operation.reference || operation.livraison?.numero_suivi || operation.livraison?.reference || `OP-${operation.id || index + 1}`;
                        const detail = [operation.motif, operation.livraison?.produit_nom ? `Produit : ${operation.livraison.produit_nom}` : null, operation.livraison?.nom_destinataire].filter(Boolean).join(' · ');
                        const statusLabel = operation.statut === 'en_attente' ? 'En attente · montant réservé' : operation.statut === 'annule' ? 'Annulé · sans impact' : 'Validé';
                        return <tr key={operation.id || `${reference}-${index}`} style={{ borderBottom: '1px solid #edf1f5' }}>
                          <td data-label="Date & heure" style={{ padding: 10, whiteSpace: 'nowrap', color: '#64748b' }}>{date?.toLocaleDateString('fr-FR')} {date?.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}{operation.type === 'reversement_partenaire' && operation.date_validation && <small style={{ display: 'block', color: '#047857' }}>Validé le {safeDate(operation.date_validation)?.toLocaleDateString('fr-FR')}</small>}</td>
                          <td data-label="Opération / motif" style={{ padding: 10 }}><b>{operation.operationLabel}</b>{detail && <small style={{ display: 'block', marginTop: 3, color: '#64748b' }}>{detail}</small>}</td>
                          <td data-label="Référence" style={{ padding: 10, color: '#64748b' }}>{reference}</td>
                          <td data-label="Entrée" style={{ padding: 10, textAlign: 'right', fontWeight: 700, color: '#047857' }}>{operation.delta > 0 ? `+${operation.delta.toLocaleString('fr-FR')} FCFA` : '—'}</td>
                          <td data-label="Sortie" style={{ padding: 10, textAlign: 'right', fontWeight: 700, color: '#b91c1c' }}>{operation.delta < 0 ? `−${Math.abs(operation.delta).toLocaleString('fr-FR')} FCFA` : '—'}</td>
                          <td data-label="Montant avant" style={{ padding: 10, textAlign: 'right', whiteSpace: 'nowrap' }}>{operation.soldeAvant.toLocaleString('fr-FR')} FCFA</td>
                          <td data-label="Montant après" style={{ padding: 10, textAlign: 'right', fontWeight: 800, whiteSpace: 'nowrap' }}>{operation.soldeApres.toLocaleString('fr-FR')} FCFA</td>
                          <td data-label="État" style={{ padding: 10, whiteSpace: 'nowrap', color: operation.statut === 'annule' ? '#b91c1c' : operation.statut === 'en_attente' ? '#b45309' : '#047857' }}>{statusLabel}</td>
                        </tr>;
                      }) : <tr><td colSpan="8" style={{ padding: '2rem', textAlign: 'center', color: '#94a3b8' }}>Aucune opération financière trouvée.</td></tr>}
                    </tbody>
                  </table>
                </div>
              </div>
              <div style={{ background: '#fff', borderRadius: 14, padding: '1.5rem', border: '1px solid #e2e8f0' }}>
                <h2 style={{ marginTop: 0 }}>Détail des opérations de la période</h2>
                <h3>Courses livrées ({statementOrders.filter((o) => o.statut === 'livre').length})</h3>
                <div className="table-scroll partner-period-detail-scroll" style={{ overflowX: 'auto' }}><table className="partner-period-detail-table partner-period-deliveries-table" style={{ width: 'max-content', minWidth: 760, borderCollapse: 'collapse' }}><thead><tr><th>Commande</th><th>Produit</th><th>Client</th><th>Livraison · date et heure</th><th>Montant</th></tr></thead><tbody>
                  {statementOrders.filter((o) => o.statut === 'livre').map((o) => <tr key={`statement-order-${o.id}`}><td>#{o.numero_suivi || o.reference}</td><td>{o.produit_nom || 'Colis'}</td><td>{o.nom_destinataire || '—'}</td><td>{safeDate(o.heure_fin)?.toLocaleString('fr-FR') || '—'}</td><td>{Number(o.montant || 0).toLocaleString('fr-FR')} FCFA</td></tr>)}
                  {!statementOrders.some((o) => o.statut === 'livre') && <tr><td colSpan="5">Aucune course livrée sur cette période.</td></tr>}
                </tbody></table></div>
                <h3>Ramassages ({statementPickups.length})</h3>
                <div className="table-scroll partner-period-detail-scroll" style={{ overflowX: 'auto' }}><table className="partner-period-detail-table partner-period-pickups-table" style={{ width: 'max-content', minWidth: 680, borderCollapse: 'collapse' }}><thead><tr><th>Produit</th><th>Quantité</th><th>Date et heure</th><th>Réception / statut</th></tr></thead><tbody>
                  {statementPickups.map((p) => <tr key={`statement-pickup-${p.id}`}><td>{p.nom_produit || '—'}</td><td>{p.quantite || 0}</td><td>{safeDate(p.created_at)?.toLocaleString('fr-FR') || '—'}</td><td>{p.statut} · {p.reception_date_livreur ? safeDate(p.reception_date_livreur)?.toLocaleString('fr-FR') : '—'}</td></tr>)}
                  {!statementPickups.length && <tr><td colSpan="4">Aucun ramassage sur cette période.</td></tr>}
                </tbody></table></div>
                <h3>Mouvements de stock ({statementStockMoves.length})</h3>
                <div className="table-scroll partner-period-detail-scroll" style={{ overflowX: 'auto' }}><table className="partner-period-detail-table partner-period-stock-table" style={{ width: 'max-content', minWidth: 820, borderCollapse: 'collapse' }}><thead><tr><th>Produit</th><th>Mouvement</th><th>Quantité</th><th>Date et heure</th><th>Commande / motif</th></tr></thead><tbody>
                  {statementStockMoves.map((m) => <tr key={`statement-stock-${m.id}`}><td>{m.produit_nom}</td><td>{m.type}</td><td>{m.quantite}</td><td>{safeDate(m.created_at)?.toLocaleString('fr-FR') || '—'}</td><td>{m.livraison_id ? `Course #${m.livraison_id}` : m.motif || '—'}</td></tr>)}
                  {!statementStockMoves.length && <tr><td colSpan="5">Aucun mouvement de stock sur cette période.</td></tr>}
                </tbody></table></div>
              </div>
            </div>
          </div>
        )}

        {/* 10. COURSES EN DIRECT */}
        {visitedTabs.has("courses") && (
          <div style={{ display: activeTab === "courses" ? "block" : "none" }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '1rem' }}>
                <div>
                  <h1 style={{ margin: 0, fontSize: '24px', fontWeight: '850', color: theme === 'dark' ? '#f1f5f9' : '#1e293b' }}>
                    Courses et tournées en cours
                  </h1>
                  <p style={{ margin: '4px 0 0 0', color: theme === 'dark' ? '#94a3b8' : '#64748b', fontSize: '13px' }}>
                  </p>
                </div>
              </div>

              {activeCourses.length === 0 ? (
                <div className="partner-empty-state" style={{ background: theme === 'dark' ? '#1e293b' : '#fff', borderRadius: '16px', padding: '3rem', textAlign: 'center', border: theme === 'dark' ? '1px solid #334155' : '1px solid #e2e8f0' }}>
                  <Bike size={48} color={theme === 'dark' ? '#64748b' : '#94a3b8'} style={{ margin: '0 auto 1rem' }} />
                  <h3 style={{ margin: '0 0 8px 0', fontSize: '18px', color: theme === 'dark' ? '#f1f5f9' : '#1e293b' }}>Aucune course active en ce moment</h3>
                  <p style={{ margin: 0, color: theme === 'dark' ? '#94a3b8' : '#64748b', fontSize: '13px' }}>
                    Dès qu’une commande est attribuée à un livreur et prise en charge, elle apparaîtra ici en temps réel.
                  </p>
                </div>
              ) : (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '1.25rem' }}>
                  {activeCourses.map((c) => {
                    const driverName = c.livreur?.user?.nom || 'Livreur assigné';
                    return (
                      <div key={c.id} className="partner-course-card" style={{ background: theme === 'dark' ? '#1e293b' : '#fff', borderRadius: '14px', padding: '1.5rem', border: theme === 'dark' ? '1px solid #0369a1' : '1px solid #bae6fd', boxShadow: '0 4px 6px -1px rgba(2, 132, 199, 0.05)' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', background: theme === 'dark' ? '#0c4a6e' : '#e0f2fe', color: theme === 'dark' ? '#38bdf8' : '#0369a1', padding: '4px 10px', borderRadius: '20px', fontSize: '11px', fontWeight: '800' }}>
                            <Bike size={14} /> En route
                          </span>
                          <span style={{ fontSize: '12px', fontWeight: '700', color: theme === 'dark' ? '#94a3b8' : '#64748b' }}>
                            #{c.numero_suivi || c.reference}
                          </span>
                        </div>

                        <h4 style={{ margin: '0 0 4px 0', fontSize: '16px', color: theme === 'dark' ? '#f1f5f9' : '#1e293b' }}>
                          Destinataire : {c.nom_destinataire}
                        </h4>
                        <p style={{ margin: '0 0 8px 0', fontSize: '12px', color: theme === 'dark' ? '#94a3b8' : '#64748b' }}>
                          Adresse : {c.adresse_livraison || c.ville_destination}
                        </p>
                        <p style={{ margin: '0 0 14px 0', fontSize: '12px', color: theme === 'dark' ? '#94a3b8' : '#64748b' }}>
                          Article : <b>{c.produit_nom}</b> (Qté: {c.quantite || 1})
                        </p>

                        <div style={{ padding: '10px 12px', background: theme === 'dark' ? '#0f172a' : '#f8fafc', borderRadius: '8px', border: theme === 'dark' ? '1px solid #334155' : '1px solid #e2e8f0', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                          <div>
                            <small style={{ color: theme === 'dark' ? '#94a3b8' : '#64748b', fontSize: '10px', textTransform: 'uppercase', fontWeight: '700' }}>Chauffeur</small>
                            <div style={{ fontSize: '13px', fontWeight: '800', color: theme === 'dark' ? '#f1f5f9' : '#0f172a' }}>{driverName}</div>
                          </div>
                          <div style={{ textAlign: 'right' }}>
                            <small style={{ color: theme === 'dark' ? '#94a3b8' : '#64748b', fontSize: '10px', textTransform: 'uppercase', fontWeight: '700' }}>Montant COD</small>
                            <div style={{ fontSize: '13px', fontWeight: '850', color: '#10b981' }}>{(Number(c.montant || 0)).toLocaleString('fr-FR')} FCFA</div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {activeTab === 'sms' && <CourseMessagesPage title="SMS & messages des courses" subtitle="Retrouvez les échanges avec les livreurs sur chacune de vos courses." />}

        {/* 11. PARAMÈTRES ET CONFIGURATION PARTENAIRE */}
        {visitedTabs.has("settings") && (
          <div style={{ display: activeTab === "settings" ? "block" : "none" }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '2rem' }}>
              <div>
                <h1 style={{ margin: 0, fontSize: '24px', fontWeight: '850', color: '#1e293b' }}>
                  Paramètres
                </h1>
                <p style={{ margin: '4px 0 0 0', color: '#64748b', fontSize: '13px' }}>
                </p>
              </div>

              {/* Formulaire Profil & Coordonnées */}
              <form onSubmit={handleSaveSettings} style={{ background: '#fff', borderRadius: '16px', padding: '1.75rem', border: '1px solid #e2e8f0', boxShadow: '0 2px 4px rgba(0,0,0,0.02)' }}>
                <h3 style={{ margin: '0 0 1.25rem 0', fontSize: '16px', fontWeight: '800', color: '#1e293b', display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <User size={18} color="#ed174d" /> Profil Partenaire & Facturation
                </h3>

                {settingsStatus.text && (
                  <div style={{
                    padding: '10px 14px',
                    borderRadius: '8px',
                    marginBottom: '1rem',
                    background: settingsStatus.type === 'success' ? '#dcfce7' : '#fee2e2',
                    color: settingsStatus.type === 'success' ? '#15803d' : '#b91c1c',
                    fontSize: '13px',
                    fontWeight: '600',
                  }}>
                    {settingsStatus.text}
                  </div>
                )}

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))', gap: '1rem', marginBottom: '1.25rem' }}>
                  <div>
                    <label style={{ display: 'block', fontSize: '12px', fontWeight: '700', color: '#475569', marginBottom: '6px' }}>Raison sociale / Nom commercial ou Nom complet *</label>
                    <input
                      required
                      value={profileForm.raison_sociale}
                      onChange={(e) => setProfileForm({ ...profileForm, raison_sociale: e.target.value })}
                      style={{ width: '100%', padding: '9px 12px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '13px', boxSizing: 'border-box' }}
                    />
                  </div>

                  <div>
                    <label style={{ display: 'block', fontSize: '12px', fontWeight: '700', color: '#475569', marginBottom: '6px' }}>Nom du responsable / Gérant *</label>
                    <input
                      required
                      value={profileForm.nom}
                      onChange={(e) => setProfileForm({ ...profileForm, nom: e.target.value })}
                      style={{ width: '100%', padding: '9px 12px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '13px', boxSizing: 'border-box' }}
                    />
                  </div>

                  <div>
                    <label style={{ display: 'block', fontSize: '12px', fontWeight: '700', color: '#475569', marginBottom: '6px' }}>Téléphone principal *</label>
                    <input
                      required
                      value={profileForm.telephone}
                      onChange={(e) => setProfileForm({ ...profileForm, telephone: e.target.value })}
                      style={{ width: '100%', padding: '9px 12px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '13px', boxSizing: 'border-box' }}
                    />
                  </div>

                  <div>
                    <label style={{ display: 'block', fontSize: '12px', fontWeight: '700', color: '#475569', marginBottom: '6px' }}>Numéro WhatsApp (pour alertes livraisons)</label>
                    <input
                      value={profileForm.whatsapp}
                      onChange={(e) => setProfileForm({ ...profileForm, whatsapp: e.target.value })}
                      placeholder="+237 6..."
                      style={{ width: '100%', padding: '9px 12px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '13px', boxSizing: 'border-box' }}
                    />
                  </div>

                  <div>
                    <label style={{ display: 'block', fontSize: '12px', fontWeight: '700', color: '#475569', marginBottom: '6px' }}>Ville de rattachement *</label>
                    <input
                      required
                      value={profileForm.ville}
                      onChange={(e) => setProfileForm({ ...profileForm, ville: e.target.value })}
                      style={{ width: '100%', padding: '9px 12px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '13px', boxSizing: 'border-box' }}
                    />
                  </div>

                  <div>
                    <label style={{ display: 'block', fontSize: '12px', fontWeight: '700', color: '#475569', marginBottom: '6px' }}>Adresse / Emplacement du magasin *</label>
                    <input
                      required
                      value={profileForm.adresse}
                      onChange={(e) => setProfileForm({ ...profileForm, adresse: e.target.value })}
                      placeholder="Ex: Akwa, Face Salle des Fêtes"
                      style={{ width: '100%', padding: '9px 12px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '13px', boxSizing: 'border-box' }}
                    />
                  </div>
                </div>

                <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                  <button
                    type="submit"
                    disabled={savingSettings}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '8px',
                      padding: '10px 22px',
                      borderRadius: '8px',
                      border: 'none',
                      background: '#ed174d',
                      color: '#fff',
                      fontWeight: '700',
                      fontSize: '13px',
                      cursor: 'pointer',
                    }}
                  >
                    <Save size={15} /> {savingSettings ? 'Enregistrement…' : 'Enregistrer les coordonnées'}
                  </button>
                </div>
              </form>

              {/* Formulaire Changement de mot de passe */}
              <form onSubmit={handleSavePassword} style={{ background: '#fff', borderRadius: '16px', padding: '1.75rem', border: '1px solid #e2e8f0', boxShadow: '0 2px 4px rgba(0,0,0,0.02)' }}>
                <h3 style={{ margin: '0 0 1.25rem 0', fontSize: '16px', fontWeight: '800', color: '#1e293b', display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <Lock size={18} color="#0284c7" /> Sécurité & Mot de passe
                </h3>

                {passwordStatus.text && (
                  <div style={{
                    padding: '10px 14px',
                    borderRadius: '8px',
                    marginBottom: '1rem',
                    background: passwordStatus.type === 'success' ? '#dcfce7' : '#fee2e2',
                    color: passwordStatus.type === 'success' ? '#15803d' : '#b91c1c',
                    fontSize: '13px',
                    fontWeight: '600',
                  }}>
                    {passwordStatus.text}
                  </div>
                )}

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))', gap: '1rem', marginBottom: '1.25rem' }}>
                  <div>
                    <label style={{ display: 'block', fontSize: '12px', fontWeight: '700', color: '#475569', marginBottom: '6px' }}>Ancien mot de passe *</label>
                    <input
                      type="password"
                      required
                      value={passwordForm.ancien_mot_de_passe}
                      onChange={(e) => setPasswordForm({ ...passwordForm, ancien_mot_de_passe: e.target.value })}
                      style={{ width: '100%', padding: '9px 12px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '13px', boxSizing: 'border-box' }}
                    />
                  </div>

                  <div>
                    <label style={{ display: 'block', fontSize: '12px', fontWeight: '700', color: '#475569', marginBottom: '6px' }}>Nouveau mot de passe *</label>
                    <input
                      type="password"
                      required
                      value={passwordForm.nouveau_mot_de_passe}
                      onChange={(e) => setPasswordForm({ ...passwordForm, nouveau_mot_de_passe: e.target.value })}
                      style={{ width: '100%', padding: '9px 12px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '13px', boxSizing: 'border-box' }}
                    />
                  </div>

                  <div>
                    <label style={{ display: 'block', fontSize: '12px', fontWeight: '700', color: '#475569', marginBottom: '6px' }}>Confirmer le nouveau mot de passe *</label>
                    <input
                      type="password"
                      required
                      value={passwordForm.confirmer_mot_de_passe}
                      onChange={(e) => setPasswordForm({ ...passwordForm, confirmer_mot_de_passe: e.target.value })}
                      style={{ width: '100%', padding: '9px 12px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '13px', boxSizing: 'border-box' }}
                    />
                  </div>
                </div>

                <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                  <button
                    type="submit"
                    disabled={savingPassword}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '8px',
                      padding: '10px 22px',
                      borderRadius: '8px',
                      border: 'none',
                      background: '#0284c7',
                      color: '#fff',
                      fontWeight: '700',
                      fontSize: '13px',
                      cursor: 'pointer',
                    }}
                  >
                    <Lock size={15} /> {savingPassword ? 'Modification…' : 'Modifier le mot de passe'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        </section>

        {/* Modal Modification de commande */}
        {editingOrder && (
          <div
            style={{
              position: 'fixed',
              inset: 0,
              background: 'rgba(15, 23, 42, 0.6)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              zIndex: 9999,
              padding: '1rem',
            }}
          >
            <div
              style={{
                background: '#ffffff',
                borderRadius: '16px',
                width: '100%',
                maxWidth: '520px',
                padding: '1.75rem',
                boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.2)',
                maxHeight: '90vh',
                overflowY: 'auto',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem' }}>
                <h3 style={{ margin: 0, fontSize: '17px', fontWeight: '800', color: '#0f172a' }}>
                  Modifier la commande #{formatOrderRef(editingOrder.numero_suivi || editingOrder.reference || editingOrder.id)}
                </h3>
                <button
                  type="button"
                  onClick={() => setEditingOrder(null)}
                  style={{ background: 'transparent', border: 'none', cursor: 'pointer', color: '#64748b' }}
                >
                  <X size={20} />
                </button>
              </div>

              <form onSubmit={handleSaveOrderEdit} style={{ display: 'grid', gap: '1rem' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: '700', color: '#475569', marginBottom: '4px' }}>
                    Montant attendu / Prix négocié (FCFA) *
                  </label>
                  <input
                    type="number"
                    required
                    value={editingOrder.montant || ''}
                    onChange={(e) => setEditingOrder({ ...editingOrder, montant: e.target.value })}
                    style={{ width: '100%', padding: '10px 12px', borderRadius: '8px', border: '2px solid #0284c7', fontSize: '15px', fontWeight: '800', color: '#0f172a', boxSizing: 'border-box' }}
                    placeholder="Ex: 15000"
                  />
                  <small style={{ color: '#0284c7', fontSize: '11px', marginTop: '2px', display: 'block' }}>
                    Modifiable en temps réel si le client a renégocié le prix avec vous.
                  </small>
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: '700', color: '#475569', marginBottom: '6px' }}>
                    Quantité(s) à livrer *
                  </label>
                  <div style={{ display: 'grid', gap: 8 }}>
                    {(editingOrder.articles || []).map((article, index) => (
                      <div key={`${article.stock_id || article.produit_nom || 'article'}-${index}`} style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 110px', alignItems: 'center', gap: 10 }}>
                        <span style={{ minWidth: 0, color: '#334155', fontSize: 12, overflowWrap: 'anywhere' }}>{article.produit_nom || article.nom_produit || `Article ${index + 1}`}</span>
                        <input
                          type="number"
                          min="1"
                          step="1"
                          required
                          aria-label={`Quantité de ${article.produit_nom || article.nom_produit || `l’article ${index + 1}`}`}
                          value={article.quantite}
                          onChange={(event) => setEditingOrder({ ...editingOrder, articles: editingOrder.articles.map((item, itemIndex) => itemIndex === index ? { ...item, quantite: event.target.value } : item) })}
                          style={{ width: '100%', padding: '9px 10px', borderRadius: 8, border: '1px solid #cbd5e1', boxSizing: 'border-box', fontSize: 13 }}
                        />
                      </div>
                    ))}
                  </div>
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: '700', color: '#475569', marginBottom: '4px' }}>
                    Nom du client destinataire (facultatif)
                  </label>
                  <input
                    type="text"
                    value={editingOrder.nom_destinataire || ''}
                    onChange={(e) => setEditingOrder({ ...editingOrder, nom_destinataire: e.target.value })}
                    style={{ width: '100%', padding: '9px 12px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '13px', boxSizing: 'border-box' }}
                  />
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: '700', color: '#475569', marginBottom: '4px' }}>
                    Téléphone du client *
                  </label>
                  <input
                    type="text"
                    required
                    value={editingOrder.telephone_destinataire || ''}
                    onChange={(e) => setEditingOrder({ ...editingOrder, telephone_destinataire: e.target.value })}
                    style={{ width: '100%', padding: '9px 12px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '13px', boxSizing: 'border-box' }}
                  />
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: '700', color: '#475569', marginBottom: '4px' }}>
                    Adresse de livraison (facultatif)
                  </label>
                  <input
                    type="text"
                    value={editingOrder.adresse_livraison || ''}
                    onChange={(e) => setEditingOrder({ ...editingOrder, adresse_livraison: e.target.value })}
                    style={{ width: '100%', padding: '9px 12px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '13px', boxSizing: 'border-box' }}
                  />
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                  <div>
                    <label style={{ display: 'block', fontSize: '12px', fontWeight: '700', color: '#475569', marginBottom: '4px' }}>
                      Ville de destination
                    </label>
                    <input
                      type="text"
                      value={editingOrder.ville_destination || ''}
                      onChange={(e) => setEditingOrder({ ...editingOrder, ville_destination: e.target.value })}
                      style={{ width: '100%', padding: '9px 12px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '13px', boxSizing: 'border-box' }}
                    />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '12px', fontWeight: '700', color: '#475569', marginBottom: '4px' }}>
                      Heure souhaitée
                    </label>
                    <input
                      type="text"
                      value={editingOrder.heure_souhaitee || ''}
                      onChange={(e) => setEditingOrder({ ...editingOrder, heure_souhaitee: e.target.value })}
                      style={{ width: '100%', padding: '9px 12px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '13px', boxSizing: 'border-box' }}
                      placeholder="Ex: 14h30"
                    />
                  </div>
                </div>

                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '1rem' }}>
                  <button
                    type="button"
                    onClick={() => setEditingOrder(null)}
                    style={{ padding: '9px 16px', borderRadius: '8px', border: '1px solid #cbd5e1', background: '#fff', color: '#475569', fontWeight: '700', cursor: 'pointer' }}
                  >
                    Annuler
                  </button>
                  <button
                    type="submit"
                    disabled={submittingEdit}
                    style={{ padding: '9px 20px', borderRadius: '8px', border: 'none', background: '#0284c7', color: '#fff', fontWeight: '700', cursor: 'pointer' }}
                  >
                    {submittingEdit ? 'Enregistrement...' : 'Enregistrer les modifications'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* Modal Détails & Contact Livreur */}
        {selectedDriverModal && (
          <div
            style={{
              position: 'fixed',
              inset: 0,
              background: 'rgba(15, 23, 42, 0.6)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              zIndex: 9999,
              padding: '1rem',
            }}
          >
            <div
              style={{
                background: '#ffffff',
                borderRadius: '16px',
                width: '100%',
                maxWidth: '440px',
                padding: '1.75rem',
                boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.2)',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                  <div style={{ width: '38px', height: '38px', borderRadius: '50%', background: '#e0f2fe', color: '#0369a1', display: 'grid', placeItems: 'center' }}>
                    <Bike size={20} />
                  </div>
                  <div>
                    <h3 style={{ margin: 0, fontSize: '16px', fontWeight: '800', color: '#0f172a' }}>
                      Livreur Danni Express
                    </h3>
                    <small style={{ color: '#64748b' }}>Attribué à votre course</small>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedDriverModal(null)}
                  style={{ background: 'transparent', border: 'none', cursor: 'pointer', color: '#64748b' }}
                >
                  <X size={20} />
                </button>
              </div>

              <div style={{ display: 'grid', gap: '12px', marginBottom: '1.5rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', padding: '10px 12px', background: '#f8fafc', borderRadius: '8px' }}>
                  <span style={{ color: '#64748b', fontSize: '13px' }}>Nom complet</span>
                  <b style={{ color: '#0f172a', fontSize: '13px' }}>{selectedDriverModal.driverName}</b>
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 12px', background: '#f8fafc', borderRadius: '8px' }}>
                  <span style={{ color: '#64748b', fontSize: '13px' }}>Numéro de téléphone</span>
                  {selectedDriverModal.driverPhone ? (
                    <a
                      href={`tel:${selectedDriverModal.driverPhone}`}
                      style={{ color: '#059669', fontWeight: '800', fontSize: '14px', textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: '4px', background: '#dcfce7', padding: '4px 10px', borderRadius: '6px' }}
                    >
                      <Phone size={13} /> {selectedDriverModal.driverPhone}
                    </a>
                  ) : (
                    <span style={{ color: '#94a3b8', fontSize: '13px' }}>Non renseigné</span>
                  )}
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', padding: '10px 12px', background: '#f8fafc', borderRadius: '8px' }}>
                  <span style={{ color: '#64748b', fontSize: '13px' }}>Véhicule / Moto</span>
                  <b style={{ color: '#0f172a', fontSize: '13px' }}>{selectedDriverModal.driverMoto || 'Moto #04'} ({selectedDriverModal.type_vehicule || 'moto'})</b>
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', padding: '10px 12px', background: '#f8fafc', borderRadius: '8px' }}>
                  <span style={{ color: '#64748b', fontSize: '13px' }}>Zone d'intervention</span>
                  <b style={{ color: '#0f172a', fontSize: '13px' }}>{selectedDriverModal.zone_affectee || 'Douala'}</b>
                </div>
              </div>

              <div style={{ display: 'flex', gap: '10px' }}>
                {selectedDriverModal.driverPhone && (
                  <a
                    href={`tel:${selectedDriverModal.driverPhone}`}
                    style={{ flex: 1, textDecoration: 'none' }}
                  >
                    <button
                      type="button"
                      style={{ width: '100%', padding: '10px 16px', borderRadius: '8px', border: 'none', background: '#059669', color: '#fff', fontWeight: '700', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}
                    >
                      <Phone size={14} /> Appeler le livreur
                    </button>
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => setSelectedDriverModal(null)}
                  style={{ flex: selectedDriverModal.driverPhone ? '0 0 auto' : 1, padding: '10px 18px', borderRadius: '8px', border: '1px solid #cbd5e1', background: '#fff', color: '#475569', fontWeight: '700', cursor: 'pointer' }}
                >
                  Fermer
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Barre de navigation mobile */}
        <DashboardMobileTools
          showSupport={false}
          items={[
            { icon: LayoutDashboard, label: 'Accueil', active: activeTab === 'dashboard', onClick: () => handleSelectTab('dashboard') },
            { icon: ReceiptText, label: 'Transactions', active: activeTab === 'orders', onClick: () => handleSelectTab('orders') },
            { icon: WalletCards, label: 'Portefeuille', active: activeTab === 'collection' || activeTab === 'transport' || activeTab === 'earnings', onClick: () => handleSelectTab('earnings') },
            { icon: Settings, label: 'Paramètre', active: activeTab === 'settings', onClick: () => handleSelectTab('settings') },
            { icon: Menu, label: 'Plus', onClick: () => setMobileOpen((open) => !open) },
          ]}
        />
        <ImageLightboxModal isOpen={Boolean(lightboxImage)} src={lightboxImage} onClose={() => setLightboxImage(null)} />
      </main>
    </div>
  );
}
