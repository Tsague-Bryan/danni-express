const fs = require('fs');
const content = fs.readFileSync('frontend/src/pages/DispatchDashboard.jsx', 'utf8');
const lines = content.split('\n');

function printRange(title, start, end) {
  console.log(`=== ${title} (lines ${start}-${end}) ===`);
  for (let i = start - 1; i < end; i++) {
    console.log(`${i + 1}: ${lines[i]}`);
  }
}

// 1. Queue tools
let qStart = 0;
lines.forEach((l, i) => { if (l.includes('dispatch-queue-tools')) qStart = i + 1; });
if (qStart) printRange('QUEUE TOOLS', qStart - 5, qStart + 35);

// 2. Partner subtab driver adjustments table
let pAdj = 0;
lines.forEach((l, i) => { if (l.includes('Ajustements des caisses et commissions des livreurs') && i < 2100) pAdj = i + 1; });
if (pAdj) printRange('PARTNER DRIVER ADJUSTMENTS TABLE', pAdj - 5, pAdj + 75);

// 3. Driver subtab adjustments table end
let dAdj = 0;
lines.forEach((l, i) => { if (l.includes('Ajustements et rémunération des livreurs')) dAdj = i + 1; });
if (dAdj) printRange('DRIVER ADJUSTMENTS TABLE', dAdj + 50, dAdj + 95);

// 4. Rapport date controls
let rDate = 0;
lines.forEach((l, i) => { if (l.includes('Rapport journalier des courses Hub')) rDate = i + 1; });
if (rDate) printRange('RAPPORT DATE CONTROLS', rDate, rDate + 60);
