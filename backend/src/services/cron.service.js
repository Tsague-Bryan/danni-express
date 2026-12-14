const { Op } = require('sequelize');
const { Livraison, DemandeRamassage, Livreur, User, Stock, MouvementStock, StatutHistorique, Partenaire, Notification, Parametre, sequelize } = require('../models');
const { getIO } = require('../config/socket');
const { sendNotification, sendNotificationToRole } = require('./notification.service');

async function envoyerRappelsCourses() {
  try {
    const now = new Date();
    const paramRows = await Parametre.findAll({ where: { cle: { [Op.in]: ['delai_confirmation_minutes', 'delai_livraison_minutes', 'rappel_heure_avant_minutes', 'delai_rappel_injoignable_minutes'] } } });
    const params = Object.fromEntries(paramRows.map((row) => [row.cle, Number(row.valeur)]));
    const confirmationMinutes = params.delai_confirmation_minutes > 0 ? params.delai_confirmation_minutes : 2;
    const deliveryMinutes = params.delai_livraison_minutes > 0 ? params.delai_livraison_minutes : 60;
    const scheduledLeadMinutes = params.rappel_heure_avant_minutes > 0 ? params.rappel_heure_avant_minutes : 30;
    const unreachableMinutes = params.delai_rappel_injoignable_minutes > 0 ? params.delai_rappel_injoignable_minutes : 30;
    const findLatestReminder = (type, livraisonId) => Notification.findOne({ where: { livraison_id: livraisonId, type }, order: [['created_at', 'DESC']], attributes: ['id', 'created_at'] });
    const notifyDispatchEveryFiveMinutes = async (course, reference, type, title, message) => {
      const latest = await findLatestReminder(type, course.id);
      if (latest && now - new Date(latest.created_at) < 5 * 60 * 1000) return;
      await sendNotificationToRole({ role: 'dispatch', livraison_id: course.id, type, titre: title, message });
    };
    const candidates = await Livraison.findAll({
      where: { statut: { [Op.in]: ['en_attente', 'attribuee', 'en_cours'] } },
      include: [{ model: Livreur, as: 'livreur', include: [{ model: User, as: 'user', attributes: ['id', 'nom'] }] }, { model: Partenaire, as: 'partenaire' }],
    });
    for (const course of candidates) {
      const reference = course.numero_suivi || course.reference || `#${course.id}`;
      const assignAt = course.date_attribution || course.created_at;
      const unconfirmed = !course.reception_confirmee_livreur;
      if (unconfirmed && assignAt && now - new Date(assignAt) >= confirmationMinutes * 60 * 1000 && course.livreur?.user_id) {
        const exists = await Notification.findOne({ where: { livraison_id: course.id, type: 'rappel_confirmation_livreur' }, attributes: ['id'] });
        if (!exists) await sendNotification({ destinataire_id: course.livreur.user_id, livraison_id: course.id, type: 'rappel_confirmation_livreur', urgent: true, titre: 'Rappel : confirmez votre course', message: `La course ${reference} vous a été attribuée il y a plus de ${confirmationMinutes} minute(s). Confirmez sa prise en charge ou contactez le Dispatch.` });
      }

      if (course.client_joignable === false && course.heure_appel && now - new Date(course.heure_appel) >= unreachableMinutes * 60 * 1000) {
        const sinceLastCall = new Date(course.heure_appel);
        const exists = await Notification.findOne({ where: { livraison_id: course.id, type: 'rappel_client_injoignable', created_at: { [Op.gte]: sinceLastCall } }, attributes: ['id'] });
        if (!exists) {
          await sendNotificationToRole({ role: 'dispatch', livraison_id: course.id, type: 'rappel_client_injoignable', titre: 'Rappel : client toujours injoignable', message: `Le client de la commande ${reference} est toujours injoignable depuis ${unreachableMinutes} minute(s). Reprenez le suivi avant de poursuivre la course.` });
          if (course.partenaire?.user_id) await sendNotification({ destinataire_id: course.partenaire.user_id, livraison_id: course.id, type: 'rappel_client_injoignable', urgent: true, titre: 'Client toujours injoignable', message: `Le client pour la commande ${reference} n’a pas encore pu être joint. Le Dispatch doit reprendre le suivi.` });
        }
      }

      if (course.heure_souhaitee && course.statut !== 'annulee') {
        const lagosParts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Lagos', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now);
        const lagosDate = `${lagosParts.find((part) => part.type === 'year')?.value}-${lagosParts.find((part) => part.type === 'month')?.value}-${lagosParts.find((part) => part.type === 'day')?.value}`;
        const date = course.date_souhaitee || lagosDate;
        const scheduledAt = new Date(`${String(date).slice(0, 10)}T${String(course.heure_souhaitee).slice(0, 5)}:00+01:00`);
        if (!Number.isNaN(scheduledAt.getTime())) {
          const preReminderAt = new Date(scheduledAt.getTime() - scheduledLeadMinutes * 60 * 1000);
          if (now >= preReminderAt && now < scheduledAt) {
            const exists = await Notification.findOne({ where: { livraison_id: course.id, type: 'rappel_course_heure_avant' }, attributes: ['id'] });
            if (!exists) await sendNotificationToRole({ role: 'dispatch', livraison_id: course.id, type: 'rappel_course_heure_avant', titre: 'Course prévue bientôt', message: `La commande ${reference} est prévue à ${String(course.heure_souhaitee).slice(0, 5)}. Il reste environ ${scheduledLeadMinutes} minute(s) avant l’heure souhaitée.` });
          }
          if (now >= scheduledAt) {
            const exists = await Notification.findOne({ where: { livraison_id: course.id, type: 'rappel_course_heure_arrivee' }, attributes: ['id'] });
            if (!exists) await sendNotificationToRole({ role: 'dispatch', livraison_id: course.id, type: 'rappel_course_heure_arrivee', titre: 'Heure souhaitée atteinte', message: `La commande ${reference} devait être livrée à ${String(course.heure_souhaitee).slice(0, 5)}. Vérifiez son affectation et son avancement.` });
          }
        }
      }

      const startAt = course.reception_date_livreur || (course.reception_confirmee_livreur ? course.heure_debut : null);
      if (!unconfirmed && startAt && now - new Date(startAt) >= deliveryMinutes * 60 * 1000) {
        const driverType = 'rappel_livraison_retard_livreur';
        const latestDriverReminder = await findLatestReminder(driverType, course.id);
        if ((!latestDriverReminder || now - new Date(latestDriverReminder.created_at) >= 5 * 60 * 1000) && course.livreur?.user_id) {
          await sendNotification({ destinataire_id: course.livreur.user_id, livraison_id: course.id, type: driverType, urgent: true, titre: 'Rappel : livraison en retard', message: `La course ${reference} dépasse le délai cible de ${deliveryMinutes} minute(s) et n’est pas encore livrée. Mettez son statut à jour dès que possible.` });
        }
        await notifyDispatchEveryFiveMinutes(course, reference, 'rappel_livraison_retard_dispatch', 'Course à relancer', `La course ${reference} dépasse le délai cible de ${deliveryMinutes} minute(s) et n’est pas encore livrée. Rappelez le livreur et vérifiez son avancement.`);
      }
    }

    const pickups = await DemandeRamassage.findAll({ where: { livreur_id: { [Op.ne]: null }, statut: 'en_attente', stock_cree: false }, include: [{ model: Partenaire, as: 'partenaire' }, { model: Livreur, as: 'livreur', include: [{ model: User, as: 'user', attributes: ['id'] }] }] });
    for (const pickup of pickups) {
      if (!pickup.livreur?.user_id) continue;
      const confirmed = Boolean(pickup.reception_confirmee_livreur);
      const startedAt = confirmed ? pickup.reception_date_livreur : pickup.updated_at || pickup.created_at;
      const delayMinutes = confirmed ? deliveryMinutes : confirmationMinutes;
      if (!startedAt || now - new Date(startedAt) < delayMinutes * 60 * 1000) continue;
      const reminderType = confirmed ? `rappel_ramassage_retard_${pickup.id}` : `rappel_ramassage_confirmation_${pickup.id}`;
      const latestReminder = await Notification.findOne({
        where: { livraison_id: null, type: reminderType, destinataire_id: pickup.livreur.user_id },
        order: [['created_at', 'DESC']],
        attributes: ['id', 'created_at'],
      });
      if (latestReminder && (!confirmed || now - new Date(latestReminder.created_at) < 5 * 60 * 1000)) continue;
      if (confirmed) {
        await sendNotification({ destinataire_id: pickup.livreur.user_id, type: reminderType, urgent: true, titre: 'Rappel : ramassage en retard', message: `Le ramassage de ${pickup.nom_produit} dépasse le délai cible de ${deliveryMinutes} minute(s). Terminez le ramassage ou contactez le Dispatch.` });
      } else {
        await sendNotification({ destinataire_id: pickup.livreur.user_id, type: reminderType, urgent: true, titre: 'Rappel : confirmez le ramassage', message: `Le ramassage de ${pickup.nom_produit} vous a été attribué depuis plus de ${confirmationMinutes} minute(s). Confirmez sa prise en charge ou contactez le Dispatch.` });
      }
    }
  } catch (err) { console.error('[CRON] Erreur rappels des courses:', err.message); }
}

