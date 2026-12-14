import React, { useEffect, useMemo, useState } from "react";
import { useOutsideClick } from "../hooks/useOutsideClick";
import { appConfirm, appPrompt } from '../services/appDialog';
import {
  Bell,
  Bike,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock3,
  AlertTriangle,
  CirclePlus,
  Download,
  FileDown,
  FileText,
  Filter,
  Image,
  LayoutDashboard,
  Menu,
  Package,
  PackageCheck,
  Phone,
  Plus,
  ReceiptText,
  RefreshCw,
  Search,
  Settings,
  SlidersHorizontal,
  Trash2,
  Truck,
  Upload,
  WalletCards,
  X,
  XCircle,
  Edit2,
} from "lucide-react";
import { PartnerSidebar } from "../components/PartnerSidebar";
import { useAuth } from "../context/AuthContext";
import api from "../services/api";
import { DashboardMobileTools } from "../components/DashboardMobileTools";
import { useSocket } from "../context/SocketContext";
import { useNotificationSound } from "../hooks/useNotificationSound";
import { NotificationSoundButton } from "../components/NotificationSoundButton";
import { ImageUploadField } from "../components/ImageUploadField";
import { ProductImage } from "../components/ProductImage";
import { formatOrderRef, safeDate } from "../utils/formatters";
import { getEditableOrderArticles, getEditedOrderQuantity } from "../utils/orderEdit";
import "../styles/orders-layout.css";
import "../styles/partner-orders.css";

const NOTIFICATION_EVENTS = ['statut_livraison_change', 'livraison_attribuee', 'livraison_creee', 'livraison_mise_a_jour', 'nouveau_message', 'nouvelle_notification'];

