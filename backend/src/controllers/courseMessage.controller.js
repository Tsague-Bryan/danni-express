const { Op } = require('sequelize');
const { Message, Livraison, DemandeRamassage, Livreur, Partenaire, User } = require('../models');
const { getIO } = require('../config/socket');
const { sendNotification } = require('../services/notification.service');

const messageIncludes = [
  { model: User, as: 'expediteur', attributes: ['id', 'nom', 'role'] },
  { model: Livraison, as: 'livraison', attributes: ['id', 'reference', 'numero_suivi', 'produit_nom', 'statut', 'livreur_id', 'partenaire_id'] },
];

function courseNotificationLabel(target, type) {
  const name = String(target.produit_nom || target.nom_produit || 'course').trim();
  const ref = String(target.numero_suivi || target.reference || '');
  const suffix = ref.match(/-(\d{4,})$/)?.[1] || String(target.id).padStart(4, '0');
  const prefix = type === 'ramassage' ? 'RAM' : (target.type_livraison === 'expedition' || ref.startsWith('EXP-') ? 'EXP' : 'LIV');
  return `${prefix}-${name.slice(0, 48)}-${suffix}`;
}

async function notifierParticipantsMessage({ sender, target, type, partnerUserId, driverUserId, contenu, hasImages, messageId }) {
  const recipients = new Set([partnerUserId, driverUserId].filter(Boolean).map(Number));
  const dispatchUsers = await User.findAll({
    where: { role: { [Op.in]: ['dispatch', 'admin'] }, statut: 'actif' },
    attributes: ['id'],
  });
  dispatchUsers.forEach((recipient) => recipients.add(Number(recipient.id)));
  recipients.delete(Number(sender.id));

  const senderLabel = sender.role === 'dispatch' || sender.role === 'admin'
    ? 'Dispatch'
    : sender.role === 'livreur'
      ? 'Le livreur'
      : (target.partenaire?.raison_sociale || 'Le partenaire');
  const preview = contenu || (hasImages ? 'a envoyé une image preuve.' : 'vous a envoyé un message.');
  const message = `${senderLabel} · ${courseNotificationLabel(target, type)} : ${preview}`.slice(0, 250);
  await Promise.all([...recipients].map((destinataire_id) => sendNotification({
    destinataire_id,
    type: 'nouveau_message_course',
    titre: 'Nouveau message sur une course',
    message,
    livraison_id: type === 'course' ? target.id : null,
    urgent: false,
    tag: `course-message-${messageId}-${destinataire_id}`,
  })));
}

async function getCourseAccess(req, id, type = 'course') {
  const Model = type === 'ramassage' ? DemandeRamassage : Livraison;
  const target = await Model.findByPk(id, {
    include: [
      { model: Partenaire, as: 'partenaire', include: [{ model: User, as: 'user', attributes: ['id', 'nom'] }] },
      { model: Livreur, as: 'livreur', include: [{ model: User, as: 'user', attributes: ['id', 'nom'] }] },
    ],
  });
  if (!target) return { error: 404, message: 'Course introuvable.' };

  const role = req.user.role;
  if (role === 'admin' || role === 'dispatch') return { target, type };
  if (role === 'partenaire') {
    const partner = await Partenaire.findOne({ where: { user_id: req.user.id }, attributes: ['id'] });
    if (partner && Number(partner.id) === Number(target.partenaire_id)) return { target, type };
  }
  if (role === 'livreur') {
    const driver = await Livreur.findOne({ where: { user_id: req.user.id }, attributes: ['id'] });
    if (driver && Number(driver.id) === Number(target.livreur_id)) return { target, type, livreurId: driver.id };
  }
  return { error: 403, message: 'Vous ne participez pas à cette conversation.' };
}

