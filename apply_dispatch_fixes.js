const fs = require('fs');

let code = fs.readFileSync('frontend/src/pages/DispatchDashboard.jsx', 'utf8');

// Normalize line endings to \n
code = code.replace(/\r\n/g, '\n');

// 1. In queue tools: remove date buttons & date picker, leave only search bar and refresh button
// And set default queueDate to 'all'
code = code.replace(
  "const [queueDate, setQueueDate] = useState(localDateInput);",
  "const [queueDate, setQueueDate] = useState('all');"
);

const queueToolsOld = `              <div className="dispatch-queue-tools" style={{ display: 'flex', gap: '10px' }}>
                <button
                  type="button"
                  onClick={() => setQueueDate(localDateInput)}
                  style={{
                    padding: '8px 12px',
                    borderRadius: '8px',
                    border: '1px solid #cbd5e1',
                    background: queueDate === localDateInput ? '#0284c7' : '#ffffff',
                    color: queueDate === localDateInput ? '#ffffff' : '#334155',
                    fontSize: '12px',
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  Aujourd'hui
                </button>
                <button
                  type="button"
                  onClick={() => setQueueDate('all')}
                  style={{
                    padding: '8px 12px',
                    borderRadius: '8px',
                    border: '1px solid #cbd5e1',
                    background: queueDate === 'all' ? '#0284c7' : '#ffffff',
                    color: queueDate === 'all' ? '#ffffff' : '#334155',
                    fontSize: '12px',
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  Toutes les dates
                </button>
                <input
                  type="date"
                  aria-label="Date de réception des commandes"
                  value={queueDate === 'all' ? '' : queueDate}
                  onChange={(e) => setQueueDate(e.target.value)}
                  style={{ padding: '8px 10px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '13px' }}
                />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Rechercher par N°, client, tél..."
                  style={{ padding: '8px 14px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '13px', width: '240px' }}
                />
                <button onClick={fetchAll} style={{ padding: '8px 14px', borderRadius: '8px', border: '1px solid #cbd5e1', background: '#fff', cursor: 'pointer' }}>
                  <RefreshCw size={15} />
                </button>
              </div>`;

const queueToolsNew = `              <div className="dispatch-queue-tools" style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Rechercher par N°, client, tél..."
                  style={{ padding: '8px 14px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '13px', width: '280px' }}
                />
                <button onClick={fetchAll} style={{ padding: '8px 14px', borderRadius: '8px', border: '1px solid #cbd5e1', background: '#fff', cursor: 'pointer' }} title="Actualiser la file">
                  <RefreshCw size={15} />
                </button>
              </div>`;

if (code.includes(queueToolsOld)) {
  code = code.replace(queueToolsOld, queueToolsNew);
  console.log('1. Updated Queue tools: removed date inputs, kept search bar and refresh');
} else {
  console.warn('1. Warning: queueToolsOld not found exactly');
}

// 2. In Partner subtab: remove duplicated driver adjustments table, and add JournalFinancierAuditTable for partners
const partnerDuplicateStart = `              {/* Également affiché ici : Ajustements des caisses livreurs pour un accès direct */}
              <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 14, padding: '20px', boxShadow: '0 2px 8px rgba(0,0,0,0.03)', marginTop: 20 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
                  <div>
                    <h3 style={{ margin: 0, fontSize: 16, fontWeight: 800, color: '#0f172a' }}>Ajustements des caisses et commissions des livreurs</h3>
                    <p style={{ margin: '4px 0 0', fontSize: 12, color: '#64748b' }}>Attribuer une prime exceptionnelle ou appliquer une retenue sur le solde d'un livreur.</p>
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
                            {driver.user?.nom || driver.nom || \`Livreur #\${driver.id}\`}
                          </td>
                          <td style={{ padding: '14px', textAlign: 'right' }}>
                            <div style={{ display: 'inline-flex', gap: 8 }}>
                              <button
                                type="button"
                                onClick={async () => {
                                  const montant = Number(window.prompt('Montant de la prime à créditer (FCFA) :'));
                                  const motif = window.prompt('Motif explicatif de la prime :');
                                  if (montant > 0 && motif?.trim()) {
                                    await api.post(\`/dispatch/chauffeurs/\${driver.id}/commission-manuelle\`, { montant, sens: 'credit', motif: motif.trim() });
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
                                  const montant = Number(window.prompt('Montant à déduire du solde (FCFA) :'));
                                  const motif = window.prompt('Motif obligatoire de la déduction :');
                                  if (montant > 0 && motif?.trim()) {
                                    await api.post(\`/dispatch/chauffeurs/\${driver.id}/commission-manuelle\`, { montant, sens: 'debit', motif: motif.trim() });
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
                                - Déduire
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
              </div>`;

