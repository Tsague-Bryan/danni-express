import React, { useEffect, useMemo, useState } from "react";
import { useOutsideClick } from "../hooks/useOutsideClick";
import { appConfirm, appPrompt } from '../services/appDialog';
import {
  ArrowDownToLine,
  ArrowUpToLine,
  Bell,
  Box,
  Boxes,
  Check,
  ChevronDown,
  CirclePlus,
  Clock3,
  Edit2,
  Image,
  LayoutDashboard,
  Menu,
  MessageSquare,
  Package,
  Plus,
  RefreshCw,
  Search,
  Settings,
  Truck,
  Upload,
  X,
} from "lucide-react";
import { PartnerSidebar } from "../components/PartnerSidebar";
import { useAuth } from "../context/AuthContext";
import api from "../services/api";
import { DashboardMobileTools } from "../components/DashboardMobileTools";
import { useSocket } from "../context/SocketContext";
import { useNotificationSound } from "../hooks/useNotificationSound";
import { NotificationSoundButton } from "../components/NotificationSoundButton";
import { ProductImage } from "../components/ProductImage";
import { ImageUploadField } from "../components/ImageUploadField";
import "../styles/partner-stock.css";

const localDateInputValue = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
};

export function PartnerStock({ onBack, onNavigate, theme, onToggleTheme, onLogout, embedded = false }) {
  const { user } = useAuth();
  const { socket } = useSocket();
  const { enabled: soundEnabled, toggle: toggleSound } = useNotificationSound(socket, ['stock_mis_a_jour', 'statut_livraison_change', 'statut_ramassage_change', 'ramassage_attribue', 'livraison_attribuee', 'nouvelle_notification']);

  const [stocks, setStocks] = useState([]);
  const [ramassages, setRamassages] = useState([]);
  const [deliveryPlaces, setDeliveryPlaces] = useState([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [profileOpen, setProfileOpen] = useState(false);
  const profileMenuRef = useOutsideClick(profileOpen, () => setProfileOpen(false));
  const [modalOpen, setModalOpen] = useState(false);
  const [replenishingStockId, setReplenishingStockId] = useState(null);
  const [directDeliveryOpen, setDirectDeliveryOpen] = useState(false);
  const [directSubmitting, setDirectSubmitting] = useState(false);
  const [directPhoto, setDirectPhoto] = useState(null);
  const [directForm, setDirectForm] = useState({
    nom_destinataire: '', telephone_destinataire: '', ville_destination: 'Douala',
    adresse_livraison: '', produit_nom: '', quantite: 1, montant: '', date_souhaitee: '', heure_souhaitee: '',
  });
  const normalizeDeliveryPlace = (value) => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLocaleLowerCase('fr');
  const selectedDirectPlace = deliveryPlaces.find((place) => normalizeDeliveryPlace(place.nom) === normalizeDeliveryPlace(directForm.adresse_livraison));
  const [editingPriceId, setEditingPriceId] = useState(null);
  const [newPrice, setNewPrice] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState("");

  // Formulaire Nouveau stock (Ramassage)
  const [form, setForm] = useState({
    nom_produit: "",
    telephone: user?.partenaire?.telephone || user?.telephone || "",
    ville: "",
    quantite: "",
    nature_stock: "",
    date_ramassage: localDateInputValue(),
    heure_ramassage: "10:00",
  });
  const [pickupItems, setPickupItems] = useState([{ nom_produit: '', quantite: '', nature_stock: '', photo: null }]);

  const fetchStockData = async () => {
    setLoading(true);
    try {
      const [stockRes, ramassageRes, placesRes] = await Promise.all([
        api.get('/partenaire/stocks'),
        api.get('/partenaire/ramassages'),
        api.get('/partenaire/lieux-livraison').catch(() => ({ data: [] })),
      ]);
      setDeliveryPlaces(Array.isArray(placesRes.data) ? placesRes.data : []);

      if (Array.isArray(stockRes.data?.stocks)) {
        const recentFirst = [...stockRes.data.stocks].sort((a, b) => {
          const dateA = new Date(a.updated_at || a.created_at || 0).getTime();
          const dateB = new Date(b.updated_at || b.created_at || 0).getTime();
          return dateB - dateA || new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime();
        });
        setStocks(recentFirst);
      }
      if (Array.isArray(ramassageRes.data)) {
        setRamassages(ramassageRes.data);
      }
    } catch (err) {
      console.error("Erreur chargement stock:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchStockData();
  }, []);

  useEffect(() => {
    let timer;
    const refreshAtNextDay = () => {
      const nextDay = new Date();
      nextDay.setHours(24, 0, 2, 0);
      timer = window.setTimeout(() => {
        fetchStockData();
        refreshAtNextDay();
      }, Math.max(1000, nextDay.getTime() - Date.now()));
    };
    refreshAtNextDay();
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!socket) return undefined;
    const refresh = () => fetchStockData();
    socket.on('stock_mis_a_jour', refresh);
    // Une modification de commande change la quantité engagée affichée au-dessus
    // du stock (quantite_en_cours_jour), même si le stock physique reste intact.
    socket.on('livraison_mise_a_jour', refresh);
    socket.on('statut_livraison_change', refresh);
    socket.on('livraison_creee', refresh);
    socket.on('statut_ramassage_change', refresh);
    socket.on('ramassage_attribue', refresh);
    return () => {
      socket.off('stock_mis_a_jour', refresh);
      socket.off('livraison_mise_a_jour', refresh);
      socket.off('statut_livraison_change', refresh);
      socket.off('livraison_creee', refresh);
      socket.off('statut_ramassage_change', refresh);
      socket.off('ramassage_attribue', refresh);
    };
  }, [socket]);

  // Nouveau stock / demande de ramassage
  const handleCreatePickup = async (e) => {
    e.preventDefault();
    setMessage("");

    const validItems = pickupItems.map((item) => ({ ...item, quantite: parseInt(item.quantite, 10) }));
    if (!validItems.length || validItems.some((item) => !item.nom_produit.trim() || !Number.isInteger(item.quantite) || item.quantite <= 0)) {
      alert("Renseignez le nom et une quantité valide pour chaque produit.");
      return;
    }
    if (validItems.filter((item) => item.photo).length > 8) {
      alert("Vous pouvez joindre une photo à huit produits maximum par demande.");
      return;
    }
    setSubmitting(true);
    try {
      const formData = new FormData();
      formData.append("telephone", form.telephone);
      formData.append("ville", form.ville || 'Douala');
      if (form.date_ramassage) formData.append("date_ramassage", form.date_ramassage);
      if (form.heure_ramassage) formData.append("heure_ramassage", form.heure_ramassage);
      if (replenishingStockId) formData.append("stock_id", String(replenishingStockId));
      let photoIndex = 0;
      const articlesPayload = validItems.map(({ nom_produit, quantite, nature_stock, photo }) => ({ nom_produit: nom_produit.trim(), quantite, nature_stock, photo_index: photo ? photoIndex++ : null }));
      formData.set("articles", JSON.stringify(articlesPayload));
      validItems.forEach((item) => { if (item.photo) formData.append("photos", item.photo); });

      await api.post('/partenaire/ramassages', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });

      setMessage(replenishingStockId ? "Demande de réapprovisionnement envoyée. La quantité sera ajoutée à ce stock après validation magasin." : "Demande de ramassage enregistrée ! Nos équipes viendront récupérer le stock.");
      await fetchStockData();
      setTimeout(() => {
        setModalOpen(false);
        setReplenishingStockId(null);
        setMessage("");
        setForm({
          nom_produit: "",
          telephone: user?.partenaire?.telephone || user?.telephone || "",
          ville: "",
          quantite: "",
          nature_stock: "",
          date_ramassage: localDateInputValue(),
          heure_ramassage: "10:00",
        });
        setPickupItems([{ nom_produit: '', quantite: '', nature_stock: '', photo: null }]);
      }, 1500);
    } catch (err) {
      alert(err.response?.data?.message || "Erreur lors de la déclaration du ramassage.");
    } finally {
      setSubmitting(false);
    }
  };

  const openReplenishment = (item) => {
    setReplenishingStockId(item.id);
    setPickupItems([{ nom_produit: item.nom_produit, quantite: '', nature_stock: item.description || item.nom_produit, photo: null }]);
    setForm({
      nom_produit: item.nom_produit,
      telephone: user?.partenaire?.telephone || user?.telephone || '',
      ville: user?.partenaire?.ville || 'Douala',
      quantite: '',
      nature_stock: item.description || item.nom_produit,
      date_ramassage: localDateInputValue(),
      heure_ramassage: '10:00',
    });
    setModalOpen(true);
  };

  const handleCreateDirectDelivery = async (e) => {
    e.preventDefault();
    setDirectSubmitting(true);
    try {
      const formData = new FormData();
      Object.entries(directForm).forEach(([key, value]) => formData.append(key, value));
      formData.append('mode_livraison', 'ramassage_direct');
      if (directPhoto) formData.append('photo', directPhoto);
      await api.post('/partenaire/livraisons', formData, { headers: { 'Content-Type': 'multipart/form-data' } });
      setDirectDeliveryOpen(false);
      setDirectPhoto(null);
      setDirectForm({ nom_destinataire: '', telephone_destinataire: '', ville_destination: 'Douala', adresse_livraison: '', produit_nom: '', quantite: 1, montant: '', date_souhaitee: '', heure_souhaitee: '' });
      setMessage('Demande de ramassage et livraison directe envoyée au dispatch.');
      window.setTimeout(() => setMessage(''), 5000);
    } catch (err) {
      alert(err.response?.data?.message || 'Erreur lors de la création de la livraison directe.');
    } finally {
      setDirectSubmitting(false);
    }
  };

  // Modifier le prix d'un produit depuis le tableau
  const handleSavePrice = async (id) => {
    const val = parseFloat(newPrice);
    if (isNaN(val) || val < 0) {
      alert("Le prix doit être un nombre positif.");
      return;
    }

    try {
      await api.put(`/partenaire/stocks/${id}/prix`, { prix_unitaire: val });
      setEditingPriceId(null);
      setNewPrice("");
      await fetchStockData();
    } catch (err) {
      alert(err.response?.data?.message || "Erreur lors de la mise à jour du prix.");
    }
  };

  const handleDeleteCompletedPickup = async (pickup) => {
    if (!await appConfirm(`Supprimer la demande de ramassage terminée pour « ${pickup.nom_produit} » ? Le magasin ne pourra plus la réceptionner.`)) return;
    try {
      const { data } = await api.delete(`/partenaire/ramassages/${pickup.id}`);
      setMessage(data?.message || 'Demande supprimée.');
      await fetchStockData();
      window.setTimeout(() => setMessage(''), 4000);
    } catch (err) {
      alert(err.response?.data?.message || 'Impossible de supprimer cette demande.');
    }
  };

  const filteredStocks = useMemo(() => {
    return stocks.filter((item) =>
      (item.nom_produit || '').toLowerCase().includes(query.toLowerCase())
    );
  }, [stocks, query]);

  // KPI Calculations (Image 3)
  const totalStockCount = stocks.reduce((sum, s) => sum + Number(s.reste ?? s.quantite_disponible ?? 0), 0);
  const totalSorties = stocks.reduce((sum, s) => sum + Number(s.sorties_total || s.quantite_livree || 0), 0);
  const ramassagesEnAttente = ramassages.filter((r) => r.statut === 'en_attente').length;

  const partnerName = user?.partenaire?.raison_sociale || user?.nom || "Partenaire Danni";
  const partnerInitials = partnerName.split(' ').map((n) => n[0]).join('').substring(0, 2).toUpperCase();

  return (
    <div className={`stock-page ${embedded ? 'embedded-view' : ''}`} style={{ minHeight: embedded ? 'auto' : '100vh', background: embedded ? 'transparent' : '#f8fafc' }}>
      {!embedded && <PartnerSidebar active="stock" onNavigate={onNavigate} />}
      {message && !modalOpen && !directDeliveryOpen && <div role="status" style={{ position: 'fixed', zIndex: 1200, top: 78, right: 24, padding: '12px 16px', borderRadius: 10, background: '#dcfce7', color: '#166534', boxShadow: '0 8px 24px #0f172a22', fontSize: 13, fontWeight: 700 }}>{message}</div>}

      {/* Topbar */}
      {!embedded && (
        <header className="stock-header" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 24px', height: '64px', background: '#ffffff', borderBottom: '1px solid #e2e8f0' }}>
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
      <main className="stock-main" style={{ padding: embedded ? '0' : '1.5rem 1.5rem 4rem' }}>
        {/* En-tête : Breadcrumb + Titre + Bouton Nouveau stock (Image 3) */}
        <section className="stock-intro" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '1rem', marginBottom: '1.5rem' }}>
          <div>
            <p style={{ margin: '0 0 6px 0', fontSize: '12px', color: '#64748b', fontWeight: '600' }}>
            </p>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
          <button
            onClick={() => { setReplenishingStockId(null); setPickupItems([{ nom_produit: '', quantite: '', nature_stock: '', photo: null }]); setForm({ nom_produit: "", telephone: user?.partenaire?.telephone || user?.telephone || "", ville: "", quantite: "", nature_stock: "", date_ramassage: localDateInputValue(), heure_ramassage: "10:00" }); setModalOpen(true); }}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '8px',
              padding: '12px 22px',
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
            + Nouveau stock
          </button>
          <button
            onClick={() => setDirectDeliveryOpen(true)}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 8, padding: '12px 18px', borderRadius: 10, border: '1px solid #0284c7', background: '#fff', color: '#0369a1', fontWeight: 700, fontSize: 13, cursor: 'pointer' }}
          >
            <Truck size={18} /> Ramassage + livraison directe
          </button>
          </div>
        </section>

        {/* 4 Cartes KPI (Image 3) */}
        <section className="partner-stock-kpis" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '1rem', marginBottom: '1.75rem' }}>
          {/* Card 1 */}
          <div style={{ background: '#ffffff', borderRadius: '14px', padding: '1.25rem', border: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div>
              <span style={{ fontSize: '11px', color: '#64748b', fontWeight: '700' }}>Produits référencés</span>
              <div style={{ fontSize: '28px', fontWeight: '850', color: '#1e293b', marginTop: '4px' }}>
                {stocks.length}
              </div>
            </div>
            <div style={{ width: '42px', height: '42px', borderRadius: '10px', background: '#fee2e2', color: '#dc2626', display: 'grid', placeItems: 'center' }}>
              <Boxes size={22} />
            </div>
          </div>

          {/* Card 2 */}
          <div style={{ background: '#ffffff', borderRadius: '14px', padding: '1.25rem', border: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div>
              <span style={{ fontSize: '11px', color: '#64748b', fontWeight: '700' }}>Quantité totale en stock</span>
              <div style={{ fontSize: '28px', fontWeight: '850', color: '#1e293b', marginTop: '4px' }}>
                {totalStockCount}
              </div>
            </div>
            <div style={{ width: '42px', height: '42px', borderRadius: '10px', background: '#e0f2fe', color: '#0284c7', display: 'grid', placeItems: 'center' }}>
              <Package size={22} />
            </div>
          </div>

          {/* Card 3 */}
          <div style={{ background: '#ffffff', borderRadius: '14px', padding: '1.25rem', border: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div>
              <span style={{ fontSize: '11px', color: '#64748b', fontWeight: '700' }}>Sorties ce mois</span>
              <div style={{ fontSize: '28px', fontWeight: '850', color: '#1e293b', marginTop: '4px' }}>
                {totalSorties}
              </div>
            </div>
            <div style={{ width: '42px', height: '42px', borderRadius: '10px', background: '#ffedd5', color: '#ea580c', display: 'grid', placeItems: 'center' }}>
              <ArrowDownToLine size={22} />
            </div>
          </div>

          {/* Card 4 */}
          <div style={{ background: '#ffffff', borderRadius: '14px', padding: '1.25rem', border: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div>
              <span style={{ fontSize: '11px', color: '#64748b', fontWeight: '700' }}>Ramassages en attente</span>
              <div style={{ fontSize: '28px', fontWeight: '850', color: '#1e293b', marginTop: '4px' }}>
                {ramassagesEnAttente < 10 ? `0${ramassagesEnAttente}` : ramassagesEnAttente}
              </div>
            </div>
            <div style={{ width: '42px', height: '42px', borderRadius: '10px', background: '#f3e8ff', color: '#9333ea', display: 'grid', placeItems: 'center' }}>
              <Clock3 size={22} />
            </div>
          </div>
        </section>

        {/* Tableau Inventaire & mouvements (Image 3) */}
        <section style={{ background: '#ffffff', borderRadius: '16px', border: '1px solid #e2e8f0', overflow: 'hidden', boxShadow: '0 1px 3px rgba(0,0,0,0.05)' }}>
          {/* Header du tableau */}
          <div style={{ padding: '1.25rem 1.5rem', borderBottom: '1px solid #e2e8f0', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '1rem' }}>
            <div>
              <h2 style={{ margin: 0, fontSize: '18px', fontWeight: '800', color: '#1e293b' }}>
                Inventaire & mouvements
              </h2>
              <p style={{ margin: '4px 0 0 0', fontSize: '12px', color: '#64748b' }}>
                Mise à jour en temps réel des mouvements Danni Express.
              </p>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '8px', padding: '6px 12px', width: '250px' }}>
              <Search size={16} color="#94a3b8" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Rechercher un produit..."
                style={{ border: 'none', background: 'transparent', outline: 'none', fontSize: '12px', width: '100%' }}
              />
            </div>
          </div>

          {/* Tableau */}
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', minWidth: '950px' }}>
              <thead>
                <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0', color: '#64748b', fontSize: '11px', fontWeight: '800', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                  <th style={{ padding: '14px 18px' }}>NOM & IMAGE</th>
                  <th style={{ padding: '14px 18px' }}>QUANTITÉ EN STOCK</th>
                  <th style={{ padding: '14px 18px' }}>SORTIE</th>
                  <th style={{ padding: '14px 18px' }}>ENTRÉE</th>
                  <th style={{ padding: '14px 18px' }}>RESTE</th>
                  <th style={{ padding: '14px 18px', textAlign: 'center' }}>RÉAPPROVISIONNER</th>
                </tr>
              </thead>
              <tbody>
                {filteredStocks.length === 0 ? (
                  <tr>
                    <td colSpan="6" style={{ textAlign: 'center', padding: '3.5rem 1rem', color: '#94a3b8' }}>
                      {loading ? "Chargement des stocks..." : "Aucun article en stock pour le moment. Cliquez sur 'Nouveau stock' pour programmer un ramassage."}
                    </td>
                  </tr>
                ) : (
                  filteredStocks.map((item) => {
                    const initialLetter = item.nom_produit ? item.nom_produit.charAt(0).toUpperCase() : 'P';
                    const hasPhoto = Boolean(item.photo_path);

                    return (
                      <tr key={item.id} style={{ borderBottom: '1px solid #f1f5f9', fontSize: '13px' }}>
                        {/* 1. NOM & IMAGE */}
                        <td style={{ padding: '14px 18px' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                            {hasPhoto ? (
                              <ProductImage
                                src={item.photo_path}
                                alt={item.nom_produit}
                                fallback={<div style={{ width: '40px', height: '40px', borderRadius: '10px', background: '#fee2e2', color: '#dc2626', fontWeight: '800', fontSize: '16px', display: 'grid', placeItems: 'center' }}>{initialLetter}</div>}
                                style={{ width: '40px', height: '40px', borderRadius: '10px', objectFit: 'cover', border: '1px solid #e2e8f0' }}
                              />
                            ) : (
                              <div style={{
                                width: '40px',
                                height: '40px',
                                borderRadius: '10px',
                                background: '#fee2e2',
                                color: '#dc2626',
                                fontWeight: '800',
                                fontSize: '16px',
                                display: 'grid',
                                placeItems: 'center',
                              }}>
                                {initialLetter}
                              </div>
                            )}
                            <div>
                              <b style={{ color: '#1e293b', fontSize: '14px', display: 'block' }}>
                                {item.nom_produit}
                              </b>
                              <small style={{ color: '#94a3b8', fontSize: '11px' }}>
                                SKU #{item.id}
                              </small>
                            </div>
                          </div>
                        </td>

                        {/* 2. QUANTITÉ EN STOCK */}
                        <td style={{ padding: '14px 18px' }}>
                          <b style={{ fontSize: '14px', color: '#1e293b' }}>
                            {item.quantite_disponible || item.reste || 0}
                          </b>{' '}
                          <span style={{ color: '#64748b', fontSize: '12px' }}>unités</span>
                          {Number(item.quantite_en_cours_jour) > 0 && <sup title={`${item.quantite_en_cours_jour} unité(s) engagée(s) dans des courses du jour; elles seront déduites à la livraison.`} style={{ marginLeft: 5, color: '#d97706', fontSize: 10, fontWeight: 800, verticalAlign: 'super' }}>−{item.quantite_en_cours_jour}</sup>}
                        </td>

                        {/* 3. SORTIE */}
                        <td style={{ padding: '14px 18px' }}>
                          <div style={{ color: '#ef4444', fontWeight: '800', fontSize: '14px' }}>
                            - {item.sorties_total || item.quantite_livree || 0}
                          </div>
                          <div style={{ fontSize: '10px', color: '#94a3b8', marginTop: '2px' }}>
                            {item.derniere_sortie_date
                              ? new Date(item.derniere_sortie_date).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })
                              : 'Aucune sortie'}
                          </div>
                        </td>

                        {/* 4. ENTRÉE */}
                        <td style={{ padding: '14px 18px' }}>
                          <div style={{ color: '#10b981', fontWeight: '800', fontSize: '14px' }}>
                            + {item.entrees_total || item.quantite_initiale || 0}
                          </div>
                          <div style={{ fontSize: '10px', color: '#94a3b8', marginTop: '2px' }}>
                            {item.derniere_entree_date
                              ? new Date(item.derniere_entree_date).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })
                              : new Date(item.created_at).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })}
                          </div>
                        </td>

                        {/* 5. RESTE */}
                        <td style={{ padding: '14px 18px' }}>
                          <div style={{ color: '#10b981', fontWeight: '850', fontSize: '15px' }}>
                            {item.reste !== undefined ? item.reste : item.quantite_disponible || 0}
                          </div>
                          <div style={{ fontSize: '10px', color: '#64748b' }}>unités restantes</div>
                        </td>

                        <td style={{ padding: '14px 18px', textAlign: 'center' }}>
                          <button type="button" onClick={() => openReplenishment(item)} title={`Réapprovisionner ${item.nom_produit}`} aria-label={`Réapprovisionner ${item.nom_produit}`} style={{ width: 34, height: 34, display: 'inline-grid', placeItems: 'center', border: 0, borderRadius: '50%', background: '#059669', color: '#fff', cursor: 'pointer', boxShadow: '0 2px 6px #05966940' }}>
                            <Plus size={19} />
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>

        {/* Section Ramassages en attente */}
        {ramassages.length > 0 && (
          <section style={{ marginTop: '2rem', background: '#ffffff', borderRadius: '16px', border: '1px solid #e2e8f0', padding: '1.25rem 1.5rem' }}>
            <h3 style={{ margin: '0 0 1rem 0', fontSize: '15px', fontWeight: '800', color: '#1e293b' }}>
              Suivi des demandes de ramassage de stock
            </h3>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '1rem' }}>
              {ramassages.map((r) => (
                <div key={r.id} style={{ border: '1px solid #e2e8f0', borderRadius: '10px', padding: '12px 14px', background: '#f8fafc' }}>
                  {r.photo_path && (!Array.isArray(r.articles) || r.articles.length <= 1) && <ProductImage src={r.photo_path} alt={r.nom_produit || 'Article à ramasser'} style={{ width: '100%', height: 150, objectFit: 'contain', background: '#fff', borderRadius: 8, marginBottom: 10 }} />}
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                    <b style={{ color: '#1e293b', fontSize: '13px' }}>{r.nom_produit}</b>
                    <span style={{
                      padding: '2px 8px',
                      borderRadius: '12px',
                      fontSize: '10px',
                      fontWeight: '700',
                      background: r.statut === 'refusee' || r.statut === 'annule' ? '#ffe4e6' : r.stock_cree || r.statut === 'ramasse' ? '#dcfce7' : '#fef3c7',
                      color: r.statut === 'refusee' || r.statut === 'annule' ? '#be123c' : r.stock_cree || r.statut === 'ramasse' ? '#15803d' : '#b45309',
                    }}>
                      {r.statut === 'refusee' ? '× Réception refusée' : r.statut === 'annule' ? '× Ramassage annulé' : r.stock_cree ? '✓ En magasin' : r.statut === 'ramasse' ? '● Ramassé · contrôle magasin en attente' : r.livreur_id ? '● Attribué au livreur' : '● En attente du dispatch'}
                    </span>
                  </div>
                  <div style={{ fontSize: '12px', color: '#64748b', margin: '4px 0' }}>
                    Quantité : <b>{r.quantite} unités</b>
                  </div>
                  {Array.isArray(r.articles) && r.articles.length > 1 && <div style={{ display: 'grid', gap: 6, margin: '8px 0' }}>{r.articles.map((article, index) => <div key={`${r.id}-item-${index}`} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: 6, borderRadius: 7, background: '#fff' }}>{article.photo_path ? <ProductImage src={article.photo_path} alt={article.nom_produit} style={{ width: 38, height: 38, objectFit: 'cover', borderRadius: 5 }} /> : <Package size={18} color="#64748b" />}<span style={{ fontSize: 11, color: '#334155' }}>{article.nom_produit} · {article.quantite} unité(s)</span></div>)}</div>}
                  <div style={{ fontSize: '12px', color: '#0f766e', fontWeight: 700, margin: '4px 0' }}>
                    Tarif de livraison : {r.frais_ramassage != null ? `${Number(r.frais_ramassage).toLocaleString('fr-FR')} FCFA${r.frais_ramassage_encaisse ? ' · encaissé' : ''}` : 'En attente du Dispatch'}
                  </div>
                  <small style={{ color: '#94a3b8', fontSize: '10px' }}>
                    Date prévue : {r.date_ramassage ? new Date(`${r.date_ramassage}T00:00:00`).toLocaleDateString('fr-FR') : 'À confirmer'} • Heure : {r.heure_ramassage || '10:00'}
                  </small>
                  {r.statut === 'refusee' && r.motif_refus && <p style={{ margin: '8px 0 0', color: '#be123c', fontSize: 12 }}><b>Motif :</b> {r.motif_refus}</p>}
                  {r.statut === 'ramasse' && !r.stock_cree && <button type="button" onClick={() => handleDeleteCompletedPickup(r)} style={{ marginTop: 10, border: '1px solid #fecaca', background: '#fff1f2', color: '#be123c', padding: '7px 10px', borderRadius: 8, fontWeight: 700, cursor: 'pointer' }}>Supprimer la demande</button>}
                </div>
              ))}
            </div>
          </section>
        )}


      </main>

      {/* Modal Nouveau Stock (Demande de ramassage) */}
      {modalOpen && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.7)', backdropFilter: 'blur(4px)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem' }}>
          <form
            onSubmit={handleCreatePickup}
            style={{ background: '#ffffff', borderRadius: '16px', maxWidth: '540px', width: '100%', maxHeight: '90vh', overflowY: 'auto', padding: '1.75rem', boxShadow: '0 20px 25px -5px rgba(0,0,0,0.2)' }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <div style={{ width: '40px', height: '40px', borderRadius: '10px', background: '#fee2e2', color: '#dc2626', display: 'grid', placeItems: 'center' }}>
                  <Package size={22} />
                </div>
                <div>
                  <h3 style={{ margin: 0, fontSize: '1.2rem', fontWeight: '800', color: '#1e293b' }}>{replenishingStockId ? 'Réapprovisionner un stock' : 'Nouveau stock'}</h3>
                  <small style={{ color: '#64748b', fontSize: '11px' }}>{replenishingStockId ? 'La quantité reçue sera ajoutée à la référence existante après validation du magasinier.' : 'Déclarer le stock que Danni Express doit venir ramasser'}</small>
                </div>
              </div>
              <button type="button" onClick={() => setModalOpen(false)} style={{ background: 'none', border: 'none', color: '#94a3b8', cursor: 'pointer' }}>
                <X size={20} />
              </button>
            </div>

            {message && (
              <div style={{ background: '#dcfce7', color: '#15803d', padding: '10px 14px', borderRadius: '8px', fontSize: '13px', fontWeight: '700', marginBottom: '1rem' }}>
                ✓ {message}
              </div>
            )}

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', marginBottom: '12px' }}>
              <div>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: '700', color: '#334155', marginBottom: '4px' }}>Numéro de téléphone *</label>
                <input
                  type="tel"
                  required
                  value={form.telephone}
                  onChange={(e) => setForm({ ...form, telephone: e.target.value })}
                  placeholder="+237 6..."
                  style={{ width: '100%', padding: '9px 12px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '13px', boxSizing: 'border-box' }}
                />
              </div>
              <div>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: '700', color: '#334155', marginBottom: '4px' }}>Adresse / Quartier (facultatif)</label>
                <input
                  type="text"
                  list="danni-pickup-places"
                  value={form.ville}
                  onChange={(e) => setForm({ ...form, ville: e.target.value })}
                  placeholder="Ex. Bonapriso"
                  style={{ width: '100%', padding: '9px 12px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '13px', boxSizing: 'border-box' }}
                />
                <datalist id="danni-pickup-places">{deliveryPlaces.map((place) => <option key={`${place.arrondissement}-${place.nom}`} value={place.nom} />)}</datalist>
              </div>
            </div>

            <section style={{ margin: '8px 0 14px' }}>
              <h3 style={{ margin: '0 0 8px', fontSize: 13, color: '#334155' }}>Produits à ramasser</h3>
              {pickupItems.map((item, index) => <div key={`pickup-product-${index}`} style={{ border: '1px solid #e2e8f0', borderRadius: 10, padding: 10, marginBottom: 8 }}>
                <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 2fr) minmax(100px, 1fr) auto', gap: 8, alignItems: 'center' }}>
                  <input required aria-label={`Nom du produit ${index + 1}`} placeholder="Nom du produit" value={item.nom_produit} readOnly={Boolean(replenishingStockId)} onChange={(e) => setPickupItems((rows) => rows.map((row, rowIndex) => rowIndex === index ? { ...row, nom_produit: e.target.value } : row))} style={{ width: '100%', padding: '9px 10px', borderRadius: 8, border: '1px solid #cbd5e1', boxSizing: 'border-box' }} />
                  <input required aria-label={`Quantité produit ${index + 1}`} type="number" min="1" placeholder="Quantité" value={item.quantite} onChange={(e) => setPickupItems((rows) => rows.map((row, rowIndex) => rowIndex === index ? { ...row, quantite: e.target.value } : row))} style={{ width: '100%', padding: '9px 10px', borderRadius: 8, border: '1px solid #cbd5e1', boxSizing: 'border-box' }} />
                  {pickupItems.length > 1 && <button type="button" aria-label="Retirer le produit" onClick={() => setPickupItems((rows) => rows.filter((_, rowIndex) => rowIndex !== index))} style={{ border: 0, background: 'none', color: '#be123c', cursor: 'pointer' }}><X size={16} /></button>}
                  <input aria-label={`Nature du produit ${index + 1} (facultatif)`} placeholder="Nature / description (facultatif)" value={item.nature_stock} onChange={(e) => setPickupItems((rows) => rows.map((row, rowIndex) => rowIndex === index ? { ...row, nature_stock: e.target.value } : row))} style={{ gridColumn: '1 / -1', width: '100%', padding: '8px 10px', borderRadius: 8, border: '1px solid #cbd5e1', boxSizing: 'border-box' }} />
                  <div style={{ gridColumn: '1 / -1', borderTop: '1px solid #eef2f7', paddingTop: 9, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
                    <div>
                      <div style={{ fontSize: 11, fontWeight: 700, color: '#334155', marginBottom: 5 }}>Photo du produit <span style={{ fontWeight: 400, color: '#64748b' }}>(facultatif)</span></div>
                      <input id={`pickup-photo-${index}`} type="file" accept="image/jpeg,image/png" onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (!file) return;
                        if (file.size > 5 * 1024 * 1024) { alert('La photo ne doit pas dépasser 5 Mo.'); e.target.value = ''; return; }
                        e.target.value = '';
                        const reader = new FileReader();
                        reader.onload = () => setPickupItems((rows) => rows.map((row, rowIndex) => rowIndex === index ? { ...row, photo: file, photo_preview: reader.result } : row));
                        reader.readAsDataURL(file);
                      }} style={{ display: 'none' }} />
                      <label htmlFor={`pickup-photo-${index}`} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '7px 11px', borderRadius: 7, border: '1px solid #bfdbfe', background: '#eff6ff', color: '#0369a1', fontSize: 11, fontWeight: 700, cursor: 'pointer' }}><Upload size={14} /> Parcourir une image</label>
                      {item.photo && <small style={{ display: 'block', color: '#64748b', marginTop: 4, maxWidth: 220, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{item.photo.name}</small>}
                    </div>
                    {item.photo_preview && <img src={item.photo_preview} alt={`Aperçu du produit ${index + 1}`} style={{ width: 66, height: 66, objectFit: 'cover', borderRadius: 8, border: '1px solid #cbd5e1' }} />}
                  </div>
                </div>
              </div>)}
              {!replenishingStockId && <button type="button" onClick={() => setPickupItems((rows) => [...rows, { nom_produit: '', quantite: '', nature_stock: '', photo: null }])} style={{ border: '1px solid #bfdbfe', background: '#eff6ff', color: '#0369a1', borderRadius: 8, padding: '7px 10px', fontWeight: 700, cursor: 'pointer' }}><Plus size={14} /> Ajouter un produit</button>}
            </section>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', marginBottom: '12px' }}>
              <div>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: '700', color: '#334155', marginBottom: '4px' }}>Date souhaitée de ramassage (facultatif)</label>
                <input type="date" value={form.date_ramassage}
                  onChange={(e) => setForm({ ...form, date_ramassage: e.target.value })}
                  style={{ width: '100%', padding: '9px 12px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '13px', boxSizing: 'border-box' }} />
              </div>
              <div>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: '700', color: '#334155', marginBottom: '4px' }}>Heure souhaitée de ramassage (facultatif)</label>
                <input type="time" value={form.heure_ramassage} onChange={(e) => setForm({ ...form, heure_ramassage: e.target.value })} style={{ width: '100%', padding: '9px 12px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '13px', boxSizing: 'border-box' }} />
              </div>
            </div>

            {/* Les photos sont ajoutées à chaque produit ci-dessus. */}
            <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end' }}>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                style={{ padding: '9px 16px', borderRadius: '8px', border: '1px solid #cbd5e1', background: '#fff', color: '#475569', fontWeight: '700', cursor: 'pointer' }}
              >
                Annuler
              </button>
              <button
                type="submit"
                disabled={submitting}
                style={{ padding: '9px 22px', borderRadius: '8px', border: 'none', background: '#ed174d', color: '#fff', fontWeight: '700', cursor: 'pointer' }}
              >
                {submitting ? "Enregistrement..." : replenishingStockId ? "Demander le réapprovisionnement" : "Valider le ramassage"}
              </button>
            </div>
          </form>
        </div>
      )}

      {directDeliveryOpen && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.7)', backdropFilter: 'blur(4px)', zIndex: 1001, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem' }}>
          <form onSubmit={handleCreateDirectDelivery} style={{ background: '#fff', borderRadius: 16, width: 'min(620px, 100%)', maxHeight: '90vh', overflowY: 'auto', padding: '1.5rem', boxShadow: '0 20px 25px -5px rgba(0,0,0,.2)' }}>
            <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <div><h2 style={{ margin: 0, fontSize: 19, color: '#1e293b' }}>Ramassage + livraison directe</h2><small style={{ color: '#64748b' }}>Le chauffeur récupère l’article à l’adresse partenaire enregistrée, puis le livre au client. Il ne sera pas ajouté au stock.</small></div>
              <button type="button" onClick={() => setDirectDeliveryOpen(false)} aria-label="Fermer" style={{ border: 0, background: 'none', cursor: 'pointer', color: '#64748b' }}><X size={20} /></button>
            </header>
            <div className="direct-delivery-grid" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <label className="stock-field">Nom du destinataire (facultatif)<input value={directForm.nom_destinataire} onChange={(e) => setDirectForm({ ...directForm, nom_destinataire: e.target.value })} /></label>
              <label className="stock-field">Téléphone du destinataire *<input required type="tel" value={directForm.telephone_destinataire} onChange={(e) => setDirectForm({ ...directForm, telephone_destinataire: e.target.value })} /></label>
              <label className="stock-field">Ville de livraison *<input required value={directForm.ville_destination} onChange={(e) => setDirectForm({ ...directForm, ville_destination: e.target.value })} /></label>
              <label className="stock-field">Adresse / quartier (facultatif)<input list="danni-pickup-places" value={directForm.adresse_livraison} onChange={(e) => setDirectForm({ ...directForm, adresse_livraison: e.target.value })} />
                {selectedDirectPlace && <small style={{ display: 'block', marginTop: 5, color: selectedDirectPlace.promotionnel ? '#7c3aed' : '#047857', fontWeight: 700 }}>Tarif {selectedDirectPlace.promotionnel ? 'promotionnel' : 'de l’arrondissement'} proposé : {Number(selectedDirectPlace.prix_livraison || 0).toLocaleString('fr-FR')} FCFA</small>}
              </label>
              <label className="stock-field">Article à ramasser *<input required value={directForm.produit_nom} onChange={(e) => setDirectForm({ ...directForm, produit_nom: e.target.value })} /></label>
              <label className="stock-field">Quantité *<input required type="number" min="1" value={directForm.quantite} onChange={(e) => setDirectForm({ ...directForm, quantite: e.target.value })} /></label>
            <label className="stock-field" style={{ gridColumn: '1 / -1' }}>Montant à encaisser auprès du client (FCFA, facultatif)<input type="number" min="0" value={directForm.montant} onChange={(e) => setDirectForm({ ...directForm, montant: e.target.value })} /></label>
            </div>
            <div className="direct-delivery-grid" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginTop: 12 }}>
              <label className="stock-field">Date souhaitée de livraison (facultatif)<input type="date" value={directForm.date_souhaitee} onChange={(e) => setDirectForm({ ...directForm, date_souhaitee: e.target.value })} /></label>
              <label className="stock-field">Heure souhaitée de livraison (facultatif)<input type="time" value={directForm.heure_souhaitee} onChange={(e) => setDirectForm({ ...directForm, heure_souhaitee: e.target.value })} /></label>
            </div>
            <ImageUploadField id="direct-delivery-photo" label="Photo de l’article / colis (facultatif)" file={directPhoto} onChange={setDirectPhoto} />
            <footer style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
              <button type="button" onClick={() => setDirectDeliveryOpen(false)} style={{ padding: '10px 16px', borderRadius: 8, border: '1px solid #cbd5e1', background: '#fff', color: '#475569', fontWeight: 700, cursor: 'pointer' }}>Annuler</button>
              <button type="submit" disabled={directSubmitting} style={{ padding: '10px 16px', borderRadius: 8, border: 0, background: '#0284c7', color: '#fff', fontWeight: 700, cursor: 'pointer' }}>{directSubmitting ? 'Envoi…' : 'Demander le ramassage'}</button>
            </footer>
          </form>
        </div>
      )}

      {/* Navigation Mobile */}
      {!embedded && (
        <DashboardMobileTools
          items={[
            { icon: LayoutDashboard, label: 'Accueil', onClick: onBack },
            { icon: Truck, label: 'Commandes', onClick: () => onNavigate('orders') },
            { icon: Package, label: 'Stock', active: true, onClick: () => window.scrollTo({ top: 0, behavior: 'smooth' }) },
            { icon: CirclePlus, label: 'Nouveau', onClick: () => { setReplenishingStockId(null); setPickupItems([{ nom_produit: '', quantite: '', nature_stock: '', photo: null }]); setModalOpen(true); } },
          ]}
        />
      )}
    </div>
  );
}
