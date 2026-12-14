import React, { useEffect, useMemo, useState } from 'react';
import { appConfirm, appPrompt } from '../services/appDialog';
import { usePersistentTab } from '../hooks/usePersistentTab';
import { useOutsideClick } from '../hooks/useOutsideClick';
import {
  ArrowUpRight,
  AlertTriangle,
  Banknote,
  Bike,
  Box,
  Bell,
  Building2,
  Check,
  CheckCircle2,
  ChevronDown,
  DollarSign,
  FileBarChart2,
  Fuel,
  LayoutDashboard,
  Menu,
  Moon,
  Package,
  RefreshCw,
  Settings,
  Trash2,
  Truck,
  Users,
  WalletCards,
  Upload,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import api from '../services/api';
import ImageLightboxModal from '../components/ImageLightboxModal';
import JournalFinancierAuditTable from '../components/JournalFinancierAuditTable';
import ConsommationsTable from '../components/ConsommationsTable';
import { DashboardMobileTools } from '../components/DashboardMobileTools';
import { useSocket } from '../context/SocketContext';
import { useNotificationSound } from '../hooks/useNotificationSound';
import { NotificationSoundButton } from '../components/NotificationSoundButton';
import { ensurePushSubscription } from '../services/pushNotifications';
import '../styles/admin-dashboard.css';
import '../styles/mobile-dashboards.css';
import { ProductImage, productImageUrl } from '../components/ProductImage';
import { getServerOrigin } from '../services/urls';
import { SeasonalLogo } from '../components/SeasonalLogo';

const NOTIFICATION_EVENTS = [
  'nouvelle_livraison_disponible',
  'statut_livraison_change',
  'nouvelle_demande_ramassage',
  'livraison_attribuee',
  'nouvelle_notification',
  'nouvelle_inscription',
  'nouvelle_demande_retrait',
  'nouvelle_demande_retrait_commission',
  'demande_retrait_commission_livreur',
  'retraits_mis_a_jour',
  'retraits_commissions_mis_a_jour',
];
const localDate = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
};

function AdminNav({ mobile = false, close, active = 'overview', onSelect = () => {} }) {
  const items = [
    ['overview', LayoutDashboard, 'Vue centrale'],
    ['team', Truck, 'Personnel & accès'],
    ['partners', Building2, 'Partenaires & stocks'],
    ['orders', Package, 'Commandes du jour'],
    ['expeditions', Truck, 'Expéditions du jour'],
    ['pickups', Box, 'Ramassages'],
    ['promotions', DollarSign, 'Promotions'],
    ['consommations', Fuel, 'Consommations livreurs'],
    ['finance', WalletCards, 'Caisses & dépenses'],
    ['roles', Users, 'Gestion des rôles'],
    ['reports', FileBarChart2, 'Rapports & audit'],
    ['settings', Settings, 'Paramètre'],
  ];
  return (
    <aside className={mobile ? 'admin-drawer-content' : 'admin-sidebar'}>
      <div className="admin-brand">
        <SeasonalLogo alt="Danni Express" />
        <div>
          <strong>DANNI EXPRESS</strong>
          <small>Vous confiez, nous livrons.</small>
        </div>
        {mobile && (
          <button onClick={close}>
            <X size={20} />
          </button>
        )}
      </div>
      <div className="admin-role">
        <span>RÔLE ACTIF</span>
        <strong>
          Super Admin Réseau <ChevronDown size={14} />
        </strong>
      </div>
      <p className="admin-nav-label">PILOTAGE NATIONAL</p>
      <nav>
        {items.map(([id, Icon, label]) => (
          <button key={id} className={active === id ? 'active' : ''} onClick={() => { onSelect(id); close?.(); }}>
            <Icon size={18} />
            {label}
          </button>
        ))}
      </nav>
      <div className="admin-connected">
        <span /> Réseau national connecté
      </div>
    </aside>
  );
}

function Profile({ theme, toggleTheme, logout, user, soundEnabled, toggleSound }) {
  const [open, setOpen] = useState(false);
  const profileMenuRef = useOutsideClick(open, () => setOpen(false));
  const initials = user?.nom
    ? user.nom
        .split(' ')
        .map((n) => n[0])
        .join('')
        .substring(0, 2)
        .toUpperCase()
    : 'AD';

  return (
    <div className="admin-profile" ref={profileMenuRef}>
      <button className="admin-profile-button" onClick={() => setOpen(!open)}>
        <span>{initials}</span>
        <div>
          <b>{user?.nom || 'Administrateur'}</b>
          <small>Superviseur Opérations</small>
        </div>
        <ChevronDown size={15} />
      </button>
      {open && (
        <div className="admin-profile-popover">
          <b>{user?.nom || 'Administrateur'}</b>
          <small>{user?.email || 'admin@danniexpress.cm'}</small>
          <hr />
          <button
            type="button"
            onClick={toggleSound}
            style={{ display: 'flex', alignItems: 'center', gap: '8px', width: '100%' }}
          >
            <NotificationSoundButton enabled={soundEnabled} onToggle={() => {}} compact />
            <span>Sonnerie : {soundEnabled ? 'Activée' : 'Coupée'}</span>
          </button>
          <button onClick={() => { toggleTheme(); setOpen(false); }}>
            <Moon size={16} /> Mode {theme === 'light' ? 'sombre' : 'clair'}
          </button>
          <button className="danger" onClick={logout}>
            Déconnexion
          </button>
        </div>
      )}
    </div>
  );
}