async function getVisibleCourseIds(req) {
  if (['admin', 'dispatch'].includes(req.user.role)) {
    const [deliveries, pickups] = await Promise.all([
      Livraison.findAll({ where: { livreur_id: { [Op.ne]: null } }, attributes: ['id'] }),
      DemandeRamassage.findAll({ where: { livreur_id: { [Op.ne]: null } }, attributes: ['id'] }),
    ]);
    return { livraisonIds: deliveries.map((row) => row.id), ramassageIds: pickups.map((row) => row.id), livreurId: null };
  }
  if (req.user.role === 'partenaire') {
    const partner = await Partenaire.findOne({ where: { user_id: req.user.id }, attributes: ['id'] });
    if (!partner) return { livraisonIds: [], ramassageIds: [], livreurId: null };
    const [deliveries, pickups] = await Promise.all([
      Livraison.findAll({ where: { partenaire_id: partner.id }, attributes: ['id'] }),
      DemandeRamassage.findAll({ where: { partenaire_id: partner.id }, attributes: ['id'] }),
    ]);
    return { livraisonIds: deliveries.map((row) => row.id), ramassageIds: pickups.map((row) => row.id), livreurId: null };
  }
  if (req.user.role === 'livreur') {
    const driver = await Livreur.findOne({ where: { user_id: req.user.id }, attributes: ['id'] });
    if (!driver) return { livraisonIds: [], ramassageIds: [], livreurId: null };
    const [deliveries, pickups] = await Promise.all([
      Livraison.findAll({ where: { livreur_id: driver.id }, attributes: ['id'] }),
      DemandeRamassage.findAll({ where: { livreur_id: driver.id }, attributes: ['id'] }),
    ]);
    return { livraisonIds: deliveries.map((row) => row.id), ramassageIds: pickups.map((row) => row.id), livreurId: driver.id };
  }
  return { livraisonIds: [], ramassageIds: [], livreurId: null };
}

async function listerConversations(req, res) {
  try {
    // Dispatch/admin may audit every course conversation, including a course
    // that has since been reassigned or unassigned. Partner and courier IDs
    // remain restricted to their own records below.
    if (['admin', 'dispatch'].includes(req.user.role)) {
      const messages = await Message.findAll({
        where: { [Op.or]: [{ livraison_id: { [Op.ne]: null } }, { demande_ramassage_id: { [Op.ne]: null } }] },
        include: [
          { model: User, as: 'expediteur', attributes: ['id', 'nom', 'role'] },
          { model: Livraison, as: 'livraison', include: [
            { model: Partenaire, as: 'partenaire', include: [{ model: User, as: 'user', attributes: ['id', 'nom'] }] },
            { model: Livreur, as: 'livreur', include: [{ model: User, as: 'user', attributes: ['id', 'nom'] }] },
          ] },
          { model: DemandeRamassage, as: 'ramassage', include: [
            { model: Partenaire, as: 'partenaire', include: [{ model: User, as: 'user', attributes: ['id', 'nom'] }] },
            { model: Livreur, as: 'livreur', include: [{ model: User, as: 'user', attributes: ['id', 'nom'] }] },
          ] },
        ],
        order: [['created_at', 'ASC']],
      });
      return res.json(messages);
    }
    const { livraisonIds, ramassageIds, livreurId } = await getVisibleCourseIds(req);
    if (!livraisonIds.length && !ramassageIds.length) return res.json([]);
    const messages = await Message.findAll({
      where: {
        [Op.and]: [
          { [Op.or]: [
            ...(livraisonIds.length ? [{ livraison_id: { [Op.in]: livraisonIds } }] : []),
            ...(ramassageIds.length ? [{ demande_ramassage_id: { [Op.in]: ramassageIds } }] : []),
          ] },
          ...(livreurId ? [{ livreur_conversation_id: livreurId }] : []),
        ],
      },
      include: [
        { model: User, as: 'expediteur', attributes: ['id', 'nom', 'role'] },
        { model: Livraison, as: 'livraison', include: [
          { model: Partenaire, as: 'partenaire', include: [{ model: User, as: 'user', attributes: ['id', 'nom'] }] },
          { model: Livreur, as: 'livreur', include: [{ model: User, as: 'user', attributes: ['id', 'nom'] }] },
        ] },
        { model: DemandeRamassage, as: 'ramassage', include: [
          { model: Partenaire, as: 'partenaire', include: [{ model: User, as: 'user', attributes: ['id', 'nom'] }] },
          { model: Livreur, as: 'livreur', include: [{ model: User, as: 'user', attributes: ['id', 'nom'] }] },
        ] },
      ],
      order: [['created_at', 'ASC']],
    });
    return res.json(messages);
  } catch (err) {
    console.error('Erreur lister conversations de courses:', err);
    return res.status(500).json({ message: 'Erreur lors du chargement des conversations.' });
  }
}

