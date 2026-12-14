const fs = require('fs');
const path = require('path');
const PDFDocument = require('pdfkit');

const COLORS = { navy: '#15324F', pink: '#E52B50', muted: '#64748B', line: '#DCE4EC', pale: '#F5F8FB' };
const money = (value) => `${new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 }).format(Number(value || 0)).replace(/[\u00a0\u202f]/g, ' ')} FCFA`;
const date = (value) => value ? new Date(value).toLocaleDateString('fr-FR') : '—';
const statusLabel = (status) => ({
  en_attente: 'En attente',
  attribuee: 'Assignée au livreur',
  en_cours: 'En cours de livraison',
  livre: 'Livrée',
  annulee: 'Annulée',
  echec: 'Échec de livraison',
  retourne: 'Retournée',
  litige: 'En litige',
  paye: 'Payée',
  annule: 'Annulée',
}[status] || status || 'En attente');

function formatDisplayRef(val) {
  if (!val) return '';
  return String(val)
    .replace(/^(LIV|EXP|FAC)-(\d{4})(\d{2})(\d{2})-/i, '$1-$4/$3/$2-')
    .replace(/^(LIV|EXP|FAC)-(\d{2})(\d{2})(\d{4})-/i, '$1-$2/$3/$4-');
}

function generateInvoicePDF(facture, livraison, partenaire, res) {
  const rawNumber = facture.numero_facture || `FAC-${livraison?.id || 'DANNI'}`;
  const number = formatDisplayRef(rawNumber);
  const doc = new PDFDocument({ size: 'A4', margin: 42, bufferPages: true, info: { Title: `Facture ${number}`, Author: 'Danni Express' } });
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `inline; filename="facture-${rawNumber}.pdf"`);
  doc.pipe(res);

  const left = 42;
  const right = 553;
  const partnerName = (partenaire?.raison_sociale || 'STRUCTURE / MARQUE NON RENSEIGNÉE').trim();
  const partnerPhone = partenaire?.telephone || partenaire?.user?.telephone || '';

  // 1. En-tête bannière : le nom du Partenaire est mis en avant en grand
  doc.roundedRect(left, 36, right - left, 94, 12).fill(COLORS.navy);

  // Logo Danni Express un peu plus petit avec "DANNI EXPRESS" sous le logo
  const logo = path.resolve(__dirname, '../../../frontend/public/logo-danni.png');
  if (fs.existsSync(logo)) {
    doc.roundedRect(left + 12, 44, 52, 44, 6).fill('#FFFFFF');
    doc.image(logo, left + 15, 47, { fit: [46, 38] });
  }
  doc.fillColor('#E7EEF5').font('Helvetica-Bold').fontSize(7.5).text('DANNI EXPRESS', left + 8, 92, { width: 60, align: 'center' });
  doc.font('Helvetica').fontSize(6).fillColor('#94a3b8').text('Plateforme', left + 8, 102, { width: 60, align: 'center' });

  // Nom du partenaire en gros
  doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(18).text(partnerName.toUpperCase(), left + 78, 50, { width: 425 });
  doc.font('Helvetica').fontSize(9).fillColor('#E7EEF5').text(`Structure / Marque • Tél : ${partnerPhone || 'Non renseigné'}`, left + 78, 73);
  doc.font('Helvetica-Oblique').fontSize(8).fillColor('#94A3B8').text('Livraison & encaissement opérés par le réseau Danni Express', left + 78, 89);

  // 2. Titre Facture & Numéro & Statut de paiement
  doc.font('Helvetica-Bold').fontSize(23).fillColor(COLORS.navy).text('FACTURE', left, 148);
  doc.font('Helvetica').fontSize(11).fillColor(COLORS.muted).text(`N° ${number}`, 350, 149, { width: 203, align: 'right' });
  doc.text(`Date d’émission : ${date(facture.date_emission)}`, 350, 165, { width: 203, align: 'right' });

  // Statut de paiement en évidence
  const isPaid = facture.statut_paiement === 'paye' || livraison?.statut === 'livre';
  const paymentStatusText = isPaid ? 'PAYÉ (Espèces à la livraison)' : 'EN ATTENTE DE PAIEMENT';
  const paymentColor = isPaid ? '#10B981' : '#D97706';
  doc.font('Helvetica-Bold').fontSize(10.5).fillColor(paymentColor).text(`Statut paiement : ${paymentStatusText}`, 330, 181, { width: 223, align: 'right' });

  doc.moveTo(left, 198).lineTo(right, 198).lineWidth(1).strokeColor(COLORS.line).stroke();

  // 3. Blocs Partenaire & Destinataire
  const boxY = 212;
  doc.roundedRect(left, boxY, 247, 99, 8).fill(COLORS.pale);
  doc.roundedRect(307, boxY, 246, 99, 8).fill(COLORS.pale);
  doc.font('Helvetica-Bold').fontSize(10).fillColor(COLORS.pink).text('STRUCTURE / MARQUE (EXPÉDITEUR)', left + 13, boxY + 12);
  doc.font('Helvetica-Bold').fontSize(12).fillColor(COLORS.navy).text(partnerName, left + 13, boxY + 30, { width: 220 });
  doc.font('Helvetica').fontSize(10).fillColor(COLORS.muted)
    .text(partnerPhone || 'Téléphone non renseigné', left + 13, boxY + 51)
    .text([partenaire?.adresse, partenaire?.ville].filter(Boolean).join(', ') || 'Adresse non renseignée', left + 13, boxY + 66, { width: 220 });

  doc.font('Helvetica-Bold').fontSize(10).fillColor(COLORS.pink).text('DESTINATAIRE (CLIENT)', 320, boxY + 12);
  doc.font('Helvetica-Bold').fontSize(12).fillColor(COLORS.navy).text(livraison?.nom_destinataire || livraison?.client_nom || 'Client', 320, boxY + 30, { width: 220 });
  doc.font('Helvetica').fontSize(10).fillColor(COLORS.muted)
    .text(livraison?.telephone_destinataire || livraison?.telephone || 'Téléphone non renseigné', 320, boxY + 51)
    .text(livraison?.adresse_livraison || livraison?.destination || livraison?.ville || 'Adresse non renseignée', 320, boxY + 66, { width: 220 });

  // 4. Références de livraison
  const refY = 328;
  doc.font('Helvetica-Bold').fontSize(10).fillColor(COLORS.muted).text('RÉFÉRENCE DE LIVRAISON', left, refY);
  doc.font('Helvetica-Bold').fontSize(12).fillColor(COLORS.navy).text(formatDisplayRef(livraison?.reference || livraison?.numero_suivi || `LIV-${livraison?.id || '—'}`), left, refY + 16);
  doc.font('Helvetica-Bold').fontSize(10).fillColor(COLORS.muted).text('DATE DE L’OPÉRATION', 307, refY);
  doc.font('Helvetica-Bold').fontSize(12).fillColor(COLORS.navy).text(date(livraison?.created_at || facture.date_emission), 307, refY + 16);

  // 5. Tableau des articles
  const tableY = 384;
  doc.roundedRect(left, tableY, right - left, 31, 5).fill(COLORS.navy);
  doc.font('Helvetica-Bold').fontSize(10).fillColor('#FFFFFF').text('DÉSIGNATION', left + 12, tableY + 11);
  doc.text('QTÉ', 354, tableY + 11, { width: 39, align: 'right' });
  doc.text('PRIX TOTAL', 450, tableY + 11, { width: 91, align: 'right' });

  const item = livraison?.produit_nom || livraison?.nature_stock || 'Colis / marchandise';
  const quantity = Number(livraison?.quantite || 1);
  const productTotal = Number(livraison?.montant || 0);
  const deliveryFee = Number(livraison?.frais_livraison || 0);
  const rowY = tableY + 31;
  doc.rect(left, rowY, right - left, 37).fill('#FFFFFF');
  doc.font('Helvetica').fontSize(11).fillColor(COLORS.navy).text(item, left + 12, rowY + 13, { width: 330 });
  doc.text(String(quantity), 354, rowY + 13, { width: 39, align: 'right' });
  doc.text(money(productTotal), 450, rowY + 13, { width: 91, align: 'right' });
  doc.moveTo(left, rowY + 37).lineTo(right, rowY + 37).strokeColor(COLORS.line).stroke();

  doc.font('Helvetica').fontSize(10).fillColor(COLORS.navy).text('Frais de livraison assurés par Danni Express', left + 12, rowY + 51);
  doc.text('1', 354, rowY + 51, { width: 39, align: 'right' });
  doc.text(money(deliveryFee), 450, rowY + 51, { width: 91, align: 'right' });
  doc.moveTo(left, rowY + 74).lineTo(right, rowY + 74).strokeColor(COLORS.line).stroke();

  // 6. Total Facture et statuts
  const total = Number(facture.montant_total ?? productTotal + deliveryFee);
  doc.roundedRect(323, rowY + 93, 230, 54, 8).fill(COLORS.pale);
  doc.font('Helvetica-Bold').fontSize(10).fillColor(COLORS.navy).text('TOTAL FACTURE', 337, rowY + 107);
  doc.font('Helvetica-Bold').fontSize(16).fillColor(COLORS.pink).text(money(total), 337, rowY + 124, { width: 202, align: 'right' });
  doc.font('Helvetica').fontSize(8.5).fillColor(COLORS.muted).text(`Statut commande : ${statusLabel(livraison?.statut)}`, left, rowY + 106, { width: 230 });
  doc.font('Helvetica-Bold').fontSize(9).fillColor(paymentColor).text(`Statut paiement : ${paymentStatusText}`, left, rowY + 122, { width: 230 });

  // 7. Footer : Nom du partenaire en bas
  doc.moveTo(left, 746).lineTo(right, 746).lineWidth(2).strokeColor(COLORS.pink).stroke();
  doc.font('Helvetica-Bold').fontSize(9.5).fillColor(COLORS.navy).text(partnerName.toUpperCase(), left, 759);
  doc.font('Helvetica').fontSize(8).fillColor(COLORS.muted).text(`Merci de votre confiance. Pour toute question, contactez notre service client au ${partnerPhone || 'notre service partenaire'}. Livraison et transport assurés par Danni Express.`, left, 773, { width: right - left });
  doc.end();
}

module.exports = { generateInvoicePDF };
