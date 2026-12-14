const fs = require('fs');

let code = fs.readFileSync('frontend/src/pages/DispatchDashboard.jsx', 'utf8');

const startTag = "{/* Également affiché ici : Ajustements des caisses livreurs pour un accès direct */}";
const endTag = "{retraitSousOnglet === 'livreurs' && (";

const sIdx = code.indexOf(startTag);
const eIdx = code.indexOf(endTag);

if (sIdx !== -1 && eIdx !== -1) {
  const replacement = `              <div style={{ marginTop: 24 }}>
                <JournalFinancierAuditTable
                  endpoint="/dispatch/journal-mouvements-financiers"
                  defaultCategorie="retrait_partenaire"
                  title="Audit & Historique des Mouvements Financiers Partenaires"
                />
              </div>
              </>
            )}

            `;
  code = code.slice(0, sIdx) + replacement + code.slice(eIdx);
  fs.writeFileSync('frontend/src/pages/DispatchDashboard.jsx', code, 'utf8');
  console.log('SUCCESS: Replaced duplicate driver adjustments in partner subtab with JournalFinancierAuditTable!');
} else {
  console.log('Could not find startTag or endTag:', sIdx, eIdx);
}
