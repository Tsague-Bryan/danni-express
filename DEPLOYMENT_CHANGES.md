# Fichiers à transmettre pour les mises à jour en ligne

Ce manifeste conserve la liste des fichiers modifiés ou ajoutés pour chaque correction. Les chemins sont relatifs à la racine du projet (`Danni express/`). Pour publier une correction, transmettre les fichiers listés en gardant exactement leur arborescence.

## 2026-10-31 — Inscription partenaire/livreur

- `backend/src/controllers/auth.controller.js` — Retrait de la règle qui exigeait un mot de passe unique entre tous les utilisateurs. La validation vérifie toujours le minimum de 8 caractères, une lettre et un chiffre. La vérification des doublons d’adresse e-mail reste en place dans les deux inscriptions.

## 2026-10-31 — Signalement des nouvelles inscriptions à l’admin

- `frontend/src/pages/AdminDashboard.jsx` — La cloche affiche le nombre de demandes d’inscription en attente, se met à jour avec les données reçues en temps réel et ouvre directement l’onglet de validation. Le signal visuel temps réel existant reste affiché.

## 2026-10-31 — Refus des demandes d’inscription

- `frontend/src/pages/AdminDashboard.jsx` — Ajout du bouton « Refuser » à côté de « Approuver l’accès ». L’admin peut saisir un motif facultatif ; le refus utilise la route backend existante et retire la demande de la liste d’attente.

## 2026-10-31 — Inscription sans faux message d’erreur

- `frontend/src/pages/LoginPage.jsx` — Verrouillage immédiat du formulaire pour éviter les POST en double qui peuvent enregistrer une demande puis afficher un refus de doublon.
- `backend/src/controllers/auth.controller.js` — Un échec d’envoi de l’e-mail de confirmation est consigné sans transformer une inscription déjà enregistrée en réponse d’erreur.
- `frontend/src/pages/AdminDashboard.jsx` — La version à déployer inclut aussi le bouton « Refuser » et le compteur de demandes en attente de la correction précédente.

## 2026-10-31 — Liste des partenaires approuvés uniquement

- `backend/src/controllers/admin.controller.js` — L’endpoint « Partenaires & stocks » ne retourne que les profils dont le compte utilisateur est actif. Les inscriptions en attente ou rejetées restent visibles dans la section de validation, mais ne sont plus présentées comme des partenaires approuvés.

## 2026-10-31 — Réception et transfert des ramassages et expéditions

- `backend/src/models/DemandeRamassage.js` — Ajout de l’état d’accusé de réception du ramassage et des informations nécessaires au transfert vers un autre livreur.
- `backend/src/scripts/migrate.js` — Ajout des colonnes de suivi du ramassage pour la migration manuelle.
- `backend/src/server.js` — Création additive des colonnes manquantes au démarrage du serveur.
- `backend/src/routes/livreur.routes.js` — Ajout des routes pour confirmer la réception, transférer un ramassage et répondre à un transfert entrant.
- `backend/src/controllers/livreur.controller.js` — Contrôle que la réception est confirmée avant la fin du ramassage ; transfert vers un collègue avec acceptation/refus, ou retour au dispatch ; recalcul de la disponibilité des livreurs. Une expédition transférée demande une nouvelle confirmation de réception.
- `backend/src/controllers/dispatch.controller.js` — Réinitialisation de l’accusé de réception lors d’une nouvelle attribution, pour les expéditions comme pour les ramassages.
- `frontend/src/pages/DriverDashboard.jsx` — Ajout de l’étape « Confirmer la réception » avant de confirmer un ramassage et des commandes d’acceptation/refus/transmission.

## 2026-10-31 — Adaptation des tableaux de bord aux téléphones

- `frontend/src/main.jsx` — Chargement global du style des raccourcis mobiles fixes et de l’assistance WhatsApp.
- `frontend/src/styles/mobile-dashboards.css` — Nouveau fichier de règles mobiles partagées : largeur contenue, en-têtes collants, barre de navigation fixe avec zone de sécurité iPhone, et mise en page compacte du partenaire.
- `frontend/src/pages/PartnerDashboard.jsx` — Simplification de l’accueil mobile partenaire ; caisses compactes sur une ligne ; commandes/expéditions et stocks/ramassages sur deux colonnes ; raccourcis ordonnés Accueil, Transactions, Portefeuille, Paramètre, Plus.
- `frontend/src/components/DashboardMobileTools.jsx` — Lien d’assistance WhatsApp directe vers le numéro du dispatch.
- `frontend/src/pages/PartnerDashboard.jsx` — Barre mobile avec menu, logo et notifications ; tableau de suivi compact, paginé en `5/11`, `<<`, `1/3`, `>>` et coulissant horizontalement ; caisses sans liens secondaires ; indicateur lumineux pour les virements en attente ; bouton WhatsApp simplifié.
- `frontend/src/styles/mobile-dashboards.css` — Ajustements du tableau et de sa pagination, navigation partenaire, caisse et assistance ; contraste du thème sombre et KPI des onglets opérations/stock en deux colonnes.
- `frontend/src/pages/AdminDashboard.jsx` — Application des styles mobiles et navigation des raccourcis sans défilement animé lent.
- `frontend/src/pages/DispatchDashboard.jsx` — Application des styles partagés pour stabiliser l’en-tête et la barre de navigation mobile.
- `frontend/src/pages/DriverDashboard.jsx` — Application des styles partagés pour stabiliser l’en-tête et la barre de navigation mobile.