export function AdminDashboard({ theme = 'light', toggleTheme, onLogout }) {
  const { user } = useAuth();
  const { socket } = useSocket();
  const { enabled: soundEnabled, toggle: toggleSound } = useNotificationSound(socket, NOTIFICATION_EVENTS);
  const [drawer, setDrawer] = useState(false);
  const [notificationPanelOpen, setNotificationPanelOpen] = useState(false);
  const [adminNotifications, setAdminNotifications] = useState([]);
  const [stats, setStats] = useState({
    livraisons_aujourd_hui: 0,
    livraisons_en_cours: 0,
    livraisons_en_attente: 0,
    litiges_ouverts: 0,
    partenaires_actifs: 0,
    livreurs_disponibles: 0,
    livreurs_totaux: 0,
    ca_transport: 0,
    cod_total: 0,
    versements_en_attente: 0,
    retraits_en_attente: 0,
    notifications_non_lues: 0,
    finances: { cod_total: 0, frais_livraison_total: 0, reversements_total: 0, valeur_stock: 0 },
  });
  const [inscriptions, setInscriptions] = useState([]);
  const [driverExpenses, setDriverExpenses] = useState([]);
  const [retraits, setRetraits] = useState([]);
  const [retraitsLivreurs, setRetraitsLivreurs] = useState([]);
  const [versementsLivreurs, setVersementsLivreurs] = useState([]);
  const [lightboxImage, setLightboxImage] = useState(null);
  const [financeSubTab, setFinanceSubTab] = useState('partenaires'); // 'partenaires' | 'livreurs'
  const [modalRemunerationDriver, setModalRemunerationDriver] = useState(null);
  const [remunSalaireActif, setRemunSalaireActif] = useState(false);
  const [remunSalaireFixe, setRemunSalaireFixe] = useState('75000');
  const [remunCommissionActive, setRemunCommissionActive] = useState(false);
  const [remunCommissionFixe, setRemunCommissionFixe] = useState('500');
  const [modalCommissionManuelle, setModalCommissionManuelle] = useState(null);
  const [montantCommManuelle, setMontantCommManuelle] = useState('1000');
  const [sensCommManuelle, setSensCommManuelle] = useState('credit');
  const [motifCommManuelle, setMotifCommManuelle] = useState('Course complétée manuellement (problème client sur place)');
  const [submittingRemun, setSubmittingRemun] = useState(false);
  const [driversList, setDriversList] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('');
  const [activeTab, setActiveTab] = usePersistentTab('danni-active-tab-admin', 'overview', ['overview','versements','team','partners','orders','expeditions','pickups','promotions','consommations','finance','roles','reports','settings']);
  const [dailyDate, setDailyDate] = useState(localDate());
  const [dailyReport, setDailyReport] = useState({ livraisons: [], expeditions: [], ramassages: [], audit: [] });
  const [partnersStocks, setPartnersStocks] = useState([]);
  const [activeUsers, setActiveUsers] = useState([]);
  const [monthlyDeliveries, setMonthlyDeliveries] = useState([]);
  const [inscriptionNotice, setInscriptionNotice] = useState(null);
  const [retraitNotice, setRetraitNotice] = useState(null);
  const [editingUser, setEditingUser] = useState(null);
  const [userEditForm, setUserEditForm] = useState({
    nom: '',
    email: '',
    role: 'livreur',
    statut: 'actif',
    telephone: '',
    mot_de_passe: '',
  });
  const [savingUser, setSavingUser] = useState(false);
  const [parametres, setParametres] = useState({
    assistance_whatsapp: '+237 600 00 00 00',
    delai_confirmation_minutes: 2,
    delai_livraison_minutes: 60,
    rappel_heure_avant_minutes: 30,
    delai_rappel_injoignable_minutes: 30,
    lieux_livraison: [1, 2, 3, 4, 5].map((n) => ({ nom: `Arrondissement Douala ${n}${n === 1 ? 'er' : 'e'}`, prix_livraison: 1500, quartiers: [] })),
    promotions_livraison: [],
    tarifs_promotionnels: {},
  });
  const [expandedDistricts, setExpandedDistricts] = useState({});
  const [promotionDates, setPromotionDates] = useState({});
  const [promotionPending, setPromotionPending] = useState({});
  const [savingParametres, setSavingParametres] = useState(false);
  const [parametreSuccess, setParametreSuccess] = useState('');
  const [parametreError, setParametreError] = useState('');

  useEffect(() => {
    fetchData();
  }, []);

  useEffect(() => {
    if (typeof Notification !== 'undefined' && Notification.permission === 'granted') ensurePushSubscription().catch((err) => console.error('Réabonnement Push admin:', err.response?.data || err.message));
  }, []);

  const fetchData = async () => {
    setLoading(true);
    try {
      const [statsRes, inscRes, expensesRes, retraitsRes, driversRes, activeUsersRes, retraitsLivreursRes, versementsLivreursRes] = await Promise.all([
        api.get('/admin/dashboard/stats').catch(() => ({ data: {} })),
        api.get('/admin/inscriptions?statut=en_attente').catch(() => ({ data: [] })),
        api.get('/admin/depenses-livreurs').catch(() => ({ data: [] })),
        api.get('/admin/retraits').catch(() => ({ data: [] })),
        api.get('/admin/livreurs').catch(() => ({ data: [] })),
        api.get('/admin/inscriptions?statut=actif').catch(() => ({ data: [] })),
        api.get('/admin/retraits-commissions').catch(() => ({ data: [] })),
        api.get('/admin/versements-livreurs').catch(() => ({ data: [] })),
      ]);

      if (statsRes.data) {
        setStats({
          livraisons_aujourd_hui: statsRes.data.livraisons_aujourd_hui || 0,
          livraisons_en_cours: statsRes.data.livraisons_en_cours || 0,
          livraisons_en_attente: statsRes.data.livraisons_en_attente || 0,
          litiges_ouverts: statsRes.data.litiges_ouverts || 0,
          partenaires_actifs: statsRes.data.partenaires_actifs || 0,
          livreurs_disponibles: statsRes.data.livreurs_disponibles || 0,
          livreurs_totaux:
            (statsRes.data.livreurs_disponibles || 0) + (statsRes.data.livreurs_occupes || 0),
          ca_transport: statsRes.data.ca_transport || 0,
          cod_total: statsRes.data.cod_total || 0,
          versements_en_attente: statsRes.data.versements_en_attente || 0,
          retraits_en_attente: statsRes.data.retraits_en_attente || 0,
          notifications_non_lues: statsRes.data.notifications_non_lues || 0,
          finances: statsRes.data.finances || { cod_total: 0, frais_livraison_total: 0, reversements_total: 0, valeur_stock: 0 },
        });
      }
      if (Array.isArray(inscRes.data)) setInscriptions(inscRes.data);
      if (Array.isArray(expensesRes.data)) setDriverExpenses(expensesRes.data);
      if (Array.isArray(retraitsRes.data)) setRetraits(retraitsRes.data);
      if (Array.isArray(retraitsLivreursRes.data)) setRetraitsLivreurs(retraitsLivreursRes.data);
      if (Array.isArray(versementsLivreursRes.data)) setVersementsLivreurs(versementsLivreursRes.data);
      if (Array.isArray(driversRes.data)) setDriversList(driversRes.data);
      if (Array.isArray(activeUsersRes.data)) setActiveUsers(activeUsersRes.data);
    } catch (err) {
      console.error('Erreur chargement données admin:', err);
    } finally {
      setLoading(false);
    }
  };

  const loadAdminNotifications = async () => {
    try {
      const { data } = await api.get('/admin/notifications');
      setAdminNotifications(Array.isArray(data) ? data : []);
    } catch (err) {
      console.error('Erreur chargement notifications admin:', err.response?.data || err.message);
    }
  };

  const deleteAdminNotification = async (id) => {
    try {
      await api.delete(`/admin/notifications/${id}`);
      setAdminNotifications((items) => items.filter((item) => item.id !== id));
    } catch (err) {
      console.error('Erreur suppression notification admin:', err.response?.data || err.message);
    }
  };

  useEffect(() => {
    if (!socket) return undefined;
    const refresh = () => {
      fetchData();
      api.get('/admin/rapport-quotidien', { params: { date: dailyDate } })
        .then(({ data }) => setDailyReport({ livraisons: data.livraisons || [], expeditions: data.expeditions || [], ramassages: data.ramassages || [], audit: data.audit || [] }))
        .catch(() => {});
    };
    const onNouvelleInscription = (data) => {
      setInscriptionNotice(data);
      loadAdminNotifications();
      fetchData();
    };
    const onInscriptionStatutChange = (data) => {
      setInscriptionNotice((notice) =>
        notice && String(notice.user_id || notice.id) === String(data?.user_id) ? null : notice
      );
      fetchData();
    };
    const onNouvelleDemandeRetrait = (data) => {
      setRetraitNotice({
        nom: data?.partenaire_nom || data?.livreur_nom || 'Utilisateur',
        montant: data?.montant || 0,
        role: data?.role === 'livreur' || data?.livreur_nom ? 'Livreur' : 'Partenaire',
      });
      fetchData();
    };
    const events = [
      'nouvelle_livraison_disponible',
      'livraison_mise_a_jour',
      'statut_livraison_change',
      'livraison_supprimee',
      'nouvelle_demande_ramassage',
      'stock_mis_a_jour',
      'nouvelle_notification',
      'nouvelle_demande_retrait',
      'nouvelle_demande_retrait_commission',
      'demande_retrait_commission_livreur',
      'retraits_mis_a_jour',
      'retraits_commissions_mis_a_jour',
      'versements_livreurs_mis_a_jour',
    ];
    events.forEach((event) => socket.on(event, refresh));
    socket.on('nouvelle_inscription', onNouvelleInscription);
    socket.on('inscription_statut_change', onInscriptionStatutChange);
    socket.on('nouvelle_demande_retrait', onNouvelleDemandeRetrait);
    socket.on('nouvelle_demande_retrait_commission', onNouvelleDemandeRetrait);
    return () => {
      events.forEach((event) => socket.off(event, refresh));
      socket.off('nouvelle_inscription', onNouvelleInscription);
      socket.off('inscription_statut_change', onInscriptionStatutChange);
      socket.off('nouvelle_demande_retrait', onNouvelleDemandeRetrait);
      socket.off('nouvelle_demande_retrait_commission', onNouvelleDemandeRetrait);
    };
  }, [socket, dailyDate]);

  useEffect(() => {
    api.get('/admin/rapport-quotidien', { params: { date: dailyDate } })
      .then(({ data }) => setDailyReport({ livraisons: data.livraisons || [], expeditions: data.expeditions || [], ramassages: data.ramassages || [], audit: data.audit || [] }))
      .catch((err) => console.error('Erreur rapport quotidien:', err.response?.data || err.message));
  }, [dailyDate]);

  useEffect(() => {
    api.get('/admin/partenaires-stocks')
      .then(({ data }) => setPartnersStocks(Array.isArray(data) ? data : []))
      .catch((err) => console.error('Erreur partenaires/stocks:', err.response?.data || err.message));
    api.get('/admin/inscriptions?statut=actif')
      .then(({ data }) => setActiveUsers(Array.isArray(data) ? data : []))
      .catch((err) => console.error('Erreur personnel actif:', err.response?.data || err.message));
    api.get('/admin/livraisons-mensuelles', { params: { annee: new Date().getFullYear() } })
      .then(({ data }) => setMonthlyDeliveries(Array.isArray(data) ? data : []))
      .catch((err) => console.error('Erreur graphique mensuel:', err.response?.data || err.message));
  }, []);

  const visibleInscriptions = useMemo(() => {
    return inscriptions.filter((i) =>
      `${i.nom} ${i.email} ${i.role}`.toLowerCase().includes(filter.toLowerCase())
    );
  }, [inscriptions, filter]);

  const handleApprove = async (userId) => {
    try {
      await api.put(`/admin/inscriptions/${userId}/approuver`);
      setInscriptionNotice((notice) =>
        notice && String(notice.user_id || notice.id) === String(userId) ? null : notice
      );
      fetchData();
    } catch (err) {
      alert('Erreur lors de la validation.');
    }
  };

  const handleReject = async (user) => {
    const motif = await appPrompt(`Motif du refus pour ${user.nom} (facultatif) :`);
    if (motif === null) return;
    try {
      await api.put(`/admin/inscriptions/${user.id}/rejeter`, {
        motif: motif.trim() || 'Demande non retenue après vérification.',
      });
      setInscriptionNotice((notice) =>
        notice && String(notice.user_id || notice.id) === String(user.id) ? null : notice
      );
      await fetchData();
    } catch (err) {
      alert(err.response?.data?.message || 'Erreur lors du refus de l\'inscription.');
    }
  };

  const handleSuspendUser = async (userId) => {
    if (!await appConfirm('Suspendre cet accès ?')) return;
    try {
      await api.put(`/admin/inscriptions/${userId}/suspendre`);
      setActiveUsers((items) => items.filter((item) => item.id !== userId));
      await fetchData();
    } catch (err) {
      alert(err.response?.data?.message || 'Impossible de suspendre cet accès.');
    }
  };

  useEffect(() => {
    if (['settings', 'promotions'].includes(activeTab)) {
      api.get('/admin/parametres').then(({ data }) => {
        if (data) setParametres((current) => ({ ...current, ...data }));
      }).catch(console.error);
      api.get('/admin/partenaires-stocks').then(({ data }) => setPartnersStocks(Array.isArray(data) ? data : [])).catch(console.error);
    }
  }, [activeTab]);

  const updateLocation = (index, updater) => setParametres((current) => ({
    ...current,
    lieux_livraison: (current.lieux_livraison || []).map((item, itemIndex) => itemIndex === index ? updater(item) : item),
  }));
  const togglePartnerPromotion = async (partnerId, enabled) => {
    const existing = (parametres.promotions_livraison || []).find((item) => Number(item.partenaire_id) === Number(partnerId));
    const dates = promotionDates[partnerId] || { date_debut: existing?.date_debut || localDate(), date_fin: existing?.date_fin || '' };
    if (enabled && !dates.date_fin && !existing?.date_fin) {
      setPromotionDates((current) => ({ ...current, [partnerId]: { date_debut: dates.date_debut || localDate(), date_fin: '' } }));
      setPromotionPending((current) => ({ ...current, [partnerId]: true }));
      return;
    }
    if (enabled && (!dates.date_debut || !dates.date_fin || dates.date_fin < dates.date_debut)) {
      setParametreError('Choisissez une période valide pour activer cette promotion.');
      return;
    }
    const promo = { partenaire_id: Number(partnerId), actif: enabled, date_debut: enabled ? dates.date_debut : existing?.date_debut || '', date_fin: enabled ? dates.date_fin : existing?.date_fin || '', tarifs: Object.entries(parametres.tarifs_promotionnels || {}).filter(([, prix]) => prix !== '' && prix !== null && Number.isFinite(Number(prix))).map(([arrondissement, prix]) => ({ arrondissement, prix: Number(prix) })) };
    const updated = { ...parametres, promotions_livraison: [...(parametres.promotions_livraison || []).filter((item) => Number(item.partenaire_id) !== Number(partnerId)), promo] };
    try {
      await api.put('/admin/parametres', updated);
      setParametres(updated);
      setPromotionPending((current) => ({ ...current, [partnerId]: false }));
      setParametreSuccess(enabled ? 'Promotion activée pour ce partenaire.' : 'Tarif normal rétabli pour ce partenaire.');
      setParametreError('');
    } catch (error) { setParametreError(error.response?.data?.message || 'Impossible d’enregistrer la promotion.'); }
  };

  const handleOpenEditUser = (u) => {
    setEditingUser(u);
    setUserEditForm({
      nom: u.nom || '',
      email: u.email || '',
      role: u.role || 'livreur',
      statut: u.statut || 'actif',
      telephone: u.partenaire?.telephone || u.livreur?.telephone || '',
      mot_de_passe: '',
    });
  };

  const handleSaveUser = async (e) => {
    e.preventDefault();
    if (!editingUser) return;
    setSavingUser(true);
    try {
      await api.put(`/admin/users/${editingUser.id}`, userEditForm);
      alert('Compte mis à jour avec succès !');
      setEditingUser(null);
      const res = await api.get('/admin/inscriptions?statut=actif');
      if (Array.isArray(res.data)) setActiveUsers(res.data);
    } catch (err) {
      alert(err.response?.data?.message || 'Erreur lors de la modification.');
    } finally {
      setSavingUser(false);
    }
  };

  const handleSaveParametres = async (e) => {
    e.preventDefault();
    setSavingParametres(true);
    setParametreSuccess('');
    setParametreError('');
    try {
      const response = await api.put('/admin/parametres', parametres);
      setParametreSuccess(response.data?.message || 'Paramètres de la plateforme enregistrés avec succès !');
      window.setTimeout(() => setParametreSuccess(''), 6000);
    } catch (err) {
      setParametreError(err.response?.data?.message || 'Erreur lors de la sauvegarde des paramètres.');
    } finally {
      setSavingParametres(false);
    }
  };

  const downloadDailyReport = () => {
    const rows = [['Type', 'Référence', 'Date', 'Client / Partenaire', 'Article', 'Statut', 'Livreur / Agent', 'Montant FCFA']];
    const addOperations = (type, operations) => operations.forEach((op) => rows.push([
      type,
      op.numero_suivi || op.reference || `#${op.id}`,
      op.created_at ? new Date(op.created_at).toLocaleString('fr-FR') : '',
      op.nom_destinataire || op.partenaire?.raison_sociale || '',
      op.produit_nom || op.nom_produit || '',
      op.statut || '',
      op.livreur?.user?.nom || '',
      Number(op.montant || 0),
    ]));
    addOperations('Livraison', dailyReport.livraisons);
    addOperations('Expédition', dailyReport.expeditions);
    addOperations('Ramassage', dailyReport.ramassages);
    dailyReport.audit.forEach((item) => rows.push([
      'Audit', item.livraison?.reference || `#${item.livraison_id}`, item.created_at ? new Date(item.created_at).toLocaleString('fr-FR') : '',
      item.livraison?.nom_destinataire || '', `${item.statut_avant || '—'} → ${item.statut_apres}`, item.commentaire || '', item.auteur?.nom || '', '',
    ]));
    const csv = rows.map((row) => row.map((cell) => `"${String(cell ?? '').replaceAll('"', '""')}"`).join(';')).join('\r\n');
    const url = URL.createObjectURL(new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `rapport-danni-${dailyDate}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleRejectExpense = async (expenseId) => {
    const motif = await appPrompt('Motif obligatoire du refus de dépense :');
    if (!motif?.trim()) return;
    try {
      await api.put(`/admin/depenses-livreurs/${expenseId}/refuser`, { motif: motif.trim() });
      await fetchData();
    } catch (err) {
      alert(err.response?.data?.message || 'Impossible de refuser cette dépense.');
    }
  };

  const handleValiderRetrait = async (id) => {
    if (!await appConfirm('Confirmer et valider le paiement de ce retrait ?')) return;
    try {
      await api.put(`/admin/retraits/${id}/valider`);
      await fetchData();
      alert('Retrait validé avec succès.');
    } catch (err) {
      alert(err.response?.data?.message || 'Erreur lors de la validation du retrait.');
    }
  };

  const handleRefuserRetrait = async (id) => {
    const motif = await appPrompt('Motif obligatoire du refus de retrait :');
    if (!motif?.trim()) return;
    try {
      await api.put(`/admin/retraits/${id}/refuser`, { motif: motif.trim() });
      await fetchData();
      alert('Retrait refusé et motif transmis au partenaire.');
    } catch (err) {
      alert(err.response?.data?.message || 'Erreur lors du refus du retrait.');
    }
  };

  const handleOpenRemuneration = (driver) => {
    setModalRemunerationDriver(driver);
    setRemunSalaireActif(driver.salaire_actif ?? (Number(driver.salaire_fixe || 0) > 0));
    setRemunSalaireFixe(String(driver.salaire_fixe || 75000));
    setRemunCommissionActive(driver.commission_active ?? (Number(driver.commission_fixe || 0) > 0));
    setRemunCommissionFixe(String(driver.commission_fixe || 500));
  };

  const handleSaveRemuneration = async (e) => {
    e.preventDefault();
    if (!modalRemunerationDriver) return;
    setSubmittingRemun(true);
    try {
      await api.put(`/admin/chauffeurs/${modalRemunerationDriver.id}/salaire`, {
        salaire_actif: remunSalaireActif,
        salaire_fixe: parseFloat(remunSalaireFixe) || 0,
        commission_active: remunCommissionActive,
        commission_fixe: parseFloat(remunCommissionFixe) || 0,
      });
      await fetchData();
      alert('Rémunération du chauffeur mise à jour avec succès.');
      setModalRemunerationDriver(null);
    } catch (err) {
      alert(err.response?.data?.message || 'Erreur lors de la mise à jour de la rémunération.');
    } finally {
      setSubmittingRemun(false);
    }
  };

  const handleOpenCommissionManuelle = (driver) => {
    setModalCommissionManuelle(driver);
    setMontantCommManuelle('1000');
    setSensCommManuelle('credit');
    setMotifCommManuelle('Course complétée manuellement (problème client sur place)');
  };

  const handleSaveCommissionManuelle = async (e) => {
    e.preventDefault();
    if (!modalCommissionManuelle) return;
    const amount = parseFloat(montantCommManuelle);
    if (!amount || amount <= 0) {
      alert('Veuillez saisir un montant valide.');
      return;
    }
    setSubmittingRemun(true);
    try {
      const res = await api.post(`/admin/chauffeurs/${modalCommissionManuelle.id}/commission-manuelle`, {
        montant: amount,
        sens: sensCommManuelle,
        motif: motifCommManuelle.trim() || 'Attribution manuelle de commission',
      });
      await fetchData();
      alert(`${res.data?.message || 'Ajustement de commission appliqué.'}\nSolde avant : ${Number(res.data?.solde_avant ?? 0).toLocaleString('fr-FR')} FCFA\nSolde après : ${Number(res.data?.solde_apres ?? 0).toLocaleString('fr-FR')} FCFA`);
      setModalCommissionManuelle(null);
    } catch (err) {
      alert(err.response?.data?.message || 'Erreur lors de l\'attribution de la commission.');
    } finally {
      setSubmittingRemun(false);
    }
  };

  const handleValiderRetraitLivreur = async (id) => {
    if (!await appConfirm('Confirmer et valider le paiement de ce retrait de commissions ?')) return;
    try {
      const res = await api.put(`/admin/retraits-commissions/${id}/valider`);
      await fetchData();
      alert(res.data?.message || 'Retrait de commissions validé avec succès. Le solde du livreur a été débité.');
    } catch (err) {
      alert(err.response?.data?.message || 'Erreur lors de la validation du retrait.');
    }
  };

  const handleRefuserRetraitLivreur = async (id) => {
    const motif = await appPrompt('Motif obligatoire du refus de retrait de commission :');
    if (!motif?.trim()) return;
    try {
      const res = await api.put(`/admin/retraits-commissions/${id}/refuser`, { motif: motif.trim() });
      await fetchData();
      alert(res.data?.message || 'Demande de retrait refusée. Les commissions restent disponibles.');
    } catch (err) {
      alert(err.response?.data?.message || 'Erreur lors du refus du retrait.');
    }
  };

  const traiterVersementLivreur = async (id, action) => {
    const url = `/admin/versements-livreurs/${id}/${action}`;
    try {
      const body = action === 'refuser' ? { motif: await appPrompt('Motif obligatoire du refus :') } : undefined;
      if (action === 'refuser' && !body.motif?.trim()) return;
      if (action === 'valider' && !await appConfirm('Confirmer le versement et vider les caisses correspondantes ?')) return;
      await api.put(url, body);
      await fetchData();
    } catch (err) { alert(err.response?.data?.message || 'Échec du traitement du versement.'); }
  };

  const envoyerJustificatifVersement = async (id, file) => {
    if (!file) return;
    const form = new FormData(); form.append('justificatif', file);
    try { await api.put(`/admin/versements-livreurs/${id}/justificatif`, form); await fetchData(); }
    catch (err) { alert(err.response?.data?.message || 'Impossible d\'envoyer la capture.'); }
  };

  const handleSetSalaire = async (driver) => {
    handleOpenRemuneration(driver);
  };

  const handleCreerVersement = async (driver) => {
    const montant = await appPrompt(
      `Montant du versement pour ${driver.user?.nom || 'ce chauffeur'} (FCFA) :`,
      String(driver.salaire_fixe || 75000)
    );
    if (!montant) return;
    const periode = await appPrompt('Période du versement (ex. Octobre 2026) :', 'Octobre 2026');
    try {
      const { data } = await api.post(`/admin/chauffeurs/${driver.id}/versements`, {
        montant: parseFloat(montant),
        periode,
        mode_paiement: 'Virement / Mobile Money',
      });
      const versementId = data.versement?.id;
      await fetchData();
      if (versementId) {
        alert('Versement de salaire enregistré. Vous pouvez maintenant choisir la capture du reçu. Annulez la sélection si vous n’en avez pas.');
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = 'image/*';
        input.onchange = async () => {
          const file = input.files?.[0];
          if (!file) return;
          const form = new FormData();
          form.append('justificatif', file);
          try {
            await api.put(`/admin/chauffeurs/${driver.id}/versements/${versementId}/justificatif`, form);
            await fetchData();
            alert('Capture ajoutée à l’historique du salaire du livreur.');
          } catch (err) {
            alert(err.response?.data?.message || 'Impossible d’ajouter la capture.');
          }
        };
        input.click();
      } else {
        alert('Versement de salaire enregistré avec succès.');
      }
    } catch (err) {
      alert(err.response?.data?.message || 'Erreur versement salaire.');
    }
  };

    const ajusterCaisseLivreur = async (driver, sens) => {
    const soldeActuel = (Number(driver.salaire_disponible || 0) + Number(driver.solde_commissions || 0)).toLocaleString('fr-FR');
    const montant = Number(await appPrompt(`Solde total disponible (salaire + commissions) : ${soldeActuel} FCFA\n${sens === 'credit' ? 'Montant de la prime à créditer' : 'Montant de la déduction / retenue'} (FCFA) :`, '1000'));
    if (!Number.isFinite(montant) || montant <= 0) return;
    const motif = await appPrompt(`Motif explicatif ${sens === 'credit' ? 'de la prime' : 'de la déduction'} :`);
    if (!motif?.trim()) return;
    try {
      const { data } = await api.post(`/admin/chauffeurs/${driver.id}/commission-manuelle`, {
        montant,
        sens,
        motif: motif.trim()
      });
      alert(`${data.message || 'Opération réussie'}\nSolde avant : ${Number(data.solde_avant || 0).toLocaleString('fr-FR')} FCFA\nSolde après : ${Number(data.solde_apres || 0).toLocaleString('fr-FR')} FCFA`);
      await fetchData();
    } catch (err) {
      alert(err.response?.data?.message || 'Échec de l\'ajustement du solde livreur.');
    }
  };

  const ajusterCaissePartenaire = async (partner, sens) => {
    const soldeActuel = Number(partner.solde_gains_actuel || 0).toLocaleString('fr-FR');
    const montant = Number(await appPrompt(`Solde actuel de la caisse gains : ${soldeActuel} FCFA\n${sens === 'credit' ? 'Montant du versement au recouvrement' : 'Montant à débiter des gains'} (FCFA) :`, '1000'));
    if (!Number.isFinite(montant) || montant <= 0) return;
    const motif = await appPrompt('Motif obligatoire :');
    if (!motif?.trim()) return;
    try {
      const { data } = await api.post(`/admin/partenaires/${partner.id}/ajustement-gains`, { montant, sens, motif: motif.trim() });
      alert(`${data.message}\nSolde avant : ${Number(data.solde_avant).toLocaleString('fr-FR')} FCFA\nSolde après : ${Number(data.solde_apres).toLocaleString('fr-FR')} FCFA`);
      const { data: stocks } = await api.get('/admin/partenaires-stocks');
      setPartnersStocks(Array.isArray(stocks) ? stocks : []);
    } catch (err) { alert(err.response?.data?.message || 'Échec de l\'ajustement.'); }
  };

  return (
    <div className="admin-page">
      <AdminNav active={activeTab} onSelect={setActiveTab} />
      {drawer && (
        <div className="admin-drawer">
          <div className="admin-drawer-backdrop" onClick={() => setDrawer(false)} />
          <AdminNav mobile active={activeTab} onSelect={setActiveTab} close={() => setDrawer(false)} />
        </div>
      )}
      <main className="admin-main">
        <header className={`admin-topbar${drawer ? ' menu-open' : ''}`}>
          <button className="admin-mobile-trigger" onClick={() => setDrawer((open) => !open)} aria-expanded={drawer} aria-label={drawer ? 'Fermer le menu' : 'Ouvrir le menu'}>
            {drawer ? <X size={22} /> : <Menu size={22} />}
          </button>
          <div className="admin-portal">
            <SeasonalLogo alt="" />
            <b>Danni Express</b>
          </div>
          <div className="admin-top-actions">
            <button
              type="button"
              className="bell"
              onClick={() => {
                const opening = !notificationPanelOpen;
                setNotificationPanelOpen(opening);
                if (opening) {
                  ensurePushSubscription({ requestPermission: true }).catch((err) => console.error('Activation Push admin:', err.response?.data || err.message));
                  loadAdminNotifications();
                }
              }}
              aria-label={`${inscriptions.length + (retraits?.filter((r) => r.statut === 'en_attente')?.length || 0) + (retraitsLivreurs?.filter((r) => r.statut === 'en_attente')?.length || 0)} notification(s) en attente`}
              title={`${inscriptions.length} inscription(s) et ${(retraits?.filter((r) => r.statut === 'en_attente')?.length || 0) + (retraitsLivreurs?.filter((r) => r.statut === 'en_attente')?.length || 0)} retrait(s) en attente`}
              style={{ border: 0, background: 'transparent', color: 'inherit', padding: 4, cursor: 'pointer' }}
            >
              <Bell size={19} />
              {(inscriptions.length + (retraits?.filter((r) => r.statut === 'en_attente')?.length || 0) + (retraitsLivreurs?.filter((r) => r.statut === 'en_attente')?.length || 0)) > 0 && (
                <em>{inscriptions.length + (retraits?.filter((r) => r.statut === 'en_attente')?.length || 0) + (retraitsLivreurs?.filter((r) => r.statut === 'en_attente')?.length || 0)}</em>
              )}
              {(stats.litiges_ouverts || 0) > 0 && <em style={{ right: 'auto', left: -11, background: '#f59e0b' }}>{stats.litiges_ouverts}</em>}
            </button>
            {notificationPanelOpen && (
              <section className="admin-notification-panel" aria-label="Notifications administrateur">
                <header><strong>Notifications</strong><button type="button" onClick={() => setNotificationPanelOpen(false)} aria-label="Fermer"><X size={16} /></button></header>
                {adminNotifications.length === 0 ? <p>Aucune notification enregistrée.</p> : adminNotifications.map((notification) => (
                  <article key={notification.id}>
                    <div><b>{notification.titre}</b><p>{notification.message}</p></div>
                    <button type="button" onClick={() => deleteAdminNotification(notification.id)} aria-label="Supprimer cette notification" title="Supprimer"><Trash2 size={16} /></button>
                  </article>
                ))}
              </section>
            )}
            <Profile theme={theme} toggleTheme={toggleTheme} logout={onLogout} user={user} soundEnabled={soundEnabled} toggleSound={toggleSound} />
          </div>
        </header>

        {retraitNotice && (
          <div
            role="alert"
            style={{
              margin: '12px 24px',
              padding: '14px 18px',
              borderRadius: '12px',
              background: '#0f172a',
              color: '#ffffff',
              boxShadow: '0 8px 24px rgba(15, 23, 42, 0.25)',
              borderLeft: '5px solid #f59e0b',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '12px',
              flexWrap: 'wrap',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <div style={{ width: 36, height: 36, borderRadius: '50%', background: '#f59e0b', display: 'grid', placeItems: 'center', color: '#fff' }}>
                <WalletCards size={18} />
              </div>
              <div>
                <b style={{ color: '#fbbf24', fontSize: '13px', display: 'block' }}>Nouvelle demande de retrait reçue en temps réel</b>
                <span style={{ fontSize: '12px', color: '#cbd5e1' }}>
                  <b>{retraitNotice.nom}</b> ({retraitNotice.role}) sollicite un retrait de <b>{Number(retraitNotice.montant || 0).toLocaleString('fr-FR')} FCFA</b>.
                </span>
              </div>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <button
                type="button"
                onClick={() => {
                  setActiveTab('finance');
                  setRetraitNotice(null);
                }}
                style={{
                  padding: '7px 14px',
                  borderRadius: '6px',
                  background: '#f59e0b',
                  color: '#ffffff',
                  fontWeight: 800,
                  fontSize: '11px',
                  border: 0,
                  cursor: 'pointer',
                }}
              >
                Examiner dans Finance →
              </button>
              <button
                type="button"
                onClick={() => setRetraitNotice(null)}
                style={{ background: 'none', border: 0, color: '#94a3b8', cursor: 'pointer', padding: 4 }}
              >
                <X size={18} />
              </button>
            </div>
          </div>
        )}

        {inscriptionNotice && (
          <div
            role="alert"
            style={{
              margin: '12px 24px',
              padding: '14px 18px',
              borderRadius: '12px',
              background: '#0f172a',
              color: '#ffffff',
              boxShadow: '0 8px 24px rgba(15, 23, 42, 0.25)',
              borderLeft: '5px solid #10b981',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '12px',
              flexWrap: 'wrap',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <div style={{ width: 36, height: 36, borderRadius: '50%', background: '#10b981', display: 'grid', placeItems: 'center', color: '#fff' }}>
                <Users size={18} />
              </div>
              <div>
                <b style={{ color: '#34d399', fontSize: '13px', display: 'block' }}>Nouvelle inscription reçue en temps réel</b>
                <span style={{ fontSize: '12px', color: '#cbd5e1' }}>
                  <b>{inscriptionNotice.nom}</b> ({inscriptionNotice.role === 'partenaire' ? 'Partenaire' : 'Livreur'}) vient de soumettre son inscription et attend validation.
                </span>
              </div>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <button
                type="button"
                onClick={() => {
                  setActiveTab('roles');
                  setInscriptionNotice(null);
                }}
                style={{
                  padding: '7px 14px',
                  borderRadius: '6px',
                  background: '#10b981',
                  color: '#ffffff',
                  fontWeight: 800,
                  fontSize: '11px',
                  border: 0,
                  cursor: 'pointer',
                }}
              >
                Examiner et Valider l\'accès →
              </button>
              <button
                type="button"
                onClick={() => setInscriptionNotice(null)}
                style={{ background: 'none', border: 0, color: '#94a3b8', cursor: 'pointer', padding: 4 }}
              >
                <X size={18} />
              </button>
            </div>
          </div>
        )}

        <section className="admin-hero">
          <div>
            <h1>
              {activeTab === 'settings' ? 'Paramètre' : ({ overview: 'Vue centrale', versements: 'Versements des caisses livreurs', team: 'Personnel & accès', partners: 'Partenaires & stocks', orders: 'Commandes du jour', expeditions: 'Expéditions du jour', pickups: 'Ramassages', promotions: 'Promotions partenaires', consommations: 'Consommations livreurs', finance: 'Caisses & dépenses', roles: 'Inscriptions', reports: 'Rapports & audit' })[activeTab] || 'Console d\'administration'}
            </h1>
          </div>
          <div className="admin-hero-actions">
            <button onClick={fetchData}>Actualiser</button>
            <button className="soft-danger">
              <AlertTriangle size={16} /> {stats.litiges_ouverts} litiges arbitrage
            </button>
          </div>
        </section>

        {/* 6 KPIs Globaux */}
        {activeTab === 'overview' && <section className="admin-kpis">
          <Metric
            label="Volume colis jour"
            value={stats.livraisons_aujourd_hui.toString()}
            note="Aujourd'hui"
            icon={<Truck />}
          />
          <Metric
            label="CA transport net"
            value={stats.ca_transport.toLocaleString('fr-FR')}
            suffix="FCFA"
            note="Encaissé"
            icon={<WalletCards />}
          />
          <Metric
            dark
            label="COD sous séquestre"
            value={stats.cod_total.toLocaleString('fr-FR')}
            suffix="FCFA"
            note="Fonds transit marchands"
            icon={<Building2 />}
          />
          <Metric
            label="Délivrabilité réseau"
            value={stats.livraisons_aujourd_hui > 0 ? '100%' : '0%'}
            note="Statut direct"
            icon={<CheckCircle2 />}
          />
          <Metric
            label="Livreurs actifs"
            value={stats.livreurs_disponibles.toString()}
            note="Disponibles"
            icon={<Truck />}
          />
          <Metric
            label="Partenaires actifs"
            value={stats.partenaires_actifs.toString()}
            note="Enregistrés"
            icon={<Building2 />}
          />
          <Metric
            label="Versements livreurs"
            value={stats.versements_en_attente.toString()}
            note="En attente"
            icon={<ArrowUpRight />}
          />
          <Metric
            label="Retraits partenaires"
            value={stats.retraits_en_attente.toString()}
            note="En attente"
            icon={<WalletCards />}
          />
          <Metric
            label="Inscriptions en attente"
            value={(stats.inscriptions_en_attente || inscriptions.length).toString()}
            note="Comptes"
            icon={<Users />}
          />
        </section>}


        {activeTab === 'overview' && (
          <section className="merchant-table-card" style={{ marginTop: 16, padding: 20 }}>
            <h3 style={{ margin: '0 0 14px 0', fontSize: '15px', fontWeight: 800 }}>Résumé financier global</h3>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 12 }}>
              <div style={{ background: '#f0fdf4', borderRadius: 10, padding: '14px 18px', border: '1px solid #bbf7d0' }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: '#16a34a', marginBottom: 4 }}>COD TOTAL COLLECTÉ</div>
                <div style={{ fontSize: 20, fontWeight: 850, color: '#15803d' }}>{(stats.finances?.cod_total || 0).toLocaleString('fr-FR')} <small style={{ fontSize: 12, color: '#64748b' }}>FCFA</small></div>
              </div>
              <div style={{ background: '#eff6ff', borderRadius: 10, padding: '14px 18px', border: '1px solid #bfdbfe' }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: '#0369a1', marginBottom: 4 }}>FRAIS DE LIVRAISON</div>
                <div style={{ fontSize: 20, fontWeight: 850, color: '#0284c7' }}>{(stats.finances?.frais_livraison_total || 0).toLocaleString('fr-FR')} <small style={{ fontSize: 12, color: '#64748b' }}>FCFA</small></div>
              </div>
              <div style={{ background: '#fdf4ff', borderRadius: 10, padding: '14px 18px', border: '1px solid #e9d5ff' }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: '#7c3aed', marginBottom: 4 }}>REVERSEMENTS PARTENAIRES</div>
                <div style={{ fontSize: 20, fontWeight: 850, color: '#7c3aed' }}>{(stats.finances?.reversements_total || 0).toLocaleString('fr-FR')} <small style={{ fontSize: 12, color: '#64748b' }}>FCFA</small></div>
              </div>
              <div style={{ background: '#fff7ed', borderRadius: 10, padding: '14px 18px', border: '1px solid #fed7aa' }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: '#ea580c', marginBottom: 4 }}>VALEUR STOCK TOTAL</div>
                <div style={{ fontSize: 20, fontWeight: 850, color: '#ea580c' }}>{(stats.finances?.valeur_stock || 0).toLocaleString('fr-FR')} <small style={{ fontSize: 12, color: '#64748b' }}>FCFA</small></div>
              </div>
            </div>
          </section>
        )}
        {(activeTab === 'overview' || activeTab === 'reports') && (
          <section className="merchant-table-card" style={{ marginTop: 22, padding: 22 }}>
            <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
              <div><h3 style={{ margin: 0 }}>Livraisons effectuées par mois</h3><p style={{ margin: '5px 0 0', color: '#64748b' }}>Nombre de commandes confirmées livrées pendant l'année {new Date().getFullYear()}.</p></div>
              {activeTab === 'reports' && <button className="approve-btn" onClick={downloadDailyReport}><FileBarChart2 size={15} /> Télécharger le rapport CSV · {dailyDate}</button>}
            </header>
            <MonthlyDeliveryChart rows={monthlyDeliveries} />
          </section>
        )}

        {['orders', 'expeditions', 'pickups', 'reports'].includes(activeTab) && (
          <div className="admin-daily-toolbar" style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap', margin: '20px 0' }}>
            <label style={{ color: '#475569', fontWeight: 700 }}>Journée suivie <input type="date" value={dailyDate} onChange={(e) => setDailyDate(e.target.value)} style={{ marginLeft: 8, padding: '9px 12px', border: '1px solid #cbd5e1', borderRadius: 8 }} /></label>
            <button className="approve-btn" onClick={downloadDailyReport}><FileBarChart2 size={15} /> Télécharger le rapport CSV</button>
            {activeTab === 'reports' && <span style={{ color: '#64748b', fontSize: 13 }}>{dailyReport.audit.length} événements audités · {dailyReport.livraisons.length} livraisons · {dailyReport.expeditions.length} expéditions · {dailyReport.ramassages.length} ramassages</span>}
          </div>
        )}

        {['orders', 'expeditions'].includes(activeTab) && (
          <DailyOperationsTable title={activeTab === 'orders' ? 'Toutes les commandes de la journée' : 'Toutes les expéditions de la journée'} rows={activeTab === 'orders' ? dailyReport.livraisons : dailyReport.expeditions} />
        )}

        {activeTab === 'pickups' && <DailyPickupsTable rows={dailyReport.ramassages} />}

        {activeTab === 'consommations' && <ConsommationsTable endpoint="/dispatch/consommations-livreurs" title="Consommations des livreurs" />}

        {activeTab === 'reports' && <AuditTable rows={dailyReport.audit} />}

        {activeTab === 'partners' && (
          <>
            <PartnerStockTable rows={partnersStocks} onAdjust={ajusterCaissePartenaire} />
            <DriverAdjustmentsTable drivers={driversList} onAdjust={ajusterCaisseLivreur} />
          </>
        )}

        {['team', 'roles'].includes(activeTab) && <ActiveUsersTable rows={activeUsers} onSuspend={handleSuspendUser} onEdit={handleOpenEditUser} />}

        {activeTab === 'settings' && (
          <section className="merchant-table-card" style={{ padding: '24px' }}>
            <header style={{ marginBottom: '20px' }}>
              <div>
                <h3 style={{ fontSize: '18px', margin: '0 0 4px 0' }}>Configuration Générale & Tarifs Plateforme</h3>
              </div>
            </header>

            <form onSubmit={handleSaveParametres} style={{ display: 'flex', flexDirection: 'column', gap: '22px' }}>
              {/* 1. Support WhatsApp */}
              <div style={{ background: '#f8fafc', padding: '18px', borderRadius: '12px', border: '1px solid #e2e8f0' }}>
                <h4 style={{ margin: '0 0 6px 0', fontSize: '15px', color: '#0f172a' }}>Assistance Client & WhatsApp Danni</h4>
                <div style={{ maxWidth: '360px' }}>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, marginBottom: '4px', color: '#334155' }}>
                    Numéro WhatsApp d\'assistance
                  </label>
                  <input
                    type="text"
                    required
                    value={parametres.assistance_whatsapp || ''}
                    onChange={(e) => setParametres({ ...parametres, assistance_whatsapp: e.target.value })}
                    placeholder="+237 600 00 00 00"
                    style={{ width: '100%', padding: '10px 14px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '14px', fontWeight: 600 }}
                  />
                </div>
              </div>

              <div style={{ background: '#f8fafc', padding: 18, borderRadius: 12, border: '1px solid #e2e8f0' }}>
                <h4 style={{ margin: '0 0 6px', color: '#0f172a' }}>Délais de suivi des courses</h4>
                <p style={{ margin: '0 0 14px', color: '#64748b', fontSize: 12 }}>Le chronomètre de livraison démarre à la confirmation de réception par le chauffeur.</p>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 220px), 1fr))', gap: 14, alignItems: 'start' }}>
                  {[
                    ['delai_confirmation_minutes', 'Délai pour confirmer la course (minutes)', 2],
                    ['delai_livraison_minutes', 'Délai cible de livraison (minutes)', 60],
                    ['rappel_heure_avant_minutes', 'Rappel avant l’heure souhaitée (minutes)', 30],
                    ['delai_rappel_injoignable_minutes', 'Délai avant rappel si client injoignable (minutes)', 30],
                  ].map(([key, label, fallback]) => <label key={key} style={{ display: 'flex', flexDirection: 'column', minWidth: 0, fontSize: 12, fontWeight: 700 }}>
                    <span style={{ display: 'flex', alignItems: 'flex-end', minHeight: 34, lineHeight: '16px' }}>{label}</span>
                    <input type="number" min="1" value={parametres[key] ?? fallback} onChange={(event) => setParametres((current) => ({ ...current, [key]: event.target.value }))} style={{ display: 'block', width: '100%', minWidth: 0, boxSizing: 'border-box', marginTop: 5, padding: 9, border: '1px solid #cbd5e1', borderRadius: 8 }} />
                  </label>)}
                </div>
              </div>

              <div style={{ background: '#f8fafc', padding: 18, borderRadius: 12, border: '1px solid #e2e8f0' }}>
                <h4 style={{ margin: '0 0 5px', color: '#0f172a' }}>Arrondissements, quartiers et tarifs</h4>
                <p style={{ margin: '0 0 14px', color: '#64748b', fontSize: 12 }}>Douala 1er à 5e sont proposés par défaut. Les quartiers enregistrés sont suggérés au partenaire.</p>
                <div style={{ display: 'grid', gap: 12 }}>
                  {(parametres.lieux_livraison || []).map((lieu, index) => <div key={`district-${index}`} style={{ padding: 13, borderRadius: 10, background: '#fff', border: '1px solid #e2e8f0' }}>
                    <div style={{ display: 'grid', gridTemplateColumns: 'minmax(180px, 1fr) minmax(140px, 200px) auto', gap: 8, alignItems: 'center' }}><input aria-label="Nom de l'arrondissement" value={lieu.nom || ''} onChange={(event) => updateLocation(index, (item) => ({ ...item, nom: event.target.value }))} style={{ minWidth: 0, padding: 8, border: '1px solid #cbd5e1', borderRadius: 7, fontWeight: 700 }} /><input aria-label="Tarif de base de l'arrondissement" type="number" min="0" value={lieu.prix_livraison ?? ''} onChange={(event) => updateLocation(index, (item) => ({ ...item, prix_livraison: Number(event.target.value) }))} placeholder="Tarif normal FCFA" style={{ minWidth: 0, padding: 8, border: '1px solid #cbd5e1', borderRadius: 7 }} /><button type="button" onClick={() => setParametres({ ...parametres, lieux_livraison: parametres.lieux_livraison.filter((_, itemIndex) => itemIndex !== index) })} style={{ border: 0, borderRadius: 7, background: '#fee2e2', color: '#b91c1c', padding: '8px 10px', cursor: 'pointer' }}>Retirer</button></div>
                    <button type="button" aria-expanded={Boolean(expandedDistricts[index])} onClick={() => setExpandedDistricts((current) => ({ ...current, [index]: !current[index] }))} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%', marginTop: 10, padding: '8px 10px', border: '1px solid #dbeafe', borderRadius: 8, background: '#f8fbff', color: '#1e3a8a', fontWeight: 750, cursor: 'pointer' }}><span>Quartiers ({(lieu.quartiers || []).length})</span><ChevronDown size={16} style={{ transform: expandedDistricts[index] ? 'rotate(180deg)' : 'none', transition: 'transform .18s' }} /></button>
                    {expandedDistricts[index] && <div style={{ display: 'grid', gap: 7, marginTop: 9 }}>
                  {(lieu.quartiers || []).map((quartier, qIndex) => <div key={`q-${index}-${qIndex}`} style={{ display: 'grid', gridTemplateColumns: 'minmax(140px, 1fr) auto', gap: 7 }}><input aria-label="Nom du quartier" value={typeof quartier === 'string' ? quartier : quartier.nom || ''} onChange={(event) => updateLocation(index, (item) => ({ ...item, quartiers: item.quartiers.map((q, qi) => qi === qIndex ? { nom: event.target.value } : q) }))} placeholder="Nom du quartier" style={{ minWidth: 0, padding: 8, border: '1px solid #cbd5e1', borderRadius: 7 }} /><button type="button" onClick={() => updateLocation(index, (item) => ({ ...item, quartiers: item.quartiers.filter((_, qi) => qi !== qIndex) }))} style={{ border: 0, borderRadius: 7, background: '#f1f5f9', padding: '6px 9px', cursor: 'pointer' }}>×</button></div>)}
                    </div>}
                    <small style={{ color: '#64748b', display: 'block', marginTop: 8 }}>Le tarif de {lieu.nom || 'cet arrondissement'} s’applique à tous ses quartiers.</small><button type="button" onClick={() => { setExpandedDistricts((current) => ({ ...current, [index]: true })); updateLocation(index, (item) => ({ ...item, quartiers: [...(item.quartiers || []), { nom: '' }] })); }} style={{ marginTop: 9, border: 0, borderRadius: 7, background: '#e0f2fe', color: '#0369a1', padding: '7px 10px', fontWeight: 700, cursor: 'pointer' }}>+ Ajouter un quartier</button>
                  </div>)}
                </div>
                <button type="button" onClick={() => setParametres({ ...parametres, lieux_livraison: [...(parametres.lieux_livraison || []), { nom: '', prix_livraison: 0, quartiers: [] }] })} style={{ marginTop: 12, border: 0, borderRadius: 8, background: '#e0f2fe', color: '#0369a1', padding: '9px 12px', fontWeight: 800, cursor: 'pointer' }}>+ Ajouter un arrondissement</button>
              </div>

              <div style={{ background: '#f8fafc', padding: 18, borderRadius: 12, border: '1px solid #e2e8f0' }}><h4 style={{ margin: '0 0 5px', color: '#0f172a' }}>Grille de la promotion</h4><p style={{ margin: '0 0 14px', color: '#64748b', fontSize: 12 }}>Configurez ici le tarif promotionnel par arrondissement, puis attribuez la promotion aux partenaires dans l’onglet Promotions.</p><div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 8 }}>{(parametres.lieux_livraison || []).map((lieu) => <label key={`promo-${lieu.nom}`} style={{ fontSize: 11, fontWeight: 700 }}>{lieu.nom}<input type="number" min="0" value={parametres.tarifs_promotionnels?.[lieu.nom] ?? ''} onChange={(event) => setParametres((current) => ({ ...current, tarifs_promotionnels: { ...(current.tarifs_promotionnels || {}), [lieu.nom]: event.target.value } }))} placeholder="Tarif promo FCFA" style={{ display: 'block', width: '100%', marginTop: 4, padding: 8, border: '1px solid #cbd5e1', borderRadius: 7 }} /></label>)}</div></div>

              <div>
                <button
                  type="submit"
                  disabled={savingParametres}
                  className="approve-btn"
                  style={{ padding: '12px 24px', fontSize: '14px', fontWeight: 800 }}
                >
                  {savingParametres ? 'Enregistrement en cours...' : 'Enregistrer la configuration'}
                </button>
              </div>
            </form>
          </section>
        )}

        {activeTab === 'promotions' && <section className="merchant-table-card admin-promotions-card" style={{ padding: 20 }}>
          <header><div><h3>Promotions partenaires</h3><p>La grille promotionnelle se configure dans Paramètre. Attribuez-la ici aux partenaires concernés.</p></div></header>
          <div className="admin-table-scroll"><table><thead><tr><th>PARTENAIRE</th><th>CONTACT</th><th>TARIF APPLIQUÉ</th><th>PÉRIODE DE VALIDITÉ</th><th>MODE TARIFAIRE</th></tr></thead>
            <tbody>{partnersStocks.map((partner) => {
              const promo = (parametres.promotions_livraison || []).find((item) => Number(item.partenaire_id) === Number(partner.id));
              const dates = promotionDates[partner.id] || { date_debut: promo?.date_debut || localDate(), date_fin: promo?.date_fin || '' };
              const enabled = Boolean(promo?.actif || promotionPending[partner.id]);
              return <tr key={partner.id}>
                <td><b>{partner.raison_sociale || partner.user?.nom || `Partenaire #${partner.id}`}</b><small>{partner.user?.nom || ''}</small></td>
                <td>{partner.telephone || partner.user?.email || '—'}</td>
                <td><span className={`admin-promo-status ${promo?.actif ? 'is-promo' : ''}`}>{promo?.actif ? 'Promotion' : 'Tarif normal'}</span></td>
                <td>{enabled ? <div className="admin-promo-period">
                  <label><span>Du</span><input className="admin-promo-date" type="date" value={dates.date_debut} onChange={(e) => setPromotionDates((current) => ({ ...current, [partner.id]: { ...dates, date_debut: e.target.value } }))} /></label>
                  <label><span>Au</span><input className="admin-promo-date" type="date" value={dates.date_fin} onChange={(e) => setPromotionDates((current) => ({ ...current, [partner.id]: { ...dates, date_fin: e.target.value } }))} /></label>
                  <button className="admin-promo-save" type="button" onClick={() => togglePartnerPromotion(partner.id, true)}>Enregistrer</button>
                </div> : <span className="admin-promo-no-period">Aucune promotion active</span>}</td>
                <td><button type="button" className={`admin-promo-toggle ${enabled ? 'is-promo' : ''}`} role="switch" aria-checked={enabled} onClick={() => togglePartnerPromotion(partner.id, !enabled)}><span className="admin-promo-option">Tarif normal</span><span className="admin-promo-option">Promotion</span><span className="admin-promo-thumb" /></button></td>
              </tr>;
            })}</tbody>
          </table></div>
        </section>}

        {/* SECTION 1 : Inscriptions à valider */}
        <section className="admin-section-heading" style={{ display: ['team', 'roles'].includes(activeTab) ? undefined : 'none' }}>
          <div>
            <h2>Demandes d'inscription en attente de validation ({inscriptions.length})</h2>
          </div>
          <b>BASE DE DONNÉES TEMPS RÉEL</b>
        </section>

        <section id="pending-registrations" className="merchant-table-card" style={{ display: ['team', 'roles'].includes(activeTab) ? undefined : 'none' }}>
          <header>
            <div>
              <h3>Inscriptions à approuver</h3>
              <p>Validez ou suspendez les accès à la plateforme</p>
            </div>
            <label className="table-search">
              <input
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
                placeholder="Rechercher nom, email, rôle..."
              />
            </label>
          </header>
          <div className="admin-table-scroll">
            <table>
              <thead>
                <tr>
                  <th>NOM & RÔLE</th>
                  <th>EMAIL & CONTACT</th>
                  <th>STRUCTURE / VILLE</th>
                  <th>STATUT</th>
                  <th>ACTION</th>
                </tr>
              </thead>
              <tbody>
                {visibleInscriptions.length === 0 ? (
                  <tr>
                    <td colSpan="5" style={{ textAlign: 'center', padding: '2rem', color: '#64748b' }}>
                      Aucune inscription en attente de validation dans la base de données.
                    </td>
                  </tr>
                ) : (
                  visibleInscriptions.map((item) => (
                    <tr key={item.id}>
                      <td>
                        <b>{item.nom}</b>
                        <small style={{ textTransform: 'capitalize', color: '#ed174d', fontWeight: 'bold' }}>
                          {item.role}
                        </small>
                      </td>
                      <td>
                        <b>{item.email}</b>
                        <small>{item.telephone || 'Non renseigné'}</small>
                      </td>
                      <td>
                        <b>{item.partenaire?.raison_sociale || item.livreur?.type_vehicule || 'Particulier'}</b>
                        <small>{item.partenaire?.ville || 'Douala'}</small>
                      </td>
                      <td>
                        <span className="status-tag pending">En attente</span>
                      </td>
                      <td>
                        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                          <button className="approve-btn" onClick={() => handleApprove(item.id)}>
                            Approuver l'accès
                          </button>
                          <button className="soft-danger" onClick={() => handleReject(item)}>
                            Refuser
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>

        {/* SECTION 2 : Demandes de retrait des partenaires et livreurs */}
        <section className="merchant-table-card" style={{ marginTop: '22px', display: activeTab === 'finance' ? undefined : 'none' }}>
          <header>
            <div>
              <h3>Demandes de retrait & Reversements</h3>
              <p>Validation des reversements de gains marchands et des commissions des livreurs.</p>
            </div>
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              <button
                type="button"
                onClick={() => setFinanceSubTab('partenaires')}
                style={{
                  padding: '6px 12px',
                  borderRadius: '8px',
                  border: 'none',
                  background: financeSubTab === 'partenaires' ? '#c90038' : (theme === 'dark' ? '#0f172a' : '#f1f5f9'),
                  color: financeSubTab === 'partenaires' ? '#ffffff' : (theme === 'dark' ? '#94a3b8' : '#475569'),
                  fontWeight: 800,
                  fontSize: '12px',
                  cursor: 'pointer',
                }}
              >
                Partenaires ({retraits.filter((r) => r.statut === 'en_attente').length})
              </button>
              <button
                type="button"
                onClick={() => setFinanceSubTab('livreurs')}
                style={{
                  padding: '6px 12px',
                  borderRadius: '8px',
                  border: 'none',
                  background: financeSubTab === 'livreurs' ? '#c90038' : (theme === 'dark' ? '#0f172a' : '#f1f5f9'),
                  color: financeSubTab === 'livreurs' ? '#ffffff' : (theme === 'dark' ? '#94a3b8' : '#475569'),
                  fontWeight: 800,
                  fontSize: '12px',
                  cursor: 'pointer',
                }}
              >
                Commissions Livreurs ({retraitsLivreurs.filter((r) => r.statut === 'en_attente').length})
              </button>
            </div>
          </header>

          {financeSubTab === 'partenaires' ? (
            <div className="admin-table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>PARTENAIRE</th>
                    <th>DATE</th>
                    <th>MONTANT</th>
                    <th>MOTIF</th>
                    <th>STATUT</th>
                    <th style={{ textAlign: 'center' }}>REÇU / CAPTURE</th>
                    <th>ACTIONS</th>
                  </tr>
                </thead>
                <tbody>
                  {retraits.length === 0 ? (
                    <tr>
                      <td colSpan="7" style={{ textAlign: 'center', padding: '1.5rem', color: '#64748b' }}>
                        Aucune demande de retrait marchand en attente.
                      </td>
                    </tr>
                  ) : (
                    retraits.map((r) => (
                      <tr key={r.id}>
                        <td>
                          <b>{r.partenaire?.raison_sociale || 'Partenaire'}</b>
                          <small>{r.partenaire?.ville || 'Douala'}</small>
                        </td>
                        <td>
                          {new Date(r.created_at).toLocaleString('fr-FR')}
                          <small style={{ display: 'block', color: '#64748b' }}>Demandé</small>
                          {r.statut !== 'en_attente' && (
                            <small style={{ display: 'block', color: '#059669' }}>
                              Traité le {new Date(r.date_validation || r.updated_at || r.created_at).toLocaleString('fr-FR')}
                            </small>
                          )}
                        </td>
                        <td>
                          <strong>{Number(r.montant).toLocaleString('fr-FR')} FCFA</strong>
                          <small style={{ display: 'block', color: '#64748b' }}>
                            Avant {Number(r.solde_avant || 0).toLocaleString('fr-FR')} · Après {Number(r.solde_apres ?? (Number(r.solde_avant || 0) - Number(r.montant || 0))).toLocaleString('fr-FR')} FCFA
                          </small>
                        </td>
                        <td>{r.motif || 'Demande de retrait'}</td>
                        <td>
                          <span
                            style={{
                              background: r.statut === 'valide' ? '#ecfdf5' : r.statut === 'en_attente' ? '#fffbeb' : '#fef2f2',
                              color: r.statut === 'valide' ? '#059669' : r.statut === 'en_attente' ? '#b45309' : '#dc2626',
                              padding: '4px 8px',
                              borderRadius: '6px',
                              fontWeight: 700,
                              fontSize: '11px',
                            }}
                          >
                            {r.statut === 'valide' ? 'Payé / Validé' : r.statut === 'en_attente' ? 'En attente' : 'Refusé'}
                          </span>
                        </td>
                        <td style={{ textAlign: 'center' }}>
                          {r.justificatif_path ? (
                            <button
                              type="button"
                              onClick={() => setLightboxImage(`${getServerOrigin()}${r.justificatif_path}`)}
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
                              title="Cliquer pour agrandir le reçu de virement"
                            >
                              <img
                                src={`${getServerOrigin()}${r.justificatif_path}`}
                                alt="Reçu"
                                style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                              />
                            </button>
                          ) : (
                            <span style={{ color: '#94a3b8', fontSize: '11px', fontStyle: 'italic' }}>Aucun reçu</span>
                          )}
                        </td>
                        <td>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                            {r.statut === 'en_attente' && (
                              <>
                                <button className="approve-btn" onClick={() => handleValiderRetrait(r.id)}>
                                  Valider & Payer
                                </button>
                                <button
                                  style={{
                                    background: '#fef2f2',
                                    color: '#dc2626',
                                    border: '1px solid #fecdd3',
                                    borderRadius: '6px',
                                    padding: '6px 10px',
                                    fontWeight: 700,
                                    cursor: 'pointer',
                                    fontSize: '11px',
                                  }}
                                  onClick={() => handleRefuserRetrait(r.id)}
                                >
                                  Refuser
                                </button>
                              </>
                            )}
                            <label
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '4px',
                                padding: '5px 9px',
                                borderRadius: '6px',
                                background: '#f8fafc',
                                border: '1px solid #cbd5e1',
                                color: '#334155',
                                fontSize: '11px',
                                fontWeight: 700,
                                cursor: 'pointer',
                              }}
                              title="Joindre ou remplacer le reçu de virement"
                            >
                              <Upload size={12} />
                              <span>{r.justificatif_path ? 'Modifier reçu' : 'Joindre reçu'}</span>
                              <input
                                type="file"
                                accept="image/*"
                                style={{ display: 'none' }}
                                onChange={async (e) => {
                                  const file = e.target.files?.[0];
                                  if (!file) return;
                                  const form = new FormData();
                                  form.append('justificatif', file);
                                  try {
                                    await api.put(`/admin/retraits/${r.id}/justificatif`, form);
                                    await fetchData();
                                  } catch (err) {
                                    alert(err.response?.data?.message || 'Envoi de capture impossible.');
                                  }
                                }}
                              />
                            </label>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="admin-table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>LIVREUR</th>
                    <th>DATE</th>
                    <th>MONTANT</th>
                    <th>COORDONNÉES / MOYEN</th>
                    <th>STATUT</th>
                    <th style={{ textAlign: 'center' }}>REÇU / CAPTURE</th>
                    <th>ACTIONS</th>
                  </tr>
                </thead>
                <tbody>
                  {retraitsLivreurs.length === 0 ? (
                    <tr>
                      <td colSpan="7" style={{ textAlign: 'center', padding: '1.5rem', color: '#64748b' }}>
                        Aucune demande de retrait de commissions livreurs enregistrée.
                      </td>
                    </tr>
                  ) : (
                    retraitsLivreurs.map((r) => (
                      <tr key={r.id}>
                        <td>
                          <b>{r.livreur?.user?.nom || 'Livreur'}</b>
                          <small>{r.livreur?.telephone || r.livreur?.user?.telephone || 'Non renseigné'}</small>
                        </td>
                        <td>
                          {new Date(r.created_at).toLocaleString('fr-FR')}
                          <small style={{ display: 'block', color: '#64748b' }}>Demandé</small>
                          {r.statut !== 'en_attente' && (
                            <small style={{ display: 'block', color: '#059669' }}>
                              Traité le {new Date(r.date_validation || r.updated_at || r.created_at).toLocaleString('fr-FR')}
                            </small>
                          )}
                        </td>
                        <td>
                          <strong>{Number(r.montant).toLocaleString('fr-FR')} FCFA</strong>
                          <small style={{ display: 'block', color: '#64748b' }}>
                            Avant {Number(r.solde_avant || 0).toLocaleString('fr-FR')} · Après {Number(r.solde_apres ?? (Number(r.solde_avant || 0) - Number(r.montant || 0))).toLocaleString('fr-FR')} FCFA
                          </small>
                        </td>
                        <td>{r.motif || 'Mobile Money'}</td>
                        <td>
                          <span
                            style={{
                              background: r.statut === 'valide' ? '#ecfdf5' : r.statut === 'en_attente' ? '#fffbeb' : '#fef2f2',
                              color: r.statut === 'valide' ? '#059669' : r.statut === 'en_attente' ? '#b45309' : '#dc2626',
                              padding: '4px 8px',
                              borderRadius: '6px',
                              fontWeight: 700,
                              fontSize: '11px',
                            }}
                          >
                            {r.statut === 'valide' ? 'Payé / Débité' : r.statut === 'en_attente' ? 'En attente' : 'Refusé'}
                          </span>
                        </td>
                        <td style={{ textAlign: 'center' }}>
                          {r.justificatif_path ? (
                            <button
                              type="button"
                              onClick={() => setLightboxImage(`${getServerOrigin()}${r.justificatif_path}`)}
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
                              title="Cliquer pour agrandir le reçu de virement"
                            >
                              <img
                                src={`${getServerOrigin()}${r.justificatif_path}`}
                                alt="Reçu"
                                style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                              />
                            </button>
                          ) : (
                            <span style={{ color: '#94a3b8', fontSize: '11px', fontStyle: 'italic' }}>Aucun reçu</span>
                          )}
                        </td>
                        <td>
                          {r.statut === 'en_attente' ? (
                            <div style={{ display: 'flex', gap: '6px' }}>
                              <button className="approve-btn" onClick={() => handleValiderRetraitLivreur(r.id)}>
                                Valider & Payer
                              </button>
                              <button
                                style={{
                                  background: '#fef2f2',
                                  color: '#dc2626',
                                  border: '1px solid #fecdd3',
                                  borderRadius: '6px',
                                  padding: '6px 10px',
                                  fontWeight: 700,
                                  cursor: 'pointer',
                                  fontSize: '11px',
                                }}
                                onClick={() => handleRefuserRetraitLivreur(r.id)}
                              >
                                Refuser
                              </button>
                            </div>
                          ) : (
                            '—'
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* SECTION 2B : Versements des caisses livreurs (sans aucun bouton parcourir brut) */}
        <section className="merchant-table-card" style={{ marginTop: '22px', display: activeTab === 'versements' ? undefined : 'none' }}>
          <header><div><h3>Versements des caisses livreurs</h3><p>Les caisses sont débitées uniquement après validation.</p></div></header>
          <div className="admin-table-scroll">
            <table>
              <thead>
                <tr>
                  <th>LIVREUR</th>
                  <th>DEMANDE / VALIDATION</th>
                  <th>RECOUVREMENT</th>
                  <th>FRAIS</th>
                  <th>NET</th>
                  <th style={{ textAlign: 'center' }}>CAPTURE / REÇU</th>
                  <th>STATUT / ACTIONS</th>
                </tr>
              </thead>
              <tbody>
                {versementsLivreurs.length === 0 ? (
                  <tr><td colSpan="7" style={{ textAlign: 'center', padding: 20 }}>Aucun versement de caisse.</td></tr>
                ) : (
                  versementsLivreurs.map((v) => (
                    <tr key={v.id}>
                      <td>{v.livreur?.user?.nom || `Livreur #${v.livreur_id}`}</td>
                      <td>
                        {new Date(v.date_demande).toLocaleString('fr-FR')}
                        <small style={{ display: 'block' }}>
                          {v.date_validation ? `Validé le ${new Date(v.date_validation).toLocaleString('fr-FR')}` : 'En attente de traitement'}
                        </small>
                      </td>
                      <td>{Number(v.montant_recouvrement).toLocaleString('fr-FR')} FCFA</td>
                      <td>{Number(v.montant_frais).toLocaleString('fr-FR')} FCFA</td>
                      <td><b>{Number(v.montant_net).toLocaleString('fr-FR')} FCFA</b></td>
                      <td style={{ textAlign: 'center' }}>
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
                            title="Cliquer pour agrandir le justificatif de versement"
                          >
                            <img
                              src={`${getServerOrigin()}${v.justificatif_path}`}
                              alt="Reçu"
                              style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                            />
                          </button>
                        ) : (
                          <label
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '4px',
                              padding: '5px 8px',
                              borderRadius: '6px',
                              background: '#f8fafc',
                              border: '1px solid #cbd5e1',
                              color: '#475569',
                              fontSize: '11px',
                              fontWeight: 700,
                              cursor: 'pointer',
                            }}
                            title="Ajouter justificatif de versement"
                          >
                            <Upload size={12} />
                            <span>Ajouter reçu</span>
                            <input
                              type="file"
                              accept="image/*"
                              style={{ display: 'none' }}
                              onChange={(e) => envoyerJustificatifVersement(v.id, e.target.files?.[0])}
                            />
                          </label>
                        )}
                      </td>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          <span
                            style={{
                              padding: '4px 8px',
                              borderRadius: '6px',
                              fontWeight: 700,
                              fontSize: '11px',
                              background: v.statut === 'valide' ? '#ecfdf5' : v.statut === 'refuse' ? '#fef2f2' : '#fffbeb',
                              color: v.statut === 'valide' ? '#059669' : v.statut === 'refuse' ? '#dc2626' : '#b45309',
                            }}
                          >
                            {v.statut === 'valide' ? 'Validé' : v.statut === 'refuse' ? 'Refusé' : 'En attente'}
                          </span>
                          {v.statut === 'en_attente' && (
                            <div style={{ display: 'flex', gap: 4 }}>
                              <button className="approve-btn" onClick={() => traiterVersementLivreur(v.id, 'valider')}>Valider</button>
                              <button
                                style={{
                                  background: '#fef2f2',
                                  color: '#dc2626',
                                  border: '1px solid #fecdd3',
                                  borderRadius: '6px',
                                  padding: '5px 8px',
                                  fontWeight: 700,
                                  cursor: 'pointer',
                                  fontSize: '11px',
                                }}
                                onClick={() => traiterVersementLivreur(v.id, 'refuser')}
                              >
                                Refuser
                              </button>
                            </div>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>

        {/* SECTION 2C : Journal d'Audit Intégral des Mouvements Financiers */}
        {activeTab === 'finance' && (
          <JournalFinancierAuditTable endpoint="/admin/journal-mouvements-financiers" title="Audit & Historique des Mouvements Financiers" />
        )}

        {/* SECTION 3 : Dépenses des chauffeurs */}
        <section className="merchant-table-card driver-expenses-review" style={{ marginTop: '22px', display: activeTab === 'finance' ? undefined : 'none' }}>
          <header>
            <div>
              <h3>Dépenses des chauffeurs</h3>
              <p>Contrôle des justificatifs et refus motivé. Les dépenses refusées sortent du total chauffeur.</p>
            </div>
            <b>{driverExpenses.filter((item) => item.statut === 'valide').length} à vérifier</b>
          </header>
          <div className="admin-table-scroll">
            <table>
              <thead>
                <tr>
                  <th>CHAUFFEUR</th>
                  <th>DATE</th>
                  <th>MONTANT</th>
                  <th>MOTIF</th>
                  <th>STATUT / REFUS</th>
                  <th>ACTION</th>
                </tr>
              </thead>
              <tbody>
                {driverExpenses.length === 0 ? (
                  <tr>
                    <td colSpan="6" style={{ textAlign: 'center', padding: '1.5rem', color: '#64748b' }}>
                      Aucune dépense enregistrée.
                    </td>
                  </tr>
                ) : (
                  driverExpenses.map((item) => (
                    <tr key={item.id}>
                      <td>{item.livreur?.user?.nom || 'Chauffeur'}</td>
                      <td>{new Date(item.created_at).toLocaleString('fr-FR')}</td>
                      <td>{Number(item.montant).toLocaleString('fr-FR')} FCFA</td>
                      <td>
                        {item.motif}
                        <small>
                          {item.justificatif_path && (
                            <a
                              href={`${getServerOrigin()}${item.justificatif_path}`}
                              target="_blank"
                              rel="noreferrer"
                              style={{ color: '#ed174d', display: 'block', marginTop: '2px' }}
                            >
                              Voir le justificatif
                            </a>
                          )}
                        </small>
                      </td>
                      <td>
                        {item.statut === 'annule' ? (
                          <span style={{ color: '#dc2626', fontWeight: 700 }}>
                            Refusée : {item.motif_refus}
                          </span>
                        ) : (
                          <span style={{ color: '#059669', fontWeight: 700 }}>Comptée</span>
                        )}
                      </td>
                      <td>
                        {item.statut === 'valide' ? (
                          <button className="approve-btn" onClick={() => handleRejectExpense(item.id)}>
                            Refuser la dépense
                          </button>
                        ) : (
                          '—'
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>

        {/* SECTION 4 : Gestion des chauffeurs, salaires & commissions */}
        <section className="merchant-table-card" style={{ marginTop: '22px', display: activeTab === 'team' ? undefined : 'none' }}>
          <header>
            <div>
              <h3>Gestion des chauffeurs, salaires & commissions</h3>
              <p>Définition des salaires fixes, des commissions par course et enregistrement des versements.</p>
            </div>
            <b>{driversList.length} chauffeurs</b>
          </header>
          <div className="admin-table-scroll">
            <table>
              <thead>
                <tr>
                  <th>CHAUFFEUR</th>
                  <th>MOTO / ZONE</th>
                  <th>SALAIRE FIXE</th>
                  <th>COMMISSION COURSE</th>
                  <th>SOLDE COMMISSIONS</th>
                  <th>TOTAL À PAYER CE MOIS</th>
                  <th>LIVRAISONS</th>
                  <th>ACTIONS ADMIN</th>
                </tr>
              </thead>
              <tbody>
                {driversList.length === 0 ? (
                  <tr>
                    <td colSpan="8" style={{ textAlign: 'center', padding: '1.5rem', color: '#64748b' }}>
                      Aucun chauffeur enregistré.
                    </td>
                  </tr>
                ) : (
                  driversList.map((d) => (
                    <tr key={d.id}>
                      <td>
                        <b>{d.user?.nom || 'Chauffeur'}</b>
                        <small>{d.telephone || 'Non renseigné'}</small>
                      </td>
                      <td>
                        <b>{d.moto_matricule || 'Moto #04'}</b>
                        <small>{d.zone_affectee || 'Zone Douala Nord'}</small>
                      </td>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '2px' }}>
                          <span
                            style={{
                              fontSize: '10px',
                              fontWeight: 800,
                              padding: '2px 6px',
                              borderRadius: '4px',
                              background: d.salaire_actif ? '#dcfce7' : '#f1f5f9',
                              color: d.salaire_actif ? '#15803d' : '#64748b',
                            }}
                          >
                            {d.salaire_actif ? 'Actif' : 'Désactivé'}
                          </span>
                        </div>
                        <strong>{Number(d.salaire_fixe || 75000).toLocaleString('fr-FR')} FCFA / mois</strong>
                      </td>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '2px' }}>
                          <span
                            style={{
                              fontSize: '10px',
                              fontWeight: 800,
                              padding: '2px 6px',
                              borderRadius: '4px',
                              background: d.commission_active ? '#dcfce7' : '#f1f5f9',
                              color: d.commission_active ? '#15803d' : '#64748b',
                            }}
                          >
                            {d.commission_active ? 'Actif' : 'Désactivé'}
                          </span>
                        </div>
                        <strong>{Number(d.commission_fixe || 500).toLocaleString('fr-FR')} FCFA / course</strong>
                      </td>
                      <td>
                        <strong style={{ color: Number(d.solde_commissions || 0) < 0 ? '#dc2626' : '#059669', fontSize: '14px' }}>
                          {Number(d.solde_commissions || 0).toLocaleString('fr-FR')} FCFA
                        </strong>
                      </td>
                      <td>
                        <strong style={{ color: '#c2410c', fontSize: '14px' }}>
                          {Number(d.total_a_payer_mois || 0).toLocaleString('fr-FR')} FCFA
                        </strong>
                      </td>
                      <td>
                        <b>{d.nb_livraisons || 0} effectuées</b>
                      </td>
                      <td>
                        <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                          <button className="approve-btn" onClick={() => handleOpenRemuneration(d)}>
                            Rémunération
                          </button>
                          <button
                            type="button"
                            style={{
                              background: '#eff6ff',
                              color: '#1d4ed8',
                              border: '1px solid #bfdbfe',
                              borderRadius: '6px',
                              padding: '6px 10px',
                              fontWeight: 700,
                              fontSize: '12px',
                              cursor: 'pointer',
                            }}
                            onClick={() => handleCreerVersement(d)}
                          >
                            Payer salaire
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>

        <DashboardMobileTools
          showSupport={false}
          items={[
            {
              icon: LayoutDashboard,
              label: 'Accueil',
              active: activeTab === 'overview',
              onClick: () => {
                setActiveTab('overview');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              },
            },
            {
              icon: Users,
              label: 'Inscriptions',
              active: activeTab === 'roles',
              onClick: () => {
                setActiveTab('roles');
                window.setTimeout(() => {
                  const section = document.getElementById('pending-registrations');
                  if (section) section.scrollIntoView({ behavior: 'smooth', block: 'start' });
                  else window.scrollTo({ top: 0, behavior: 'smooth' });
                }, 80);
              },
            },
            { icon: Settings, label: 'Paramètres', active: activeTab === 'settings', onClick: () => { setActiveTab('settings'); window.scrollTo({ top: 0, behavior: 'smooth' }); } },
            { icon: Menu, label: 'Menu', active: drawer, onClick: () => setDrawer((open) => !open) },
          ]}
        />

        {editingUser && (
          <div style={{ position: 'fixed', inset: 0, background: 'rgba(15, 23, 42, 0.65)', backdropFilter: 'blur(4px)', display: 'grid', placeItems: 'center', zIndex: 9999, padding: '20px' }}>
            <div style={{ background: '#ffffff', borderRadius: '16px', maxWidth: '480px', width: '100%', padding: '24px', boxShadow: '0 20px 40px rgba(0,0,0,0.2)', border: '1px solid #e2e8f0' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '18px', borderBottom: '1px solid #f1f5f9', paddingBottom: '12px' }}>
                <div>
                  <h3 style={{ margin: 0, fontSize: '17px', color: '#0f172a' }}>Modifier le compte personnel</h3>
                  <small style={{ color: '#64748b' }}>Identifiant #{editingUser.id}</small>
                </div>
                <button onClick={() => setEditingUser(null)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#64748b' }}><X size={20} /></button>
              </div>

              <form onSubmit={handleSaveUser} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, marginBottom: '4px', color: '#334155' }}>Nom complet</label>
                  <input
                    type="text"
                    required
                    value={userEditForm.nom}
                    onChange={(e) => setUserEditForm({ ...userEditForm, nom: e.target.value })}
                    style={{ width: '100%', padding: '9px 12px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '13px' }}
                  />
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, marginBottom: '4px', color: '#334155' }}>Email</label>
                  <input
                    type="email"
                    required
                    value={userEditForm.email}
                    onChange={(e) => setUserEditForm({ ...userEditForm, email: e.target.value })}
                    style={{ width: '100%', padding: '9px 12px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '13px' }}
                  />
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                  <div>
                    <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, marginBottom: '4px', color: '#334155' }}>Rôle d'accès</label>
                    <select
                      value={userEditForm.role}
                      onChange={(e) => setUserEditForm({ ...userEditForm, role: e.target.value })}
                      style={{ width: '100%', padding: '9px 12px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '13px' }}
                    >
                      <option value="admin">Admin</option>
                      <option value="dispatch">Dispatch</option>
                      <option value="magasinier">Magasinier</option>
                      <option value="livreur">Livreur</option>
                      <option value="partenaire">Partenaire</option>
                    </select>
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, marginBottom: '4px', color: '#334155' }}>Statut</label>
                    <select
                      value={userEditForm.statut}
                      onChange={(e) => setUserEditForm({ ...userEditForm, statut: e.target.value })}
                      style={{ width: '100%', padding: '9px 12px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '13px' }}
                    >
                      <option value="actif">Actif</option>
                      <option value="suspendu">Suspendu</option>
                      <option value="en_attente">En attente</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, marginBottom: '4px', color: '#334155' }}>Téléphone</label>
                  <input
                    type="text"
                    value={userEditForm.telephone}
                    onChange={(e) => setUserEditForm({ ...userEditForm, telephone: e.target.value })}
                    placeholder="+237 6..."
                    style={{ width: '100%', padding: '9px 12px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '13px' }}
                  />
                </div>

                <div style={{ background: '#f8fafc', padding: '12px', borderRadius: '8px', border: '1px dashed #cbd5e1' }}>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, marginBottom: '4px', color: '#0f172a' }}>
                    Nouveau mot de passe <span style={{ fontWeight: 400, color: '#64748b' }}>(Optionnel)</span>
                  </label>
                  <input
                    type="password"
                    value={userEditForm.mot_de_passe}
                    onChange={(e) => setUserEditForm({ ...userEditForm, mot_de_passe: e.target.value })}
                    placeholder="Laisser vide si inchangé"
                    style={{ width: '100%', padding: '9px 12px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '13px' }}
                  />
                  <small style={{ display: 'block', color: '#64748b', marginTop: '4px', fontSize: '11px' }}>
                    Si renseigné, le mot de passe sera immédiatement réinitialisé et hashé.
                  </small>
                </div>

                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '8px' }}>
                  <button type="button" onClick={() => setEditingUser(null)} style={{ padding: '9px 16px', borderRadius: '8px', border: '1px solid #cbd5e1', background: '#fff', cursor: 'pointer', fontWeight: 600, fontSize: '13px' }}>
                    Annuler
                  </button>
                  <button type="submit" disabled={savingUser} className="approve-btn" style={{ padding: '9px 18px', fontWeight: 700, fontSize: '13px' }}>
                    {savingUser ? 'Enregistrement...' : 'Enregistrer les modifications'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* Modal Rémunération Chauffeur */}
        {modalRemunerationDriver && (
          <div style={{ position: 'fixed', inset: 0, background: 'rgba(15, 23, 42, 0.65)', backdropFilter: 'blur(4px)', display: 'grid', placeItems: 'center', zIndex: 9999, padding: '20px' }}>
            <div style={{ background: '#ffffff', borderRadius: '16px', maxWidth: '480px', width: '100%', padding: '24px', boxShadow: '0 20px 40px rgba(0,0,0,0.2)', border: '1px solid #e2e8f0' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '18px', borderBottom: '1px solid #f1f5f9', paddingBottom: '12px' }}>
                <div>
                  <h3 style={{ margin: 0, fontSize: '17px', color: '#0f172a' }}>Paramètres de Rémunération</h3>
                  <small style={{ color: '#64748b' }}>Chauffeur : <b>{modalRemunerationDriver.user?.nom || 'Livreur'}</b></small>
                </div>
                <button onClick={() => setModalRemunerationDriver(null)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#64748b' }}><X size={20} /></button>
              </div>

              <form onSubmit={handleSaveRemuneration} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                {/* Bloc Salaire Fixe */}
                <div style={{ background: '#f8fafc', padding: '14px', borderRadius: '10px', border: '1px solid #e2e8f0' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                    <div>
                      <b style={{ fontSize: '13px', color: '#0f172a', display: 'block' }}>Option Salaire Fixe</b>
                      <small style={{ color: '#64748b', fontSize: '11px' }}>Rémunération mensuelle garantie</small>
                    </div>
                    <label style={{ display: 'flex', alignItems: 'center', cursor: 'pointer', gap: '6px' }}>
                      <input
                        type="checkbox"
                        checked={remunSalaireActif}
                        onChange={(e) => setRemunSalaireActif(e.target.checked)}
                        style={{ width: '18px', height: '18px', accentColor: '#10b981', cursor: 'pointer' }}
                      />
                      <span style={{ fontSize: '12px', fontWeight: 800, color: remunSalaireActif ? '#059669' : '#94a3b8' }}>
                        {remunSalaireActif ? 'ACTIF' : 'INACTIF'}
                      </span>
                    </label>
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, marginBottom: '4px', color: '#334155' }}>
                      Montant du salaire mensuel fixe (FCFA) :
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="500"
                      value={remunSalaireFixe}
                      onChange={(e) => setRemunSalaireFixe(e.target.value)}
                      placeholder="Ex: 75000"
                      disabled={!remunSalaireActif}
                      style={{ width: '100%', padding: '9px 12px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '13px', opacity: remunSalaireActif ? 1 : 0.6 }}
                    />
                  </div>
                </div>

                {/* Bloc Commission Course */}
                <div style={{ background: '#f8fafc', padding: '14px', borderRadius: '10px', border: '1px solid #e2e8f0' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                    <div>
                      <b style={{ fontSize: '13px', color: '#0f172a', display: 'block' }}>Option Commission par Course</b>
                      <small style={{ color: '#64748b', fontSize: '11px' }}>Crédité automatiquement à chaque course livrée</small>
                    </div>
                    <label style={{ display: 'flex', alignItems: 'center', cursor: 'pointer', gap: '6px' }}>
                      <input
                        type="checkbox"
                        checked={remunCommissionActive}
                        onChange={(e) => setRemunCommissionActive(e.target.checked)}
                        style={{ width: '18px', height: '18px', accentColor: '#10b981', cursor: 'pointer' }}
                      />
                      <span style={{ fontSize: '12px', fontWeight: 800, color: remunCommissionActive ? '#059669' : '#94a3b8' }}>
                        {remunCommissionActive ? 'ACTIF' : 'INACTIF'}
                      </span>
                    </label>
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, marginBottom: '4px', color: '#334155' }}>
                      Montant de la commission par course (FCFA) :
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="50"
                      value={remunCommissionFixe}
                      onChange={(e) => setRemunCommissionFixe(e.target.value)}
                      placeholder="Ex: 500"
                      disabled={!remunCommissionActive}
                      style={{ width: '100%', padding: '9px 12px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '13px', opacity: remunCommissionActive ? 1 : 0.6 }}
                    />
                  </div>
                </div>

                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '8px' }}>
                  <button type="button" onClick={() => setModalRemunerationDriver(null)} style={{ padding: '9px 16px', borderRadius: '8px', border: '1px solid #cbd5e1', background: '#fff', cursor: 'pointer', fontWeight: 600, fontSize: '13px' }}>
                    Annuler
                  </button>
                  <button type="submit" disabled={submittingRemun} className="approve-btn" style={{ padding: '9px 18px', fontWeight: 700, fontSize: '13px' }}>
                    {submittingRemun ? 'Enregistrement...' : 'Enregistrer la rémunération'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* Modal Attribution Manuelle de Commission */}
        {modalCommissionManuelle && (
          <div style={{ position: 'fixed', inset: 0, background: 'rgba(15, 23, 42, 0.65)', backdropFilter: 'blur(4px)', display: 'grid', placeItems: 'center', zIndex: 9999, padding: '20px' }}>
            <div style={{ background: '#ffffff', borderRadius: '16px', maxWidth: '440px', width: '100%', padding: '24px', boxShadow: '0 20px 40px rgba(0,0,0,0.2)', border: '1px solid #e2e8f0' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '18px', borderBottom: '1px solid #f1f5f9', paddingBottom: '12px' }}>
                <div>
                  <h3 style={{ margin: 0, fontSize: '17px', color: '#0f172a' }}>Ajuster les commissions manuellement</h3>
                  <small style={{ color: '#64748b' }}>Chauffeur : <b>{modalCommissionManuelle.user?.nom || 'Livreur'}</b></small>
                </div>
                <button onClick={() => setModalCommissionManuelle(null)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#64748b' }}><X size={20} /></button>
              </div>

              <form onSubmit={handleSaveCommissionManuelle} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                <div style={{ background: sensCommManuelle === 'credit' ? '#f0fdf4' : '#fff7ed', border: '1px solid #bbf7d0', padding: '10px 12px', borderRadius: '8px', fontSize: '12px', color: '#166534' }}>
                  {sensCommManuelle === 'credit' ? 'La prime sera ajoutée aux commissions du livreur.' : 'La déduction sera retranchée des commissions; le motif sera notifié au livreur.'}
                </div>

                <label style={{ fontSize: 12, fontWeight: 700 }}>Opération
                  <select value={sensCommManuelle} onChange={(e) => setSensCommManuelle(e.target.value)} style={{ display: 'block', width: '100%', marginTop: 5, padding: 9, borderRadius: 8, border: '1px solid #cbd5e1' }}><option value="credit">Prime / crédit</option><option value="debit">Amende / déduction</option></select>
                </label>

                <div>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, marginBottom: '4px', color: '#334155' }}>
                    Montant (FCFA) *
                  </label>
                  <input
                    type="number"
                    required
                    min="100"
                    step="50"
                    value={montantCommManuelle}
                    onChange={(e) => setMontantCommManuelle(e.target.value)}
                    placeholder="Ex: 1000"
                    style={{ width: '100%', padding: '9px 12px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '13px' }}
                  />
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, marginBottom: '4px', color: '#334155' }}>
                    Motif / Justification *
                  </label>
                  <input
                    type="text"
                    required
                    value={motifCommManuelle}
                    onChange={(e) => setMotifCommManuelle(e.target.value)}
                    placeholder="Ex: Course effectuée - problème client sur les lieux"
                    style={{ width: '100%', padding: '9px 12px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '13px' }}
                  />
                </div>

                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '8px' }}>
                  <button type="button" onClick={() => setModalCommissionManuelle(null)} style={{ padding: '9px 16px', borderRadius: '8px', border: '1px solid #cbd5e1', background: '#fff', cursor: 'pointer', fontWeight: 600, fontSize: '13px' }}>
                    Annuler
                  </button>
                  <button type="submit" disabled={submittingRemun} className="approve-btn" style={{ padding: '9px 18px', fontWeight: 700, fontSize: '13px', background: '#16a34a' }}>
                    {submittingRemun ? 'Enregistrement...' : (sensCommManuelle === 'credit' ? 'Attribuer la prime' : 'Appliquer la déduction')}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      {(parametreSuccess || parametreError) && (
        <div
          role={parametreError ? 'alert' : 'status'}
          aria-live={parametreError ? 'assertive' : 'polite'}
          style={{
            position: 'fixed', right: 24, bottom: 24, zIndex: 120,
            maxWidth: 'min(480px, calc(100vw - 32px))', padding: '15px 20px',
            borderRadius: 12, border: parametreError ? '1px solid #fca5a5' : '1px solid #86efac',
            background: parametreError ? '#fef2f2' : '#ecfdf5',
            color: parametreError ? '#991b1b' : '#065f46',
            boxShadow: '0 12px 32px #0f172a26', fontWeight: 800,
          }}
        >
          {parametreError ? '✕ ' : '✓ '}{parametreError || parametreSuccess}
        </div>
      )}
        <ImageLightboxModal isOpen={Boolean(lightboxImage)} src={lightboxImage} onClose={() => setLightboxImage(null)} />
      </main>
    </div>
  );
}

const ADMIN_API_ORIGIN = getServerOrigin();
const amountLabel = (amount) => `${Number(amount || 0).toLocaleString('fr-FR')} FCFA`;

function MonthlyDeliveryChart({ rows }) {
  const width = 760;
  const height = 230;
  const padding = { top: 18, right: 24, bottom: 42, left: 46 };
  const max = Math.max(1, ...rows.map((row) => Number(row.total || 0)));
  const points = rows.map((row, index) => {
    const x = padding.left + (index * (width - padding.left - padding.right)) / Math.max(1, rows.length - 1);
    const y = height - padding.bottom - (Number(row.total || 0) / max) * (height - padding.top - padding.bottom);
    return `${x},${y}`;
  }).join(' ');
  return (
    <div style={{ overflowX: 'auto', marginTop: 12 }}>
      <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Courbe mensuelle des livraisons effectuées" style={{ width: '100%', minWidth: 600, height: 230 }}>
        {[0, 0.5, 1].map((ratio) => {
          const y = height - padding.bottom - ratio * (height - padding.top - padding.bottom);
          return <g key={ratio}><line x1={padding.left} x2={width - padding.right} y1={y} y2={y} stroke="#e2e8f0" /><text x={padding.left - 10} y={y + 4} textAnchor="end" fill="#94a3b8" fontSize="10">{Math.round(max * ratio)}</text></g>;
        })}
        {rows.length > 1 && <polyline points={points} fill="none" stroke="#e52b50" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" />}
        {rows.map((row, index) => {
          const x = padding.left + (index * (width - padding.left - padding.right)) / Math.max(1, rows.length - 1);
          const y = height - padding.bottom - (Number(row.total || 0) / max) * (height - padding.top - padding.bottom);
          const month = Number(row.mois?.slice(-2)) - 1;
          const label = new Intl.DateTimeFormat('fr-FR', { month: 'short' }).format(new Date(2026, Math.max(0, month), 1));
          return <g key={row.mois}><circle cx={x} cy={y} r="4" fill="#e52b50" stroke="#fff" strokeWidth="2"><title>{`${label}: ${row.total} livraisons`}</title></circle><text x={x} y={height - 14} textAnchor="middle" fill="#64748b" fontSize="10">{label}</text></g>;
        })}
      </svg>
    </div>
  );
}

function DailyOperationsTable({ title, rows }) {
  const elapsed = (start, end) => {
    if (!start) return '—';
    const minutes = Math.max(0, Math.round(((end ? new Date(end).getTime() : Date.now()) - new Date(start).getTime()) / 60000));
    return `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, '0')} min${end ? '' : ' · en cours'}`;
  };
  return (
    <section className="merchant-table-card">
      <header><div><h3>{title}</h3><p>{rows.length} opération(s) enregistrée(s)</p></div></header>
      <div className="admin-table-scroll"><table><thead><tr><th>RÉFÉRENCE / ENVOI</th><th>DESTINATAIRE</th><th>COLIS</th><th>PARTENAIRE</th><th>LIVREUR</th><th>AVANT CONFIRMATION</th><th>TEMPS DE LIVRAISON</th><th>STATUT</th><th>MONTANT</th><th>PHOTO</th></tr></thead><tbody>
        {!rows.length ? <tr><td colSpan="10" style={{ textAlign: 'center', padding: 28 }}>Aucune opération pour cette date.</td></tr> : rows.map((row) => <tr key={row.id}>
          <td><b>{row.numero_suivi || row.reference}</b><small>{row.created_at ? `Envoyée à ${new Date(row.created_at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}` : ''}</small></td>
          <td>{row.nom_destinataire || '—'}<small>{row.telephone_destinataire || ''}</small></td>
          <td>{row.produit_nom || row.type_colis || 'Colis'}<small>{row.quantite || 1} unité(s) · {row.ville_destination || ''}</small></td>
          <td>{row.partenaire?.raison_sociale || 'Client direct'}</td>
          <td>{row.livreur?.user?.nom || 'Non attribué'}</td>
          <td>{row.reception_date_livreur ? elapsed(row.created_at, row.reception_date_livreur) : !['livre', 'annulee', 'echec', 'retourne'].includes(row.statut) ? elapsed(row.created_at, null) : '—'}</td>
          <td>{row.reception_date_livreur ? elapsed(row.reception_date_livreur, row.heure_fin || null) : 'En attente de confirmation'}</td>
          <td><span className="status-tag">{row.statut}</span></td>
          <td>{amountLabel(row.montant)}</td>
          <td>{(row.stock?.photo_path || row.photo_colis) ? <ProductImage src={row.stock?.photo_path || row.photo_colis} alt="Colis" style={{ width: 42, height: 42, objectFit: 'cover', borderRadius: 6 }} /> : '—'}</td>
        </tr>)}</tbody></table></div>
    </section>
  );
}

function DailyPickupsTable({ rows }) {
  const elapsed = (start, end) => { if (!start) return '—'; const minutes = Math.max(0, Math.round(((end ? new Date(end).getTime() : Date.now()) - new Date(start).getTime()) / 60000)); return `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, '0')} min${end ? '' : ' · en cours'}`; };
  return <section className="merchant-table-card"><header><div><h3>Ramassages demandés ce jour</h3><p>{rows.length} demande(s)</p></div></header><div className="admin-table-scroll"><table><thead><tr><th>PARTENAIRE</th><th>ARTICLE</th><th>QUANTITÉ</th><th>CONTACT / VILLE</th><th>DATE PRÉVUE</th><th>DEMANDE ENVOYÉE</th><th>AVANT CONFIRMATION</th><th>TEMPS DE RAMASSAGE</th><th>STATUT</th><th>PHOTO</th></tr></thead><tbody>
    {!rows.length ? <tr><td colSpan="10" style={{ textAlign: 'center', padding: 28 }}>Aucun ramassage pour cette date.</td></tr> : rows.map((row) => <tr key={row.id}><td>{row.partenaire?.raison_sociale || 'Partenaire'}</td><td>{row.nom_produit}<small>{row.nature_stock || ''}</small></td><td>{row.quantite}</td><td>{row.telephone}<small>{row.ville}</small></td><td>{row.date_ramassage || 'À confirmer'} {row.heure_ramassage || ''}</td><td>{row.created_at ? new Date(row.created_at).toLocaleString('fr-FR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—'}</td><td>{row.reception_date_livreur ? elapsed(row.created_at, row.reception_date_livreur) : ['en_attente'].includes(row.statut) && row.livreur_id ? elapsed(row.created_at, null) : '—'}</td><td>{row.ramassage_confirme_le ? elapsed(row.reception_date_livreur || row.created_at, row.ramassage_confirme_le) : row.reception_confirmee_livreur ? elapsed(row.reception_date_livreur || row.created_at, null) : 'En attente de confirmation'}</td><td>{row.statut}</td><td>{row.photo_path ? <a href={productImageUrl(row.photo_path)} target="_blank" rel="noreferrer"><ProductImage src={row.photo_path} alt="Article" style={{ width: 42, height: 42, objectFit: 'cover', borderRadius: 6 }} /></a> : '—'}</td></tr>)}</tbody></table></div></section>;
}

function AuditTable({ rows }) {
  return <section className="merchant-table-card" style={{ marginTop: 20 }}><header><div><h3>Journal d'audit de la journée</h3><p>Changements de statut, auteur et commentaire opérationnel.</p></div><b>{rows.length} événement(s)</b></header><div className="admin-table-scroll"><table><thead><tr><th>HEURE</th><th>COMMANDE</th><th>TRANSITION</th><th>AUTEUR</th><th>RÔLE</th><th>DÉTAIL</th></tr></thead><tbody>
    {!rows.length ? <tr><td colSpan="6" style={{ textAlign: 'center', padding: 28 }}>Aucun événement d'audit pour cette date.</td></tr> : rows.map((row) => <tr key={row.id}><td>{new Date(row.created_at).toLocaleTimeString('fr-FR')}</td><td>{row.livraison?.reference || `#${row.livraison_id}`}</td><td>{row.statut_avant || '—'} → <b>{row.statut_apres}</b></td><td>{row.auteur?.nom || 'Système'}</td><td>{row.auteur?.role || 'automatique'}</td><td>{row.commentaire || 'Mise à jour du statut'}</td></tr>)}</tbody></table></div></section>;
}

function PartnerStockTable({ rows, onAdjust }) {
  return (
    <section className="merchant-table-card" style={{ marginTop: 20 }}>
      <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
        <div>
          <h3 style={{ margin: 0, fontSize: 17, fontWeight: 800, color: '#0f172a' }}>Partenaires, inventaires & caisses gains</h3>
          <p style={{ margin: '4px 0 0', fontSize: 13, color: '#64748b' }}>
            {rows.length} partenaires suivis • gestion manuelle des soldes gains (crédit / débit) et stocks disponibles.
          </p>
        </div>
        <span style={{ fontSize: 12, fontWeight: 700, padding: '4px 12px', borderRadius: 20, background: '#f1f5f9', color: '#475569' }}>
          {rows.length} partenaire(s)
        </span>
      </header>
      <div className="admin-table-scroll">
        <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: 13 }}>
          <thead>
            <tr style={{ background: '#f8fafc', borderBottom: '2px solid #e2e8f0', color: '#64748b', fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              <th style={{ padding: '12px 14px' }}>PARTENAIRE</th>
              <th style={{ padding: '12px 14px' }}>CONTACT</th>
              <th style={{ padding: '12px 14px' }}>VILLE</th>
              <th style={{ padding: '12px 14px' }}>ARTICLES EN STOCK</th>
              <th style={{ padding: '12px 14px' }}>TOTAL DISPONIBLE</th>
              <th style={{ padding: '12px 14px', textAlign: 'right' }}>ACTIONS CAISSE GAINS</th>
            </tr>
          </thead>
          <tbody>
            {!rows.length ? (
              <tr>
                <td colSpan="6" style={{ textAlign: 'center', padding: '2rem', color: '#94a3b8' }}>
                  Aucun partenaire ou stock enregistré.
                </td>
              </tr>
            ) : (
              rows.map((partner) => {
                const stocks = partner.stocks || [];
                const quantity = stocks.reduce((sum, item) => sum + Number(item.quantite_disponible || 0), 0);
                return (
                  <tr key={partner.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                    <td style={{ padding: '12px 14px' }}>
                      <b style={{ color: '#0f172a', display: 'block', fontSize: 13 }}>{partner.raison_sociale}</b>
                      <small style={{ color: '#64748b' }}>{partner.user?.nom || ''}</small>
                    </td>
                    <td style={{ padding: '12px 14px', color: '#334155' }}>
                      {partner.telephone || partner.user?.email || '—'}
                    </td>
                    <td style={{ padding: '12px 14px', color: '#64748b' }}>
                      {partner.ville || '—'}
                    </td>
                    <td style={{ padding: '12px 14px' }}>
                      {stocks.length ? (
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                          {stocks.map((item, idx) => (
                            <span key={idx} style={{ background: '#f1f5f9', color: '#334155', padding: '2px 6px', borderRadius: 4, fontSize: 11 }}>
                              {item.nom_produit}: <b>{item.quantite_disponible}</b>
                            </span>
                          ))}
                        </div>
                      ) : (
                        <span style={{ color: '#94a3b8', fontStyle: 'italic', fontSize: 12 }}>Stock vide</span>
                      )}
                    </td>
                    <td style={{ padding: '12px 14px' }}>
                      <span style={{ fontWeight: 800, color: quantity > 0 ? '#059669' : '#94a3b8' }}>
                        {quantity} unité(s)
                      </span>
                    </td>
                    <td style={{ padding: '12px 14px', textAlign: 'right' }}>
                      <div style={{ display: 'inline-flex', gap: 8 }}>
                        <button
                          type="button"
                          onClick={() => onAdjust(partner, 'credit')}
                          style={{
                            padding: '6px 12px',
                            borderRadius: 8,
                            border: '1px solid #10b981',
                            background: '#ecfdf5',
                            color: '#047857',
                            fontWeight: 700,
                            fontSize: 12,
                            cursor: 'pointer',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 4
                          }}
                          title="Enregistrer un versement dans la caisse de recouvrement du partenaire"
                        >
                          + Verser recouvrement
                        </button>
                        <button
                          type="button"
                          onClick={() => onAdjust(partner, 'debit')}
                          style={{
                            padding: '6px 12px',
                            borderRadius: 8,
                            border: '1px solid #f87171',
                            background: '#fef2f2',
                            color: '#b91c1c',
                            fontWeight: 700,
                            fontSize: 12,
                            cursor: 'pointer',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 4
                          }}
                          title="Débiter la caisse gains du partenaire"
                        >
                          - Débiter
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function DriverAdjustmentsTable({ drivers = [], onAdjust }) {
  const activeDrivers = drivers.filter((d) => !d.user || d.user.statut === 'actif');
  return (
    <section className="merchant-table-card" style={{ marginTop: 24 }}>
      <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
        <div>
          <h3 style={{ margin: 0, fontSize: 17, fontWeight: 800, color: '#0f172a' }}>Ajustements des caisses et commissions des livreurs</h3>
          <p style={{ margin: '4px 0 0', fontSize: 13, color: '#64748b' }}>
            Attribuer une prime exceptionnelle (+ crédit) ou appliquer une retenue sur solde (- débit) pour chaque livreur.
          </p>
        </div>
        <span style={{ fontSize: 12, fontWeight: 700, padding: '4px 12px', borderRadius: 20, background: '#f1f5f9', color: '#475569' }}>
          {activeDrivers.length} livreur(s)
        </span>
      </header>
      <div className="admin-table-scroll">
        <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: 13 }}>
          <thead>
            <tr style={{ background: '#f8fafc', borderBottom: '2px solid #e2e8f0', color: '#64748b', fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              <th style={{ padding: '12px 14px' }}>LIVREUR</th>
              <th style={{ padding: '12px 14px' }}>CONTACT / TÉLÉPHONE</th>
              <th style={{ padding: '12px 14px' }}>VILLE</th>
              <th style={{ padding: '12px 14px' }}>STATUT</th>
              <th style={{ padding: '12px 14px', textAlign: 'right' }}>ACTIONS DE SOLDE & COMMISSIONS</th>
            </tr>
          </thead>
          <tbody>
            {!activeDrivers.length ? (
              <tr>
                <td colSpan="5" style={{ textAlign: 'center', padding: '2rem', color: '#94a3b8' }}>
                  Aucun livreur disponible.
                </td>
              </tr>
            ) : (
              activeDrivers.map((d) => (
                <tr key={d.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                  <td style={{ padding: '12px 14px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <div style={{ width: 34, height: 34, borderRadius: '50%', background: '#e0f2fe', color: '#0284c7', display: 'grid', placeItems: 'center', fontWeight: 800 }}>
                        <Bike size={18} />
                      </div>
                      <div>
                        <b style={{ color: '#0f172a', display: 'block', fontSize: 13 }}>{d.user?.nom || d.nom || `Livreur #${d.id}`}</b>
                        <small style={{ color: '#64748b' }}>{d.zone || d.type_vehicule || 'Moto'}</small>
                      </div>
                    </div>
                  </td>
                  <td style={{ padding: '12px 14px', color: '#334155' }}>
                    {d.telephone || d.user?.telephone || '—'}
                  </td>
                  <td style={{ padding: '12px 14px', color: '#64748b' }}>
                    {d.ville || d.user?.ville || '—'}
                  </td>
                  <td style={{ padding: '12px 14px' }}>
                    <span style={{
                      padding: '3px 8px',
                      borderRadius: 12,
                      fontSize: 11,
                      fontWeight: 700,
                      background: d.statut === 'actif' ? '#dcfce7' : '#fee2e2',
                      color: d.statut === 'actif' ? '#15803d' : '#b91c1c'
                    }}>
                      {d.statut || 'actif'}
                    </span>
                  </td>
                  <td style={{ padding: '12px 14px', textAlign: 'right' }}>
                    <div style={{ display: 'inline-flex', gap: 8 }}>
                      <button
                        type="button"
                        onClick={() => onAdjust(d, 'credit')}
                        style={{
                          padding: '6px 12px',
                          borderRadius: 8,
                          border: '1px solid #10b981',
                          background: '#ecfdf5',
                          color: '#047857',
                          fontWeight: 700,
                          fontSize: 12,
                          cursor: 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 4
                        }}
                        title="Attribuer une prime ou régularisation"
                      >
                        + Prime (Créditer)
                      </button>
                      <button
                        type="button"
                        onClick={() => onAdjust(d, 'debit')}
                        style={{
                          padding: '6px 12px',
                          borderRadius: 8,
                          border: '1px solid #f87171',
                          background: '#fef2f2',
                          color: '#b91c1c',
                          fontWeight: 700,
                          fontSize: 12,
                          cursor: 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 4
                        }}
                        title="Appliquer une retenue ou pénalité"
                      >
                        - Retenue (Débiter)
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function ActiveUsersTable({ rows, onSuspend, onEdit }) {
  return (
    <section className="merchant-table-card" style={{ marginTop: 20 }}>
      <header>
        <div>
          <h3>Personnel et accès actifs</h3>
        </div>
        <b>{rows.length} compte(s)</b>
      </header>
      <div className="admin-table-scroll">
        <table>
          <thead>
            <tr>
              <th>NOM</th>
              <th>RÔLE</th>
              <th>CONTACT</th>
              <th>STRUCTURE / ZONE</th>
              <th>STATUT</th>
              <th>ACTIONS ADMIN</th>
            </tr>
          </thead>
          <tbody>
            {!rows.length ? (
              <tr>
                <td colSpan="6" style={{ textAlign: 'center', padding: 28 }}>
                  Aucun compte actif trouvé.
                </td>
              </tr>
            ) : (
              rows.map((row) => (
                <tr key={row.id}>
                  <td><b>{row.nom}</b></td>
                  <td style={{ textTransform: 'capitalize' }}>
                    <span style={{
                      display: 'inline-block',
                      padding: '2px 8px',
                      borderRadius: '12px',
                      fontSize: '11px',
                      fontWeight: 700,
                      background: row.role === 'admin' ? '#fee2e2' : row.role === 'magasinier' ? '#fef3c7' : row.role === 'dispatch' ? '#e0e7ff' : '#ecfdf5',
                      color: row.role === 'admin' ? '#dc2626' : row.role === 'magasinier' ? '#b45309' : row.role === 'dispatch' ? '#4338ca' : '#059669',
                    }}>
                      {row.role}
                    </span>
                  </td>
                  <td>
                    {row.email}
                    <small>{row.telephone || row.partenaire?.telephone || row.livreur?.telephone || ''}</small>
                  </td>
                  <td>{row.partenaire?.raison_sociale || row.livreur?.zone_affectee || 'Réseau national'}</td>
                  <td>
                    <span style={{ color: '#059669', fontWeight: 700, fontSize: '11px' }}>â— {row.statut || 'actif'}</span>
                  </td>
                  <td>
                    <div style={{ display: 'flex', gap: '8px' }}>
                      <button
                        type="button"
                        className="approve-btn"
                        onClick={() => onEdit(row)}
                        style={{ padding: '6px 12px', fontSize: '12px' }}
                      >
                        Modifier
                      </button>
                      <button
                        type="button"
                        className="soft-danger"
                        onClick={() => onSuspend(row.id)}
                        style={{ padding: '6px 12px', fontSize: '12px' }}
                      >
                        Suspendre
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function Metric({ label, value, note, icon, dark = false, suffix = '' }) {
  return (
    <article className={`admin-metric ${dark ? 'dark' : ''}`}>
      <div className="metric-header">
        <span>{label}</span>
        <i className="metric-icon">{icon}</i>
      </div>
      <div className="metric-body">
        <b>
          {value} {suffix && <small>{suffix}</small>}
        </b>
        <span>{note}</span>
      </div>
    </article>
  );
}
