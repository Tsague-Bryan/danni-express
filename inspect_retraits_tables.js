const fs = require('fs');

const content = fs.readFileSync('frontend/src/pages/DispatchDashboard.jsx', 'utf8');
const lines = content.split('\n');

console.log('=== PARTNER RETRAITS THEAD ===');
for (let i = 1600; i < 1720; i++) {
  if (lines[i] && lines[i].includes('<thead>')) {
    console.log(lines.slice(i, i + 15).join('\n'));
    break;
  }
}

console.log('=== DRIVER RETRAITS THEAD ===');
for (let i = 2050; i < 2180; i++) {
  if (lines[i] && lines[i].includes('<thead>')) {
    console.log(lines.slice(i, i + 15).join('\n'));
    break;
  }
}