const partnerAuditReplacement = `              <div style={{ marginTop: 24 }}>
                <JournalFinancierAuditTable
                  endpoint="/dispatch/journal-mouvements-financiers"
                  defaultCategorie="retrait_partenaire"
                  title="Audit & Historique des Mouvements Financiers Partenaires"
                />
              </div>`;

if (code.includes(partnerDuplicateStart)) {
  code = code.replace(partnerDuplicateStart, partnerAuditReplacement);
  console.log('2. Removed duplicate driver adjustments from partner subtab and inserted JournalFinancierAuditTable for partners');
} else {
  console.warn('2. Warning: partnerDuplicateStart not found exactly');
}

// 3. In Driver subtab: fix colSpan="6" to "7" and insert JournalFinancierAuditTable for drivers
code = code.replace(
  '<td colSpan="6" style={{ textAlign: \'center\', padding: \'2.5rem\', color: \'#94a3b8\' }}>',
  '<td colSpan="7" style={{ textAlign: \'center\', padding: \'2.5rem\', color: \'#94a3b8\' }}>'
);

const driverSubtabEnd = `                        {!drivers.length && (
                          <tr><td colSpan="2" style={{ textAlign: 'center', padding: 24, color: '#94a3b8' }}>Aucun livreur disponible.</td></tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
                
              </>`;

const driverSubtabEndWithAudit = `                        {!drivers.length && (
                          <tr><td colSpan="2" style={{ textAlign: 'center', padding: 24, color: '#94a3b8' }}>Aucun livreur disponible.</td></tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div style={{ marginTop: 24 }}>
                  <JournalFinancierAuditTable
                    endpoint="/dispatch/journal-mouvements-financiers"
                    defaultCategorie="retrait_livreur"
                    title="Audit & Historique des Mouvements Financiers Livreurs"
                  />
                </div>
              </>`;

if (code.includes(driverSubtabEnd)) {
  code = code.replace(driverSubtabEnd, driverSubtabEndWithAudit);
  console.log('3. Inserted JournalFinancierAuditTable for drivers in driver subtab');
} else {
  console.warn('3. Warning: driverSubtabEnd not found exactly');
}

// 4. In Rapport journalier: add "Toutes les dates" button, update subtitle and CSV filename
const oldRapportButtons = `                <button
                  type="button"
                  onClick={() => {
                    const y = new Date();
                    y.setDate(y.getDate() - 1);
                    const yd = \`\${y.getFullYear()}-\${String(y.getMonth() + 1).padStart(2, '0')}-\${String(y.getDate()).padStart(2, '0')}\`;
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
                </button>`;

const newRapportButtons = `                <button
                  type="button"
                  onClick={() => {
                    const y = new Date();
                    y.setDate(y.getDate() - 1);
                    const yd = \`\${y.getFullYear()}-\${String(y.getMonth() + 1).padStart(2, '0')}-\${String(y.getDate()).padStart(2, '0')}\`;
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
                </button>`;

if (code.includes(oldRapportButtons)) {
  code = code.replace(oldRapportButtons, newRapportButtons);
  console.log('4. Added "Toutes les dates" button to Rapport journalier');
} else {
  console.warn('4. Warning: oldRapportButtons not found');
}

// In input date in rapport:
code = code.replace(
  '<input\n                    type="date"\n                    value={rapportDate}',
  '<input\n                    type="date"\n                    value={rapportDate === \'all\' ? \'\' : rapportDate}'
);

// In rapport title:
code = code.replace(
  "Activité du {new Date(rapportDate + 'T00:00:00').toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })}",
  "Activité {rapportDate === 'all' ? 'globale (Toutes les dates)' : `du ${new Date(rapportDate + 'T00:00:00').toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })}`}"
);

// In CSV export:
code = code.replace(
  "link.setAttribute('download', `Rapport_Dispatch_${rapportDate}.csv`);",
  "link.setAttribute('download', `Rapport_Dispatch_${rapportDate === 'all' ? 'Toutes_les_dates' : rapportDate}.csv`);"
);

fs.writeFileSync('frontend/src/pages/DispatchDashboard.jsx', code, 'utf8');
console.log('FINISHED: DispatchDashboard.jsx updated successfully!');