## 2026-11-01 — Finitions mobiles du tableau de bord partenaire

- `frontend/src/pages/PartnerDashboard.jsx` — Barre mobile avec menu, logo et notifications ; retrait des filtres/recherche/actualisation du tableau d’accueil ; pagination courte `5/11`, `<<`, `1/3`, `>>` ; indication lumineuse des virements en attente ; assistance WhatsApp simplifiée.
- `frontend/src/styles/mobile-dashboards.css` — Défilement horizontal tactile du tableau ; meilleurs contrastes en thème sombre ; KPI opérations et stock plus compacts en deux colonnes ; présentation mobile du menu, des caisses et de l’assistance.
- `frontend/src/components/DashboardMobileTools.jsx` — Lien WhatsApp direct vers le numéro d’assistance du dispatch.

## 2026-11-01 — Lisibilité et navigation mobile partenaire

- `frontend/src/pages/PartnerDashboard.jsx` — Le burger et le raccourci « Plus » ouvrent et ferment le menu ; libellé « Danni Express » ajouté sous le logo mobile.
- `frontend/src/pages/PartnerOrders.jsx` — Ajout de classes ciblées sur les KPI et masquage mobile du panneau d’assistance redondant.
- `frontend/src/pages/PartnerStock.jsx` — Ajout de classes ciblées sur les KPI et masquage mobile du panneau d’assistance redondant.
- `frontend/src/styles/mobile-dashboards.css` — Défilement du menu latéral avec barre visible ; tableau d’accueil entièrement coulissant ; texte et en-têtes du tableau lisibles en mode nuit ; KPI des pages Transactions et Stock réduits à deux colonnes.

## 2026-11-01 — Barre fixe et filtres de l’onglet Transactions

- `frontend/src/pages/PartnerOrders.jsx` — Retrait du texte descriptif de l’onglet Transactions et ajout d’un sélecteur de style pour la barre des filtres.
- `frontend/src/styles/mobile-dashboards.css` — En-tête partenaire fixé au haut de l’écran avec espace de contenu adapté ; filtres Transactions contenus dans la largeur mobile, avec champ de recherche lisible et menus alignés.

## 2026-11-01 — Articles multiples, photos de ramassage et thème sombre

- `frontend/src/pages/PartnerOrders.jsx` — Retrait de la règle financière ; ajout de plusieurs articles avec quantités et montants COD par article dans une même soumission.
- `frontend/src/pages/PartnerStock.jsx` — Sélection multiple de photos pour un nouveau stock, avec aperçu local de chaque image avant envoi.
- `frontend/src/pages/PartnerDashboard.jsx` — Classes d’état distinctes pour améliorer la lisibilité des appels, livreurs, validations et résultats en thème sombre.
- `frontend/src/styles/mobile-dashboards.css` — Contraste des listes déroulantes commande/expédition et des statuts du tableau en thème sombre.
- `backend/src/controllers/partenaire.controller.js` — Création transactionnelle d’une course par article sélectionné et enregistrement de plusieurs photos sur une demande de ramassage.
- `backend/src/routes/partenaire.routes.js` — Réception de jusqu’à huit photos sur une demande de ramassage.
- `backend/src/models/DemandeRamassage.js` et `backend/src/models/Stock.js` — Conservation du chemin de chaque photo importée.
- `backend/src/controllers/dispatch.controller.js` et `backend/src/controllers/magasinier.controller.js` — Conservation de toutes les photos lors de l’entrée du ramassage dans le stock partenaire.
- `backend/src/server.js` et `backend/src/scripts/migrate.js` — Ajout non destructif des colonnes JSON de photos pour les bases existantes.

## 2026-11-01 — Positionnement propre du bouton WhatsApp sous les actions mobiles

- `frontend/src/pages/PartnerDashboard.jsx` — Réintégration du bouton d’assistance WhatsApp (`partner-whatsapp-card`) directement calé sous les boutons « Mes commandes » et « Mes stocks & ramassages ».
- `frontend/src/styles/mobile-dashboards.css` — Masquage strict sur ordinateur (`display: none`) pour éviter le lien brut orphelin ; sur mobile, affichage en pleine largeur calé sous les boutons et désactivation de la bulle flottante sur l’accueil pour éliminer tout chevauchement.

## Modèle pour les prochaines corrections

Ajouter une section datée avec chaque fichier relatif à la racine et une brève description de son rôle dans la correction. Ajouter également ici tout nouveau fichier créé.
