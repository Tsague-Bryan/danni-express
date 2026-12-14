import React, { useState, useEffect, useMemo } from 'react';
import { usePersistentTab } from '../hooks/usePersistentTab';
import { useOutsideClick } from '../hooks/useOutsideClick';
import {
  Boxes,
  Package,
  Truck,
  ArrowDownLeft,
  ArrowUpRight,
  RefreshCw,
  PlusCircle,
  Search,
  Filter,
  CheckCircle,
  AlertTriangle,
  History,
  ClipboardList,
  Layers,
  ArrowRightLeft,
  Sun,
  Moon,
  LogOut,
  Menu,
  X,
  Upload,
  User,
  MapPin,
  ChevronRight,
  ShieldCheck,
  Calendar,
  Clock,
  Eye,
  Download,
  Pencil,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useSocket } from '../context/SocketContext';
import { useNotificationSound } from '../hooks/useNotificationSound';
import { NotificationSoundButton } from '../components/NotificationSoundButton';
import { UserNotificationsBell } from '../components/UserNotificationsBell';
import { ProductImage } from '../components/ProductImage';
import { SeasonalLogo } from '../components/SeasonalLogo';
import { appConfirm } from '../services/appDialog';
import { ImageUploadField } from '../components/ImageUploadField';
import { DashboardMobileTools } from '../components/DashboardMobileTools';
import api from '../services/api';
import '../styles/magasinier-dashboard.css';

