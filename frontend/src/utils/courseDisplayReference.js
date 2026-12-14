export function courseDisplayReference(course = {}, { isPickup = false, fallbackId = '' } = {}) {
  const reference = String(course.numero_suivi || course.reference || '');
  const sequence = reference.match(/-(\d{4,})$/)?.[1] || String(fallbackId || course.id || '').padStart(4, '0');
  const prefix = isPickup ? 'RAM' : (course.type_livraison === 'expedition' || reference.startsWith('EXP-') ? 'EXP' : 'LIV');
  const product = String(course.produit_nom || course.nom_produit || 'Course').trim().slice(0, 48);
  return `${prefix}-${product}-${sequence}`;
}
