import React, { useState, useEffect, useMemo } from 'react';
import {
  Search,
  Calendar,
  Filter,
  RefreshCw,
  Eye,
  CheckCircle2,
  Clock,
  XCircle,
  TrendingDown,
  TrendingUp,
  FileText,
  UserCheck
} from 'lucide-react';
import api from '../services/api';
import { getServerOrigin } from '../services/urls';
import ImageLightboxModal from './ImageLightboxModal';
import { useSocket } from '../context/SocketContext';

export default function JournalFinancierAuditTable({ endpoint = '/admin/journal-mouvements-financiers', title = "Journal & Audit des Mouvements Financiers", defaultCategorie = 'all' }) {
  const [journal, setJournal] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [filterCategorie, setFilterCategorie] = useState(defaultCategorie);
  const [filterStatut, setFilterStatut] = useState('all');
  const [filterDate, setFilterDate] = useState('');
  const [lightboxImage, setLightboxImage] = useState(null);
  const [currentPage, setCurrentPage] = useState(1);
  const pageSize = 10;
  const { socket } = useSocket();

  useEffect(() => {
    if (defaultCategorie) {
      setFilterCategorie(defaultCategorie);
    }
  }, [defaultCategorie]);

  const fetchJournal = async () => {
    try {
      setLoading(true);
      const res = await api.get(endpoint);
      if (Array.isArray(res.data)) {
        setJournal(res.data);
      }
    } catch (err) {
      console.error('Erreur chargement journal financier:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchJournal();
  }, [endpoint]);

  useEffect(() => {
    if (!socket) return undefined;
    const refreshJournal = () => fetchJournal();
    ['livreurs_mis_a_jour', 'finances_partenaire_mises_a_jour', 'versements_livreurs_mis_a_jour', 'retraits_commissions_mis_a_jour'].forEach((event) => socket.on(event, refreshJournal));
    return () => ['livreurs_mis_a_jour', 'finances_partenaire_mises_a_jour', 'versements_livreurs_mis_a_jour', 'retraits_commissions_mis_a_jour'].forEach((event) => socket.off(event, refreshJournal));
  }, [socket, endpoint]);

  const filtered = useMemo(() => {
    return journal.filter((item) => {
      if (search.trim()) {
        const q = search.toLowerCase();
        const matchesRef = item.reference?.toLowerCase().includes(q);
        const matchesCible = item.cible_nom?.toLowerCase().includes(q) || item.cible_telephone?.includes(q);
        const matchesMotif = item.motif?.toLowerCase().includes(q);
        const matchesOperateur = item.operateur?.toLowerCase().includes(q);
        if (!matchesRef && !matchesCible && !matchesMotif && !matchesOperateur) return false;
      }

      if (filterCategorie !== 'all') {
        if (filterCategorie === 'retrait_partenaire' && item.categorie !== 'Retrait Partenaire') return false;
        if (filterCategorie === 'retrait_livreur' && item.categorie !== 'Retrait Livreur') return false;
        if (filterCategorie === 'versement' && item.categorie !== 'Versement Caisse') return false;
        if (filterCategorie === 'ajustement' && !item.categorie?.includes('Ajustement')) return false;
      }

      if (filterStatut !== 'all') {
        if (filterStatut === 'valide' && item.statut !== 'valide') return false;
        if (filterStatut === 'en_attente' && item.statut !== 'en_attente') return false;
        if (filterStatut === 'refuse' && item.statut !== 'annule' && item.statut !== 'refuse') return false;
      }

      if (filterDate) {
        const itemDateStr = new Date(item.date).toISOString().slice(0, 10);
        if (itemDateStr !== filterDate) return false;
      }

      return true;
    });
  }, [journal, search, filterCategorie, filterStatut, filterDate]);
  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const pageItems = useMemo(() => filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize), [filtered, currentPage]);

  useEffect(() => setCurrentPage(1), [search, filterCategorie, filterStatut, filterDate, endpoint]);
  useEffect(() => setCurrentPage((page) => Math.min(page, totalPages)), [totalPages]);

  return (
    <section className="merchant-table-card" style={{ marginTop: '24px', background: '#ffffff', borderRadius: '14px', border: '1px solid #e2e8f0', boxShadow: '0 4px 6px -1px rgba(0,0,0,0.05)', padding: '20px' }}>
      {/* Lightbox modal pour agrandir la capture */}
      <ImageLightboxModal
        isOpen={Boolean(lightboxImage)}
        src={lightboxImage}
        onClose={() => setLightboxImage(null)}
      />

      <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '14px', marginBottom: '16px' }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <FileText size={20} color="#0284c7" />
            <h3 style={{ margin: 0, fontSize: '17px', fontWeight: '800', color: '#0f172a' }}>
              {title}
            </h3>
          </div>
          <p style={{ margin: '4px 0 0', fontSize: '13px', color: '#64748b' }}>
            Traçabilité intégrale : validation et refus de retraits, versements caisses, ajustements crédits/débits avec solde avant/après et auteur.
          </p>
        </div>

        <button
          type="button"
          onClick={fetchJournal}
          disabled={loading}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '6px',
            padding: '8px 14px',
            borderRadius: '8px',
            border: '1px solid #cbd5e1',
            background: '#f8fafc',
            color: '#334155',
            fontWeight: '700',
            fontSize: '12px',
            cursor: 'pointer',
          }}
        >
          <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
          Actualiser le journal
        </button>
      </header>

      {/* Barres de filtres stylisées */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', alignItems: 'center', marginBottom: '16px', background: '#f8fafc', padding: '12px', borderRadius: '10px', border: '1px solid #e2e8f0' }}>
        {/* Recherche */}
        <div style={{ flex: '1 1 220px', minWidth: '200px', display: 'flex', alignItems: 'center', gap: '8px', background: '#fff', border: '1px solid #cbd5e1', borderRadius: '8px', padding: '6px 12px' }}>
          <Search size={15} color="#94a3b8" />
          <input
            type="text"
            placeholder="Rechercher réf, partenaire, livreur, motif..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            style={{ border: 'none', outline: 'none', width: '100%', fontSize: '12px', color: '#1e293b' }}
          />
        </div>

        {/* Filtre catégorie */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', background: '#fff', border: '1px solid #cbd5e1', borderRadius: '8px', padding: '6px 10px' }}>
          <Filter size={14} color="#64748b" />
          <select
            value={filterCategorie}
            onChange={(e) => setFilterCategorie(e.target.value)}
            style={{ border: 'none', outline: 'none', fontSize: '12px', color: '#334155', fontWeight: '600', cursor: 'pointer' }}
          >
            <option value="all">Tous les types d'opérations</option>
            <option value="retrait_partenaire">Retraits Partenaires (Gains)</option>
            <option value="retrait_livreur">Retraits Commissions Livreurs</option>
            <option value="versement">Versements Caisses Livreurs</option>
            <option value="ajustement">Ajustements Manuels Caisses</option>
          </select>
        </div>

        {/* Filtre statut */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', background: '#fff', border: '1px solid #cbd5e1', borderRadius: '8px', padding: '6px 10px' }}>
          <select
            value={filterStatut}
            onChange={(e) => setFilterStatut(e.target.value)}
            style={{ border: 'none', outline: 'none', fontSize: '12px', color: '#334155', fontWeight: '600', cursor: 'pointer' }}
          >
            <option value="all">Tous les statuts</option>
            <option value="valide">✅ Validé / Effectué</option>
            <option value="en_attente">⏳ En attente de traitement</option>
            <option value="refuse">❌ Refusé / Annulé</option>
          </select>
        </div>

        {/* Filtre date */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', background: '#fff', border: '1px solid #cbd5e1', borderRadius: '8px', padding: '6px 10px' }}>
          <Calendar size={14} color="#64748b" />
          <input
            type="date"
            value={filterDate}
            onChange={(e) => setFilterDate(e.target.value)}
            style={{ border: 'none', outline: 'none', fontSize: '12px', color: '#334155' }}
          />
          {filterDate && (
            <button
              type="button"
              onClick={() => setFilterDate('')}
              style={{ border: 'none', background: 'transparent', color: '#ef4444', fontSize: '11px', cursor: 'pointer', fontWeight: '700' }}
            >
              Effacer
            </button>
          )}
        </div>

        <span style={{ fontSize: '12px', color: '#64748b', fontWeight: '700', marginLeft: 'auto' }}>
          {filtered.length} opération(s)
        </span>
      </div>

      {/* Tableau complet */}
      <div className="admin-table-scroll" style={{ overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '12px' }}>
          <thead>
            <tr style={{ background: '#f1f5f9', borderBottom: '2px solid #e2e8f0', color: '#475569', fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              <th style={{ padding: '10px 12px' }}>DATE & HEURE</th>
              <th style={{ padding: '10px 12px' }}>OPÉRATION & RÉF</th>
              <th style={{ padding: '10px 12px' }}>BÉNÉFICIAIRE</th>
              <th style={{ padding: '10px 12px' }}>MONTANT & SENS</th>
              <th style={{ padding: '10px 12px' }}>SOLDE AVANT / APRÈS</th>
              <th style={{ padding: '10px 12px' }}>STATUT</th>
              <th style={{ padding: '10px 12px' }}>AUTEUR / OPÉRATEUR</th>
              <th style={{ padding: '10px 12px', textAlign: 'center' }}>CAPTURE / REÇU</th>
              <th style={{ padding: '10px 12px' }}>MOTIF & DÉTAILS</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan="9" style={{ textAlign: 'center', padding: '2rem', color: '#64748b' }}>
                  Chargement des mouvements financiers...
                </td>
              </tr>
            ) : filtered.length === 0 ? (
              <tr>
                <td colSpan="9" style={{ textAlign: 'center', padding: '2rem', color: '#64748b' }}>
                  Aucun mouvement financier ne correspond à cette sélection.
                </td>
              </tr>
            ) : (
              pageItems.map((item) => {
                const isDebit = item.sens === 'debit';
                const isValide = item.statut === 'valide';
                const isAttente = item.statut === 'en_attente';
                const isRefuse = item.statut === 'annule' || item.statut === 'refuse';

                return (
                  <tr key={item.id} style={{ borderBottom: '1px solid #f1f5f9', transition: 'background 0.15s' }}>
                    {/* Date & Heure */}
                    <td style={{ padding: '10px 12px', whiteSpace: 'nowrap' }}>
                      <strong style={{ color: '#0f172a', display: 'block' }}>
                        {new Date(item.date).toLocaleDateString('fr-FR')}
                      </strong>
                      <small style={{ color: '#64748b', fontSize: '11px' }}>
                        {new Date(item.date).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                      </small>
                    </td>

                    {/* Opération & Réf */}
                    <td style={{ padding: '10px 12px' }}>
                      <span
                        style={{
                          display: 'inline-block',
                          fontSize: '11px',
                          fontWeight: '800',
                          padding: '2px 8px',
                          borderRadius: '6px',
                          background: item.categorie === 'Retrait Partenaire' ? '#fdf2f8' : item.categorie === 'Retrait Livreur' ? '#eff6ff' : item.categorie === 'Versement Caisse' ? '#f0fdf4' : '#faf5ff',
                          color: item.categorie === 'Retrait Partenaire' ? '#be185d' : item.categorie === 'Retrait Livreur' ? '#1d4ed8' : item.categorie === 'Versement Caisse' ? '#15803d' : '#7e22ce',
                          marginBottom: '3px',
                        }}
                      >
                        {item.type}
                      </span>
                      <small style={{ display: 'block', color: '#64748b', fontFamily: 'monospace' }}>
                        {item.reference}
                      </small>
                    </td>

                    {/* Bénéficiaire */}
                    <td style={{ padding: '10px 12px' }}>
                      <strong style={{ color: '#1e293b', display: 'block' }}>
                        {item.cible_nom}
                      </strong>
                      <small style={{ color: '#64748b' }}>
                        {item.cible_role} {item.cible_ville ? `• ${item.cible_ville}` : ''} {item.cible_telephone ? `(${item.cible_telephone})` : ''}
                      </small>
                    </td>

                    {/* Montant & Sens */}
                    <td style={{ padding: '10px 12px', whiteSpace: 'nowrap' }}>
                      <strong style={{ color: isDebit ? '#dc2626' : '#16a34a', fontSize: '13px', display: 'flex', alignItems: 'center', gap: '3px' }}>
                        {isDebit ? <TrendingDown size={14} /> : <TrendingUp size={14} />}
                        {isDebit ? '− ' : '+ '}{Number(item.montant).toLocaleString('fr-FR')} FCFA
                      </strong>
                    </td>

                    {/* Solde Avant / Après */}
                    <td style={{ padding: '10px 12px', whiteSpace: 'nowrap' }}>
                      {item.solde_avant !== null ? (
                        <div>
                          <span style={{ color: '#475569', fontSize: '11px' }}>
                            Av. {Number(item.solde_avant).toLocaleString('fr-FR')} FCFA
                          </span>
                          <span style={{ display: 'block', color: '#0f172a', fontWeight: '700', fontSize: '11px' }}>
                            Ap. {Number(item.solde_apres ?? (isDebit ? item.solde_avant - item.montant : item.solde_avant + item.montant)).toLocaleString('fr-FR')} FCFA
                          </span>
                        </div>
                      ) : (
                        <span style={{ color: '#94a3b8', fontStyle: 'italic', fontSize: '11px' }}>—</span>
                      )}
                    </td>

                    {/* Statut */}
                    <td style={{ padding: '10px 12px', whiteSpace: 'nowrap' }}>
                      <span
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '4px',
                          padding: '4px 8px',
                          borderRadius: '6px',
                          fontWeight: '700',
                          fontSize: '11px',
                          background: isValide ? '#ecfdf5' : isAttente ? '#fffbeb' : '#fef2f2',
                          color: isValide ? '#059669' : isAttente ? '#b45309' : '#dc2626',
                        }}
                      >
                        {isValide ? <CheckCircle2 size={12} /> : isAttente ? <Clock size={12} /> : <XCircle size={12} />}
                        {isValide ? 'Validé' : isAttente ? 'En attente' : 'Refusé'}
                      </span>
                    </td>

                    {/* Auteur / Opérateur */}
                    <td style={{ padding: '10px 12px', whiteSpace: 'nowrap' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
                        <UserCheck size={13} color="#64748b" />
                        <span style={{ color: '#1e293b', fontWeight: '600' }}>
                          {item.operateur}
                        </span>
                      </div>
                    </td>

                    {/* Capture / Reçu avec agrandissement modal */}
                    <td style={{ padding: '10px 12px', textAlign: 'center' }}>
                      {item.justificatif_path ? (
                        <button
                          type="button"
                          onClick={() => setLightboxImage(`${getServerOrigin()}${item.justificatif_path}`)}
                          style={{
                            padding: 0,
                            border: '2px solid #0284c7',
                            borderRadius: '8px',
                            overflow: 'hidden',
                            width: '42px',
                            height: '42px',
                            cursor: 'pointer',
                            display: 'inline-block',
                            boxShadow: '0 2px 4px rgba(0,0,0,0.1)',
                            verticalAlign: 'middle',
                          }}
                          title="Cliquer pour voir la capture agrandie"
                        >
                          <img
                            src={`${getServerOrigin()}${item.justificatif_path}`}
                            alt="Reçu"
                            style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                          />
                        </button>
                      ) : (
                        <span style={{ color: '#cbd5e1', fontSize: '11px', fontStyle: 'italic' }}>Aucune</span>
                      )}
                    </td>

                    {/* Motif & Détails */}
                    <td style={{ padding: '10px 12px', maxWidth: '240px' }}>
                      <div style={{ fontSize: '11px', color: '#334155', wordBreak: 'break-word' }}>
                        {item.motif || '—'}
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
      <footer style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', paddingTop: 14, color: '#64748b', fontSize: 12 }}>
        <span>
          {filtered.length ? `Affichage ${(currentPage - 1) * pageSize + 1}–${Math.min(currentPage * pageSize, filtered.length)} sur ${filtered.length} opérations` : '0 opération'} · 10 par page
        </span>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <button type="button" onClick={() => setCurrentPage((page) => Math.max(1, page - 1))} disabled={currentPage <= 1} style={{ padding: '7px 11px', border: '1px solid #cbd5e1', borderRadius: 7, background: currentPage <= 1 ? '#f8fafc' : '#fff', color: '#334155', cursor: currentPage <= 1 ? 'not-allowed' : 'pointer' }}>Précédent</button>
          <b style={{ minWidth: 48, textAlign: 'center', color: '#334155' }}>{currentPage} / {totalPages}</b>
          <button type="button" onClick={() => setCurrentPage((page) => Math.min(totalPages, page + 1))} disabled={currentPage >= totalPages} style={{ padding: '7px 11px', border: '1px solid #cbd5e1', borderRadius: 7, background: currentPage >= totalPages ? '#f8fafc' : '#fff', color: '#334155', cursor: currentPage >= totalPages ? 'not-allowed' : 'pointer' }}>Suivant</button>
        </div>
      </footer>
    </section>
  );
}
