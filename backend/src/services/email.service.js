const nodemailer = require('nodemailer');

const transporter = nodemailer.createTransport({
  host: process.env.SMTP_HOST || 'smtp.gmail.com',
  port: parseInt(process.env.SMTP_PORT || '587', 10),
  secure: false,
  auth: {
    user: process.env.SMTP_USER || 'noreply@danniexpress.cm',
    pass: process.env.SMTP_PASSWORD || 'mot_de_passe_smtp',
  },
});

async function sendEmail({ to, subject, html }) {
  if (process.env.NODE_ENV === 'test') return;
  try {
    const info = await transporter.sendMail({
      from: `"Danni Express" <${process.env.SMTP_USER || 'noreply@danniexpress.cm'}>`,
      to,
      subject,
      html,
    });
    console.log('Email envoyé: %s', info.messageId);
    return info;
  } catch (err) {
    console.error('Erreur d\'envoi d\'email:', err.message);
  }
}

function getEmailTemplate(templateName, data = {}) {
  switch (templateName) {
    case 'inscription_recue':
      return {
        subject: 'Danni Express - Demande d\'inscription reçue',
        html: `<h2>Bonjour ${data.nom || ''},</h2><p>Votre demande d'inscription a bien été reçue.</p><p>Notre équipe va valider votre compte sous <strong>30 à 60 minutes</strong>.</p><p>Cordialement,<br>L'équipe Danni Express</p>`,
      };
    case 'inscription_validee':
      return {
        subject: 'Danni Express - Compte activé !',
        html: `<h2>Félicitations ${data.nom || ''} !</h2><p>Votre compte a été validé avec succès.</p><p>Vous pouvez maintenant vous connecter à votre espace : <a href="${process.env.FRONTEND_URL}">${process.env.FRONTEND_URL}</a></p>`,
      };
    case 'inscription_rejetee':
      return {
        subject: 'Danni Express - Demande d\'inscription refusée',
        html: `<h2>Bonjour ${data.nom || ''},</h2><p>Votre demande d'inscription n'a pas pu être retenue.</p><p><strong>Motif :</strong> ${data.motif || 'Non spécifié'}</p>`,
      };
    case 'livraison_attribuee':
      return {
        subject: `Danni Express - Livraison #${data.ref} prise en charge`,
        html: `<h2>Notification de Livraison</h2><p>Votre livraison <strong>#${data.ref}</strong> a été prise en charge par le livreur <strong>${data.livreur || 'Paul'}</strong>.</p>`,
      };
    case 'livraison_livree':
      return {
        subject: `Danni Express - Livraison #${data.ref} terminée`,
        html: `<h2>Livraison Complétée</h2><p>La livraison <strong>#${data.ref}</strong> a été effectuée avec succès.</p><p>Veuillez l'évaluer dans votre espace partenaire dans les 24h.</p>`,
      };
    case 'litige_ouvert':
      return {
        subject: `Danni Express - Litige ouvert sur #${data.ref}`,
        html: `<h2>Alerte Litige</h2><p>Un litige a été ouvert sur la livraison <strong>#${data.ref}</strong>.</p><p>Notre équipe examine actuellement la situation.</p>`,
      };
    case 'litige_resolu':
      return {
        subject: `Danni Express - Décision Litige #${data.ref}`,
        html: `<h2>Résolution de Litige</h2><p>Le litige sur la livraison <strong>#${data.ref}</strong> a été résolu.</p><p><strong>Résolution :</strong> ${data.resolution || ''}</p><p><strong>Détails :</strong> ${data.motif || ''}</p>`,
      };
    default:
      return { subject: 'Notification Danni Express', html: `<p>${data.message || ''}</p>` };
  }
}

async function sendTemplateEmail(to, templateName, data = {}) {
  const { subject, html } = getEmailTemplate(templateName, data);
  return sendEmail({ to, subject, html });
}

module.exports = { sendEmail, sendTemplateEmail };