async function annulerCommandesNonTraiteesFinDeJournee() {
  try {
    const now = new Date();
    // Début de la journée courante (00:00:00)
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());

    // Trouver toutes les livraisons en_attente créées avant aujourd'hui et non assignées
    const commandesExpirees = await Livraison.findAll({
      where: {
        statut: 'en_attente',
        livreur_id: null,
        created_at: {
          [Op.lt]: startOfToday,
        },
        [Op.and]: [
          { [Op.or]: [{ date_souhaitee: null }, { date_souhaitee: { [Op.lt]: `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}` } }] },
          { [Op.or]: [{ client_joignable: null }, { client_joignable: true }] },
        ],
      },
      include: [{ model: Partenaire, as: 'partenaire' }],
    });

    if (!commandesExpirees || commandesExpirees.length === 0) return;

    console.log(`[CRON] ${commandesExpirees.length} commande(s) non traitée(s) de la veille trouvée(s). Annulation automatique...`);

    for (const cmd of commandesExpirees) {
      await sequelize.transaction(async (t) => {
        await cmd.update(
          {
            statut: 'annulee',
            motif_refus: 'Annulation automatique : commande non traitée avant la fin de la journée',
          },
          { transaction: t }
        );

        // Trace dans l'historique
        await StatutHistorique.create(
          {
            livraison_id: cmd.id,
            statut_avant: 'en_attente',
            statut_apres: 'annulee',
            commentaire: 'Annulation automatique système en fin de journée (non traitée).',
          },
          { transaction: t }
        );
      });

      // Émission temps réel Socket.IO
      const io = getIO();
      if (io) {
        const payload = {
          id: cmd.id,
          livraison_id: cmd.id,
          reference: cmd.reference,
          nouveau_statut: 'annulee',
          motif: 'Non traitée avant la fin de la journée',
        };
        io.to('dispatch').emit('commande_annulee_auto', payload);
        io.to('dispatch').emit('livraison_mise_a_jour', payload);
        io.to('dispatch').emit('statut_livraison_change', payload);
        io.to('admin').emit('livraison_mise_a_jour', payload);
        if (cmd.partenaire?.user_id) {
          io.to(`user_${cmd.partenaire.user_id}`).emit('livraison_mise_a_jour', payload);
          io.to(`user_${cmd.partenaire.user_id}`).emit('statut_livraison_change', payload);
        }
      }

      // Notification au partenaire
      if (cmd.partenaire?.user_id) {
        await sendNotification({
          destinataire_id: cmd.partenaire.user_id,
          type: 'livraison',
          titre: 'Commande annulée (Fin de journée)',
          message: `Votre commande #${cmd.reference} n'a pas été traitée avant la fin de la journée et a été annulée. Votre stock a été restitué.`,
          livraison_id: cmd.id,
        }).catch(() => {});
      }
    }
  } catch (err) {
    console.error('[CRON] Erreur annulerCommandesNonTraiteesFinDeJournee:', err.message);
  }
}

