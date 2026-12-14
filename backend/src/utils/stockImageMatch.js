const path = require('path');

function normalizePhotoPath(value) {
  if (!value) return '';
  let normalized = String(value).trim().replace(/^['"]+|['"]+$/g, '').replace(/\\/g, '/');
  normalized = normalized.replace(/^https?:\/\/[^/]+/i, '').replace(/^\/+/, '');
  const name = path.basename(normalized).toLowerCase();
  return name.startsWith('photos-') ? `photo-${name.slice(7)}` : name;
}

async function findMatchingStock({ Stock, partenaireId, nomProduit, photoPath, transaction }) {
  const options = { where: { partenaire_id: partenaireId, nom_produit: nomProduit }, transaction };
  if (transaction) options.lock = transaction.LOCK.UPDATE;
  const candidates = await Stock.findAll(options);
  const incomingPhoto = normalizePhotoPath(photoPath);
  if (!incomingPhoto) return candidates[0] || null;
  return candidates.find((stock) => normalizePhotoPath(stock.photo_path) === incomingPhoto) || null;
}

module.exports = { findMatchingStock };
