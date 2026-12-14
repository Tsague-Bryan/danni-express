import React, { useEffect, useMemo, useState } from 'react';
import api from '../services/api';
import '../styles/consommations-table.css';

const localDateKey = (date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
const periodRange = (period, startDate, endDate) => {
  const today = new Date();
  const end = localDateKey(today);
  if (period === 'all') return { dateDebut: '', dateFin: '' };
  if (period === 'custom') return { dateDebut: startDate, dateFin: endDate };
  if (period === 'day') return { dateDebut: end, dateFin: end };
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  if (period === 'week') {
    const offset = (start.getDay() + 6) % 7;
    start.setDate(start.getDate() - offset);
  } else if (period === 'month') {
    start.setDate(1);
  } else if (period === '30') {
    start.setDate(start.getDate() - 29);
  }
  return { dateDebut: localDateKey(start), dateFin: end };
};

export function ConsommationsTable({ endpoint, title = 'Historique des consommations', driverScoped = false, theme = 'light', onAdd, refreshKey = 0 }) {
  const [period, setPeriod] = useState('day');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const { dateDebut, dateFin } = periodRange(period, startDate, endDate);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    api.get(endpoint, { params: { dateDebut, dateFin } })
      .then(({ data }) => { if (active) setRows(Array.isArray(data) ? data : []); })
      .catch((err) => { if (active) setError(err.response?.data?.message || 'Impossible de charger les consommations.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [endpoint, dateDebut, dateFin, refreshKey]);

  const totals = useMemo(() => rows.reduce((sum, row) => {
    const depart = Number(row.kilometrage_depart || 0);
    const arrivee = Number(row.kilometrage_arrivee || 0);
    return {
      recharge: sum.recharge + Number(row.recharge_montant || 0),
      kwh: sum.kwh + Number(row.recharge_kwh || 0),
      distance: sum.distance + (arrivee >= depart && arrivee > 0 ? arrivee - depart : 0),
    };
  }, { recharge: 0, kwh: 0, distance: 0 }), [rows]);

  const muted = theme === 'dark' ? '#cbd5e1' : '#64748b';
  const border = theme === 'dark' ? '#334155' : '#e2e8f0';
  const panel = theme === 'dark' ? '#1e293b' : '#ffffff';

  return (
    <section className="driver-table-section consumption-history" style={{ marginTop: 16, background: panel, color: theme === 'dark' ? '#f8fafc' : '#0f172a' }}>
      <header>
        <div><h2>{title}</h2><p>Filtrez les saisies et consultez les totaux de la période.</p></div>
        <div className="consumption-history-actions">
          <span>{rows.length} saisie(s)</span>
          {onAdd && <button type="button" onClick={onAdd}>+ Consigner</button>}
        </div>
      </header>
      <div className="consumption-filters">
        <label>Période
          <select value={period} onChange={(event) => setPeriod(event.target.value)}>
            <option value="day">Aujourd’hui</option><option value="week">Cette semaine</option><option value="month">Ce mois</option><option value="30">30 derniers jours</option><option value="all">Tout l’historique</option><option value="custom">Personnalisée</option>
          </select>
        </label>
        {period === 'custom' && <>
          <label>Du<input type="date" value={startDate} onChange={(event) => setStartDate(event.target.value)} /></label>
          <label>Au<input type="date" value={endDate} onChange={(event) => setEndDate(event.target.value)} /></label>
        </>}
      </div>
      <div className="consumption-totals">
        <div><small>Consommations</small><strong>{rows.length}</strong></div>
        <div><small>Distance parcourue</small><strong>{totals.distance.toLocaleString('fr-FR')} km</strong></div>
        <div><small>Recharge totale</small><strong>{totals.recharge.toLocaleString('fr-FR')} FCFA</strong></div>
        <div><small>Énergie chargée</small><strong>{totals.kwh.toLocaleString('fr-FR')} kWh</strong></div>
      </div>
      <div className="driver-scroll consumption-scroll" style={{ borderTop: `1px solid ${border}` }}>
        <table>
          <thead><tr><th>Date / heure</th>{!driverScoped && <th>Livreur</th>}<th>Km départ → arrivée</th><th>Batterie départ → arrivée</th><th>Recharge</th><th>Montant</th><th>Énergie</th><th>Notes</th></tr></thead>
          <tbody>
            {loading ? <tr><td colSpan={driverScoped ? 7 : 8} style={{ textAlign: 'center', color: muted }}>Chargement…</td></tr>
              : error ? <tr><td colSpan={driverScoped ? 7 : 8} style={{ textAlign: 'center', color: '#dc2626' }}>{error}</td></tr>
                : rows.length === 0 ? <tr><td colSpan={driverScoped ? 7 : 8} style={{ textAlign: 'center', color: muted }}>Aucune consommation pour cette période.</td></tr>
                  : rows.map((row) => <tr key={row.id}>
                    <td><strong>{row.date ? new Date(`${row.date}T00:00:00`).toLocaleDateString('fr-FR') : '—'}</strong><small>{row.heure || '—'}</small></td>
                    {!driverScoped && <td>{row.livreur?.user?.nom || row.livreur?.nom || `Livreur #${row.livreur_id}`}</td>}
                    <td>{row.kilometrage_depart ?? '—'} → {row.kilometrage_arrivee ?? '—'} km</td>
                    <td>{row.batterie_depart ?? '—'}% → {row.batterie_arrivee ?? '—'}%</td>
                    <td>{row.recharge_effectuee ? 'Oui' : 'Non'}</td>
                    <td>{Number(row.recharge_montant || 0).toLocaleString('fr-FR')} FCFA</td>
                    <td>{row.recharge_kwh != null ? `${Number(row.recharge_kwh).toLocaleString('fr-FR')} kWh` : '—'}</td>
                    <td>{row.notes || '—'}</td>
                  </tr>)}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export default ConsommationsTable;