export function MagasinierDashboard({ theme, toggleTheme, onLogout }) {
  const { user } = useAuth();
  const { socket } = useSocket();
  const { enabled: soundEnabled, toggle: toggleSound } = useNotificationSound(socket, [
    'stock_mis_a_jour',
    'nouvelle_demande_ramassage',
    'ramassage_a_receptionner',
    'stock_requis_pour_commande',
    'statut_livraison_change',
    'nouvelle_notification',
  ]);

  // Onglet actif
  const [activeTab, setActiveTab] = usePersistentTab('danni-active-tab-magasinier', 'overview', ['overview', 'rapport', 'inventaire', 'dotations', 'entrees', 'sorties', 'mouvements']); // overview | rapport | inventaire | dotations | entrees | sorties | mouvements
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const profileMenuRef = useOutsideClick(profileOpen, () => setProfileOpen(false));

  // Données
  const [kpis, setKpis] = useState(null);
  const [inventaire, setInventaire] = useState([]);
  const [dotations, setDotations] = useState([]);
  const [entreesEnAttente, setEntreesEnAttente] = useState([]);
  const [sortiesMagasin, setSortiesMagasin] = useState([]);
  const [mouvements, setMouvements] = useState([]);
  const [livreursList, setLivreursList] = useState([]);
  const [partenairesList, setPartenairesList] = useState([]);
  const [rapportDate, setRapportDate] = useState(() => { const now = new Date(); return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`; });
  const [rapportHub, setRapportHub] = useState({ courses: [], ramassages: [] });
  const [selectedHubItem, setSelectedHubItem] = useState(null);

  // États de chargement & filtres
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedPartnerFilter, setSelectedPartnerFilter] = useState('');
  const [selectedInventoryPartnerId, setSelectedInventoryPartnerId] = useState('');
  const [selectedMvtTypeFilter, setSelectedMvtTypeFilter] = useState('');
  const [selectedMovementLivreurId, setSelectedMovementLivreurId] = useState('');
  const [movementQuery, setMovementQuery] = useState('');
  const [movementPeriod, setMovementPeriod] = useState('all');
  const [movementAnchorDate, setMovementAnchorDate] = useState('');
  const [movementStartDate, setMovementStartDate] = useState('');
  const [movementEndDate, setMovementEndDate] = useState('');
  const [movementPage, setMovementPage] = useState(1);
  const [inventoryMovementPage, setInventoryMovementPage] = useState(1);
  const [feedbackMsg, setFeedbackMsg] = useState({ text: '', type: '' });

  // Modals
  const [modalAttribuer, setModalAttribuer] = useState(false);
  const [modalRetour, setModalRetour] = useState(false);
  const [modalConfirmerEntree, setModalConfirmerEntree] = useState(false);
  const [modalRefusEntree, setModalRefusEntree] = useState(false);
  const [refusMotif, setRefusMotif] = useState('');
  const [modalEntreeDirecte, setModalEntreeDirecte] = useState(false);
  const [modalSortie, setModalSortie] = useState(false);
  const [modalAjustement, setModalAjustement] = useState(false);
  const [selectedStockEdit, setSelectedStockEdit] = useState(null);
  const [modalEditStock, setModalEditStock] = useState(false);
  const [editStockForm, setEditStockForm] = useState({ nom_produit: '', description: '', prix_unitaire: '', quantite_magasin: '' });
  const [editStockPhoto, setEditStockPhoto] = useState(null);
  const [editStockPhotoPreview, setEditStockPhotoPreview] = useState('');

  // Formulaires
  const [formAttribuer, setFormAttribuer] = useState({
    stock_id: '',
    livreur_id: '',
    quantite: 1,
    motif: 'Dotation tournée livreur',
  });

  const [formRetour, setFormRetour] = useState({
    stock_id: '',
    livreur_id: '',
    quantite: 1,
    motif: 'Retour invendu au magasin central',
  });

  const [selectedEntree, setSelectedEntree] = useState(null);
  const [formConfirmerEntree, setFormConfirmerEntree] = useState({
    quantite_recue: '',
    notes: 'Réception conforme vérifiée au magasin',
  });

  const [formEntreeDirecte, setFormEntreeDirecte] = useState({
    partenaire_id: '',
    nom_produit: '',
    description: '',
    quantite: '',
    prix_unitaire: '',
    notes: 'Dépôt direct au magasin par le partenaire',
  });
  const [directPhotoFile, setDirectPhotoFile] = useState(null);
  const [directPhotoPreview, setDirectPhotoPreview] = useState('');

  const [selectedLivraisonSortie, setSelectedLivraisonSortie] = useState(null);
  const [formSortie, setFormSortie] = useState({
    motif: 'Sortie magasin remise en main propre au livreur',
  });

  const [selectedStockAjuster, setSelectedStockAjuster] = useState(null);
  const [formAjustement, setFormAjustement] = useState({
    type_ajustement: 'negatif',
    cible: 'magasin',
    livreur_id: '',
    quantite: 1,
    motif: '',
  });

  // Afficher un message temporaire
  const showToast = (text, type = 'success') => {
    setFeedbackMsg({ text, type });
    setTimeout(() => setFeedbackMsg({ text: '', type: '' }), 4500);
  };

  // Chargement global
  const loadData = async (isSilent = false) => {
    if (!isSilent) setLoading(true);

    try {
      const [
        kpisRes,
        invRes,
        dotRes,
        entRes,
        sorRes,
        mvtRes,
        livRes,
        parRes,
      ] = await Promise.all([
        api.get('/magasinier/dashboard-kpis').catch(() => ({ data: null })),
        api.get('/magasinier/inventaire').catch(() => ({ data: [] })),
        api.get('/magasinier/dotations-livreurs').catch(() => ({ data: [] })),
        api.get('/magasinier/entrees-en-attente').catch(() => ({ data: [] })),
        api.get('/magasinier/sorties-magasin').catch(() => ({ data: [] })),
        api.get('/magasinier/mouvements').catch(() => ({ data: [] })),
        api.get('/magasinier/livreurs').catch(() => ({ data: [] })),
        api.get('/magasinier/partenaires').catch(() => ({ data: [] })),
      ]);

      if (kpisRes.data) setKpis(kpisRes.data);
      if (Array.isArray(invRes.data)) setInventaire(invRes.data);
      if (Array.isArray(dotRes.data)) setDotations(dotRes.data);
      if (Array.isArray(entRes.data)) setEntreesEnAttente(entRes.data);
      if (Array.isArray(sorRes.data)) setSortiesMagasin(sorRes.data);
      if (Array.isArray(mvtRes.data)) setMouvements(mvtRes.data);
      if (Array.isArray(livRes.data)) setLivreursList(livRes.data);
      if (Array.isArray(parRes.data)) setPartenairesList(parRes.data);
    } catch (err) {
      console.error('Erreur chargement données magasinier:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  useEffect(() => {
    api.get('/magasinier/rapport-courses-hub', { params: { date: rapportDate } }).then(({ data }) => setRapportHub({ courses: data.courses || [], ramassages: data.ramassages || [] })).catch((err) => console.error('Erreur rapport Hub:', err.response?.data || err.message));
  }, [rapportDate]);

  // Écoute des sockets temps réel
  useEffect(() => {
    if (!socket) return;
    const handleUpdate = () => loadData(true);

    socket.on('stock_mis_a_jour', handleUpdate);
    socket.on('stock_attribue', handleUpdate);
    socket.on('nouvelle_demande_ramassage', handleUpdate);
    socket.on('ramassage_a_receptionner', handleUpdate);
    socket.on('stock_requis_pour_commande', handleUpdate);
    socket.on('statut_livraison_change', handleUpdate);
    socket.on('livraison_mise_a_jour', handleUpdate);

    return () => {
      socket.off('stock_mis_a_jour', handleUpdate);
      socket.off('stock_attribue', handleUpdate);
      socket.off('nouvelle_demande_ramassage', handleUpdate);
      socket.off('ramassage_a_receptionner', handleUpdate);
      socket.off('stock_requis_pour_commande', handleUpdate);
      socket.off('statut_livraison_change', handleUpdate);
      socket.off('livraison_mise_a_jour', handleUpdate);
    };
  }, [socket]);

  // Actions métier
  const handleAttribuerSubmit = async (e) => {
    e.preventDefault();
    try {
      const res = await api.post('/magasinier/attribuer-livreur', formAttribuer);
      showToast(res.data.message || 'Stock attribué avec succès.');
      setModalAttribuer(false);
      setFormAttribuer({ stock_id: '', livreur_id: '', quantite: 1, motif: 'Dotation tournée livreur' });
      loadData(true);
    } catch (err) {
      showToast(err.response?.data?.message || 'Erreur lors de l’attribution.', 'error');
    }
  };

  const handleDeleteStock = async (stock) => {
    const confirmed = await appConfirm(`Supprimer « ${stock.nom_produit} » (réf. #${stock.id}) de l’inventaire ? Ses anciennes traces de mouvements et d’attributions seront également supprimées.`, {
      title: 'Supprimer ce produit ?',
    });
    if (!confirmed) return;
    try {
      const { data } = await api.delete(`/magasinier/inventaire/${stock.id}`);
      showToast(data.message || 'Produit supprimé de l’inventaire.');
      await loadData(true);
    } catch (err) {
      showToast(err.response?.data?.message || 'Impossible de supprimer ce produit.', 'error');
    }
  };

  const handleRetourSubmit = async (e) => {
    e.preventDefault();
    try {
      const res = await api.post('/magasinier/retour-livreur', formRetour);
      showToast(res.data.message || 'Retour de stock validé.');
      setModalRetour(false);
      setFormRetour({ stock_id: '', livreur_id: '', quantite: 1, motif: 'Retour invendu au magasin central' });
      loadData(true);
    } catch (err) {
      showToast(err.response?.data?.message || 'Erreur lors du retour de stock.', 'error');
    }
  };

  const handleConfirmerEntreeSubmit = async (e) => {
    e.preventDefault();
    try {
      const res = await api.post('/magasinier/confirmer-entree', {
        demande_id: selectedEntree?.id,
        quantite_recue: formConfirmerEntree.quantite_recue || selectedEntree?.quantite,
        notes: formConfirmerEntree.notes,
      });
      showToast(res.data.message || 'Entrée en stock confirmée.');
      setModalConfirmerEntree(false);
      setSelectedEntree(null);
      loadData(true);
    } catch (err) {
      showToast(err.response?.data?.message || 'Erreur lors de la confirmation.', 'error');
    }
  };

  const handleRefuserEntreeSubmit = async (e) => {
    e.preventDefault();
    if (!selectedEntree) return;
    try {
      const res = await api.post('/magasinier/refuser-entree', { demande_id: selectedEntree.id, motif: refusMotif });
      showToast(res.data.message || 'Réception refusée.');
      setModalRefusEntree(false);
      setSelectedEntree(null);
      setRefusMotif('');
      loadData(true);
    } catch (err) {
      showToast(err.response?.data?.message || 'Erreur lors du refus de réception.', 'error');
    }
  };

  const handleEntreeDirecteSubmit = async (e) => {
    e.preventDefault();
    try {
      const formData = new FormData();
      formData.append('partenaire_id', formEntreeDirecte.partenaire_id);
      formData.append('nom_produit', formEntreeDirecte.nom_produit);
      formData.append('description', formEntreeDirecte.description);
      formData.append('quantite', formEntreeDirecte.quantite);
      formData.append('prix_unitaire', formEntreeDirecte.prix_unitaire);
      formData.append('notes', formEntreeDirecte.notes);
      if (directPhotoFile) {
        formData.append('photo', directPhotoFile);
      }

      const res = await api.post('/magasinier/entree-directe', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      showToast(res.data.message || 'Nouveau stock enregistré en magasin.');
      setModalEntreeDirecte(false);
      setFormEntreeDirecte({
        partenaire_id: '',
        nom_produit: '',
        description: '',
        quantite: '',
        prix_unitaire: '',
        notes: 'Dépôt direct au magasin par le partenaire',
      });
      setDirectPhotoFile(null);
      loadData(true);
    } catch (err) {
      showToast(err.response?.data?.message || 'Erreur lors de l’entrée directe.', 'error');
    }
  };

  const handleValiderSortieSubmit = async (e) => {
    e.preventDefault();
    try {
      const res = await api.post(`/magasinier/sorties-magasin/${selectedLivraisonSortie?.id}/valider`, formSortie);
      showToast(res.data.message || 'Sortie magasin validée.');
      setModalSortie(false);
      setSelectedLivraisonSortie(null);
      loadData(true);
    } catch (err) {
      showToast(err.response?.data?.message || 'Erreur lors de la validation.', 'error');
    }
  };

  const handleAjustementSubmit = async (e) => {
    e.preventDefault();
    try {
      const res = await api.post('/magasinier/ajuster-stock', {
        stock_id: selectedStockAjuster?.id,
        type_ajustement: formAjustement.type_ajustement,
        cible: formAjustement.cible,
        livreur_id: formAjustement.cible === 'livreur' ? formAjustement.livreur_id : undefined,
        quantite: formAjustement.quantite,
        motif: formAjustement.motif,
      });
      showToast(res.data.message || 'Ajustement d’inventaire enregistré.');
      setModalAjustement(false);
      setSelectedStockAjuster(null);
      setFormAjustement({ type_ajustement: 'negatif', cible: 'magasin', livreur_id: '', quantite: 1, motif: '' });
      loadData(true);
    } catch (err) {
      showToast(err.response?.data?.message || 'Erreur lors de l’ajustement.', 'error');
    }
  };

  const ouvrirModificationStock = (stock) => {
    setSelectedStockEdit(stock);
    setEditStockForm({ nom_produit: stock.nom_produit || '', description: stock.description || '', prix_unitaire: stock.prix_unitaire ?? 0, quantite_magasin: stock.quantite_magasin ?? 0 });
    setEditStockPhoto(null);
    setEditStockPhotoPreview('');
    setModalEditStock(true);
  };

  const handleModifierStockSubmit = async (e) => {
    e.preventDefault();
    if (!selectedStockEdit) return;
    try {
      const data = new FormData();
      Object.entries(editStockForm).forEach(([key, value]) => data.append(key, value));
      if (editStockPhoto) data.append('photo', editStockPhoto);
      const response = await api.put(`/magasinier/inventaire/${selectedStockEdit.id}`, data, { headers: { 'Content-Type': 'multipart/form-data' } });
      const updated = response.data.stock;
      setInventaire((items) => items.map((item) => item.id === updated.id ? { ...item, ...updated, prix_unitaire: Number(updated.prix_unitaire), valeur_totale: Number(updated.valeur_totale) } : item));
      showToast(response.data.message || 'Produit mis à jour.');
      setModalEditStock(false);
      setSelectedStockEdit(null);
    } catch (error) {
      showToast(error.response?.data?.message || 'Impossible de modifier ce produit.', 'error');
    }
  };

  useEffect(() => {
    if (!editStockPhoto) { setEditStockPhotoPreview(''); return undefined; }
    const preview = URL.createObjectURL(editStockPhoto);
    setEditStockPhotoPreview(preview);
    return () => URL.revokeObjectURL(preview);
  }, [editStockPhoto]);

  // Filtrage de l'inventaire
  const filteredInventaire = useMemo(() => {
    return inventaire.filter((item) => {
      if (item.partenaire?.user?.statut !== 'actif') return false;
      const matchSearch =
        item.nom_produit?.toLowerCase().includes(searchQuery.toLowerCase()) ||
        item.partenaire?.raison_sociale?.toLowerCase().includes(searchQuery.toLowerCase()) ||
        item.partenaire?.user?.nom?.toLowerCase().includes(searchQuery.toLowerCase());
      const selectedIds = (selectedInventoryPartnerId || selectedPartnerFilter).split(',').filter(Boolean);
      const matchPartner = selectedIds.length ? selectedIds.includes(String(item.partenaire_id)) : true;
      return matchSearch && matchPartner;
    });
  }, [inventaire, searchQuery, selectedPartnerFilter, selectedInventoryPartnerId]);

  // Filtrage des mouvements
  const filteredMouvements = useMemo(() => {
    return mouvements.filter((m) => {
      const matchType = selectedMvtTypeFilter ? m.type === selectedMvtTypeFilter : true;
      const movementLivreurId = m.livreur_id || m.livreur?.id || m.livraison?.livreur?.id || '';
      const matchLivreur = !selectedMovementLivreurId || String(movementLivreurId) === String(selectedMovementLivreurId);
      const selectedIds = (selectedInventoryPartnerId || selectedPartnerFilter).split(',').filter(Boolean);
      const matchPartner = !selectedIds.length || selectedIds.includes(String(m.partenaire_id));
      const query = movementQuery.trim().toLowerCase();
      const matchQuery = !query || `${m.stock?.nom_produit || ''} ${m.partenaire?.raison_sociale || ''} ${m.livreur?.user?.nom || ''} ${m.motif || ''}`.toLowerCase().includes(query);
      const date = new Date(m.created_at);
      const anchor = movementAnchorDate ? new Date(`${movementAnchorDate}T00:00:00`) : new Date();
      let matchDate = true;
      if (movementPeriod === 'day') matchDate = date.toDateString() === anchor.toDateString();
      if (movementPeriod === 'month') matchDate = date.getFullYear() === anchor.getFullYear() && date.getMonth() === anchor.getMonth();
      if (movementPeriod === 'week') {
        const start = new Date(anchor); start.setDate(anchor.getDate() - ((anchor.getDay() + 6) % 7));
        const end = new Date(start); end.setDate(start.getDate() + 7);
        matchDate = date >= start && date < end;
      }
      if (movementStartDate) matchDate = matchDate && date >= new Date(`${movementStartDate}T00:00:00`);
      if (movementEndDate) matchDate = matchDate && date <= new Date(`${movementEndDate}T23:59:59.999`);
      return matchType && matchLivreur && matchQuery && matchDate && matchPartner;
    });
  }, [mouvements, selectedMvtTypeFilter, selectedMovementLivreurId, movementQuery, movementPeriod, movementAnchorDate, movementStartDate, movementEndDate, selectedInventoryPartnerId, selectedPartnerFilter]);

  const movementPageCount = Math.max(1, Math.ceil(filteredMouvements.length / 10));
  const pagedMouvements = filteredMouvements.slice((movementPage - 1) * 10, movementPage * 10);
  const inventoryMovementPageCount = Math.max(1, Math.ceil(filteredMouvements.length / 10));
  const pagedInventoryMouvements = filteredMouvements.slice((inventoryMovementPage - 1) * 10, inventoryMovementPage * 10);
  const activePartners = useMemo(() => {
    const byUser = new Map();
    partenairesList.filter((partner) => partner.user?.statut === 'actif').forEach((partner) => {
      const userKey = String(partner.user_id || partner.user?.id || partner.id);
      const current = byUser.get(userKey);
      if (current) current.profileIds.push(String(partner.id));
      else byUser.set(userKey, { ...partner, profileIds: [String(partner.id)] });
    });
    return [...byUser.values()];
  }, [partenairesList]);
  const filteredPartners = activePartners.filter((partner) =>
    `${partner.raison_sociale || ''} ${partner.user?.nom || ''} ${partner.telephone || ''}`.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const ouvrirModalEntreeDirecte = () => {
    const contextIds = (selectedInventoryPartnerId || selectedPartnerFilter).split(',').filter(Boolean);
    const contextPartner = contextIds.length
      ? activePartners.find((partner) => partner.profileIds.some((id) => contextIds.includes(String(id))))
      : null;
    setFormEntreeDirecte((current) => ({
      ...current,
      partenaire_id: contextPartner ? String(contextPartner.id) : '',
    }));
    setDirectPhotoFile(null);
    setModalEntreeDirecte(true);
  };

  useEffect(() => {
    if (!directPhotoFile) {
      setDirectPhotoPreview('');
      return undefined;
    }
    const previewUrl = URL.createObjectURL(directPhotoFile);
    setDirectPhotoPreview(previewUrl);
    return () => URL.revokeObjectURL(previewUrl);
  }, [directPhotoFile]);

  useEffect(() => {
    setMovementPage(1);
    setInventoryMovementPage(1);
  }, [selectedMvtTypeFilter, selectedMovementLivreurId, movementQuery, movementPeriod, movementAnchorDate, movementStartDate, movementEndDate, selectedInventoryPartnerId, selectedPartnerFilter]);

  useEffect(() => {
    setMovementPage((page) => Math.min(page, movementPageCount));
  }, [movementPageCount]);

  useEffect(() => {
    setInventoryMovementPage((page) => Math.min(page, inventoryMovementPageCount));
  }, [inventoryMovementPageCount]);

  // Helper type badge
  const renderMvtBadge = (type) => {
    switch (type) {
      case 'entree':
        return <span className="badge badge-green"><ArrowDownLeft size={12} /> Entrée</span>;
      case 'attribution':
        return <span className="badge badge-blue"><ArrowRightLeft size={12} /> Dotation Livreur</span>;
      case 'sortie':
        return <span className="badge badge-red"><ArrowUpRight size={12} /> Sortie</span>;
      case 'retour':
        return <span className="badge badge-orange"><ArrowDownLeft size={12} /> Retour Magasin</span>;
      case 'ajustement':
        return <span className="badge badge-purple"><RefreshCw size={12} /> Ajustement</span>;
      default:
        return <span className="badge">{type}</span>;
    }
  };

  const exportMouvementsExcel = () => {
    const escapeXml = (value) => String(value ?? '').replace(/[<>&"']/g, (char) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' }[char]));
    const columns = ['Date & heure', 'Type', 'Produit', 'Partenaire', 'Livreur', 'Quantité', 'Stock avant', 'Stock après', 'Motif'];
    const dataRows = filteredMouvements.map((movement) => [
      new Date(movement.created_at).toLocaleString('fr-FR'),
      movement.type,
      movement.stock?.nom_produit || 'Produit',
      movement.partenaire?.raison_sociale || '—',
      movement.livreur?.user?.nom || movement.livraison?.livreur?.user?.nom || 'Magasin Central',
      movement.quantite,
      movement.quantite_avant,
      movement.quantite_apres,
      movement.motif || '—',
    ]);
    const rowXml = [columns, ...dataRows].map((row) => `<Row>${row.map((cell) => `<Cell><Data ss:Type="String">${escapeXml(cell)}</Data></Cell>`).join('')}</Row>`).join('');
    const workbook = `<?xml version="1.0"?><Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet"><Worksheet ss:Name="Mouvements stock"><Table>${rowXml}</Table></Worksheet></Workbook>`;
    const blob = new Blob([workbook], { type: 'application/vnd.ms-excel;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `journal_mouvements_stock_${new Date().toISOString().slice(0, 10)}.xls`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div className={`magasinier-page ${theme === 'dark' ? 'theme-dark' : ''}`}>
      {mobileMenuOpen && (
        <button
          type="button"
          className="magasinier-mobile-backdrop"
          aria-label="Fermer le menu"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* Sidebar de navigation */}
      <aside className={`magasinier-sidebar ${mobileMenuOpen ? 'open' : ''}`}>
        <div className="magasinier-brand">
          <SeasonalLogo alt="Danni Express" />
          <div>
            <b>DANNI EXPRESS</b>
            <small>Gestionnaire Stock & Magasin</small>
          </div>
          {mobileMenuOpen && (
            <button
              onClick={() => setMobileMenuOpen(false)}
              style={{ marginLeft: 'auto', background: 'transparent', border: 0, color: '#fff' }}
            >
              <X size={20} />
            </button>
          )}
        </div>

        <nav className="magasinier-nav">
          <button
            className={activeTab === 'overview' ? 'active' : ''}
            onClick={() => { setActiveTab('overview'); setMobileMenuOpen(false); }}
          >
            <Layers size={18} />
            <span>Tableau de Bord</span>
          </button>

          <button className={activeTab === 'rapport' ? 'active' : ''} onClick={() => { setActiveTab('rapport'); setMobileMenuOpen(false); }}><Calendar size={18} /><span>Rapport journalier Hub</span></button>

          <button
            className={activeTab === 'inventaire' ? 'active' : ''}
            onClick={() => { setActiveTab('inventaire'); setMobileMenuOpen(false); }}
          >
            <Boxes size={18} />
            <span>Inventaire Produits</span>
            <em>{inventaire.length}</em>
          </button>

          <button
            className={activeTab === 'dotations' ? 'active' : ''}
            onClick={() => { setActiveTab('dotations'); setMobileMenuOpen(false); }}
          >
            <Truck size={18} />
            <span>Dotations Livreurs</span>
            <em>{kpis?.articles_livreurs || 0} u.</em>
          </button>

          <button
            className={activeTab === 'entrees' ? 'active' : ''}
            onClick={() => { setActiveTab('entrees'); setMobileMenuOpen(false); }}
          >
            <ArrowDownLeft size={18} />
            <span>Entrées en Stock</span>
            {entreesEnAttente.length > 0 && <em>{entreesEnAttente.length}</em>}
          </button>

          <button
            className={activeTab === 'sorties' ? 'active' : ''}
            onClick={() => { setActiveTab('sorties'); setMobileMenuOpen(false); }}
          >
            <ArrowUpRight size={18} />
            <span>Sorties Magasin</span>
            {sortiesMagasin.filter((s) => !s.sortie_magasin_validee).length > 0 && (
              <em>{sortiesMagasin.filter((s) => !s.sortie_magasin_validee).length}</em>
            )}
          </button>

          <button
            className={activeTab === 'mouvements' ? 'active' : ''}
            onClick={() => { setActiveTab('mouvements'); setMobileMenuOpen(false); }}
          >
            <History size={18} />
            <span>Journal Mouvements</span>
          </button>
        </nav>

        <div className="magasinier-sidebar-footer">
          <div className="status-pill">
            <i />
            <span>Magasin en direct</span>
          </div>
          <p style={{ margin: '6px 0 0', color: '#94a3b8', fontSize: '11px' }}>
            Organisation interne & dotations par zone
          </p>
        </div>
      </aside>

      {/* Main Workspace */}
      <main className="magasinier-main">
        {/* Topbar */}
        <header className="magasinier-topbar">
          <div className="magasinier-top-left">
            <button
              className="magasinier-menu-toggle"
              aria-label={mobileMenuOpen ? 'Fermer le menu' : 'Ouvrir le menu'}
              aria-expanded={mobileMenuOpen}
              onClick={() => setMobileMenuOpen((open) => !open)}
            >
              <Menu size={22} />
            </button>
            <div className="magasinier-hub-tag">
              <i />
              <span>Gestion de Stock</span>
            </div>
          </div>

          <div className="magasinier-top-right">
            <UserNotificationsBell label="Notifications magasin" />

            {/* Menu profil */}
            <div className="magasinier-user-menu" ref={profileMenuRef}>
              <button
                className="magasinier-user-btn"
                onClick={() => setProfileOpen(!profileOpen)}
              >
                <div className="magasinier-avatar">
                  {user?.nom?.charAt(0) || 'M'}
                </div>
                <div className="magasinier-user-info">
                  <b>Gestionnaire Stock & Magasin</b>
                  <small>Gestionnaire de Stock</small>
                </div>
              </button>

              {profileOpen && (
                <div className="magasinier-dropdown">
                  <div style={{ padding: '4px 8px 10px', borderBottom: '1px solid #e2e8f0', marginBottom: 6 }}>
                    <b style={{ fontSize: 13 }}>Gestionnaire Stock & Magasin</b>
                    <span style={{ fontSize: 11, color: '#64748b', display: 'block' }}>{user?.email}</span>
                  </div>
                  <button
                    type="button"
                    onClick={toggleSound}
                    style={{ display: 'flex', alignItems: 'center', gap: '8px', width: '100%', padding: '8px 10px', background: 'transparent', border: 'none', cursor: 'pointer', textAlign: 'left', fontSize: 13 }}
                  >
                    <NotificationSoundButton enabled={soundEnabled} onToggle={() => {}} compact />
                    <span>Sonnerie : {soundEnabled ? 'Activée' : 'Coupée'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => { toggleTheme(); setProfileOpen(false); }}
                    style={{ display: 'flex', alignItems: 'center', gap: '8px', width: '100%', padding: '8px 10px', background: 'transparent', border: 'none', cursor: 'pointer', textAlign: 'left', fontSize: 13 }}
                  >
                    {theme === 'dark' ? <Sun size={15} /> : <Moon size={15} />}
                    <span>Mode {theme === 'dark' ? 'clair' : 'sombre'}</span>
                  </button>
                  <button className="logout" onClick={onLogout} style={{ marginTop: 4 }}>
                    <LogOut size={15} />
                    <span>Se déconnecter</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Feedback toast */}
        {feedbackMsg.text && (
          <div
            style={{
              padding: '12px 18px',
              borderRadius: '10px',
              marginBottom: 18,
              fontSize: '13px',
              fontWeight: 700,
              display: 'flex',
              alignItems: 'center',
              gap: '10px',
              background: feedbackMsg.type === 'error' ? '#fee2e2' : '#dcfce7',
              color: feedbackMsg.type === 'error' ? '#b91c1c' : '#15803d',
              border: `1px solid ${feedbackMsg.type === 'error' ? '#fca5a5' : '#86efac'}`,
            }}
          >
            {feedbackMsg.type === 'error' ? <AlertTriangle size={18} /> : <CheckCircle size={18} />}
            <span>{feedbackMsg.text}</span>
          </div>
        )}

        {/* Bannière intro & Actions directes */}
        <div className="magasinier-intro">
          <div>
            <h1>Gestionnaire de Stock & Magasin</h1>
            <p>
              Contrôlez les entrées physiques en magasin, affectez du stock embarqué aux livreurs par zone, et validez les sorties.
            </p>
          </div>
          <div className="magasinier-quick-actions">
            <button
              type="button"
              className="btn-primary"
              onClick={() => {
                setFormAttribuer({ stock_id: '', livreur_id: '', quantite: 1, motif: 'Dotation tournée livreur' });
                setModalAttribuer(true);
              }}
            >
              <ArrowRightLeft size={16} />
              <span>Attribuer à un livreur</span>
            </button>

            <button
              type="button"
              className="btn-secondary"
                onClick={ouvrirModalEntreeDirecte}
            >
              <PlusCircle size={16} />
              <span>Nouveau dépôt direct</span>
            </button>

            <button
              type="button"
              className="btn-accent"
              onClick={() => {
                setActiveTab('sorties');
              }}
            >
              <ArrowUpRight size={16} />
              <span>Sorties magasin</span>
            </button>
          </div>
        </div>

        {/* Les KPI restent sur l’accueil et réapparaissent dans leur onglet associé. */}
        {(activeTab === 'overview' || ['inventaire', 'dotations', 'entrees'].includes(activeTab)) && <section className={`magasinier-kpis ${activeTab !== 'overview' ? 'magasinier-kpis-context' : ''}`}>
          {(activeTab === 'overview' || activeTab === 'inventaire') && <div className="magasinier-kpi">
            <div className="magasinier-kpi-top">
              <span className="magasinier-kpi-label">Stock en Magasin Physique</span>
              <div className="magasinier-kpi-icon icon-green">
                <Boxes size={20} />
              </div>
            </div>
            <div>
              <div className="magasinier-kpi-value">{kpis?.articles_magasin ?? 0}</div>
              <div className="magasinier-kpi-sub">Unités physiques sur étagères</div>
            </div>
          </div>}

          {(activeTab === 'overview' || activeTab === 'dotations') && <div className="magasinier-kpi">
            <div className="magasinier-kpi-top">
              <span className="magasinier-kpi-label">Stock Embarqué Livreurs</span>
              <div className="magasinier-kpi-icon icon-blue">
                <Truck size={20} />
              </div>
            </div>
            <div>
              <div className="magasinier-kpi-value">{kpis?.articles_livreurs ?? 0}</div>
              <div className="magasinier-kpi-sub">En circulation moto / zones</div>
            </div>
          </div>}

          {activeTab === 'overview' && <div className="magasinier-kpi">
            <div className="magasinier-kpi-top">
              <span className="magasinier-kpi-label">Total Unités Non Vendues</span>
              <div className="magasinier-kpi-icon icon-orange">
                <Package size={20} />
              </div>
            </div>
            <div>
              <div className="magasinier-kpi-value">{kpis?.articles_total_disponibles ?? 0}</div>
              <div className="magasinier-kpi-sub">Vue globale partenaires</div>
            </div>
          </div>}

          {(activeTab === 'overview' || activeTab === 'entrees') && <div className="magasinier-kpi">
            <div className="magasinier-kpi-top">
              <span className="magasinier-kpi-label">Entrées à Confirmer</span>
              <div className="magasinier-kpi-icon icon-red">
                <ArrowDownLeft size={20} />
              </div>
            </div>
            <div>
              <div className="magasinier-kpi-value">{kpis?.entrees_en_attente ?? 0}</div>
              <div className="magasinier-kpi-sub">Ramassages & dépôts en attente</div>
            </div>
          </div>}
        </section>}

        {activeTab === 'rapport' && (
          <section className="magasinier-card">
            <div className="magasinier-card-header" style={{ flexWrap: 'wrap', gap: 10 }}><div><h2><Calendar size={19} /> Rapport journalier des courses Hub</h2><p>Arrivée au Hub, partenaire, produit, livreur, réception et livraison ou ramassage.</p></div><label>Date du rapport <input type="date" value={rapportDate} onChange={(e) => setRapportDate(e.target.value)} /></label></div>
            <div className="magasinier-table-wrap"><h3>Courses ({rapportHub.courses.length})</h3><table className="magasinier-table"><thead><tr><th>Arrivée / réception</th><th>Commande & produit</th><th>Partenaire</th><th>Livreur</th><th>Zone</th><th>Heure de livraison</th><th>Statut</th></tr></thead><tbody>
              {rapportHub.courses.map((course) => <tr key={`course-${course.id}`} onClick={() => setSelectedHubItem({ kind: 'course', item: course })} style={{ cursor: 'pointer', background: selectedHubItem?.kind === 'course' && selectedHubItem.item.id === course.id ? '#eff6ff' : undefined }}><td>{new Date(course.created_at).toLocaleString('fr-FR')}<small style={{ display: 'block' }}>Réception livreur: {course.reception_date_livreur ? new Date(course.reception_date_livreur).toLocaleString('fr-FR') : '—'}</small></td><td><b>#{course.numero_suivi || course.reference}</b><small style={{ display: 'block' }}>{course.produit_nom || course.stock?.nom_produit || 'Colis'}</small></td><td>{course.partenaire?.raison_sociale || course.partenaire?.user?.nom || '—'}</td><td>{course.livreur?.user?.nom || 'Non assigné'}</td><td>{course.commune || course.ville_destination || course.adresse_livraison || '—'}</td><td>{course.heure_fin ? new Date(course.heure_fin).toLocaleString('fr-FR') : course.heure_souhaitee || '—'}</td><td>{course.statut}</td></tr>)}
              {!rapportHub.courses.length && <tr><td colSpan="7" style={{ textAlign: 'center', padding: 18 }}>Aucune course enregistrée cette date.</td></tr>}
            </tbody></table></div>
            <div className="magasinier-table-wrap" style={{ marginTop: 20 }}><h3>Ramassages ({rapportHub.ramassages.length})</h3><table className="magasinier-table"><thead><tr><th>Arrivée / validation</th><th>Produit</th><th>Partenaire</th><th>Livreur</th><th>Zone / quantité</th><th>Statut</th></tr></thead><tbody>
              {rapportHub.ramassages.map((pickup) => <tr key={`pickup-${pickup.id}`} onClick={() => setSelectedHubItem({ kind: 'ramassage', item: pickup })} style={{ cursor: 'pointer', background: selectedHubItem?.kind === 'ramassage' && selectedHubItem.item.id === pickup.id ? '#eff6ff' : undefined }}><td>{new Date(pickup.created_at).toLocaleString('fr-FR')}<small style={{ display: 'block' }}>Reçu: {pickup.reception_date_livreur ? new Date(pickup.reception_date_livreur).toLocaleString('fr-FR') : '—'}</small><small style={{ display: 'block' }}>Validation stock: {pickup.stock_valide_le ? new Date(pickup.stock_valide_le).toLocaleString('fr-FR') : 'En attente'}</small></td><td>{pickup.nom_produit}</td><td>{pickup.partenaire?.raison_sociale || pickup.partenaire?.user?.nom || '—'}</td><td>{pickup.livreur?.user?.nom || 'Non assigné'}</td><td>{pickup.ville} · {pickup.quantite}</td><td>{pickup.statut}</td></tr>)}
              {!rapportHub.ramassages.length && <tr><td colSpan="6" style={{ textAlign: 'center', padding: 18 }}>Aucun ramassage enregistré cette date.</td></tr>}
            </tbody></table></div>
            {selectedHubItem && <div style={{ marginTop: 18, padding: 16, borderRadius: 12, background: '#f8fafc', border: '1px solid #cbd5e1' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginBottom: 12 }}><h3 style={{ margin: 0 }}>{selectedHubItem.kind === 'course' ? 'Détails de la course' : 'Détails du ramassage'}</h3><button type="button" className="btn-secondary" onClick={() => setSelectedHubItem(null)}>Fermer</button></div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 10 }}>
                {(() => { const item = selectedHubItem.item; const course = selectedHubItem.kind === 'course'; const cells = course ? [
                  ['Commande', `#${item.numero_suivi || item.reference || item.id}`], ['Produit', item.produit_nom || item.stock?.nom_produit || 'Colis'], ['Partenaire', item.partenaire?.raison_sociale || item.partenaire?.user?.nom || '—'], ['Livreur', item.livreur?.user?.nom || 'Non assigné'], ['Zone', item.commune || item.ville_destination || item.adresse_livraison || '—'], ['Arrivée / création', new Date(item.created_at).toLocaleString('fr-FR')], ['Réception livreur', item.reception_date_livreur ? new Date(item.reception_date_livreur).toLocaleString('fr-FR') : '—'], ['Livraison', item.heure_fin ? new Date(item.heure_fin).toLocaleString('fr-FR') : item.heure_souhaitee || '—'], ['Statut', item.statut],
                ] : [
                  ['Produit', item.nom_produit], ['Partenaire', item.partenaire?.raison_sociale || item.partenaire?.user?.nom || '—'], ['Livreur', item.livreur?.user?.nom || 'Non assigné'], ['Zone', item.ville || '—'], ['Quantité', `${item.quantite || 0} unité(s)`], ['Demande créée', new Date(item.created_at).toLocaleString('fr-FR')], ['Réception livreur', item.reception_date_livreur ? new Date(item.reception_date_livreur).toLocaleString('fr-FR') : '—'], ['Validation stock', item.stock_valide_le ? new Date(item.stock_valide_le).toLocaleString('fr-FR') : 'En attente'], ['Statut', item.statut],
                ]; return cells.map(([label, value]) => <div key={label} style={{ padding: 10, borderRadius: 8, background: '#fff', border: '1px solid #e2e8f0' }}><small style={{ display: 'block', color: '#64748b', marginBottom: 4 }}>{label}</small><b style={{ color: '#0f172a', overflowWrap: 'anywhere' }}>{value}</b></div>); })()}
              </div>
            </div>}
          </section>
        )}

        {/* ========================================================================= */}
        {/* ONGLET 1 : VUE D'ENSEMBLE */}
        {/* ========================================================================= */}
        {activeTab === 'overview' && (
          <div className="magasinier-overview-grid" style={{ display: 'grid', gridTemplateColumns: '1.2fr 0.8fr', gap: '20px' }}>
            {/* Colonne gauche : Alerte & Répartition du stock */}
            <div className="magasinier-card magasinier-overview-inventory">
              <div className="magasinier-card-header">
                <div>
                  <h2><Package size={20} style={{ color: '#059669' }} /> Produits en Magasin Physique vs Livreurs</h2>
                  <p>Répartition interne des unités physiques entre étagères et motos des chauffeurs.</p>
                </div>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => setActiveTab('inventaire')}
                  style={{ fontSize: 12, padding: '6px 12px' }}
                >
                  Voir tout
                </button>
              </div>

              <div className="magasinier-table-wrap">
                <table className="magasinier-table">
                  <thead>
                    <tr>
                      <th>Produit</th>
                      <th>Partenaire</th>
                      <th>Au Magasin</th>
                      <th>Chez Livreurs</th>
                      <th>Total Invendu</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {inventaire.slice(0, 8).map((item) => (
                      <tr key={item.id}>
                        <td>
                          <b>{item.nom_produit}</b>
                          {item.description && <small style={{ display: 'block', color: '#64748b' }}>{item.description}</small>}
                        </td>
                        <td>{item.partenaire?.raison_sociale || 'Partenaire'}</td>
                        <td>
                          <span className={`badge ${item.quantite_magasin <= 5 ? 'badge-red' : 'badge-green'}`}>
                            {item.quantite_magasin} unités
                          </span>
                        </td>
                        <td>
                          <span className="badge badge-blue">
                            {item.quantite_livreurs} unités
                          </span>
                        </td>
                        <td>
                          <strong>{item.quantite_disponible}</strong>
                        </td>
                        <td>
                          <button
                            type="button"
                            className="btn-secondary"
                            style={{ padding: '6px 10px', fontSize: 11 }}
                            onClick={() => {
                              setFormAttribuer({
                                stock_id: item.id,
                                livreur_id: livreursList[0]?.id || '',
                                quantite: Math.min(10, item.quantite_magasin || 1),
                                motif: 'Dotation tournée livreur',
                              });
                              setModalAttribuer(true);
                            }}
                            disabled={item.quantite_magasin <= 0}
                          >
                            Attribuer
                          </button>
                        </td>
                      </tr>
                    ))}
                    {inventaire.length === 0 && (
                      <tr>
                        <td colSpan="6" style={{ textAlign: 'center', padding: '24px', color: '#64748b' }}>
                          Aucun produit en stock actuellement.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Colonne droite : Entrées en attente & Alertes */}
            <div className="magasinier-overview-side-panels">
              {/* Alertes stock bas */}
              {kpis?.alertes_stock_bas && kpis.alertes_stock_bas.length > 0 && (
                <div className="magasinier-card magasinier-overview-alerts" style={{ borderLeft: '4px solid #ef4444' }}>
                  <div className="magasinier-card-header">
                    <h2><AlertTriangle size={18} style={{ color: '#ef4444' }} /> Alertes Stock Faible</h2>
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    {kpis.alertes_stock_bas.map((a) => (
                      <div
                        key={a.id}
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          padding: '10px 12px',
                          background: '#fff1f2',
                          borderRadius: '8px',
                          fontSize: '12px',
                        }}
                      >
                        <b>{a.nom_produit}</b>
                        <span style={{ color: '#b91c1c', fontWeight: 700 }}>
                          {a.quantite_magasin} en magasin / {a.quantite_disponible} total
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Entrées en attente de confirmation */}
              <div className="magasinier-card magasinier-overview-entries">
                <div className="magasinier-card-header">
                  <div>
                    <h2><ArrowDownLeft size={18} style={{ color: '#059669' }} /> Entrées Récentes à Confirmer</h2>
                    <p>Ramassages effectués arrivant au magasin.</p>
                  </div>
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => setActiveTab('entrees')}
                    style={{ fontSize: 11, padding: '4px 8px' }}
                  >
                    Voir tout ({entreesEnAttente.length})
                  </button>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  {entreesEnAttente.slice(0, 5).map((e) => (
                    <div
                      key={e.id}
                      style={{
                        padding: '12px',
                        border: '1px solid #e2e8f0',
                        borderRadius: '10px',
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                      }}
                    >
                      <div>
                        <b>{e.nom_produit}</b>
                        <small style={{ display: 'block', color: '#64748b' }}>
                          {e.partenaire?.raison_sociale || 'Partenaire'} — {e.quantite} unités
                        </small>
                      </div>
                      <button
                        type="button"
                        className="btn-primary"
                        style={{ padding: '6px 12px', fontSize: 11 }}
                        onClick={() => {
                          setSelectedEntree(e);
                          setFormConfirmerEntree({
                            quantite_recue: e.quantite,
                            notes: `Réception de ${e.quantite}x ${e.nom_produit} validée`,
                          });
                          setModalConfirmerEntree(true);
                        }}
                      >
                        Confirmer entrée
                      </button>
                    </div>
                  ))}
                  {entreesEnAttente.length === 0 && (
                    <p style={{ textAlign: 'center', color: '#64748b', margin: '20px 0' }}>
                      Aucune entrée en attente de validation.
                    </p>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ========================================================================= */}
        {/* ONGLET 2 : INVENTAIRE COMPLET DES PRODUITS */}
        {/* ========================================================================= */}
        {activeTab === 'inventaire' && (
          <div className="magasinier-card">
            <div className="magasinier-card-header">
              <div>
                <h2><Boxes size={20} style={{ color: '#059669' }} /> Inventaire Général & Disponibilités</h2>
                <p>Consultez la répartition précise de chaque référence entre le magasin central et les chauffeurs.</p>
              </div>

              <div className="magasinier-filter-bar">
                <div className="magasinier-search">
                  <Search size={16} />
                  <input
                    type="text"
                    placeholder="Rechercher un produit, référence..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                  />
                </div>

                <select
                  className="magasinier-select"
                  value={selectedPartnerFilter}
                  onChange={(e) => { setSelectedInventoryPartnerId(''); setSelectedPartnerFilter(e.target.value); }}
                >
                  <option value="">Tous les partenaires</option>
                  {activePartners.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.raison_sociale}
                    </option>
                  ))}
                </select>

                

                <button
                  type="button"
                  className="btn-primary"
                  onClick={ouvrirModalEntreeDirecte}
                >
                  <PlusCircle size={15} />
                  <span>Dépôt Magasin</span>
                </button>
              </div>
            </div>

            {selectedInventoryPartnerId ? (
            <>
            <button type="button" className="btn-secondary" style={{ margin: '14px 0' }} onClick={() => { setSelectedInventoryPartnerId(''); setSelectedPartnerFilter(''); setSearchQuery(''); }}>
              ← Retour à la liste des partenaires
            </button>
            <div className="magasinier-table-wrap">
              <table className="magasinier-table">
                <thead>
                  <tr>
                    <th>PRODUIT</th>
                    <th>PARTENAIRE</th>
                    <th>STOCK MAGASIN</th>
                    <th>CHEZ LES LIVREURS</th>
                    <th>TOTAL DISPONIBLE</th>
                    <th>LIVRÉ</th>
                    <th>ACTIONS</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredInventaire.map((stock) => (
                    <tr key={stock.id}>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                          {stock.photo_path ? (
                            <ProductImage src={stock.photo_path} alt={stock.nom_produit} style={{ width: 36, height: 36, borderRadius: 6, objectFit: 'cover' }} />
                          ) : (
                            <div style={{ width: 36, height: 36, borderRadius: 6, background: '#f1f5f9', display: 'grid', placeItems: 'center', color: '#94a3b8' }}>
                              <Package size={18} />
                            </div>
                          )}
                          <label title="Ajouter ou modifier la photo du produit" style={{ display: 'grid', placeItems: 'center', width: 28, height: 28, border: '1px solid #cbd5e1', borderRadius: 6, color: '#475569', cursor: 'pointer' }}>
                            <Upload size={14} />
                            <input type="file" accept="image/png,image/jpeg" hidden onChange={async (event) => {
                              const file = event.target.files?.[0];
                              if (!file) return;
                              const data = new FormData(); data.append('photo', file);
                              try {
                                const response = await api.put(`/magasinier/inventaire/${stock.id}/photo`, data, { headers: { 'Content-Type': 'multipart/form-data' } });
                                setInventaire((items) => items.map((item) => item.id === stock.id ? { ...item, photo_path: response.data.stock.photo_path } : item));
                              } catch (error) {
                                alert(error.response?.data?.message || 'Impossible de mettre à jour la photo.');
                              } finally { event.target.value = ''; }
                            }} />
                          </label>
                          <div>
                            <b>{stock.nom_produit}</b>
                            <small style={{ display: 'block', color: '#64748b' }}>Ref #{stock.id}</small>
                          </div>
                        </div>
                      </td>
                      <td>
                        <b>{stock.partenaire?.raison_sociale || '—'}</b>
                        <small style={{ display: 'block', color: '#64748b' }}>{stock.partenaire?.user?.nom}</small>
                      </td>
                      <td>
                        <span className={`badge ${stock.quantite_magasin > 0 ? 'badge-green' : 'badge-red'}`}>
                          {stock.quantite_magasin} unités
                        </span>
                      </td>
                      <td>
                        <span className="badge badge-blue">
                          {stock.quantite_livreurs} unités
                        </span>
                        {stock.allocations?.length > 0 && (
                          <small style={{ display: 'block', color: '#64748b', marginTop: 3 }}>
                            ({stock.allocations.length} livreur{stock.allocations.length > 1 ? 's' : ''})
                          </small>
                        )}
                      </td>
                      <td>
                        <b style={{ fontSize: 15 }}>{stock.quantite_disponible}</b>
                      </td>
                      <td>
                        <span style={{ color: '#059669', fontWeight: 600 }}>{stock.quantite_livree}</span>
                      </td>
                      <td>
                        <div style={{ display: 'flex', gap: '6px' }}>
                          <button type="button" className="btn-secondary" style={{ padding: '6px 10px', fontSize: 11 }} onClick={() => ouvrirModificationStock(stock)} title="Modifier les informations du produit">
                            <Pencil size={13} /><span>Modifier</span>
                          </button>
                          <button
                            type="button"
                            className="btn-primary"
                            style={{ padding: '6px 10px', fontSize: 11 }}
                            onClick={() => {
                              setFormAttribuer({
                                stock_id: stock.id,
                                livreur_id: livreursList[0]?.id || '',
                                quantite: Math.min(10, stock.quantite_magasin || 1),
                                motif: 'Dotation tournée livreur',
                              });
                              setModalAttribuer(true);
                            }}
                            disabled={stock.quantite_magasin <= 0}
                            title="Attribuer du stock à un livreur"
                          >
                            <ArrowRightLeft size={13} />
                            <span>Attribuer</span>
                          </button>

                          <button
                            type="button"
                            className="btn-secondary"
                            style={{ padding: '6px 10px', fontSize: 11 }}
                            onClick={() => {
                              setSelectedStockAjuster(stock);
                              setModalAjustement(true);
                            }}
                            title="Ajustement d'inventaire"
                          >
                            <RefreshCw size={13} />
                          </button>
                          <button
                            type="button"
                            className="btn-secondary"
                            style={{ padding: '6px 10px', fontSize: 11, color: '#b91c1c', borderColor: '#fecaca' }}
                            onClick={() => handleDeleteStock(stock)}
                            title="Supprimer ce produit de l’inventaire"
                            aria-label={`Supprimer ${stock.nom_produit} de l’inventaire`}
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                  {filteredInventaire.length === 0 && (
                    <tr>
                      <td colSpan="8" style={{ textAlign: 'center', padding: '36px', color: '#64748b' }}>
                        Aucun produit ne correspond à votre recherche.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            </>
            ) : (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 14, padding: 16 }}>
                {filteredPartners.map((partner) => {
                  const partnerStocks = inventaire.filter((item) => partner.profileIds.includes(String(item.partenaire_id)) && item.partenaire?.user?.statut === 'actif');
                  const quantity = partnerStocks.reduce((sum, item) => sum + Number(item.quantite_disponible || 0), 0);
                  return (
                    <button key={partner.user_id || partner.user?.id || partner.id} type="button" onClick={() => { setSelectedInventoryPartnerId(partner.profileIds.join(',')); setSelectedPartnerFilter(''); }} style={{ textAlign: 'left', padding: 18, border: '1px solid #dbe3ee', borderRadius: 12, background: '#fff', cursor: 'pointer' }}>
                      <b style={{ display: 'block', color: '#0f172a', fontSize: 15 }}>{partner.raison_sociale || partner.user?.nom || 'Partenaire'}</b>
                      <small style={{ display: 'block', color: '#64748b', marginTop: 5 }}>{partner.user?.nom || partner.telephone || 'Partenaire Danni Express'}</small>
                      <span style={{ display: 'block', marginTop: 14, color: '#059669', fontWeight: 700 }}>{partnerStocks.length} produit(s) · {quantity} unité(s)</span>
                      <span style={{ display: 'block', marginTop: 8, color: '#2563eb', fontSize: 12 }}>Consulter le stock →</span>
                    </button>
                  );
                })}
                {filteredPartners.length === 0 && <p style={{ color: '#64748b', padding: 10 }}>Aucun partenaire ne correspond à la recherche.</p>}
              </div>
            )}
            <div style={{ marginTop: 20, padding: 16, background: '#f8fafc', borderRadius: 12 }}>
              <h3 style={{ marginTop: 0 }}>Mouvements de l’inventaire sélectionné ({filteredMouvements.length})</h3>
              <div className="magasinier-table-wrap"><table className="magasinier-table"><thead><tr><th>Date & heure</th><th>Produit</th><th>Partenaire</th><th>Livreur</th><th>Type</th><th>Quantité</th><th>Motif</th></tr></thead><tbody>
                {pagedInventoryMouvements.map((movement) => <tr key={`inventory-mvt-${movement.id}`}><td>{new Date(movement.created_at).toLocaleString('fr-FR')}</td><td>{movement.stock?.nom_produit || '—'}</td><td>{movement.partenaire?.raison_sociale || '—'}</td><td>{movement.livreur?.user?.nom || movement.livraison?.livreur?.user?.nom || '—'}</td><td>{movement.type}</td><td>{movement.quantite}</td><td>{movement.motif || '—'}</td></tr>)}
                {!filteredMouvements.length && <tr><td colSpan="7" style={{ textAlign: 'center', padding: 16 }}>Aucun mouvement pour ce partenaire et cette période.</td></tr>}
              </tbody></table></div>
              {filteredMouvements.length > 0 && <div className="magasinier-table-footer">
                <span>Affichage {(inventoryMovementPage - 1) * 10 + 1}–{Math.min(inventoryMovementPage * 10, filteredMouvements.length)} sur {filteredMouvements.length} mouvements · 10 par page</span>
                <div><button type="button" className="btn-secondary" disabled={inventoryMovementPage <= 1} onClick={() => setInventoryMovementPage((page) => Math.max(1, page - 1))}>Précédent</button><b>Page {inventoryMovementPage} / {inventoryMovementPageCount}</b><button type="button" className="btn-secondary" disabled={inventoryMovementPage >= inventoryMovementPageCount} onClick={() => setInventoryMovementPage((page) => Math.min(inventoryMovementPageCount, page + 1))}>Suivant</button></div>
              </div>}
            </div>
          </div>
        )}

        {/* ========================================================================= */}
        {/* ONGLET 3 : DOTATIONS LIVREURS (STOCK EMBARQUÉ PAR ZONE) */}
        {/* ========================================================================= */}
        {activeTab === 'dotations' && (
          <div className="magasinier-card">
            <div className="magasinier-card-header">
              <div>
                <h2><Truck size={20} style={{ color: '#2563eb' }} /> Dotations des Livreurs (Stock Embarqué en Moto)</h2>
                <p>
                  Visualisez les marchandises actuellement dans le coffre de chaque chauffeur pour livrer directement sans repasser au magasin.
                </p>
              </div>

              <div style={{ display: 'flex', gap: '10px' }}>
                <button
                  type="button"
                  className="btn-primary"
                  onClick={() => setModalAttribuer(true)}
                >
                  <ArrowRightLeft size={15} />
                  <span>Nouvelle dotation</span>
                </button>

                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => setModalRetour(true)}
                >
                  <ArrowDownLeft size={15} />
                  <span>Retour au magasin</span>
                </button>
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(340px, 1fr))', gap: '16px', marginTop: '16px' }}>
              {dotations.map((livreur) => (
                <div
                  key={livreur.id}
                  style={{
                    border: '1px solid #e2e8f0',
                    borderRadius: '12px',
                    padding: '18px',
                    background: '#fff',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', borderBottom: '1px solid #f1f5f9', paddingBottom: '12px' }}>
                    <div>
                      <b style={{ fontSize: 15, display: 'flex', alignItems: 'center', gap: 6 }}>
                        <User size={16} style={{ color: '#2563eb' }} />
                        {livreur.nom}
                      </b>
                      <small style={{ color: '#64748b', display: 'flex', alignItems: 'center', gap: 4, marginTop: 4 }}>
                        <MapPin size={13} /> {livreur.zone_affectee}
                      </small>
                    </div>
                    <span className="badge badge-blue">
                      {livreur.moto_matricule}
                    </span>
                  </div>

                  <div style={{ margin: '14px 0' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8, fontSize: 12 }}>
                      <span style={{ color: '#64748b' }}>Articles en coffre :</span>
                      <b>{livreur.total_unites} unités</b>
                    </div>

                    {livreur.stocks.length === 0 ? (
                      <p style={{ color: '#94a3b8', fontSize: 12, fontStyle: 'italic', margin: '10px 0' }}>
                        Aucun stock embarqué pour le moment.
                      </p>
                    ) : (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                        {livreur.stocks.map((st) => (
                          <div
                            key={st.stock_id}
                            style={{
                              display: 'flex',
                              justifyContent: 'space-between',
                              alignItems: 'center',
                              background: '#f8fafc',
                              padding: '8px 10px',
                              borderRadius: '7px',
                              fontSize: 12,
                            }}
                          >
                            <span>{st.produit_nom}</span>
                            <span className="badge badge-green">{st.quantite} u.</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div style={{ display: 'flex', gap: 8, marginTop: 14 }}>
                    <button
                      type="button"
                      className="btn-primary"
                      style={{ flex: 1, padding: '7px', fontSize: 12, justifyContent: 'center' }}
                      onClick={() => {
                        setFormAttribuer({
                          stock_id: inventaire[0]?.id || '',
                          livreur_id: livreur.id,
                          quantite: 10,
                          motif: `Dotation pour tournée ${livreur.zone_affectee}`,
                        });
                        setModalAttribuer(true);
                      }}
                    >
                      Dotation
                    </button>

                    <button
                      type="button"
                      className="btn-secondary"
                      style={{ flex: 1, padding: '7px', fontSize: 12, justifyContent: 'center' }}
                      onClick={() => {
                        setFormRetour({
                          livreur_id: livreur.id,
                          stock_id: livreur.stocks[0]?.stock_id || '',
                          quantite: 1,
                          motif: 'Retour stock magasin',
                        });
                        setModalRetour(true);
                      }}
                      disabled={livreur.stocks.length === 0}
                    >
                      Retourner
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ========================================================================= */}
        {/* ONGLET 4 : ENTRÉES EN STOCK (CONFIRMATIONS & RÉCEPTIONS) */}
        {/* ========================================================================= */}
        {activeTab === 'entrees' && (
          <div className="magasinier-card">
            <div className="magasinier-card-header">
              <div>
                <h2><ArrowDownLeft size={20} style={{ color: '#059669' }} /> Entrées de Marchandises en Magasin</h2>
                <p>Validez l'entrée effective des colis ramassés ou déposés par les partenaires avant intégration aux stocks.</p>
              </div>

              <button
                type="button"
                className="btn-primary"
                onClick={ouvrirModalEntreeDirecte}
              >
                <PlusCircle size={15} />
                <span>Nouveau Dépôt Direct</span>
              </button>
            </div>

            <div className="magasinier-table-wrap">
              <table className="magasinier-table">
                <thead>
                  <tr>
                    <th>DATE & HEURE</th>
                    <th>PRODUIT</th>
                    <th>PARTENAIRE</th>
                    <th>QUANTITÉ ANNONCÉE</th>
                    <th>STATUT RAMASSAGE</th>
                    <th>ACTIONS DU MAGASINIER</th>
                  </tr>
                </thead>
                <tbody>
                  {entreesEnAttente.map((demande) => (
                    <tr key={demande.id}>
                      <td>
                        <b>{demande.date_ramassage || demande.created_at?.slice(0, 10)}</b>
                        <small style={{ display: 'block', color: '#64748b' }}>{demande.heure_ramassage || '10:00'}</small>
                      </td>
                      <td>
                        <b>{demande.nom_produit}</b>
                        {demande.nature_stock && <small style={{ display: 'block', color: '#64748b' }}>{demande.nature_stock}</small>}
                        {Array.isArray(demande.articles) && demande.articles.length > 1 && <ul style={{ margin: '6px 0 0', paddingLeft: 16, color: '#475569', fontSize: 11 }}>{demande.articles.map((article, index) => <li key={`${demande.id}-article-${index}`}>{article.nom_produit} · {article.quantite} unité(s){article.photo_path ? ' · photo jointe' : ''}</li>)}</ul>}
                      </td>
                      <td>
                        <b>{demande.partenaire?.raison_sociale || 'Partenaire'}</b>
                        <small style={{ display: 'block', color: '#64748b' }}>{demande.telephone}</small>
                      </td>
                      <td>
                        <b style={{ fontSize: 15 }}>{demande.quantite} unités</b>
                      </td>
                      <td>
                        <span className={`badge ${demande.statut === 'ramasse' ? 'badge-blue' : 'badge-orange'}`}>
                          {demande.statut === 'ramasse' ? 'Ramassé (en transit)' : 'En attente ramassage'}
                        </span>
                      </td>
                      <td>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                          <button
                            type="button"
                            className="btn-primary"
                            style={{ padding: '7px 12px', fontSize: 12 }}
                            onClick={() => {
                              setSelectedEntree(demande);
                              setFormConfirmerEntree({
                                quantite_recue: demande.quantite,
                                notes: `Réception et validation magasin de ${demande.quantite} unités de ${demande.nom_produit}`,
                              });
                              setModalConfirmerEntree(true);
                            }}
                          >
                            <CheckCircle size={14} />
                            <span>Confirmer</span>
                          </button>
                          <button
                            type="button"
                            className="btn-secondary"
                            style={{ padding: '7px 12px', fontSize: 12, color: '#be123c', borderColor: '#fecdd3', background: '#fff1f2' }}
                            onClick={() => { setSelectedEntree(demande); setRefusMotif(''); setModalRefusEntree(true); }}
                          >
                            <X size={14} />
                            <span>Refuser</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                  {entreesEnAttente.length === 0 && (
                    <tr>
                      <td colSpan="6" style={{ textAlign: 'center', padding: '36px', color: '#64748b' }}>
                        Aucune entrée en attente de validation. Les stocks physiques sont à jour.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* ========================================================================= */}
        {/* ONGLET 5 : SORTIES MAGASIN & COMMANDES */}
        {/* ========================================================================= */}
        {activeTab === 'sorties' && (
          <div className="magasinier-card">
            <div className="magasinier-card-header">
              <div>
                <h2><ArrowUpRight size={20} style={{ color: '#ef4444' }} /> Sorties Magasin pour Commandes</h2>
                <p>Commandes rattachées au stock nécessitant un retrait physique au magasin pour remise au chauffeur.</p>
              </div>
            </div>

            <div className="magasinier-table-wrap">
              <table className="magasinier-table">
                <thead>
                  <tr>
                    <th>N° COMMANDE</th>
                    <th>PRODUIT & QUANTITÉ</th>
                    <th>PARTENAIRE</th>
                    <th>DESTINATAIRE & VILLE</th>
                    <th>CHAUFFEUR ASSIGNÉ</th>
                    <th>SORTIE DU MAGASIN</th>
                    <th>ACTION</th>
                  </tr>
                </thead>
                <tbody>
                  {sortiesMagasin.map((liv) => (
                    <tr key={liv.id}>
                      <td>
                        <b>#{liv.numero_suivi || liv.reference}</b>
                        <small style={{ display: 'block', color: '#64748b' }}>{liv.type_livraison}</small>
                      </td>
                      <td>
                        <b>{liv.stock?.nom_produit || liv.produit_nom}</b>
                        <small style={{ display: 'block', color: '#64748b' }}>Qté: {liv.quantite || 1} unité(s)</small>
                      </td>
                      <td>{liv.partenaire?.raison_sociale || 'Partenaire'}</td>
                      <td>
                        <b>{liv.nom_destinataire}</b>
                        <small style={{ display: 'block', color: '#64748b' }}>{liv.ville_destination || 'Douala'}</small>
                      </td>
                      <td>
                        {liv.livreur ? (
                          <span style={{ fontWeight: 600 }}>{liv.livreur.user?.nom}</span>
                        ) : (
                          <span style={{ color: '#94a3b8' }}>Non assigné</span>
                        )}
                      </td>
                      <td>
                        {liv.sortie_magasin_validee ? (
                          <span className="badge badge-green">
                            <CheckCircle size={12} /> Validée
                          </span>
                        ) : (
                          <span className="badge badge-orange">
                            <Clock size={12} /> À préparer
                          </span>
                        )}
                      </td>
                      <td>
                        {!liv.sortie_magasin_validee ? (
                          <button
                            type="button"
                            className="btn-primary"
                            style={{ padding: '6px 12px', fontSize: 11 }}
                            onClick={() => {
                              setSelectedLivraisonSortie(liv);
                              setFormSortie({ motif: `Colis remis en main propre pour course #${liv.numero_suivi || liv.reference}` });
                              setModalSortie(true);
                            }}
                          >
                            Valider sortie magasin
                          </button>
                        ) : (
                          <span style={{ fontSize: 11, color: '#64748b' }}>Sortie effectuée</span>
                        )}
                      </td>
                    </tr>
                  ))}
                  {sortiesMagasin.length === 0 && (
                    <tr>
                      <td colSpan="7" style={{ textAlign: 'center', padding: '36px', color: '#64748b' }}>
                        Aucune commande en attente de sortie magasin.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* ========================================================================= */}
        {/* ONGLET 6 : JOURNAL COMPLET DES MOUVEMENTS DE STOCK */}
        {/* ========================================================================= */}
        {activeTab === 'mouvements' && (
          <div className="magasinier-card">
            <div className="magasinier-card-header">
              <div>
                <h2><History size={20} style={{ color: '#059669' }} /> Journal d'Audit des Mouvements de Stock</h2>
                <p>Historique infalsifiable de toutes les entrées, dotations livreurs, sorties et ajustements.</p>
              </div>

              <div className="magasinier-filter-bar">
                <input type="search" placeholder="Rechercher un produit…" value={movementQuery} onChange={(e) => setMovementQuery(e.target.value)} aria-label="Rechercher un mouvement par produit" />
                <select value={movementPeriod} onChange={(e) => { setMovementPeriod(e.target.value); if (e.target.value === 'all') { setMovementAnchorDate(''); setMovementStartDate(''); setMovementEndDate(''); } }} aria-label="Période des mouvements">
                  <option value="all">Tout l’historique</option>
                  <option value="day">Par jour spécifique</option>
                  <option value="week">Par semaine</option>
                  <option value="month">Par mois</option>
                  <option value="custom">Période personnalisée</option>
                </select>
                {movementPeriod === 'day' && (
                  <input type="date" value={movementAnchorDate} onChange={(e) => setMovementAnchorDate(e.target.value)} title="Choisir le jour" aria-label="Date spécifique des mouvements" />
                )}
                {(movementPeriod === 'week' || movementPeriod === 'month') && (
                  <input type="date" value={movementAnchorDate} onChange={(e) => setMovementAnchorDate(e.target.value)} title="Date repère" aria-label="Date de référence des mouvements" />
                )}
                {movementPeriod === 'custom' && (
                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                    <span style={{ fontSize: 12, color: '#64748b' }}>Du</span>
                    <input type="date" value={movementStartDate} onChange={(e) => setMovementStartDate(e.target.value)} aria-label="Début de période des mouvements" />
                    <span style={{ fontSize: 12, color: '#64748b' }}>Au</span>
                    <input type="date" value={movementEndDate} onChange={(e) => setMovementEndDate(e.target.value)} aria-label="Fin de période des mouvements" />
                  </div>
                )}
                <select
                  className="magasinier-select"
                  value={selectedMvtTypeFilter}
                  onChange={(e) => setSelectedMvtTypeFilter(e.target.value)}
                >
                  <option value="">Tous les types de mouvements</option>
                  <option value="entree">Entrées magasin</option>
                  <option value="attribution">Dotations livreurs</option>
                  <option value="sortie">Sorties de stock</option>
                  <option value="retour">Retours magasin</option>
                  <option value="ajustement">Ajustements</option>
                </select>
                <select
                  className="magasinier-select"
                  value={selectedMovementLivreurId}
                  onChange={(e) => setSelectedMovementLivreurId(e.target.value)}
                  aria-label="Filtrer les mouvements par livreur"
                >
                  <option value="">Tous les livreurs</option>
                  {livreursList.map((livreur) => (
                    <option key={livreur.id} value={livreur.id}>{livreur.user?.nom || livreur.nom || `Livreur #${livreur.id}`}</option>
                  ))}
                </select>
                <button type="button" className="magasinier-export-button" onClick={exportMouvementsExcel} disabled={!filteredMouvements.length}>
                  <Download size={15} /> Exporter Excel
                </button>
              </div>
            </div>

            <div className="magasinier-table-wrap">
              <table className="magasinier-table">
                <thead>
                  <tr>
                    <th>DATE & HEURE</th>
                    <th>TYPE DE MOUVEMENT</th>
                    <th>PRODUIT</th>
                    <th>PARTENAIRE</th>
                    <th>CHAUFFEUR / CONCERNÉ</th>
                    <th>QUANTITÉ</th>
                    <th>STOCK AVANT → APRÈS</th>
                    <th>MOTIF & JUSTIFICATIF</th>
                  </tr>
                </thead>
                <tbody>
                  {pagedMouvements.map((m) => (
                    <tr key={m.id}>
                      <td>
                        <b>{new Date(m.created_at).toLocaleDateString('fr-FR')}</b>
                        <small style={{ display: 'block', color: '#64748b' }}>
                          {new Date(m.created_at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}
                        </small>
                      </td>
                      <td>{renderMvtBadge(m.type)}</td>
                      <td>
                        <b>{m.stock?.nom_produit || 'Produit'}</b>
                      </td>
                      <td>{m.partenaire?.raison_sociale || '—'}</td>
                      <td>
                        {m.livreur || m.livraison?.livreur ? (
                          <b>{m.livreur?.user?.nom || m.livraison?.livreur?.user?.nom || `Chauffeur #${m.livreur?.id || m.livraison?.livreur?.id}`}</b>
                        ) : (
                          <span style={{ color: '#94a3b8' }}>Magasin Central</span>
                        )}
                      </td>
                      <td>
                        <strong style={{ fontSize: 14 }}>{m.quantite} unités</strong>
                      </td>
                      <td>
                        <span style={{ color: '#64748b' }}>{m.quantite_avant}</span>
                        {' → '}
                        <b style={{ color: '#059669' }}>{m.quantite_apres}</b>
                      </td>
                      <td>
                        <small>{m.motif || '—'}</small>
                      </td>
                    </tr>
                  ))}
                  {filteredMouvements.length === 0 && (
                    <tr>
                      <td colSpan="8" style={{ textAlign: 'center', padding: '36px', color: '#64748b' }}>
                        Aucun mouvement de stock enregistré.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            {filteredMouvements.length >= 10 && (
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 12, padding: '12px 16px', borderTop: '1px solid #e2e8f0' }}>
                <span style={{ color: '#64748b', fontSize: 13 }}>Page {movementPage} sur {movementPageCount} · {filteredMouvements.length} mouvements</span>
                <button type="button" className="btn-secondary" disabled={movementPage <= 1} onClick={() => setMovementPage((page) => Math.max(1, page - 1))}>Précédent</button>
                <button type="button" className="btn-secondary" disabled={movementPage >= movementPageCount} onClick={() => setMovementPage((page) => Math.min(movementPageCount, page + 1))}>Suivant</button>
              </div>
            )}
          </div>
        )}
      </main>

      <DashboardMobileTools
        showSupport={false}
        items={[
          { icon: Layers, label: 'Accueil', active: activeTab === 'overview', onClick: () => setActiveTab('overview') },
          { icon: Boxes, label: 'Stock', active: activeTab === 'inventaire', onClick: () => setActiveTab('inventaire') },
          { icon: Truck, label: 'Dotations', active: activeTab === 'dotations', onClick: () => setActiveTab('dotations') },
          { icon: ArrowDownLeft, label: 'Entrées', active: activeTab === 'entrees', onClick: () => setActiveTab('entrees') },
          { icon: Menu, label: 'Menu', active: mobileMenuOpen, onClick: () => setMobileMenuOpen((open) => !open) },
        ]}
      />

      {/* ========================================================================= */}
      {/* MODAL 1 : ATTRIBUER DU STOCK À UN LIVREUR */}
      {/* ========================================================================= */}
      {modalAttribuer && (
        <div className="modal-overlay">
          <div className="modal-card">
            <div className="modal-header">
              <h3>Attribuer du stock à un livreur</h3>
              <button onClick={() => setModalAttribuer(false)}><X size={18} /></button>
            </div>
            <form onSubmit={handleAttribuerSubmit}>
              <div className="modal-body">
                <div className="form-group">
                  <label>Produit à prélever du magasin *</label>
                  <select
                    className="form-control"
                    required
                    value={formAttribuer.stock_id}
                    onChange={(e) => setFormAttribuer({ ...formAttribuer, stock_id: e.target.value })}
                  >
                    <option value="">Sélectionnez un produit...</option>
                    {inventaire.map((st) => (
                      <option key={st.id} value={st.id} disabled={st.quantite_magasin <= 0}>
                        {st.nom_produit} ({st.partenaire?.raison_sociale}) — {st.quantite_magasin} dispo en magasin
                      </option>
                    ))}
                  </select>
                </div>

                <div className="form-group">
                  <label>Livreur bénéficiaire *</label>
                  <select
                    className="form-control"
                    required
                    value={formAttribuer.livreur_id}
                    onChange={(e) => setFormAttribuer({ ...formAttribuer, livreur_id: e.target.value })}
                  >
                    <option value="">Sélectionnez un livreur...</option>
                    {livreursList.map((liv) => (
                      <option key={liv.id} value={liv.id}>
                        {liv.user?.nom} ({liv.zone_affectee || 'Zone standard'}) — {liv.moto_matricule}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="form-group">
                  <label>Quantité à attribuer *</label>
                  <input
                    type="number"
                    min="1"
                    className="form-control"
                    required
                    value={formAttribuer.quantite}
                    onChange={(e) => setFormAttribuer({ ...formAttribuer, quantite: e.target.value })}
                  />
                  <small style={{ color: '#64748b', marginTop: 4, display: 'block' }}>
                    Cette quantité sera déduite du magasin et ajoutée au coffre du chauffeur pour sa tournée.
                  </small>
                </div>

                <div className="form-group">
                  <label>Motif / Note</label>
                  <input
                    type="text"
                    className="form-control"
                    value={formAttribuer.motif}
                    onChange={(e) => setFormAttribuer({ ...formAttribuer, motif: e.target.value })}
                    placeholder="Ex: Dotation tournée Nord..."
                  />
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn-secondary" onClick={() => setModalAttribuer(false)}>
                  Annuler
                </button>
                <button type="submit" className="btn-primary">
                  Valider l'attribution
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 2 : RETOUR DE STOCK LIVREUR VERS MAGASIN */}
      {/* ========================================================================= */}
      {modalRetour && (
        <div className="modal-overlay">
          <div className="modal-card">
            <div className="modal-header">
              <h3>Retourner du stock au magasin central</h3>
              <button onClick={() => setModalRetour(false)}><X size={18} /></button>
            </div>
            <form onSubmit={handleRetourSubmit}>
              <div className="modal-body">
                <div className="form-group">
                  <label>Livreur concerné *</label>
                  <select
                    className="form-control"
                    required
                    value={formRetour.livreur_id}
                    onChange={(e) => setFormRetour({ ...formRetour, livreur_id: e.target.value })}
                  >
                    <option value="">Sélectionnez un livreur...</option>
                    {livreursList.map((liv) => (
                      <option key={liv.id} value={liv.id}>
                        {liv.user?.nom} ({liv.zone_affectee})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="form-group">
                  <label>Produit à réintégrer au magasin *</label>
                  <select
                    className="form-control"
                    required
                    value={formRetour.stock_id}
                    onChange={(e) => setFormRetour({ ...formRetour, stock_id: e.target.value })}
                  >
                    <option value="">Sélectionnez le produit...</option>
                    {inventaire.map((st) => (
                      <option key={st.id} value={st.id}>
                        {st.nom_produit} ({st.partenaire?.raison_sociale})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="form-group">
                  <label>Quantité retournée *</label>
                  <input
                    type="number"
                    min="1"
                    className="form-control"
                    required
                    value={formRetour.quantite}
                    onChange={(e) => setFormRetour({ ...formRetour, quantite: e.target.value })}
                  />
                </div>

                <div className="form-group">
                  <label>Motif du retour</label>
                  <input
                    type="text"
                    className="form-control"
                    value={formRetour.motif}
                    onChange={(e) => setFormRetour({ ...formRetour, motif: e.target.value })}
                  />
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn-secondary" onClick={() => setModalRetour(false)}>
                  Annuler
                </button>
                <button type="submit" className="btn-primary">
                  Confirmer le retour
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 3 : CONFIRMER UNE ENTRÉE EN STOCK (RAMASSAGE ARRIVÉ) */}
      {/* ========================================================================= */}
      {modalConfirmerEntree && selectedEntree && (
        <div className="modal-overlay">
          <div className="modal-card">
            <div className="modal-header">
              <h3>Confirmer l'entrée en stock magasin</h3>
              <button onClick={() => setModalConfirmerEntree(false)}><X size={18} /></button>
            </div>
            <form onSubmit={handleConfirmerEntreeSubmit}>
              <div className="modal-body">
                <div style={{ background: '#f8fafc', padding: '12px', borderRadius: 8, marginBottom: 14 }}>
                  <b>{selectedEntree.nom_produit}</b>
                  <p style={{ margin: '4px 0 0', color: '#64748b', fontSize: 12 }}>
                    Partenaire : {selectedEntree.partenaire?.raison_sociale} | Annoncé : {selectedEntree.quantite} unités
                  </p>
                  {Array.isArray(selectedEntree.articles) && selectedEntree.articles.length > 1 && <div style={{ display: 'grid', gap: 6, marginTop: 8 }}>{selectedEntree.articles.map((article, index) => <div key={`confirm-item-${index}`} style={{ display: 'flex', alignItems: 'center', gap: 8, color: '#475569', fontSize: 12 }}>{article.photo_path ? <ProductImage src={article.photo_path} alt={article.nom_produit} style={{ width: 34, height: 34, objectFit: 'cover', borderRadius: 5 }} /> : <Package size={16} />}<span>{article.nom_produit}: {article.quantite} unité(s)</span></div>)}</div>}
                </div>

                {!(Array.isArray(selectedEntree.articles) && selectedEntree.articles.length > 1) && <div className="form-group">
                  <label>Quantité physiquement reçue et comptée *</label>
                  <input
                    type="number"
                    min="1"
                    className="form-control"
                    required
                    value={formConfirmerEntree.quantite_recue}
                    onChange={(e) => setFormConfirmerEntree({ ...formConfirmerEntree, quantite_recue: e.target.value })}
                  />
                </div>}

                <div className="form-group">
                  <label>Notes / Contrôle qualité</label>
                  <input
                    type="text"
                    className="form-control"
                    value={formConfirmerEntree.notes}
                    onChange={(e) => setFormConfirmerEntree({ ...formConfirmerEntree, notes: e.target.value })}
                  />
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn-secondary" onClick={() => setModalConfirmerEntree(false)}>
                  Annuler
                </button>
                <button type="submit" className="btn-primary">
                  Valider l'entrée en stock
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {modalRefusEntree && selectedEntree && (
        <div className="modal-overlay">
          <div className="modal-card">
            <div className="modal-header">
              <h3>Refuser la réception du ramassage</h3>
              <button type="button" onClick={() => setModalRefusEntree(false)}><X size={18} /></button>
            </div>
            <form onSubmit={handleRefuserEntreeSubmit}>
              <div className="modal-body">
                <div style={{ padding: 12, borderRadius: 8, background: '#fff1f2', color: '#9f1239', marginBottom: 14 }}>
                  Aucun article ne sera ajouté au stock du partenaire. Celui-ci sera averti du refus.
                </div>
                <b>{selectedEntree.nom_produit}</b>
                <p style={{ margin: '4px 0 12px', color: '#64748b', fontSize: 12 }}>
                  {selectedEntree.partenaire?.raison_sociale || 'Partenaire'} · {selectedEntree.quantite} unités annoncées
                </p>
                <div className="form-group">
                  <label>Motif du refus *</label>
                  <textarea className="form-control" required minLength={4} maxLength={500} rows={4} value={refusMotif} onChange={(e) => setRefusMotif(e.target.value)} placeholder="Ex. colis non reçu, quantité incorrecte ou article endommagé" />
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn-secondary" onClick={() => setModalRefusEntree(false)}>Retour</button>
                <button type="submit" className="btn-primary" style={{ background: '#be123c' }}>Confirmer le refus</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 4 : NOUVEAU DÉPÔT DIRECT */}
      {/* ========================================================================= */}
      {modalEntreeDirecte && (
        <div className="modal-overlay">
          <div className="modal-card">
            <div className="modal-header">
              <h3>Nouveau dépôt direct en magasin</h3>
              <button onClick={() => setModalEntreeDirecte(false)}><X size={18} /></button>
            </div>
            <form onSubmit={handleEntreeDirecteSubmit}>
              <div className="modal-body">
                <div className="form-group">
                  <label>Partenaire dépositaire *</label>
                  <select
                    className="form-control"
                    required
                    value={formEntreeDirecte.partenaire_id}
                    onChange={(e) => setFormEntreeDirecte({ ...formEntreeDirecte, partenaire_id: e.target.value })}
                  >
                    <option value="">Sélectionnez un partenaire...</option>
                    {activePartners.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.raison_sociale} ({p.user?.nom})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="form-group">
                  <label>Nom du produit *</label>
                  <input
                    type="text"
                    className="form-control"
                    required
                    placeholder="Ex: Parfums Sauvage 100ml"
                    value={formEntreeDirecte.nom_produit}
                    onChange={(e) => setFormEntreeDirecte({ ...formEntreeDirecte, nom_produit: e.target.value })}
                  />
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                  <div className="form-group">
                    <label>Quantité déposée *</label>
                    <input
                      type="number"
                      min="1"
                      className="form-control"
                      required
                      value={formEntreeDirecte.quantite}
                      onChange={(e) => setFormEntreeDirecte({ ...formEntreeDirecte, quantite: e.target.value })}
                    />
                  </div>
                </div>

                <div className="form-group">
                  <label>Description du produit (facultatif)</label>
                  <input
                    type="text"
                    className="form-control"
                    value={formEntreeDirecte.description}
                    onChange={(e) => setFormEntreeDirecte({ ...formEntreeDirecte, description: e.target.value })}
                  />
                </div>

                <div className="form-group">
                  <label>Photo du produit (optionnel)</label>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => setDirectPhotoFile(e.target.files[0] || null)}
                    className="form-control"
                  />
                  {directPhotoPreview && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginTop: 10, padding: 10, border: '1px solid #dbe3ee', borderRadius: 10, background: '#f8fafc' }}>
                      <img src={directPhotoPreview} alt="Aperçu du produit déposé" style={{ width: 72, height: 72, objectFit: 'cover', borderRadius: 8, border: '1px solid #e2e8f0' }} />
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <b style={{ display: 'block', color: '#0f172a', fontSize: 12 }}>Aperçu de la photo</b>
                        <small style={{ display: 'block', marginTop: 3, color: '#64748b', overflowWrap: 'anywhere' }}>{directPhotoFile?.name}</small>
                      </div>
                      <button type="button" className="btn-secondary" onClick={() => setDirectPhotoFile(null)}>Retirer</button>
                    </div>
                  )}
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn-secondary" onClick={() => setModalEntreeDirecte(false)}>
                  Annuler
                </button>
                <button type="submit" className="btn-primary">
                  Enregistrer l'entrée
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {modalEditStock && selectedStockEdit && (
        <div className="modal-overlay" onMouseDown={(event) => { if (event.target === event.currentTarget) setModalEditStock(false); }}>
          <div className="modal-card">
            <div className="modal-header">
              <h3>Modifier le produit en stock</h3>
              <button type="button" onClick={() => setModalEditStock(false)} aria-label="Fermer"><X size={18} /></button>
            </div>
            <form onSubmit={handleModifierStockSubmit}>
              <div className="modal-body">
                <div style={{ marginBottom: 14, padding: 10, borderRadius: 9, background: '#f8fafc', color: '#475569', fontSize: 12 }}>
                  Partenaire : <b>{selectedStockEdit.partenaire?.raison_sociale || '—'}</b> · Quantité en magasin : <b>{selectedStockEdit.quantite_magasin}</b>
                </div>
                <div className="form-group">
                  <label>Nom du produit *</label>
                  <input className="form-control" required maxLength={200} value={editStockForm.nom_produit} onChange={(e) => setEditStockForm((form) => ({ ...form, nom_produit: e.target.value }))} />
                </div>
                <div className="form-group">
                  <label>Description (facultatif)</label>
                  <textarea className="form-control" rows={3} value={editStockForm.description} onChange={(e) => setEditStockForm((form) => ({ ...form, description: e.target.value }))} />
                </div>
                <div className="form-group">
                  <label>Quantité disponible au magasin *</label>
                  <input className="form-control" type="number" min="0" step="1" required value={editStockForm.quantite_magasin} onChange={(e) => setEditStockForm((form) => ({ ...form, quantite_magasin: e.target.value }))} />
                  <small style={{ display: 'block', marginTop: 5, color: '#64748b' }}>La différence sera inscrite dans le journal des mouvements.</small>
                </div>
                <div className="form-group">
                  <label>Prix unitaire (FCFA)</label>
                  <input className="form-control" type="number" min="0" step="1" value={editStockForm.prix_unitaire} onChange={(e) => setEditStockForm((form) => ({ ...form, prix_unitaire: e.target.value }))} />
                </div>
                <div className="form-group">
                  <label>Photo du produit (facultatif)</label>
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, padding: '9px 12px', border: '1px solid #cbd5e1', borderRadius: 8, cursor: 'pointer', color: '#334155', background: '#fff' }}>
                    <Upload size={15} /> Choisir une photo
                    <input type="file" accept="image/png,image/jpeg" hidden onChange={(e) => setEditStockPhoto(e.target.files?.[0] || null)} />
                  </label>
                  {(editStockPhotoPreview || selectedStockEdit.photo_path) && (
                    <div style={{ marginTop: 10, display: 'flex', alignItems: 'center', gap: 12 }}>
                      {editStockPhotoPreview
                        ? <img src={editStockPhotoPreview} alt="Aperçu du produit" style={{ width: 76, height: 76, objectFit: 'cover', borderRadius: 8, border: '1px solid #e2e8f0' }} />
                        : <ProductImage src={selectedStockEdit.photo_path} alt={selectedStockEdit.nom_produit} style={{ width: 76, height: 76, objectFit: 'cover', borderRadius: 8, border: '1px solid #e2e8f0' }} />}
                      <span style={{ fontSize: 12, color: '#64748b' }}>{editStockPhoto?.name || 'Photo actuelle'}</span>
                    </div>
                  )}
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn-secondary" onClick={() => setModalEditStock(false)}>Annuler</button>
                <button type="submit" className="btn-primary"><CheckCircle size={15} /> Enregistrer les modifications</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 5 : VALIDER SORTIE MAGASIN POUR COMMANDE */}
      {/* ========================================================================= */}
      {modalSortie && selectedLivraisonSortie && (
        <div className="modal-overlay">
          <div className="modal-card">
            <div className="modal-header">
              <h3>Valider la sortie physique du magasin</h3>
              <button onClick={() => setModalSortie(false)}><X size={18} /></button>
            </div>
            <form onSubmit={handleValiderSortieSubmit}>
              <div className="modal-body">
                <div style={{ background: '#f8fafc', padding: '14px', borderRadius: 10, marginBottom: 14 }}>
                  <b>Commande #{selectedLivraisonSortie.numero_suivi || selectedLivraisonSortie.reference}</b>
                  <p style={{ margin: '4px 0', fontSize: 12 }}>
                    Produit : {selectedLivraisonSortie.stock?.nom_produit} ({selectedLivraisonSortie.quantite || 1} unité)
                  </p>
                  <p style={{ margin: '4px 0', fontSize: 12, color: '#64748b' }}>
                    Destinataire : {selectedLivraisonSortie.nom_destinataire} ({selectedLivraisonSortie.ville_destination})
                  </p>
                </div>

                <div className="form-group">
                  <label>Observation / Remise au livreur</label>
                  <input
                    type="text"
                    className="form-control"
                    value={formSortie.motif}
                    onChange={(e) => setFormSortie({ ...formSortie, motif: e.target.value })}
                  />
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn-secondary" onClick={() => setModalSortie(false)}>
                  Annuler
                </button>
                <button type="submit" className="btn-accent">
                  Confirmer la sortie
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 6 : AJUSTEMENT D'INVENTAIRE */}
      {/* ========================================================================= */}
      {modalAjustement && selectedStockAjuster && (
        <div className="modal-overlay">
          <div className="modal-card">
            <div className="modal-header">
              <h3>Ajustement d'inventaire</h3>
              <button onClick={() => setModalAjustement(false)}><X size={18} /></button>
            </div>
            <form onSubmit={handleAjustementSubmit}>
              <div className="modal-body">
                <div style={{ background: '#f8fafc', padding: 12, borderRadius: 8, marginBottom: 14 }}>
                  <b>{selectedStockAjuster.nom_produit}</b>
                  <p style={{ margin: '4px 0 0', color: '#64748b', fontSize: 12 }}>
                    {formAjustement.cible === 'livreur' ? 'Le stock du livreur sélectionné sera vérifié par le serveur.' : formAjustement.cible === 'partenaire' ? `Stock disponible partenaire : ${selectedStockAjuster.quantite_disponible} unités` : `Stock actuel en magasin : ${selectedStockAjuster.quantite_magasin} unités`}
                  </p>
                </div>

                <div className="form-group">
                  <label>Stock concerné *</label>
                  <select className="form-control" value={formAjustement.cible} onChange={(e) => setFormAjustement({ ...formAjustement, cible: e.target.value, livreur_id: '' })}>
                    <option value="magasin">Stock central du magasin</option>
                    <option value="partenaire">Stock disponible du partenaire</option>
                    <option value="livreur">Stock embarqué d’un livreur</option>
                  </select>
                </div>

                {formAjustement.cible === 'livreur' && <div className="form-group">
                  <label>Livreur concerné *</label>
                  <select className="form-control" required value={formAjustement.livreur_id} onChange={(e) => setFormAjustement({ ...formAjustement, livreur_id: e.target.value })}>
                    <option value="">Choisir un livreur</option>
                    {livreursList.map((item) => <option key={item.id} value={item.id}>{item.user?.nom || item.nom || `Livreur #${item.id}`}</option>)}
                  </select>
                </div>}

                <div className="form-group">
                  <label>Type d'ajustement *</label>
                  <select
                    className="form-control"
                    value={formAjustement.type_ajustement}
                    onChange={(e) => setFormAjustement({ ...formAjustement, type_ajustement: e.target.value })}
                  >
                    <option value="negatif">Diminution (-) (Perte, casse, vol, anomalie)</option>
                    <option value="positif">Augmentation (+) (Retrouvé en inventaire, régularisation)</option>
                  </select>
                </div>

                <div className="form-group">
                  <label>Quantité à ajuster *</label>
                  <input
                    type="number"
                    min="1"
                    className="form-control"
                    required
                    value={formAjustement.quantite}
                    onChange={(e) => setFormAjustement({ ...formAjustement, quantite: parseInt(e.target.value, 10) || 1 })}
                  />
                </div>

                <div className="form-group">
                  <label>Motif obligatoire *</label>
                  <input
                    type="text"
                    className="form-control"
                    required
                    placeholder="Ex: 2 flacons cassés lors de la manutention"
                    value={formAjustement.motif}
                    onChange={(e) => setFormAjustement({ ...formAjustement, motif: e.target.value })}
                  />
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn-secondary" onClick={() => setModalAjustement(false)}>
                  Annuler
                </button>
                <button type="submit" className="btn-primary">
                  Appliquer l'ajustement
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

export default MagasinierDashboard;