export function PartnerOrders({ onBack, onNavigate, theme, onToggleTheme, onLogout, embedded = false }) {
  const { user } = useAuth();
  const { socket } = useSocket();
  const { enabled: soundEnabled, toggle: toggleSound } = useNotificationSound(socket, NOTIFICATION_EVENTS);

  const [orders, setOrders] = useState([]);
  const [partnerStocks, setPartnerStocks] = useState([]);
  const [deliveryPlaces, setDeliveryPlaces] = useState([]);
  const [partnerStocksLoading, setPartnerStocksLoading] = useState(true);
  const [partnerStocksError, setPartnerStocksError] = useState('');
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [dateFilter, setDateFilter] = useState("all");
  const [selectedDate, setSelectedDate] = useState("");
  const [ordersPage, setOrdersPage] = useState(1);
  const [profileOpen, setProfileOpen] = useState(false);
  const profileMenuRef = useOutsideClick(profileOpen, () => setProfileOpen(false));
  const [modalType, setModalType] = useState(null); // 'order' | 'expedition'
  const [editingOrder, setEditingOrder] = useState(null);
  const [selectedDriverModal, setSelectedDriverModal] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [successMsg, setSuccessMsg] = useState("");
  const [invoicePreview, setInvoicePreview] = useState(null);
  const [invoiceLoading, setInvoiceLoading] = useState(false);

  const handleSaveOrderEdit = async (e) => {
    e.preventDefault();
    if (!editingOrder) return;
    try {
      setSubmitting(true);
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
      setSuccessMsg(res.data?.message || 'Commande modifiée avec succès.');
      setEditingOrder(null);
      fetchData();
    } catch (err) {
      alert(err.response?.data?.message || 'Erreur lors de la modification de la commande.');
    } finally {
      setSubmitting(false);
    }
  };

  // Formulaire Créer une commande
  const [orderForm, setOrderForm] = useState({
    nom_destinataire: "",
    telephone_destinataire: "",
    ville_destination: "Douala",
    adresse_livraison: "",
    date_souhaitee: "",
    heure_souhaitee: "",
    stock_id: "",
    produit_nom: "",
    produit_couleur: "",
    quantite: 1,
    montant: "",
  });
  const normalizeDeliveryPlace = (value) => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLocaleLowerCase('fr');
  const selectedOrderPlace = deliveryPlaces.find((place) => normalizeDeliveryPlace(place.nom) === normalizeDeliveryPlace(orderForm.adresse_livraison));
  const [orderPhoto, setOrderPhoto] = useState(null);
  const [selectedOrderStock, setSelectedOrderStock] = useState(null);
  const [orderArticles, setOrderArticles] = useState([{ stock_id: "", quantite: 1, produit_couleur: "", montant: "" }]);
  const [expeditionArticles, setExpeditionArticles] = useState([{ stock_id: "", quantite: 1, type_colis: "", valeur: "" }]);
  const [expeditionPhoto, setExpeditionPhoto] = useState(null);
  const [selectedExpeditionStock, setSelectedExpeditionStock] = useState(null);

  // Formulaire Créer une expédition
  const [expeditionForm, setExpeditionForm] = useState({
    nom_expediteur: user?.nom || "",
    telephone_expediteur: user?.partenaire?.telephone || "",
    nom_destinataire: "",
    telephone_destinataire: "",
    ville: "Yaoundé",
    type_colis: "",
    valeur: "",
    stock_id: "",
    date_souhaitee: "",
    heure_souhaitee: "",
  });

  const fetchOrders = async () => {
    setLoading(true);
    try {
      const res = await api.get('/partenaire/livraisons');
      if (Array.isArray(res.data)) {
        setOrders(res.data);
      }
    } catch (err) {
      console.error("Erreur chargement livraisons:", err);
    } finally {
      setLoading(false);
    }
  };

  const fetchPartnerStocks = async () => {
    setPartnerStocksLoading(true);
    setPartnerStocksError('');
    try {
      const { data } = await api.get('/partenaire/stocks');
      const stocks = Array.isArray(data) ? data : Array.isArray(data?.stocks) ? data.stocks : [];
      setPartnerStocks(stocks);
    } catch (err) {
      console.error('Erreur chargement stock partenaire:', err.response?.data || err.message);
      setPartnerStocksError(err.response?.data?.message || 'Impossible de charger le stock. Réessayez.');
      setPartnerStocks([]);
    } finally {
      setPartnerStocksLoading(false);
    }
  };

  useEffect(() => {
    fetchOrders();
    fetchPartnerStocks();
    api.get('/partenaire/lieux-livraison').then(({ data }) => setDeliveryPlaces(Array.isArray(data) ? data : [])).catch(() => setDeliveryPlaces([]));
  }, []);

  useEffect(() => {
    if (!socket) return undefined;
    const refresh = () => fetchOrders();
    const events = ['statut_livraison_change', 'livraison_attribuee', 'livraison_creee', 'livraison_mise_a_jour'];
    const refreshStock = () => fetchPartnerStocks();
    events.forEach((ev) => socket.on(ev, refresh));
    socket.on('stock_mis_a_jour', refreshStock);
    socket.on('statut_ramassage_change', refreshStock);
    return () => {
      events.forEach((ev) => socket.off(ev, refresh));
      socket.off('stock_mis_a_jour', refreshStock);
      socket.off('statut_ramassage_change', refreshStock);
    };
  }, [socket]);

  useEffect(() => () => {
    if (invoicePreview?.url) URL.revokeObjectURL(invoicePreview.url);
  }, [invoicePreview]);

  const handleCancelOrder = async (order) => {
    try {
      await api.put(`/partenaire/livraisons/${order.id}/annuler`);
      setSuccessMsg(`La commande ${order.reference || order.numero_suivi || ''} a été annulée.`);
      await fetchOrders();
      await fetchPartnerStocks();
    } catch (err) {
      alert(err.response?.data?.message || "Impossible d'annuler cette commande. Elle a peut-être déjà été attribuée.");
    }
  };

  const handleDeleteCancelledOrder = async (order) => {
    if (!await appConfirm(`Supprimer définitivement la commande annulée ${order.reference || order.numero_suivi || ''} ?`)) return;
    try {
      await api.delete(`/partenaire/livraisons/${order.id}`);
      setSuccessMsg('La commande annulée a été supprimée.');
      await fetchOrders();
    } catch (err) {
      alert(err.response?.data?.message || 'Impossible de supprimer cette commande annulée.');
    }
  };

  // Création de commande
  const handleCreateOrder = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setSuccessMsg("");
    try {
      const formData = new FormData();
      formData.append("nom_destinataire", orderForm.nom_destinataire);
      formData.append("telephone_destinataire", orderForm.telephone_destinataire);
      formData.append("ville_destination", orderForm.ville_destination);
      formData.append("adresse_livraison", orderForm.adresse_livraison);
      if (orderForm.date_souhaitee) formData.append("date_souhaitee", orderForm.date_souhaitee);
      formData.append("heure_souhaitee", orderForm.heure_souhaitee);
      const selectedItems = orderArticles.map((item) => {
        const stock = partnerStocks.find((entry) => String(entry.id) === String(item.stock_id));
        return { ...item, produit_nom: stock?.nom_produit || "", montant: Number(item.montant || 0) };
      });
      formData.append("articles", JSON.stringify(selectedItems));
      formData.append("stock_id", selectedItems[0]?.stock_id || "");
      formData.append("produit_nom", selectedItems.map((item) => item.produit_nom).filter(Boolean).join(", "));
      formData.append("produit_couleur", selectedItems[0]?.produit_couleur || "");
      formData.append("quantite", selectedItems.reduce((sum, item) => sum + Number(item.quantite || 0), 0));
      formData.append("montant", selectedItems.reduce((sum, item) => sum + Number(item.montant || 0), 0));
      if (orderPhoto) {
        formData.append("photo", orderPhoto);
      }

      const response = await api.post('/partenaire/livraisons', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });

      setSuccessMsg(response.data?.message || "Commande créée et enregistrée avec succès !");
      await fetchOrders();
      await fetchPartnerStocks();
      setTimeout(() => {
        setModalType(null);
        setSuccessMsg("");
        setOrderForm({
          stock_id: "",
          nom_destinataire: "",
          telephone_destinataire: "",
          ville_destination: "Douala",
          adresse_livraison: "",
          date_souhaitee: "",
          heure_souhaitee: "",
          produit_nom: "",
          produit_couleur: "",
          quantite: 1,
          montant: "",
        });
        setOrderPhoto(null);
        setSelectedOrderStock(null);
        setOrderArticles([{ stock_id: "", quantite: 1, produit_couleur: "", montant: "" }]);
      }, 1200);
    } catch (err) {
      alert(err.response?.data?.message || "Erreur lors de la création de la commande.");
    } finally {
      setSubmitting(false);
    }
  };

  // Création d'expédition (support multi-articles)
  const handleCreateExpedition = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setSuccessMsg("");
    try {
      const selectedItems = expeditionArticles.map((item) => {
        const stock = partnerStocks.find((entry) => String(entry.id) === String(item.stock_id));
        return {
          ...item,
          produit_nom: stock?.nom_produit || item.type_colis || "Colis fret",
          valeur: Number(item.valeur || 0),
          quantite: Number(item.quantite || 1),
        };
      });

      const totalValeur = selectedItems.reduce((sum, item) => sum + Number(item.valeur || 0), 0);
      const totalQuantite = selectedItems.reduce((sum, item) => sum + Number(item.quantite || 0), 0);
      const combinedTypeColis = selectedItems.map((item) => `${item.produit_nom} (x${item.quantite})`).join(", ");

      const formData = new FormData();
      formData.append("nom_expediteur", expeditionForm.nom_expediteur);
      formData.append("telephone_expediteur", expeditionForm.telephone_expediteur);
      formData.append("nom_destinataire", expeditionForm.nom_destinataire);
      formData.append("telephone_destinataire", expeditionForm.telephone_destinataire);
      formData.append("ville", expeditionForm.ville);
      if (expeditionForm.date_souhaitee) formData.append("date_souhaitee", expeditionForm.date_souhaitee);
      if (expeditionForm.heure_souhaitee) formData.append("heure_souhaitee", expeditionForm.heure_souhaitee);
      formData.append("type_colis", combinedTypeColis || expeditionForm.type_colis || "Colis fret");
      formData.append("valeur", totalValeur || expeditionForm.valeur || 0);
      formData.append("quantite", totalQuantite);
      formData.append("stock_id", selectedItems[0]?.stock_id || "");
      formData.append("articles", JSON.stringify(selectedItems));
      if (expeditionPhoto) formData.append('photo', expeditionPhoto);

      await api.post('/partenaire/expeditions', formData, { headers: { 'Content-Type': 'multipart/form-data' } });
      setSuccessMsg("Expédition fret enregistrée avec succès !");
      await fetchOrders();
      await fetchPartnerStocks();
      setTimeout(() => {
        setModalType(null);
        setSuccessMsg("");
        setExpeditionForm({
          nom_expediteur: user?.nom || "",
          telephone_expediteur: user?.partenaire?.telephone || "",
          nom_destinataire: "",
          telephone_destinataire: "",
          ville: "Yaoundé",
          type_colis: "",
          valeur: "",
          stock_id: "",
          date_souhaitee: "",
          heure_souhaitee: "",
        });
        setExpeditionPhoto(null);
        setSelectedExpeditionStock(null);
        setExpeditionArticles([{ stock_id: "", quantite: 1, type_colis: "", valeur: "" }]);
      }, 1200);
    } catch (err) {
      alert(err.response?.data?.message || "Erreur lors de la création de l’expédition.");
    } finally {
      setSubmitting(false);
    }
  };

  // Export CSV
  const handleExportCSV = () => {
    if (!orders.length) return;
    const headers = ["N° Commande", "Destinataire", "Téléphone", "Ville", "Adresse", "Produit", "Statut", "Montant Total", "Date"];
    const rows = orders.map((o) => [
      `"${o.numero_suivi || o.reference || o.id}"`,
      `"${o.nom_destinataire || ''}"`,
      `"${o.telephone_destinataire || ''}"`,
      `"${o.ville_destination || ''}"`,
      `"${o.adresse_livraison || ''}"`,
      `"${o.produit_nom || ''}"`,
      `"${o.statut || ''}"`,
      o.montant || 0,
      `"${new Date(o.created_at).toLocaleDateString('fr-FR')}"`,
    ]);

    const csvContent = "data:text/csv;charset=utf-8," + [headers.join(","), ...rows.map((r) => r.join(","))].join("\n");
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", `commandes_danni_express_${Date.now()}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // Ouvrir la facture dans une fenêtre intégrée, avec les outils d'impression et de téléchargement.
  const handleDownloadInvoice = async (order) => {
    try {
      if (order.facture?.id) {
        setInvoiceLoading(true);
        const response = await api.get(`/partenaire/factures/${order.facture.id}/pdf`, { responseType: 'blob' });
        const url = URL.createObjectURL(new Blob([response.data], { type: 'application/pdf' }));
        setInvoicePreview({ url, filename: `facture-${order.facture.numero_facture || order.reference || order.id}.pdf` });
      } else {
        alert("La facture PDF sera générée automatiquement dès la finalisation de la course.");
      }
    } catch (err) {
      console.error(err);
      alert("Impossible d'ouvrir cette facture pour le moment.");
    } finally {
      setInvoiceLoading(false);
    }
  };

  // Filtrage
  const filtered = useMemo(() => {
    return orders.filter((o) => {
      const q = search.toLowerCase();
      const matchesSearch =
        `${o.numero_suivi || o.reference || ''} ${o.nom_destinataire || ''} ${o.telephone_destinataire || ''} ${o.adresse_livraison || ''} ${o.produit_nom || ''}`
          .toLowerCase()
          .includes(q);

      if (!matchesSearch) return false;

      if (statusFilter !== 'all' && o.statut !== statusFilter) return false;

      if (selectedDate) {
        const orderDate = new Date(o.created_at);
        const orderLocalDate = `${orderDate.getFullYear()}-${String(orderDate.getMonth() + 1).padStart(2, '0')}-${String(orderDate.getDate()).padStart(2, '0')}`;
        if (orderLocalDate !== selectedDate) return false;
      } else if (dateFilter === 'today') {
        const orderDate = new Date(o.created_at).toDateString();
        if (orderDate !== new Date().toDateString()) return false;
      }

      return true;
    });
  }, [orders, search, statusFilter, dateFilter, selectedDate]);

  const ordersPageCount = Math.max(1, Math.ceil(filtered.length / 10));
  const visibleOrders = filtered.slice((ordersPage - 1) * 10, ordersPage * 10);
  useEffect(() => setOrdersPage(1), [search, statusFilter, dateFilter, selectedDate]);
  useEffect(() => setOrdersPage((page) => Math.min(page, ordersPageCount)), [ordersPageCount]);

  // KPI calculations
  const livreesAujourdhui = orders.filter((o) => {
    const isToday = new Date(o.created_at).toDateString() === new Date().toDateString();
    return isToday && o.statut === 'livre';
  }).length;

  const totalAujourdhui = orders.filter((o) => {
    return new Date(o.created_at).toDateString() === new Date().toDateString();
  }).length || 1;

  const tauxReussite = Math.round((livreesAujourdhui / totalAujourdhui) * 100);

  const enCoursCount = orders.filter((o) => o.statut === 'en_cours' || o.statut === 'attribuee').length;
  const recouvrementBrut = orders
    .filter((o) => o.statut === 'livre')
    .reduce((sum, o) => sum + Number(o.montant || 0), 0);
  const expeditionsCount = orders.filter((o) => o.type_livraison === 'expedition').length;

  const partnerName = user?.partenaire?.raison_sociale || user?.nom || "Partenaire Danni";
  const partnerInitials = partnerName.split(' ').map((n) => n[0]).join('').substring(0, 2).toUpperCase();

  return (
    <div className={`orders-page ${embedded ? 'embedded-view' : ''}`} style={{ minHeight: embedded ? 'auto' : '100vh', background: embedded ? 'transparent' : '#f8fafc' }}>
      {!embedded && <PartnerSidebar active="orders" onNavigate={onNavigate} />}

      {/* Topbar */}
      {!embedded && (
        <header className="orders-header" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 24px', height: '64px', background: '#ffffff', borderBottom: '1px solid #e2e8f0' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <b>Espace partenaire</b>
            <span style={{ height: '18px', borderLeft: '1px solid #cbd5e1' }} />
            <small style={{ background: '#f1f5f9', padding: '4px 10px', borderRadius: '20px', fontSize: '11px', color: '#475569', fontWeight: '700' }}>
              ● Opérations Directes
            </small>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
            <NotificationSoundButton enabled={soundEnabled} onToggle={toggleSound} compact />
            <div ref={profileMenuRef} style={{ position: 'relative' }}>
            <button className="profile-toggle" onClick={() => setProfileOpen(!profileOpen)} style={{ display: 'flex', alignItems: 'center', gap: '10px', border: 'none', background: 'none', cursor: 'pointer' }}>
              <span style={{ width: '34px', height: '34px', borderRadius: '50%', background: '#ed174d', color: '#ffffff', fontWeight: '800', fontSize: '12px', display: 'grid', placeItems: 'center' }}>
                {partnerInitials}
              </span>
              <div style={{ textAlign: 'left' }}>
                <b style={{ fontSize: '13px', color: '#1e293b' }}>{partnerName}</b>
                <small style={{ color: '#64748b', fontSize: '11px', display: 'block' }}>Partenaire Affilié</small>
              </div>
              <ChevronDown size={14} color="#64748b" />
            </button>

            {profileOpen && (
              <div className="shared-profile-menu" style={{ position: 'absolute', right: 0, top: 'calc(100% + 8px)', background: '#1e293b', color: '#fff', padding: '16px', borderRadius: '12px', zIndex: 100, width: '220px' }}>
                <b>{partnerName}</b>
                <small style={{ display: 'block', color: '#94a3b8', margin: '4px 0 12px' }}>{user?.email}</small>
                <button onClick={onToggleTheme} style={{ display: 'flex', alignItems: 'center', gap: '8px', width: '100%', padding: '8px 0', border: 'none', background: 'none', color: '#fff', cursor: 'pointer', fontSize: '12px' }}>
                  <Settings size={14} /> {theme === "light" ? "Thème sombre" : "Thème clair"}
                </button>
                <button onClick={onLogout} style={{ display: 'block', width: '100%', padding: '8px 0', border: 'none', background: 'none', color: '#ef4444', cursor: 'pointer', fontSize: '12px', fontWeight: '700', textAlign: 'left' }}>
                  Déconnexion
                </button>
              </div>
            )}
            </div>
          </div>
        </header>
      )}

      {/* Main Container */}
      <main className="orders-main" style={{ padding: embedded ? '0' : '1.5rem 1.5rem 4rem' }}>
        {/* En-tête : Breadcrumb + Titre + Boutons d'action (Image 2) */}
        <section className="orders-intro" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '1rem', marginBottom: '1.5rem' }}>
          <div>
            <p style={{ margin: '0 0 6px 0', fontSize: '12px', color: '#64748b', fontWeight: '600' }}>
            </p>
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
              <span style={{ backgroundColor: '#fee2e2', color: '#dc2626', padding: '4px 12px', borderRadius: '20px', fontSize: '12px', fontWeight: '800' }}>
                ● {orders.length} commandes répertoriées
              </span>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <button
              onClick={() => setModalType("expedition")}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '8px',
                padding: '10px 18px',
                borderRadius: '10px',
                border: '1px solid #cbd5e1',
                backgroundColor: '#ffffff',
                color: '#334155',
                fontWeight: '700',
                fontSize: '13px',
                cursor: 'pointer',
                boxShadow: '0 1px 2px rgba(0,0,0,0.05)',
              }}
            >
              <Truck size={17} color="#64748b" />
              Créer une expédition
            </button>

            <button
              onClick={() => setModalType("order")}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '8px',
                padding: '10px 20px',
                borderRadius: '10px',
                border: 'none',
                backgroundColor: '#ed174d',
                color: '#ffffff',
                fontWeight: '700',
                fontSize: '13px',
                cursor: 'pointer',
                boxShadow: '0 2px 4px rgba(237, 23, 77, 0.25)',
              }}
            >
              <CirclePlus size={18} />
              + Créer une commande
            </button>

            <button
              onClick={fetchOrders}
              style={{
                padding: '10px',
                borderRadius: '10px',
                border: '1px solid #cbd5e1',
                backgroundColor: '#ffffff',
                cursor: 'pointer',
                display: 'grid',
                placeItems: 'center',
              }}
              title="Rafraîchir"
            >
              <RefreshCw size={16} color="#64748b" />
            </button>
          </div>
        </section>

        {/* 4 Cartes KPI (Image 2) */}
        <section className="partner-orders-kpis" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '1rem', marginBottom: '1.5rem' }}>
          {/* Card 1 */}
          <div style={{ background: '#ffffff', borderRadius: '14px', padding: '1.25rem', border: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div>
              <span style={{ fontSize: '11px', color: '#64748b', fontWeight: '700' }}>Livrées aujourd'hui</span>
              <div style={{ fontSize: '24px', fontWeight: '850', color: '#1e293b', margin: '4px 0' }}>
                {livreesAujourdhui} <span style={{ fontSize: '14px', color: '#94a3b8' }}>/ {totalAujourdhui}</span>
              </div>
              <span style={{ color: '#10b981', fontSize: '11px', fontWeight: '800' }}>Taux réussite {tauxReussite}%</span>
            </div>
            <div style={{ width: '42px', height: '42px', borderRadius: '50%', background: '#dcfce7', color: '#15803d', display: 'grid', placeItems: 'center' }}>
              <PackageCheck size={20} />
            </div>
          </div>

          {/* Card 2 */}
          <div style={{ background: '#ffffff', borderRadius: '14px', padding: '1.25rem', border: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div>
              <span style={{ fontSize: '11px', color: '#64748b', fontWeight: '700' }}>En cours de course</span>
              <div style={{ fontSize: '24px', fontWeight: '850', color: '#1e293b', margin: '4px 0' }}>
                {enCoursCount}
              </div>
              <span style={{ color: '#64748b', fontSize: '11px', fontWeight: '600' }}>Motos en approche</span>
            </div>
            <div style={{ width: '42px', height: '42px', borderRadius: '50%', background: '#fff7ed', color: '#ea580c', display: 'grid', placeItems: 'center' }}>
              <Bike size={20} />
            </div>
          </div>

          {/* Card 3 */}
          <div style={{ background: '#ffffff', borderRadius: '14px', padding: '1.25rem', border: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div>
              <span style={{ fontSize: '11px', color: '#64748b', fontWeight: '700' }}>Recouvrement brut</span>
              <div style={{ fontSize: '24px', fontWeight: '850', color: '#1e293b', margin: '4px 0' }}>
                {recouvrementBrut.toLocaleString('fr-FR')} <small style={{ fontSize: '12px' }}>XAF</small>
              </div>
              <span style={{ color: '#ef4444', fontSize: '11px', fontWeight: '700' }}>Portefeuille actif</span>
            </div>
            <div style={{ width: '42px', height: '42px', borderRadius: '50%', background: '#fee2e2', color: '#dc2626', display: 'grid', placeItems: 'center' }}>
              <WalletCards size={20} />
            </div>
          </div>

          {/* Card 4 */}
          <div style={{ background: '#ffffff', borderRadius: '14px', padding: '1.25rem', border: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div>
              <span style={{ fontSize: '11px', color: '#64748b', fontWeight: '700' }}>Expéditions Fret Inter-villes</span>
              <div style={{ fontSize: '24px', fontWeight: '850', color: '#1e293b', margin: '4px 0' }}>
                {expeditionsCount} <small style={{ fontSize: '12px', color: '#64748b' }}>colis</small>
              </div>
              <span style={{ color: '#0284c7', fontSize: '11px', fontWeight: '700' }}>Yaoundé, Bafoussam, Kribi</span>
            </div>
            <div style={{ width: '42px', height: '42px', borderRadius: '50%', background: '#e0f2fe', color: '#0284c7', display: 'grid', placeItems: 'center' }}>
              <Truck size={20} />
            </div>
          </div>
        </section>

        {/* Barre de recherche et filtres compacte */}
        <section className="partner-orders-filters" style={{ background: '#ffffff', borderRadius: '12px', padding: '0.6rem 0.8rem', border: '1px solid #e2e8f0', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px', marginBottom: '0.75rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '8px', padding: '6px 10px', flex: '1', minWidth: '200px' }}>
            <Search size={15} color="#94a3b8" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Rechercher par N° commande, client, téléphone..."
              style={{ border: 'none', background: 'transparent', outline: 'none', width: '100%', fontSize: '12px' }}
            />
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              style={{ padding: '5px 8px', borderRadius: '6px', border: '1px solid #cbd5e1', background: '#ffffff', fontSize: '11px', fontWeight: '600', color: '#475569' }}
            >
              <option value="all">Tous les statuts</option>
              <option value="livre">Livré avec succès</option>
              <option value="en_cours">En cours de livraison</option>
              <option value="echec">Échoué / Refus client</option>
              <option value="en_attente">En attente</option>
              <option value="annulee">Annulée</option>
            </select>

            <select
              value={dateFilter}
              onChange={(e) => { setDateFilter(e.target.value); setSelectedDate(''); }}
              style={{ padding: '5px 8px', borderRadius: '6px', border: '1px solid #cbd5e1', background: '#ffffff', fontSize: '11px', fontWeight: '600', color: '#475569' }}
            >
              <option value="all">Toutes les dates</option>
              <option value="today">Aujourd'hui</option>
            </select>
            <input
              type="date"
              aria-label="Filtrer les commandes par date"
              value={selectedDate}
              onChange={(e) => { setSelectedDate(e.target.value); if (e.target.value) setDateFilter('all'); }}
              style={{ padding: '4px 6px', borderRadius: '6px', border: '1px solid #cbd5e1', background: '#ffffff', fontSize: '11px', color: '#475569' }}
            />

            <button
              onClick={handleExportCSV}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '4px',
                padding: '5px 10px',
                borderRadius: '6px',
                border: '1px solid #cbd5e1',
                backgroundColor: '#ffffff',
                color: '#334155',
                fontSize: '11px',
                fontWeight: '700',
                cursor: 'pointer',
              }}
            >
              <Download size={13} />
              CSV
            </button>
          </div>
        </section>

        {/* Tableau de suivi des transactions (même style que l'accueil) */}
        <section className="orders-panel" style={{ marginTop: '0.5rem', background: '#ffffff', borderRadius: '16px', padding: '1.25rem', boxShadow: '0 4px 6px -1px rgba(0,0,0,0.05), 0 2px 4px -2px rgba(0,0,0,0.05)' }}>
          <div className="table-scroll" style={{ overflowX: 'auto' }}>
              <table className="partner-tracking-table" style={{ width: '100%', borderCollapse: 'separate', borderSpacing: '0 8px' }}>
              <thead>
                <tr style={{ color: '#64748b', fontSize: '11px', fontWeight: '800', textAlign: 'left', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                  <th style={{ padding: '8px 16px' }}>Nº COMMANDE & DATE</th>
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
                {filtered.length === 0 ? (
                  <tr>
                    <td colSpan="8" style={{ textAlign: 'center', padding: '3rem 1rem', color: '#94a3b8' }}>
                      {loading ? 'Chargement des commandes...' : 'Aucune commande trouvée selon vos filtres.'}
                    </td>
                  </tr>
                ) : (
                  visibleOrders.map((order) => {
                    const isJoignable = order.client_joignable === true;
                    const isInjoignable = order.client_joignable === false;
                    const isOrderCancelled = order.statut === 'annulee';
                    const isOrderDelivered = order.statut === 'livre';
                    const dispatchValidated = order.avis_dispatch === 'valide' || order.commande_confirmee;
                    const hasDriver = Boolean(order.livreur_id || order.livreur);
                    const driverName = order.livreur?.user
                      ? `${order.livreur.user.prenom || ''} ${order.livreur.user.nom || ''}`.trim()
                      : (order.livreur?.nom || 'Livreur assigné');
                    const driverPhone = order.livreur?.telephone || order.livreur?.user?.telephone || '';
                    const driverMoto = order.livreur?.moto_matricule || 'Moto #04';
                    const productName = (Array.isArray(order.articles) ? order.articles.map((article) => article.produit_nom || article.nom_produit || article.nom).filter(Boolean).join(', ') : '') || order.produit_nom || order.description_colis || 'Colis';
                    const displayRef = formatOrderRef(order.numero_suivi || order.reference || order.id).replace(/^#/, '');
                    const orderNumber = displayRef.match(/-(\d+)$/)?.[1] || displayRef;

                    return (
                      <tr
                        key={order.id}
                        style={{
                          background: '#ffffff',
                          boxShadow: '0 1px 3px rgba(0,0,0,0.04)',
                          borderBottom: '1px solid #f1f5f9',
                          fontSize: '13px',
                        }}
                      >
                        {/* 1. N° COMMANDE & DATE */}
                        <td style={{ padding: '14px 16px' }}>
                          <div style={{ display: 'flex', alignItems: 'baseline', flexWrap: 'wrap', columnGap: 3, rowGap: 1, lineHeight: 1.2 }}>
                            <span style={{ fontWeight: '700', color: '#64748b', fontSize: '11px' }}>{orderNumber}-LIV-</span>
                            <span style={{ fontWeight: '800', color: '#1e293b', fontSize: '16px', overflowWrap: 'anywhere' }}>{productName}</span>
                          </div>
                          <div style={{ fontSize: '11px', color: '#64748b', marginTop: '4px', lineHeight: 1.2 }}>
                            {safeDate(order.created_at)?.toLocaleDateString('fr-FR') || '—'} · {safeDate(order.created_at)?.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) || '—'}
                          </div>
                          <div style={{ fontSize: '10px', color: '#64748b', marginTop: '3px', lineHeight: 1.2 }}>
                            {[order.adresse_livraison, order.ville_destination].filter(Boolean).join(' · ') || 'Lieu non renseigné'}
                          </div>
                        </td>

                        {/* 2. APPEL CLIENT */}
                        <td className={`partner-stage-cell ${isJoignable ? 'stage-complete' : isInjoignable ? 'stage-cancelled' : ''}`} style={{ padding: '14px 16px' }}>
                          {isJoignable ? (
                            <span className="order-status-joignable" style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', padding: '4px 10px', borderRadius: '20px', background: '#e6fcf5', color: '#0ca678', fontSize: '12px', fontWeight: '700' }}>
                              <Check className="stage-signal-icon" size={12} /> Joignable
                            </span>
                          ) : isInjoignable ? (
                            <span className="order-status-injoignable" style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', padding: '4px 10px', borderRadius: '20px', background: '#fee2e2', color: '#dc2626', fontSize: '12px', fontWeight: '700' }}>
                              <X className="stage-signal-icon stage-signal-cancel" size={12} /> Injoignable
                            </span>
                          ) : (
                            <span style={{ display: 'inline-flex', alignItems: 'center', padding: '4px 10px', borderRadius: '20px', background: '#f1f5f9', color: '#64748b', fontSize: '12px', fontWeight: '600' }}>
                              En attente
                            </span>
                          )}
                        </td>

                        {/* 3. AVIS DISPATCH */}
                        <td className={`partner-stage-cell ${isOrderCancelled ? 'stage-cancelled' : dispatchValidated ? 'stage-complete' : ''}`} style={{ padding: '14px 16px' }}>
                          {isOrderCancelled ? (
                            <span className="order-status-annule" style={{ color: '#ef4444', fontWeight: '700', display: 'inline-flex', alignItems: 'center', gap: 4 }}><XCircle className="stage-signal-icon stage-signal-cancel" size={14} /> Annulé</span>
                          ) : isInjoignable ? (
                            <span style={{ color: '#94a3b8', fontWeight: '700' }}>----</span>
                          ) : order.avis_dispatch === 'valide' || order.commande_confirmee ? (
                            <span className="order-status-valide" style={{ color: '#10b981', fontWeight: '700', display: 'inline-flex', alignItems: 'center', gap: 4 }}><CheckCircle2 className="stage-signal-icon" size={14} /> Validé</span>
                          ) : order.avis_dispatch === 'annule' ? (
                            <span className="order-status-annule" style={{ color: '#ef4444', fontWeight: '700', display: 'inline-flex', alignItems: 'center', gap: 4 }}><XCircle className="stage-signal-icon stage-signal-cancel" size={14} /> Annulé</span>
                          ) : (
                            <span style={{ color: '#94a3b8' }}>----</span>
                          )}
                        </td>

                        {/* 4. HEURE SOUHAITÉE */}
                        <td className="partner-time-cell" style={{ padding: '14px 16px' }}>
                          {order.date_souhaitee && <small style={{ display: 'block', color: '#64748b', marginBottom: 4 }}>Le {safeDate(order.date_souhaitee)?.toLocaleDateString('fr-FR') || order.date_souhaitee}</small>}
                          <span className="partner-time-pill"><Clock3 size={13} />{order.heure_souhaitee || order.creneau_livraison || '14:30'}</span>
                        </td>

                        {/* 5. COURSE / LIVREUR */}
                        <td
                          className={`partner-stage-cell ${isOrderCancelled ? 'stage-cancelled' : hasDriver || isOrderDelivered ? 'stage-complete' : ''}`}
                          style={{
                            padding: '14px 16px',
                            cursor: hasDriver ? 'pointer' : 'default',
                          }}
                          onClick={() => {
                            if (hasDriver) {
                              setSelectedDriverModal({
                                ...order.livreur,
                                orderRef: formatOrderRef(order.reference || order.numero_suivi),
                                driverName,
                                driverPhone,
                                driverMoto,
                                statutCourse: order.statut,
                              });
                            }
                          }}
                          title={hasDriver ? "Cliquer pour voir la fiche et le numéro du livreur" : ""}
                        >
                          {isOrderCancelled ? (
                            <span className="order-status-annule" style={{ color: '#ef4444', fontWeight: '600', display: 'inline-flex', alignItems: 'center', gap: 4 }}><XCircle className="stage-signal-icon stage-signal-cancel" size={14} /> Annulé</span>
                          ) : isInjoignable ? (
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

                        {/* 6. RÉSULTAT */}
                        <td className={`partner-stage-cell ${isOrderDelivered ? 'stage-complete' : isOrderCancelled || order.statut === 'echec' || order.statut === 'retourne' ? 'stage-cancelled' : ''}`} style={{ padding: '14px 16px' }}>
                          {order.statut === 'livre' ? (
                            <span className="order-status-livre" style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', padding: '4px 12px', borderRadius: '20px', background: '#10b981', color: '#ffffff', fontSize: '12px', fontWeight: '800' }}>
                              <CheckCircle2 className="stage-signal-icon" size={13} /> Livré
                            </span>
                          ) : order.statut === 'echec' || order.statut === 'retourne' ? (
                            <span className="order-status-echec" style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', padding: '4px 12px', borderRadius: '20px', background: '#fee2e2', color: '#dc2626', fontSize: '12px', fontWeight: '800' }}>
                              <XCircle className="stage-signal-icon stage-signal-cancel" size={13} /> Échoué
                            </span>
                          ) : isOrderCancelled ? (
                            <span className="order-status-annule" style={{ display: 'inline-flex', alignItems: 'center', padding: '4px 10px', borderRadius: '20px', background: '#fef2f2', color: '#ef4444', fontSize: '12px', fontWeight: '700' }}>
                              <><XCircle className="stage-signal-icon stage-signal-cancel" size={14} /> Annulée</>
                            </span>
                          ) : order.statut === 'en_cours' ? (
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', padding: '4px 12px', borderRadius: '20px', background: '#fef3c7', color: '#b45309', fontSize: '12px', fontWeight: '700' }}>
                              En cours
                            </span>
                          ) : (
                            <span style={{ color: '#94a3b8', fontSize: '12px' }}>En attente</span>
                          )}
                        </td>

                        {/* 7. MONTANT */}
                        <td style={{ padding: '14px 16px', textAlign: 'right' }}>
                          <div style={{ fontWeight: '850', color: '#1e293b', fontSize: '13px' }}>
                            {(Number(order.montant || 0)).toLocaleString('fr-FR')} FCFA
                          </div>
                          <div style={{ fontSize: '11px', color: '#64748b', marginTop: '2px' }}>
                            Frais: {(Number(order.frais_livraison || 2500)).toLocaleString('fr-FR')} FCFA
                          </div>
                        </td>

                        {/* 8. ACTIONS */}
                        <td style={{ padding: '14px 16px', textAlign: 'center' }}>
                          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                            {order.statut !== 'livre' && order.statut !== 'annulee' && (
                              <button
                                type="button"
                                onClick={() => setEditingOrder({
                                  id: order.id,
                                  reference: formatOrderRef(order.reference || order.numero_suivi),
                                  montant: order.montant || 0,
                                  quantite: order.quantite || 1,
                                  articles: getEditableOrderArticles(order),
                                  nom_destinataire: order.nom_destinataire || '',
                                  telephone_destinataire: order.telephone_destinataire || '',
                                  adresse_livraison: order.adresse_livraison || '',
                                  ville_destination: order.ville_destination || 'Douala',
                                  heure_souhaitee: order.heure_souhaitee || '',
                                  produit_nom: order.produit_nom || '',
                                })}
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '4px',
                                  padding: '5px 8px',
                                  borderRadius: '6px',
                                  border: '1px solid #bfdbfe',
                                  background: '#eff6ff',
                                  color: '#1d4ed8',
                                  fontSize: '11px',
                                  fontWeight: '700',
                                  cursor: 'pointer',
                                }}
                                title="Modifier la commande"
                              >
                                <Edit2 size={12} />
                              </button>
                            )}
                            {order.statut === 'annulee' && (
                              <button
                                type="button"
                                onClick={() => handleDeleteCancelledOrder(order)}
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '4px',
                                  padding: '5px 8px',
                                  borderRadius: '6px',
                                  border: '1px solid #fecdd3',
                                  background: '#fff1f2',
                                  color: '#be123c',
                                  fontSize: '11px',
                                  fontWeight: '700',
                                  cursor: 'pointer',
                                }}
                                title="Supprimer cette commande"
                              >
                                <Trash2 size={12} />
                              </button>
                            )}
                            {order.statut === 'en_attente' && !order.livreur_id && (
                              <button
                                type="button"
                                onClick={() => handleCancelOrder(order)}
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '4px',
                                  padding: '5px 8px',
                                  borderRadius: '6px',
                                  border: '1px solid #fecdd3',
                                  background: '#fff1f2',
                                  color: '#be123c',
                                  fontSize: '11px',
                                  fontWeight: '700',
                                  cursor: 'pointer',
                                }}
                                title="Annuler cette commande"
                              >
                                <X size={12} />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => handleDownloadInvoice(order)}
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '4px',
                                padding: '5px 8px',
                                borderRadius: '6px',
                                border: '1px solid #fee2e2',
                                background: '#fff1f2',
                                color: '#e11d48',
                                fontSize: '11px',
                                fontWeight: '700',
                                cursor: 'pointer',
                              }}
                              title="Télécharger la facture PDF"
                            >
                              <FileText size={12} /> PDF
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

          {/* Pagination compacte identique à l'accueil */}
          <div className="partner-table-pagination" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: '1.25rem', paddingTop: '1rem', borderTop: '1px solid #f1f5f9' }}>
            <span style={{ fontSize: '12px', color: '#64748b' }}>
              {Math.min(ordersPage * 10, filtered.length)}/{filtered.length}
            </span>

            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <button
                type="button"
                disabled={ordersPage <= 1}
                onClick={() => setOrdersPage((p) => Math.max(1, p - 1))}
                style={{ padding: '6px 14px', borderRadius: '8px', border: '1px solid #e2e8f0', background: '#ffffff', cursor: ordersPage > 1 ? 'pointer' : 'not-allowed', fontSize: '12px', fontWeight: '600' }}
              >
                &lt;&lt;
              </button>
              <span style={{ padding: '6px 12px', background: '#f8fafc', borderRadius: '8px', fontSize: '12px', fontWeight: '700', color: '#334155' }}>
                {ordersPage}/{ordersPageCount}
              </span>
              <button
                type="button"
                disabled={ordersPage >= ordersPageCount}
                onClick={() => setOrdersPage((p) => Math.min(ordersPageCount, p + 1))}
                style={{ padding: '6px 14px', borderRadius: '8px', border: '1px solid #e2e8f0', background: '#ffffff', cursor: ordersPage < ordersPageCount ? 'pointer' : 'not-allowed', fontSize: '12px', fontWeight: '600' }}
              >
                &gt;&gt;
              </button>
            </div>
          </div>
        </section>


      </main>

      {/* Modal 1 : Créer une commande */}
      {modalType === "order" && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.7)', backdropFilter: 'blur(4px)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem' }}>
          <form
            onSubmit={handleCreateOrder}
            style={{ background: '#ffffff', borderRadius: '16px', maxWidth: '540px', width: '100%', maxHeight: '90vh', overflowY: 'auto', padding: '1.75rem', boxShadow: '0 20px 25px -5px rgba(0,0,0,0.2)' }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <div style={{ width: '40px', height: '40px', borderRadius: '10px', background: '#fee2e2', color: '#dc2626', display: 'grid', placeItems: 'center' }}>
                  <CirclePlus size={22} />
                </div>
                <div>
                  <h3 style={{ margin: 0, fontSize: '1.2rem', fontWeight: '800', color: '#1e293b' }}>Créer une commande</h3>
                  <small style={{ color: '#64748b', fontSize: '11px' }}>Enregistrement direct en base de données</small>
                </div>
              </div>
              <button type="button" onClick={() => setModalType(null)} style={{ background: 'none', border: 'none', color: '#94a3b8', cursor: 'pointer' }}>
                <X size={20} />
              </button>
            </div>

            {successMsg && (
              <div style={{ background: '#dcfce7', color: '#15803d', padding: '10px 14px', borderRadius: '8px', fontSize: '13px', fontWeight: '700', marginBottom: '1rem' }}>
                ✓ {successMsg}
              </div>
            )}

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', marginBottom: '12px' }}>
              <div>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: '700', color: '#334155', marginBottom: '4px' }}>Nom client (facultatif)</label>
                <input
                  type="text"
                  value={orderForm.nom_destinataire}
                  onChange={(e) => setOrderForm({ ...orderForm, nom_destinataire: e.target.value })}
                  placeholder="Ex: Brenda Mbarga"
                  style={{ width: '100%', padding: '9px 12px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '13px', boxSizing: 'border-box' }}
                />
              </div>
              <div>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: '700', color: '#334155', marginBottom: '4px' }}>Numéro de téléphone *</label>
                <input
                  type="tel"
                  required
                  value={orderForm.telephone_destinataire}
                  onChange={(e) => setOrderForm({ ...orderForm, telephone_destinataire: e.target.value })}
                  placeholder="+237 6..."
                  style={{ width: '100%', padding: '9px 12px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '13px', boxSizing: 'border-box' }}
                />
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', marginBottom: '12px' }}>
              <div>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: '700', color: '#334155', marginBottom: '4px' }}>Ville</label>
                <input
                  type="text"
                  value={orderForm.ville_destination}
                  onChange={(e) => setOrderForm({ ...orderForm, ville_destination: e.target.value })}
                  placeholder="Douala"
                  style={{ width: '100%', padding: '9px 12px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '13px', boxSizing: 'border-box' }}
                />
              </div>
              <div>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: '700', color: '#334155', marginBottom: '4px' }}>Adresse / Quartier (facultatif)</label>
                <input
                  type="text"
                  list="danni-delivery-places"
                  value={orderForm.adresse_livraison}
                  onChange={(e) => setOrderForm({ ...orderForm, adresse_livraison: e.target.value })}
                  placeholder="Bonapriso, face pharmacie"
                  style={{ width: '100%', padding: '9px 12px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '13px', boxSizing: 'border-box' }}
                />
                <datalist id="danni-delivery-places">{deliveryPlaces.map((place) => <option key={`${place.arrondissement}-${place.nom}`} value={place.nom} />)}</datalist>
                {selectedOrderPlace && <small style={{ display: 'block', marginTop: 5, color: selectedOrderPlace.promotionnel ? '#7c3aed' : '#047857', fontWeight: 700 }}>
                  Tarif {selectedOrderPlace.promotionnel ? 'promotionnel' : 'de l’arrondissement'} proposé : {Number(selectedOrderPlace.prix_livraison || 0).toLocaleString('fr-FR')} FCFA
                </small>}
              </div>
            </div>

            <div className="partner-order-schedule-fields" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', marginBottom: '12px' }}>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: '700', color: '#334155', marginBottom: '4px' }}>
                <span className="partner-schedule-label-full">Date souhaitée de livraison (facultatif)</span>
                <span className="partner-schedule-label-mobile">Date (facultatif)</span>
                <input type="date" value={orderForm.date_souhaitee} onChange={(e) => setOrderForm({ ...orderForm, date_souhaitee: e.target.value })} style={{ display: 'block', width: '100%', marginTop: 5, padding: '9px 12px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '13px', boxSizing: 'border-box' }} />
              </label>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: '700', color: '#334155', marginBottom: '4px' }}>
                <span className="partner-schedule-label-full">Heure souhaitée de livraison (facultatif)</span>
                <span className="partner-schedule-label-mobile">Heure (facultatif)</span>
                <input type="time" value={orderForm.heure_souhaitee} onChange={(e) => setOrderForm({ ...orderForm, heure_souhaitee: e.target.value })} style={{ display: 'block', width: '100%', marginTop: 5, padding: '9px 12px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '13px', boxSizing: 'border-box' }} />
              </label>
            </div>

            <div style={{ marginBottom: '14px' }}>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: '700', color: '#334155', marginBottom: '7px' }}>Articles à livrer à ce client *</label>
              {orderArticles.map((item, index) => (
                <div key={`order-item-${index}`} style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 2fr) minmax(65px, .7fr) minmax(90px, 1fr) auto', gap: '7px', marginBottom: '8px', alignItems: 'center' }}>
                  <select required aria-label={`Article ${index + 1}`} value={item.stock_id} onChange={(e) => {
                    const stock = partnerStocks.find((entry) => String(entry.id) === e.target.value);
                    setOrderArticles((rows) => rows.map((row, rowIndex) => rowIndex === index ? { ...row, stock_id: e.target.value, montant: stock?.prix_unitaire ? String(Math.round(Number(stock.prix_unitaire) * Number(row.quantite || 1))) : row.montant } : row));
                    if (index === 0) setSelectedOrderStock(stock || null);
                  }} style={{ width: '100%', minWidth: 0, padding: '9px 8px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '12px', background: '#fff' }}>
                    <option value="">{partnerStocksLoading ? 'Chargement…' : 'Choisir un article'}</option>
                    {partnerStocks.filter((stock) => Number(stock.quantite_disponible) > 0).map((stock) => <option key={stock.id} value={stock.id}>{stock.nom_produit} · {stock.quantite_disponible}</option>)}
                  </select>
                  <input aria-label={`Quantité article ${index + 1}`} type="number" min="1" max={partnerStocks.find((stock) => String(stock.id) === String(item.stock_id))?.quantite_disponible || undefined} placeholder="Quantité" value={item.quantite} onChange={(e) => setOrderArticles((rows) => rows.map((row, rowIndex) => rowIndex === index ? { ...row, quantite: e.target.value } : row))} style={{ width: '100%', minWidth: 0, padding: '9px 7px', borderRadius: '8px', border: '1px solid #cbd5e1', boxSizing: 'border-box' }} />
                  <input aria-label={`Montant COD article ${index + 1}`} type="number" min="0" placeholder="FCFA" value={item.montant} onChange={(e) => setOrderArticles((rows) => rows.map((row, rowIndex) => rowIndex === index ? { ...row, montant: e.target.value } : row))} style={{ width: '100%', minWidth: 0, padding: '9px 7px', borderRadius: '8px', border: '1px solid #cbd5e1', boxSizing: 'border-box' }} />
                  {orderArticles.length > 1 && <button type="button" aria-label="Retirer cet article" onClick={() => { setOrderArticles((rows) => rows.filter((_, rowIndex) => rowIndex !== index)); if (index === 0) setSelectedOrderStock(null); }} style={{ border: 0, background: 'transparent', color: '#be123c', padding: 4 }}><Trash2 size={16} /></button>}
                  <input aria-label={`Couleur ou taille article ${index + 1}`} type="text" placeholder="Couleur / taille (facultatif)" value={item.produit_couleur} onChange={(e) => setOrderArticles((rows) => rows.map((row, rowIndex) => rowIndex === index ? { ...row, produit_couleur: e.target.value } : row))} style={{ gridColumn: '1 / -1', width: '100%', minWidth: 0, padding: '8px', borderRadius: '8px', border: '1px solid #cbd5e1', boxSizing: 'border-box' }} />
                </div>
              ))}
              <button type="button" onClick={() => setOrderArticles((rows) => [...rows, { stock_id: '', quantite: 1, produit_couleur: '', montant: '' }])} style={{ border: '1px solid #bfdbfe', background: '#eff6ff', color: '#0369a1', borderRadius: 8, padding: '7px 10px', fontWeight: 700, fontSize: 11 }}><Plus size={14} /> Ajouter un article</button>
              {partnerStocksError && <button type="button" onClick={fetchPartnerStocks} style={{ marginLeft: 8, border: 0, background: 'none', color: '#be123c', fontSize: 11 }}>Réessayer le chargement du stock</button>}
              <div style={{ textAlign: 'right', marginTop: 8, fontWeight: 800, color: theme === 'dark' ? '#f1f5f9' : '#1e293b' }}>Total à encaisser : {orderArticles.reduce((sum, item) => sum + Number(item.montant || 0), 0).toLocaleString('fr-FR')} FCFA</div>
            </div>

            {/* Photo du produit / colis avec affichage automatique de l'article en stock */}
            <div style={{ marginBottom: '1.5rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                <label style={{ fontSize: '12px', fontWeight: '700', color: '#334155' }}>Photo du produit / colis</label>
                {selectedOrderStock?.photo_path && !orderPhoto && (
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, background: '#dcfce7', color: '#15803d', padding: '2px 8px', borderRadius: 6, fontSize: 11, fontWeight: 700 }}>
                    <Check size={12} /> Photo récupérée du stock
                  </span>
                )}
              </div>
              <div style={{ border: '2px dashed #cbd5e1', borderRadius: '10px', padding: '1rem', textAlign: 'center', background: '#f8fafc' }}>
                <input
                  type="file"
                  accept="image/*"
                  id="order-photo-input"
                  style={{ display: 'none' }}
                  onChange={(e) => setOrderPhoto(e.target.files[0] || null)}
                />
                <label htmlFor="order-photo-input" style={{ cursor: 'pointer', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '6px' }}>
                  {orderPhoto ? (
                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 }}>
                      <img
                        src={URL.createObjectURL(orderPhoto)}
                        alt="Aperçu importé"
                        style={{ maxHeight: 110, maxWidth: '100%', objectFit: 'contain', borderRadius: 8 }}
                      />
                      <span style={{ fontSize: '12px', fontWeight: '700', color: '#0284c7' }}>
                        {orderPhoto.name} (Cliquer pour remplacer)
                      </span>
                    </div>
                  ) : selectedOrderStock?.photo_path ? (
                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 }}>
                      <ProductImage
                        src={selectedOrderStock.photo_path}
                        alt={selectedOrderStock.nom_produit}
                        style={{ maxHeight: 110, maxWidth: '100%', objectFit: 'contain', borderRadius: 8, background: '#fff', border: '1px solid #e2e8f0', padding: 4 }}
                      />
                      <span style={{ fontSize: '12px', fontWeight: '700', color: '#0284c7' }}>
                        Photo de « {selectedOrderStock.nom_produit} » chargée automatiquement
                      </span>
                      <small style={{ fontSize: '10px', color: '#64748b' }}>Cliquer pour importer une autre photo spécifique à ce colis si nécessaire</small>
                    </div>
                  ) : (
                    <>
                      <Upload size={22} color="#64748b" />
                      <span style={{ fontSize: '12px', fontWeight: '700', color: '#0284c7' }}>
                        Importer une image du produit
                      </span>
                      <small style={{ fontSize: '10px', color: '#94a3b8' }}>PNG, JPG jusqu’à 5 Mo</small>
                    </>
                  )}
                </label>
              </div>
            </div>

            <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end' }}>
              <button
                type="button"
                onClick={() => setModalType(null)}
                style={{ padding: '9px 16px', borderRadius: '8px', border: '1px solid #cbd5e1', background: '#fff', color: '#475569', fontWeight: '700', cursor: 'pointer' }}
              >
                Annuler
              </button>
              <button
                type="submit"
                disabled={submitting}
                style={{ padding: '9px 22px', borderRadius: '8px', border: 'none', background: '#ed174d', color: '#fff', fontWeight: '700', cursor: 'pointer' }}
              >
                {submitting ? "Enregistrement..." : "Créer la commande"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal 2 : Création d'une expédition */}
      {modalType === "expedition" && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.7)', backdropFilter: 'blur(4px)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem' }}>
          <form
            onSubmit={handleCreateExpedition}
            style={{ background: '#ffffff', borderRadius: '16px', maxWidth: '540px', width: '100%', maxHeight: '90vh', overflowY: 'auto', padding: '1.75rem', boxShadow: '0 20px 25px -5px rgba(0,0,0,0.2)' }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <div style={{ width: '40px', height: '40px', borderRadius: '10px', background: '#e0f2fe', color: '#0284c7', display: 'grid', placeItems: 'center' }}>
                  <Truck size={22} />
                </div>
                <div>
                  <h3 style={{ margin: 0, fontSize: '1.2rem', fontWeight: '800', color: '#1e293b' }}>Création d'une expédition</h3>
                  <small style={{ color: '#64748b', fontSize: '11px' }}>Expédition régionale fret inter-villes</small>
                </div>
              </div>
              <button type="button" onClick={() => setModalType(null)} style={{ background: 'none', border: 'none', color: '#94a3b8', cursor: 'pointer' }}>
                <X size={20} />
              </button>
            </div>

            {successMsg && (
              <div style={{ background: '#dcfce7', color: '#15803d', padding: '10px 14px', borderRadius: '8px', fontSize: '13px', fontWeight: '700', marginBottom: '1rem' }}>
                ✓ {successMsg}
              </div>
            )}

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', marginBottom: '12px' }}>
              <div>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: '700', color: '#334155', marginBottom: '4px' }}>Nom & prénom expéditeur (facultatif)</label>
                <input
                  type="text"
                  value={expeditionForm.nom_expediteur}
                  onChange={(e) => setExpeditionForm({ ...expeditionForm, nom_expediteur: e.target.value })}
                  placeholder="Votre nom"
                  style={{ width: '100%', padding: '9px 12px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '13px', boxSizing: 'border-box' }}
                />
              </div>
              <div>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: '700', color: '#334155', marginBottom: '4px' }}>Téléphone expéditeur *</label>
                <input
                  type="tel"
                  required
                  value={expeditionForm.telephone_expediteur}
                  onChange={(e) => setExpeditionForm({ ...expeditionForm, telephone_expediteur: e.target.value })}
                  placeholder="+237 6..."
                  style={{ width: '100%', padding: '9px 12px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '13px', boxSizing: 'border-box' }}
                />
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', marginBottom: '12px' }}>
              <div>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: '700', color: '#334155', marginBottom: '4px' }}>Nom & prénom destinataire *</label>
                <input
                  type="text"
                  required
                  value={expeditionForm.nom_destinataire}
                  onChange={(e) => setExpeditionForm({ ...expeditionForm, nom_destinataire: e.target.value })}
                  placeholder="Destinataire"
                  style={{ width: '100%', padding: '9px 12px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '13px', boxSizing: 'border-box' }}
                />
              </div>
              <div>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: '700', color: '#334155', marginBottom: '4px' }}>Téléphone destinataire *</label>
                <input
                  type="tel"
                  required
                  value={expeditionForm.telephone_destinataire}
                  onChange={(e) => setExpeditionForm({ ...expeditionForm, telephone_destinataire: e.target.value })}
                  placeholder="+237 6..."
                  style={{ width: '100%', padding: '9px 12px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '13px', boxSizing: 'border-box' }}
                />
              </div>
            </div>

            <div style={{ marginBottom: '12px' }}>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: '700', color: '#334155', marginBottom: '4px' }}>Ville de destination *</label>
              <input
                type="text"
                required
                value={expeditionForm.ville}
                onChange={(e) => setExpeditionForm({ ...expeditionForm, ville: e.target.value })}
                placeholder="Yaoundé / Bafoussam / Kribi"
                style={{ width: '100%', padding: '9px 12px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '13px', boxSizing: 'border-box' }}
              />
            </div>

            <label style={{ display: 'block', fontSize: '12px', fontWeight: '700', color: '#334155', marginBottom: '12px' }}>Date souhaitée d’expédition (facultatif)
              <input type="date" value={expeditionForm.date_souhaitee} onChange={(e) => setExpeditionForm({ ...expeditionForm, date_souhaitee: e.target.value })} style={{ display: 'block', width: '100%', marginTop: 5, padding: '9px 12px', borderRadius: 8, border: '1px solid #cbd5e1', boxSizing: 'border-box' }} />
            </label>
            <label style={{ display: 'block', fontSize: '12px', fontWeight: '700', color: '#334155', marginBottom: '12px' }}>Heure souhaitée d’expédition (facultatif)
              <input type="time" value={expeditionForm.heure_souhaitee} onChange={(e) => setExpeditionForm({ ...expeditionForm, heure_souhaitee: e.target.value })} style={{ display: 'block', width: '100%', marginTop: 5, padding: '9px 12px', borderRadius: 8, border: '1px solid #cbd5e1', boxSizing: 'border-box' }} />
            </label>

            {/* Articles à expédier (Sélection multiple d'articles) */}
            <div style={{ marginBottom: '14px' }}>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: '700', color: '#334155', marginBottom: '7px' }}>
                Articles à expédier *
              </label>
              {expeditionArticles.map((item, index) => (
                <div key={`exp-item-${index}`} style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 2fr) minmax(65px, .7fr) minmax(90px, 1fr) auto', gap: '7px', marginBottom: '8px', alignItems: 'center' }}>
                  <select
                    required
                    aria-label={`Article expédition ${index + 1}`}
                    value={item.stock_id}
                    onChange={(e) => {
                      const stock = partnerStocks.find((entry) => String(entry.id) === e.target.value);
                      setExpeditionArticles((rows) => rows.map((row, rowIndex) => rowIndex === index ? {
                        ...row,
                        stock_id: e.target.value,
                        type_colis: stock?.nom_produit || row.type_colis,
                        valeur: stock?.prix_unitaire ? String(Math.round(Number(stock.prix_unitaire) * Number(row.quantite || 1))) : row.valeur,
                      } : row));
                      if (index === 0) setSelectedExpeditionStock(stock || null);
                    }}
                    style={{ width: '100%', minWidth: 0, padding: '9px 8px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '12px', background: '#fff' }}
                  >
                    <option value="">{partnerStocksLoading ? 'Chargement…' : 'Choisir un article'}</option>
                    {partnerStocks.filter((stock) => Number(stock.quantite_disponible) > 0).map((stock) => (
                      <option key={stock.id} value={stock.id}>
                        {stock.nom_produit} · {stock.quantite_disponible} dispo
                      </option>
                    ))}
                  </select>

                  <input
                    aria-label={`Quantité article ${index + 1}`}
                    type="number"
                    min="1"
                    max={partnerStocks.find((stock) => String(stock.id) === String(item.stock_id))?.quantite_disponible || undefined}
                    required
                    value={item.quantite}
                    onChange={(e) => {
                      const q = e.target.value;
                      setExpeditionArticles((rows) => rows.map((row, rowIndex) => {
                        if (rowIndex !== index) return row;
                        const stock = partnerStocks.find((s) => String(s.id) === String(row.stock_id));
                        const autoVal = stock?.prix_unitaire ? String(Math.round(Number(stock.prix_unitaire) * Number(q || 1))) : row.valeur;
                        return { ...row, quantite: q, valeur: autoVal };
                      }));
                    }}
                    style={{ width: '100%', minWidth: 0, padding: '9px 7px', borderRadius: '8px', border: '1px solid #cbd5e1', boxSizing: 'border-box' }}
                  />

                  <input
                    aria-label={`Valeur déclarée article ${index + 1}`}
                    type="number"
                    min="0"
                    placeholder="Valeur FCFA"
                    value={item.valeur}
                    onChange={(e) => setExpeditionArticles((rows) => rows.map((row, rowIndex) => rowIndex === index ? { ...row, valeur: e.target.value } : row))}
                    style={{ width: '100%', minWidth: 0, padding: '9px 7px', borderRadius: '8px', border: '1px solid #cbd5e1', boxSizing: 'border-box' }}
                  />

                  {expeditionArticles.length > 1 && (
                    <button
                      type="button"
                      aria-label="Retirer cet article"
                      onClick={() => {
                        setExpeditionArticles((rows) => rows.filter((_, rowIndex) => rowIndex !== index));
                        if (index === 0) setSelectedExpeditionStock(null);
                      }}
                      style={{ border: 0, background: 'transparent', color: '#be123c', padding: 4, cursor: 'pointer' }}
                    >
                      <Trash2 size={16} />
                    </button>
                  )}

                  <input
                    aria-label={`Désignation colis ${index + 1}`}
                    type="text"
                    placeholder="Désignation / Type de colis (facultatif si article du stock)"
                    value={item.type_colis}
                    onChange={(e) => setExpeditionArticles((rows) => rows.map((row, rowIndex) => rowIndex === index ? { ...row, type_colis: e.target.value } : row))}
                    style={{ gridColumn: '1 / -1', width: '100%', minWidth: 0, padding: '8px', borderRadius: '8px', border: '1px solid #cbd5e1', boxSizing: 'border-box', fontSize: '12px' }}
                  />
                </div>
              ))}

              <button
                type="button"
                onClick={() => setExpeditionArticles((rows) => [...rows, { stock_id: '', quantite: 1, type_colis: '', valeur: '' }])}
                style={{ border: '1px solid #bfdbfe', background: '#eff6ff', color: '#0369a1', borderRadius: 8, padding: '7px 10px', fontWeight: 700, fontSize: 11, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
              >
                <Plus size={14} /> Ajouter un article
              </button>

              {expeditionArticles.some((item) => item.stock_id) && <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 10 }}>
                {expeditionArticles.filter((item) => item.stock_id).map((item, index) => {
                  const stock = partnerStocks.find((entry) => String(entry.id) === String(item.stock_id));
                  return <div key={`${item.stock_id}-${index}`} style={{ display: 'flex', alignItems: 'center', gap: 7, padding: '5px 8px', border: '1px solid #e2e8f0', borderRadius: 8, background: '#f8fafc', fontSize: 11 }}>
                    {stock?.photo_path ? <ProductImage src={stock.photo_path} alt={stock.nom_produit} style={{ width: 38, height: 38, objectFit: 'cover', borderRadius: 5 }} /> : <Package size={18} color="#64748b" />}
                    <span>{stock?.nom_produit || item.type_colis} × {item.quantite || 1}</span>
                  </div>;
                })}
              </div>}

              {partnerStocksError && (
                <button type="button" onClick={fetchPartnerStocks} style={{ marginLeft: 8, border: 0, background: 'none', color: '#be123c', fontSize: 11, cursor: 'pointer' }}>
                  Réessayer le chargement du stock
                </button>
              )}

              <div style={{ textAlign: 'right', marginTop: 8, fontWeight: 800, color: theme === 'dark' ? '#f1f5f9' : '#1e293b' }}>
                Total valeur déclarée : {expeditionArticles.reduce((sum, item) => sum + Number(item.valeur || 0), 0).toLocaleString('fr-FR')} FCFA
              </div>
            </div>

            {/* Photo de l'expédition avec pré-visualisation automatique du stock */}
            <div style={{ marginBottom: '1.5rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                <label style={{ fontSize: '12px', fontWeight: '700', color: '#334155' }}>Photo du colis / fret</label>
                {selectedExpeditionStock?.photo_path && !expeditionPhoto && (
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, background: '#dcfce7', color: '#15803d', padding: '2px 8px', borderRadius: 6, fontSize: 11, fontWeight: 700 }}>
                    <Check size={12} /> Photo récupérée du stock
                  </span>
                )}
              </div>
              <div style={{ border: '2px dashed #cbd5e1', borderRadius: '10px', padding: '1rem', textAlign: 'center', background: '#f8fafc' }}>
                <input
                  type="file"
                  accept="image/*"
                  id="expedition-photo-upload"
                  style={{ display: 'none' }}
                  onChange={(e) => setExpeditionPhoto(e.target.files[0] || null)}
                />
                <label htmlFor="expedition-photo-upload" style={{ cursor: 'pointer', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '6px' }}>
                  {expeditionPhoto ? (
                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 }}>
                      <img
                        src={URL.createObjectURL(expeditionPhoto)}
                        alt="Aperçu expédition"
                        style={{ maxHeight: 110, maxWidth: '100%', objectFit: 'contain', borderRadius: 8 }}
                      />
                      <span style={{ fontSize: '12px', fontWeight: '700', color: '#0284c7' }}>
                        {expeditionPhoto.name} (Cliquer pour remplacer)
                      </span>
                    </div>
                  ) : selectedExpeditionStock?.photo_path ? (
                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 }}>
                      <ProductImage
                        src={selectedExpeditionStock.photo_path}
                        alt={selectedExpeditionStock.nom_produit}
                        style={{ maxHeight: 110, maxWidth: '100%', objectFit: 'contain', borderRadius: 8, background: '#fff', border: '1px solid #e2e8f0', padding: 4 }}
                      />
                      <span style={{ fontSize: '12px', fontWeight: '700', color: '#0284c7' }}>
                        Photo de « {selectedExpeditionStock.nom_produit} » chargée automatiquement
                      </span>
                      <small style={{ fontSize: '10px', color: '#64748b' }}>Cliquer pour importer une autre photo pour cette expédition si nécessaire</small>
                    </div>
                  ) : (
                    <>
                      <Upload size={22} color="#64748b" />
                      <span style={{ fontSize: '12px', fontWeight: '700', color: '#0284c7' }}>
                        Importer une photo du colis
                      </span>
                      <small style={{ fontSize: '10px', color: '#94a3b8' }}>PNG, JPG jusqu’à 5 Mo</small>
                    </>
                  )}
                </label>
              </div>
            </div>

            <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end' }}>
              <button
                type="button"
                onClick={() => setModalType(null)}
                style={{ padding: '9px 16px', borderRadius: '8px', border: '1px solid #cbd5e1', background: '#fff', color: '#475569', fontWeight: '700', cursor: 'pointer' }}
              >
                Annuler
              </button>
              <button
                type="submit"
                disabled={submitting}
                style={{ padding: '9px 22px', borderRadius: '8px', border: 'none', background: '#0284c7', color: '#fff', fontWeight: '700', cursor: 'pointer' }}
              >
                {submitting ? "Enregistrement..." : "Créer l'expédition"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal 3 : Modifier une commande en cours */}
      {editingOrder && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 1400, background: 'rgba(15,23,42,0.6)', display: 'grid', placeItems: 'center', padding: '16px' }}>
          <form
            onSubmit={handleSaveOrderEdit}
            style={{ width: 'min(520px, 95vw)', background: '#fff', borderRadius: '14px', padding: '1.5rem', boxShadow: '0 20px 40px rgba(0,0,0,0.2)' }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem', borderBottom: '1px solid #f1f5f9', paddingBottom: '0.75rem' }}>
              <div>
                <h3 style={{ margin: 0, fontSize: '17px', color: '#0f172a' }}>Modifier la commande</h3>
                <small style={{ color: '#0284c7', fontWeight: 'bold' }}>#{editingOrder.reference} • {editingOrder.produit_nom}</small>
              </div>
              <button type="button" onClick={() => setEditingOrder(null)} style={{ background: 'none', border: 'none', color: '#94a3b8', cursor: 'pointer' }}>
                <X size={20} />
              </button>
            </div>

            <div style={{ marginBottom: '1rem', background: '#eff6ff', padding: '10px 12px', borderRadius: '8px', border: '1px solid #bfdbfe' }}>
              <label style={{ display: 'block', fontSize: '13px', fontWeight: '800', color: '#1e40af', marginBottom: '4px' }}>
                Prix attendu / Montant à encaisser (FCFA) *
              </label>
              <input
                type="number"
                min="0"
                required
                value={editingOrder.montant}
                onChange={(e) => setEditingOrder({ ...editingOrder, montant: e.target.value })}
                style={{ width: '100%', padding: '10px 12px', borderRadius: '8px', border: '1px solid #93c5fd', fontSize: '16px', fontWeight: 'bold', color: '#1e3a8a', boxSizing: 'border-box' }}
              />
              <small style={{ color: '#3b82f6', fontSize: '11px', display: 'block', marginTop: '4px' }}>
                Ajustez le prix convenu avec le client pour que le livreur encaisse ce nouveau montant.
              </small>
            </div>

            <div style={{ marginBottom: '1rem' }}>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: '800', color: '#334155', marginBottom: 6 }}>Quantité(s) à livrer *</label>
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
                      style={{ width: '100%', padding: '8px 10px', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: 13, boxSizing: 'border-box' }}
                    />
                  </div>
                ))}
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', marginBottom: '1rem' }}>
              <div>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: '700', color: '#334155', marginBottom: '4px' }}>Nom du client (facultatif)</label>
                <input
                  type="text"
                  value={editingOrder.nom_destinataire}
                  onChange={(e) => setEditingOrder({ ...editingOrder, nom_destinataire: e.target.value })}
                  style={{ width: '100%', padding: '8px 10px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '13px', boxSizing: 'border-box' }}
                />
              </div>
              <div>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: '700', color: '#334155', marginBottom: '4px' }}>Téléphone client</label>
                <input
                  type="tel"
                  required
                  value={editingOrder.telephone_destinataire}
                  onChange={(e) => setEditingOrder({ ...editingOrder, telephone_destinataire: e.target.value })}
                  style={{ width: '100%', padding: '8px 10px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '13px', boxSizing: 'border-box' }}
                />
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', marginBottom: '1.25rem' }}>
              <div>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: '700', color: '#334155', marginBottom: '4px' }}>Ville</label>
                <input
                  type="text"
                  value={editingOrder.ville_destination}
                  onChange={(e) => setEditingOrder({ ...editingOrder, ville_destination: e.target.value })}
                  style={{ width: '100%', padding: '8px 10px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '13px', boxSizing: 'border-box' }}
                />
              </div>
              <div>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: '700', color: '#334155', marginBottom: '4px' }}>Adresse / Quartier (facultatif)</label>
                <input
                  type="text"
                  list="danni-delivery-places-edit"
                  value={editingOrder.adresse_livraison}
                  onChange={(e) => setEditingOrder({ ...editingOrder, adresse_livraison: e.target.value })}
                  style={{ width: '100%', padding: '8px 10px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '13px', boxSizing: 'border-box' }}
                />
                <datalist id="danni-delivery-places-edit">{deliveryPlaces.map((place) => <option key={`${place.arrondissement}-${place.nom}`} value={place.nom} />)}</datalist>
              </div>
            </div>

            <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end' }}>
              <button
                type="button"
                onClick={() => setEditingOrder(null)}
                style={{ padding: '9px 16px', borderRadius: '8px', border: '1px solid #cbd5e1', background: '#fff', color: '#475569', fontWeight: '700', cursor: 'pointer' }}
              >
                Annuler
              </button>
              <button
                type="submit"
                disabled={submitting}
                style={{ padding: '9px 20px', borderRadius: '8px', border: 'none', background: '#1d4ed8', color: '#fff', fontWeight: '700', cursor: 'pointer' }}
              >
                {submitting ? 'Enregistrement...' : 'Enregistrer les modifications'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal 4 : Fiche du livreur assigné */}
      {selectedDriverModal && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 1400, background: 'rgba(15,23,42,0.6)', display: 'grid', placeItems: 'center', padding: '16px' }}>
          <div style={{ width: 'min(450px, 95vw)', background: '#fff', borderRadius: '14px', padding: '1.5rem', boxShadow: '0 20px 40px rgba(0,0,0,0.2)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', borderBottom: '1px solid #f1f5f9', paddingBottom: '0.75rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <div style={{ width: '42px', height: '42px', borderRadius: '10px', background: '#e0f2fe', color: '#0369a1', display: 'grid', placeItems: 'center' }}>
                  <Bike size={24} />
                </div>
                <div>
                  <h3 style={{ margin: 0, fontSize: '17px', color: '#0f172a' }}>Livreur en charge</h3>
                  <small style={{ color: '#64748b' }}>Course #{selectedDriverModal.orderRef}</small>
                </div>
              </div>
              <button type="button" onClick={() => setSelectedDriverModal(null)} style={{ background: 'none', border: 'none', color: '#94a3b8', cursor: 'pointer' }}>
                <X size={20} />
              </button>
            </div>

            <div style={{ display: 'grid', gap: '12px', marginBottom: '1.5rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', padding: '10px 12px', background: '#f8fafc', borderRadius: '8px' }}>
                <span style={{ color: '#64748b', fontSize: '13px' }}>Nom complet</span>
                <b style={{ color: '#0f172a', fontSize: '14px' }}>{selectedDriverModal.driverName || selectedDriverModal.user?.nom || 'Livreur Danni Express'}</b>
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
                <b style={{ color: '#0f172a', fontSize: '13px' }}>{selectedDriverModal.driverMoto || selectedDriverModal.moto_matricule || 'Moto #04'} ({selectedDriverModal.type_vehicule || 'moto'})</b>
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

      {/* Navigation Mobile */}
      {invoicePreview && (
        <div role="dialog" aria-modal="true" aria-label="Aperçu de la facture" style={{ position: 'fixed', inset: 0, zIndex: 1500, background: 'rgba(15,23,42,.68)', display: 'grid', placeItems: 'center', padding: 20 }}>
          <section style={{ width: 'min(980px, 96vw)', height: 'min(88vh, 900px)', background: '#fff', borderRadius: 14, overflow: 'hidden', display: 'flex', flexDirection: 'column', boxShadow: '0 24px 70px rgba(0,0,0,.28)' }}>
            <header style={{ minHeight: 58, display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 16px', borderBottom: '1px solid #e2e8f0' }}>
              <strong style={{ color: '#15324f' }}>Aperçu de la facture</strong>
              <div style={{ display: 'flex', gap: 8 }}>
                <button type="button" onClick={() => document.getElementById('invoice-preview-frame')?.contentWindow?.print()} style={{ padding: '8px 12px', border: '1px solid #cbd5e1', borderRadius: 8, background: '#fff', cursor: 'pointer', fontWeight: 700 }}>Imprimer</button>
                <a href={invoicePreview.url} download={invoicePreview.filename} style={{ padding: '8px 12px', borderRadius: 8, background: '#e52b50', color: '#fff', textDecoration: 'none', fontWeight: 700 }}>Télécharger</a>
                <button type="button" onClick={() => setInvoicePreview(null)} aria-label="Fermer" style={{ width: 38, border: 0, borderRadius: 8, background: '#f1f5f9', cursor: 'pointer' }}><X size={18} /></button>
              </div>
            </header>
            <iframe id="invoice-preview-frame" title="Facture Danni Express" src={invoicePreview.url} style={{ width: '100%', flex: 1, border: 0 }} />
          </section>
        </div>
      )}
      {invoiceLoading && <div role="status" style={{ position: 'fixed', bottom: 24, right: 24, zIndex: 1300, background: '#15324f', color: '#fff', padding: '10px 14px', borderRadius: 8 }}>Chargement de la facture…</div>}

      {!embedded && (
        <DashboardMobileTools
          items={[
            { icon: LayoutDashboard, label: 'Accueil', onClick: onBack },
            { icon: Truck, label: 'Commandes', active: true, onClick: () => window.scrollTo({ top: 0, behavior: 'smooth' }) },
            { icon: Package, label: 'Stock', onClick: () => onNavigate('stock') },
            { icon: CirclePlus, label: 'Créer', onClick: () => setModalType('order') },
          ]}
        />
      )}
    </div>
  );
}