async function rappelerCommandesPlanifieesDuJour() {
  try {
    const now = new Date();
    const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const startOfTomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    const commandes = await Livraison.findAll({
      where: {
        date_souhaitee: today,
        statut: { [Op.in]: ['en_attente', 'attribuee', 'en_cours'] },
        partenaire_id: { [Op.ne]: null },
      },
      include: [{ model: Partenaire, as: 'partenaire' }],
    });

    for (const commande of commandes) {
      const partenaireUserId = commande.partenaire?.user_id;
      if (!partenaireUserId) continue;
      const dejaRappelee = await Notification.findOne({
        where: {
          destinataire_id: partenaireUserId,
          type: 'commande_planifiee_rappel',
          livraison_id: commande.id,
          created_at: { [Op.gte]: startOfToday, [Op.lt]: startOfTomorrow },
        },
        attributes: ['id'],
      });
      if (dejaRappelee) continue;
      await sendNotification({
        destinataire_id: partenaireUserId,
        type: 'commande_planifiee_rappel',
        titre: 'Rappel : commande à superviser aujourd’hui',
        message: `La commande ${commande.numero_suivi || commande.reference} est prévue aujourd’hui${commande.heure_souhaitee ? ` à ${commande.heure_souhaitee}` : ''}. Consultez « Mes opérations » pour la suivre.`,
        livraison_id: commande.id,
      });
    }
  } catch (err) {
    console.error('[CRON] Erreur rappels des commandes planifiées:', err.message);
  }
}

function initCronJobs() {
  // Lancement initial
  annulerCommandesNonTraiteesFinDeJournee();
  rappelerCommandesPlanifieesDuJour();
  envoyerRappelsCourses();

  // Répétition toutes les 15 minutes
  setInterval(annulerCommandesNonTraiteesFinDeJournee, 15 * 60 * 1000);
  setInterval(rappelerCommandesPlanifieesDuJour, 15 * 60 * 1000);
  setInterval(envoyerRappelsCourses, 60 * 1000);
}

module.exports = {
  initCronJobs,
  annulerCommandesNonTraiteesFinDeJournee,
  rappelerCommandesPlanifieesDuJour,
  envoyerRappelsCourses,
};
