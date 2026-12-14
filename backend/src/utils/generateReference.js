function generateReference(prefix = 'LIV', counter) {
  const d = new Date();
  const day = String(d.getDate()).padStart(2, '0');
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const year = d.getFullYear();
  const dateStr = `${day}${month}${year}`;
  const seq = counter !== undefined ? String(counter).padStart(4, '0') : '0001';
  return `${prefix}-${dateStr}-${seq}`;
}

function generateTrackingNumber() {
  const dateStr = Date.now().toString(36).toUpperCase();
  const randomStr = Math.random().toString(36).substring(2, 6).toUpperCase();
  return `TRK-${dateStr}-${randomStr}`;
}

module.exports = { generateReference, generateTrackingNumber };