async function lireConversation(req, res) {
  try {
    const type = req.params.type === 'ramassages' ? 'ramassage' : 'course';
    const access = await getCourseAccess(req, req.params.id || req.params.livraisonId, type);
    if (access.error) return res.status(access.error).json({ message: access.message });
    const threadFilter = access.livreurId ? { livreur_conversation_id: access.livreurId } : {};
    await Message.update({ lu: true }, {
      where: { [type === 'ramassage' ? 'demande_ramassage_id' : 'livraison_id']: access.target.id, ...threadFilter, destinataire_id: req.user.id, lu: false },
    });
    const messages = await Message.findAll({
      where: { [type === 'ramassage' ? 'demande_ramassage_id' : 'livraison_id']: access.target.id, ...threadFilter },
      include: [{ model: User, as: 'expediteur', attributes: ['id', 'nom', 'role'] }],
      order: [['created_at', 'ASC']],
    });
    return res.json({ livraison: type === 'course' ? access.target : null, ramassage: type === 'ramassage' ? access.target : null, messages });
  } catch (err) {
    console.error('Erreur lecture conversation de course:', err);
    return res.status(500).json({ message: 'Erreur lors du chargement de la conversation.' });
  }
}

async function envoyerMessage(req, res) {
  try {
    const type = req.params.type === 'ramassages' ? 'ramassage' : 'course';
    const access = await getCourseAccess(req, req.params.id || req.params.livraisonId, type);
    if (access.error) return res.status(access.error).json({ message: access.message });
    const target = access.target;
    const contenu = String(req.body.contenu || '').trim();
    const images = (req.files || []).map((file) => ({
      url: `/uploads/${file.filename}`,
      nom: file.originalname,
      type: file.mimetype,
      taille: file.size,
    }));
    if (!contenu && !images.length) return res.status(400).json({ message: 'Écrivez un message ou ajoutez une image.' });

    const partnerUserId = target.partenaire?.user_id;
    const driverUserId = target.livreur?.user_id;
    let destinataireId = null;
    if (req.user.role === 'livreur') destinataireId = partnerUserId;
    else if (req.user.role === 'partenaire') destinataireId = driverUserId;
    else destinataireId = partnerUserId || driverUserId;

    const created = await Message.create({
      expediteur_id: req.user.id,
      destinataire_id: destinataireId,
      partenaire_id: target.partenaire_id,
      livraison_id: type === 'course' ? target.id : null,
      demande_ramassage_id: type === 'ramassage' ? target.id : null,
      livreur_conversation_id: target.livreur_id || null,
      contenu,
      pieces_jointes: images,
      lu: false,
    });
    const message = await Message.findByPk(created.id, { include: messageIncludes });

    const io = getIO();
    if (io) {
      const targets = new Set([`user_${req.user.id}`, 'dispatch', 'admin']);
      if (partnerUserId) targets.add(`user_${partnerUserId}`);
      if (driverUserId) targets.add(`user_${driverUserId}`);
      const payload = { ...message.toJSON(), livraison_id: type === 'course' ? target.id : null, demande_ramassage_id: type === 'ramassage' ? target.id : null };
      targets.forEach((room) => io.to(room).emit('nouveau_message_course', payload));
    }
    notifierParticipantsMessage({
      sender: req.user,
      target,
      type,
      partnerUserId,
      driverUserId,
      contenu,
      hasImages: images.length > 0,
      messageId: created.id,
    }).catch((err) => console.error('Échec des notifications de messagerie de course:', err));
    return res.status(201).json(message);
  } catch (err) {
    console.error('Erreur envoi message de course:', err);
    return res.status(500).json({ message: 'Erreur lors de l’envoi du message.' });
  }
}

module.exports = { listerConversations, lireConversation, envoyerMessage };
