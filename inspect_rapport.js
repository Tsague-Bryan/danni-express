const fs = require('fs');

const content = fs.readFileSync('frontend/src/pages/DispatchDashboard.jsx', 'utf8');
const lines = content.split('\n');

lines.forEach((l, i) => {
  if (l.includes("activeTab === 'rapport'") || l.includes('rapport') || l.includes('Rapport journalier')) {
    if (i < 200 || i > 2200) {
      console.log((i + 1) + ': ' + l.trim());
    }
  }
});
