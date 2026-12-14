function generateFactureNumber(counter) {
  const d = new Date();
  const day = String(d.getDate()).padStart(2, '0');
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const year = d.getFullYear();
  const dateStr = `${day}${month}${year}`;
  const seq = counter !== undefined ? String(counter).padStart(4, '0') : '0001';
  return `FAC-${dateStr}-${seq}`;
}

module.exports = { generateFactureNumber };
