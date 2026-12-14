/**
 * Formate une référence de commande ou numéro de facture
 * Transforme LIV-20261016-7969 en LIV-16/10/2026-7969
 * Transforme LIV-16102026-0001 en LIV-16/10/2026-0001
 * Transforme FAC-20261016-6687 en FAC-16/10/2026-6687
 */
export function formatOrderRef(ref) {
  if (!ref) return '';
  const str = String(ref).trim();
  return str.replace(/^(#)?(LIV|EXP|FAC)-(\d{4})(\d{2})(\d{2})-(.+)$/i, (full, hash, prefix, year, month, day, suffix) => {
    const y = Number(year), m = Number(month), d = Number(day);
    const valid = m >= 1 && m <= 12 && d >= 1 && d <= new Date(y, m, 0).getDate();
    return valid ? `${hash || ''}${prefix}-${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}/${year}-${suffix}` : full;
  }).replace(/^(#)?(LIV|EXP|FAC)-(\d{2})(\d{2})(\d{4})-(.+)$/i, '$1$2-$3/$4/$5-$6');
}

export function safeDate(value) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function formatDateTime(value, options = {}) {
  const date = safeDate(value);
  return date ? `${date.toLocaleDateString('fr-FR', options)} ${date.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}` : '—';
}
