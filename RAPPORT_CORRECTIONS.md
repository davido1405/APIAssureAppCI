# Rapport de corrections — APIAssurAppCI

Branche : `fix/prerequis-pwa`

## Groupe A — Contrôleur pharmacie

- **A1** : `logger.info` déplacé après la déstructuration de `req.body`; `new Date().toISOString()` corrigé (appel). Constat confirmé.
  - Fichiers : `controllers/controller.pharmacie.js`
  - Avant : ReferenceError systématique -> 500. Après : plus de ReferenceError.
  - Test : `tests/pharmacie.test.js` (aucune ReferenceError).

- **A2** : `ajouterPharmacie` transmet maintenant `horaires_en_semaine`, `horaires_samedi`, `horaires_dimanche` au modèle (signature existante), au lieu de `horraires_ouverture`. Le champ `horraires_ouverture` reste accepté dans le body pour compatibilité.
  - Avant : un seul champ d'horaires inconnu transmis. Après : les trois horaires persistés.
  - Fichiers : `controllers/controller.pharmacie.js`.

- **A3** : `modifierPharmacie` : `const debut = Date.now();` et `const duree = Date.now() - debut;` (plus de TypeError). Logs corrigés (`code_pharmacie` au lieu de `req.code_pharmacie`, `toISOString()` avec parenthèses). Log « Pas de nouvelle(s) assurance(s)... » déplacé dans le cas où aucune liste n'est fournie.
  - Avant : mise à jour enregistrée mais 500 renvoyé. Après : 200.

- **A4** : `catch` répondent désormais `500 { success:false, message:"Erreur serveur" }` pour `profilPharmacie`, `ajouterAssurance`, `rechercherPharmacie`, `toutePharmacies` (plus de requête en attente). `ajouterPharmacie` et `modifierPharmacie` : `error` masqué en production (`NODE_ENV === "development"`), comme `mettreAJourStatutGarde`.
  - Test : modèle qui lève -> 500 JSON.

- **A5** : `toutePharmacies` lit `req.query.limits`, convertit en entier positif, ignore les valeurs invalides. Comportement inchangé si absent (`undefined`).
  - Test : `?limits=20` transmis comme `20`, absent -> `undefined`, invalide ignoré.

- **A6** : `console.log("Body:", req.body)` et `console.log("File:", req.file)` supprimés/remplacés par `logger.debug` sans données personnelles (clés et taille du fichier).

## Groupe B — Notifications

- **B1** : trois routes appellent désormais le contrôleur : `GET /`, `PUT /lireNotifications`, `DELETE /supprimerNotification`. Méthodes vérifiées dans `controllers/controller.notifications.js`.
  - Fichiers : `routes/routes.notifications.js`.
  - Test : `tests/notifications.routes.test.js`.

## Groupe C — Utilisateur

- **C1** : `POST /recoverPassword` répond `501 { success:false, message:"Récupération du code PIN non disponible pour le moment" }`. Aucun flux OTP inventé.
  - Changement de comportement visible client : succès fictif supprimé.
  - Test : `tests/utilisateur.routes.test.js`.

- **C2** : `POST /ajouterAssurance` branché sur `controllerUtilisateur.ajouterAssurance` existant (modèle `ajouterAssurance(codeUtilisateur, nomAssurance)`).

- **C3** : route `/enovyerLocalisation` conservée, alias `/envoyerLocalisation` ajouté vers le même handler.

- **C4** : import inutile `const { route } = require("./routes.annonces")` supprimé.

- Note : le contrôleur `envoyerLocalisation` lit actuellement `req.path` (caractères de la chaîne de chemin) alors que la route ne déclare aucun paramètre de chemin ; la documentation est alignée pour refléter la réalité, la correction comportementale n'a pas été appliquée ici (voir hors périmètre / à valider).

## Groupe D — Documentation Swagger

- **D1** : `{Array[]}` remplacés par `{array<string>}` dans `informationAjoutAssurance` (`liste_assurance`), dans l'ancienne doc copiée de `/recoverpassword` renommée `/ajouterAssurance`, et le corps de `/ajouterassurance` utilise le typedef corrigé.
- **D2** : documentation alignée (limits en query, rechercher en query avec `terme_saisi` décrivant la recherche par nom/assurance/adresse, `code_pharmacie` obligatoire pour modifier, `modifierstatutgarde` en JSON `{code_pharmacie, est_de_garde}` avec résumé corrigé, `profilpharmacie` body `{code_gerant}`, `historique` -> `{code_pharmacie}`, `annonces/pharmacie` -> `code_gerant` en query).
- Vérification : `/api-docs` ne contient plus « Could not resolve pointer » ni `{Array[]}`.

## Groupe E — CORS et sécurité

- **E1** : `CORS_ALLOWED_ORIGINS` supporté dans `index.js` (origines séparées par des virgules). Origines par défaut conservées si variable absente. En-têtes `Authorization`/`Content-Type` et méthodes `GET,POST,PUT,DELETE,OPTIONS` autorisés. Documenté dans `.env.example`.
- **E2** : `AUDIT_SECURITE.md` produit (lecture seule). Aucune correction d'identité JWT appliquée (risque de casser l'app mobile).
- **E3** : constats notés dans `AUDIT_SECURITE.md` (`statistiquesAvancees` absent ; `recupererStatistiques` lit `req.params` sur route sans param et exige un body sur GET).

## Groupe F — Tests

- Jest et supertest ajoutés en `devDependencies` ; script `test` = `jest`.
- Tests ajoutés : `tests/pharmacie.test.js`, `tests/notifications.routes.test.js`, `tests/utilisateur.routes.test.js`.
- Résultat : 22 tests passants.
- `npm start` vérifié avec le `.env` existant (mysql/firebase ok), serveur démarre sur le port configuré.
- Lancement non possible avec variables purement factices sans la vraie base Firebase/MySQL ; expliqué dans les limites.

## Localisation GPS des pharmacies

- **Correctif** : les inscriptions/créations de pharmacie enregistraient des coordonnées `0,0` par défaut, ou des valeurs de test comme `(-38, 69)` (océan Indien), obligeant à corriger chaque fiche manuellement.
- **Fichiers modifiés** : `utils/coordonnees.js` (nouveau), `controllers/controller.pharmacie.js`, `models/pharmacie.js`, `routes/routes.pharmacie.js` (documentation Swagger), `tests/pharmacie.test.js`, `tests/pharmacie.model.test.js`.
- **Règles de validation** (`utils/coordonnees.js`, partagé contrôleur/modèle) : coordonnées obligatoires à la création ; refus des valeurs vides, non numériques, `(0,0)`, hors bornes, hors zone Côte d'Ivoire (`latitude` 4–11, `longitude` -9 à -2) et lat/lon inversées, avec message explicite.
- **Aucune route supprimée ou ajoutée**, **aucun changement de schéma** (`adresse_pharmacie.latitude` / `longitude` inchangées).
- **Changement cassant** :
  - `POST /api/pharmacie/ajouterPharmacie` exige désormais `latitudePharmacie` et `longitudePharmacie` valides en Côte d'Ivoire. Auparavant, leur absence était acceptée et remplacée par `0,0` (201). Désormais : `400` avec `success:false` et message (`Position requise...`, `Coordonnées GPS non renseignées (0,0)...`, `Cette position n'est pas en Côte d'Ivoire...`, `Latitude et longitude semblent inversées...`).
  - `PUT /api/pharmacie/modifierpharmacie` : les coordonnées restent optionnelles (absentes = inchangées), mais si l'une est fournie, l'autre est obligatoire et les deux doivent être valides en Côte d'Ivoire ; sinon `400`.
  - Un client existant qui envoyait `0,0` ou omettait les coordonnées à la création doit maintenant fournir la position réelle de la pharmacie.
- **Tests** : `npm test -- --runInBand` → 4 suites, 47 tests OK (dont rejet coordonnées absentes, `0,0`, hors zone, inversées, création et modification).

## Abonnement mobile et notifications push (statut de garde)

- **Objectif** : conserver les notifications push mobiles lors de la mise à jour du statut de garde et l'abonnement mobile d'un utilisateur à une pharmacie, sans gestion des abonnés côté pharmacie.
- **Routes restaurées** :
  - `PUT /api/utilisateur/envoyerFCMT` : enregistre le token FCM (`fcm_token`, `code_utilisateur`).
  - `POST /api/newsLetters/abonnement` : liste les abonnements de l'utilisateur (`codeUtilisateur`).
  - `POST /api/newsLetters/sabonner` : abonne l'utilisateur à une pharmacie (`codePharmacie`, `codeUtilisateur`).
  - `DELETE /api/newsLetters/supprimerabonnement` : supprime l'abonnement de l'utilisateur à une pharmacie.
- **Comportement rétabli** : `PUT /api/pharmacie/modifierstatutgarde` met à jour `pharmacie.est_de_garde` puis notifie les utilisateurs abonnés actifs (`newsletter.id_statut = 1`) ayant un `utilisateurs.fcm_tokens`. Les tokens séparés par des virgules sont gérés et dédupliqués. Un échec Firebase est journalisé sans annuler la mise à jour du statut.
- **Aucune route pharmacie de gestion des abonnés** : la pharmacie ne liste/ajoute/supprime pas ses abonnés ; elle met simplement à jour ses informations et son statut de garde.
- **Fichiers ajoutés/restaurés** : `config/firebase.config.js` (initialisation paresseuse, `FIREBASE_SERVICE_ACCOUNT` ou `serviceAccountKey.json`), `services/NotificationService.js`, `models/newsLetters.js`, `controllers/controller.newsLetters.js`, `routes/routes.newsLetters.js`.
- **Fichiers modifiés** : `routes/api.js` (montage `/newsLetters`), `routes/routes.utilisateur.js`, `controllers/controller.utilisateurs.js`, `models/utilisateur.js` (`envoyerFCMToken`), `models/pharmacie.js` (envoi push après mise à jour du statut de garde), `.env.example`.
- **Schéma (`database/schema.sql`)** : ajout de la table `newsletter` et de la colonne `utilisateurs.fcm_tokens` (13 tables). Aucune table `notifications` d'annonces ni table de forfaits/paiements restaurée.
- **Changement cassant** : aucun pour les routes existantes ; les routes restaurées retrouvent leurs chemins et formats de réponse historiques (codes HTTP 200 pour les routes newsLetters, 200/400 pour `envoyerFCMT`). Les clients existants doivent envoyer `FIREBASE_SERVICE_ACCOUNT` ou fournir `serviceAccountKey.json` pour recevoir effectivement les push ; sans configuration Firebase, l'API démarre et met à jour le statut normalement mais les push sont indisponibles.
- **Dépendance** : `firebase-admin` (`^13.7.0`) réintroduite dans `package.json` (ajout ciblé ; les modifications locales non liées du fichier ne sont pas committées). `npm-shrinkwrap.json` n'est pas modifié dans ce commit : il devra être régénéré (`npm install firebase-admin`) lors du déploiement.
- **Tests ajoutés** : `tests/newsLetters.routes.test.js`, `tests/newsLetters.model.test.js`, `tests/notification.service.test.js`, `tests/pharmacie.garde.test.js`, `tests/utilisateur.fcm.model.test.js` ; `tests/utilisateur.routes.test.js` complété.
- **Vérification** : `npm.cmd test -- --runInBand` → 9 suites, 74 tests OK ; `node --check` OK.

## Changements de comportement visibles par un client existant

- `POST /recoverPassword` : ancien faux succès -> `501`.
- `error` et `error.message` non exposés en production pour les `catch` de `ajouterPharmacie`, `modifierPharmacie` (et upload).
- Horaires : `ajouterPharmacie` attend et persiste maintenant les trois horaires (`horaires_en_semaine`, `horaires_samedi`, `horaires_dimanche`) au lieu de `horraires_ouverture` (champ conservé pour compatibilité).
- `PUT /modifierstatutgarde` : envoie de nouveau des notifications push aux abonnés mobiles (voir section dédiée).
- `PUT /api/utilisateur/envoyerFCMT` et `/api/newsLetters/*` : routes restaurées avec leurs chemins historiques.

## Non vérifié

- Tout ce qui nécessite la vraie base MySQL/Cloudinary/Firebase (requêtes SQL, persistence réelle, envoi FCM réel). Les tests mockent la base, Firebase et `services/NotificationService`.
- Validation Swagger UI manuelle non réalisée au-delà du contrôle automatique de `/api-docs` (aucun bandeau d'erreur).

## Durcissement sécurité API/PWA (branche `fix/prerequis-pwa`, 2026-12-22)

Plan d'action issu du point sécurité API/PWA. Le format JSON des routes
existantes est conservé, seuls les cas non sécurisés sont refusés. La mention
« aucune migration SQL » ci-dessous est complétée par la migration idempotente
et la révocation persistante ajoutées le 2026-12-23 (voir section suivante).

### P0 — Contrôle d'accès et exposition

- **`middleware/auth.js`** (`7d7798e`) : `verifierIdentite()` et
  `verifierProprietairePharmacie()` sont **fail-closed** (refus 401/403 si
  l'identité ne peut être vérifiée). L'identité est lue en priorité dans
  `req.user` (JWT) ; les alias `code_utilisateur`/`codeUtilisateur` sont
  collectés pour la compatibilité des clients existants. Tests :
  `tests/auth.securite.test.js`.
- **`POST /api/pharmacie/ajouterPharmacie`** (`2dfe48c`) : ajout de
  `verifierIdentite("code_gerant")`. Le `code_gerant` envoyé doit correspondre
  au porteur du JWT (401 sans jeton, 403 si un autre gérant).
- **`POST /api/utilisateur/inscription`** (`c911409`) : whitelist des rôles
  (`Assuré`, `Pharmacien`, `Gestionnaire de pharmacie`) ; tout rôle privilégié
  (`Admin`/`Administrateur`) ou inconnu est refusé (`400`).
  `estAdmin()` est insensible à la casse (`Admin`/`admin`/`Administrateur`).
  Tests : `tests/inscription.test.js`.
- **`PUT /api/utilisateur/envoyerFCMT`** : identité issue de `req.user`
  uniquement (le `code_utilisateur` du body ne peut plus usurper un autre
  compte) ; middleware fail-closed. Inchangé pour un client qui envoie son JWT
  et son `fcm_token`.
- **PWA exposée** (voir dépôt PWA `62ef05e` et `23b34c5`) : routeur/`.htaccess`
  bloquent `.git`, dotfiles, `config/`, `scripts/`, `tests/`, `node_modules/`,
  `.md/.sql/.log`, `router.php`, `Dockerfile`, `package*.json` ; scripts PHP
  gardés en CLI ; `.dockerignore` ajouté.
- **`AUTH_STRICT_MODE`** (`6b7dd31`) : `false` est ignoré quand
  `NODE_ENV=production` (`estModeStrict()`). En production, toute route non
  publique exige un JWT valide même si la variable vaut `false`. Le `.env`
  local de développement est passé à `AUTH_STRICT_MODE=true` (fichier ignoré,
  non commité).

### P1 — Transport, sessions, entrées et réponses

- **MySQL** (`2773245`) : `config/db_config.js` active TLS avec vérification
  du certificat serveur (`rejectUnauthorized: true`, TLS ≥ 1.2). En production
  TLS est **toujours** actif ; en développement, `MYSQL_SSL=true` l'active.
  `MYSQL_SSL_CA` permet un certificat d'autorité privée.
  `multipleStatements: false`. `MYSQL_PASSWORD` est prioritaire sur
  `MYSQL_ROOT_PASSWORD` (repli de compatibilité). Utiliser un utilisateur MySQL
  dédié limité à la base. Tests : `tests/db_config.test.js`.
- **Proxy et rate-limit** (`7d1b887`) : `TRUST_PROXY` configure
  `app.set("trust proxy", ...)`. L'exemption locale (`127.0.0.1`/`::1`) du
  rate-limit global n'existe qu'hors production ; en production toutes les IP
  sont limitées. Le limiteur de connexion (10 tentatives / 15 min) reste actif
  partout.
- **Révocation du refresh token** (`ab059f8`) : nouvelle route
  **`POST /api/utilisateur/deconnexion`** (publique) qui révoque le refresh
  token fourni dans le body (`refresh_token`/`refreshToken`) ou l'en-tête
  `Authorization: Bearer ...`. Révocation en mémoire par empreinte SHA-256 +
  `jti` (Map), sans changement de schéma. Les refresh tokens révoqués expirant
  naturellement sont purgés ; la liste est perdue au redémarrage du processus.
  Aucune rotation obligatoire à chaque renouvellement (compatibilité clients
  déployés). Tests : `tests/refresh.test.js`.
- **PIN / bcrypt** (`1e75b1f`) : validation serveur `/^\d{4,6}$/` à
  l'inscription ; hachage bcrypt coût 10. Un ancien PIN en clair est accepté
  **une seule fois** à la connexion si la migration bcrypt immediatement
  réussit ; sinon connexion refusée. Échecs de connexion uniformisés en
  `Identifiants incorrects. Vérifiez votre numéro et votre code PIN.` (compte
  inexistant, PIN faux, type inconnu). Correction du JWT de connexion :
  `type_utilisateur` contient bien le libellé (`libelle_type_utilisateur`) et
  non plus un id. Tests : `tests/connexion.test.js`, `tests/inscription.test.js`.
- **Réponses d'erreur** (`2c2589f`) : plus aucun champ `error`/`error.message`
  dans les réponses HTTP, y compris en développement :
  - `models/pharmacie.js` : 3 champs `error: error.message` supprimés ;
  - `controllers/controller.pharmacie.js` : 5 réponses d'erreur nettoyées
    (upload et 500 génériques) ;
  - `middleware/erreurs.js` : les 4xx renvoient le message générique
    `Requête invalide` (les erreurs d'upload utilisateur passent par
    `gestErrUpload`), les 5xx `Erreur serveur` ; aucune pile d'appels.
  Tests : `tests/erreurs.test.js`, `tests/pharmacie.test.js`.
- **Journaux** (`829508b`) : suppression des `console.log/error` de debug
  (contrôleurs/modèles/services/middleware upload), qui pouvaient contenir
  fichiers, réponses modèle ou piles d'appels ; les journaux HTTP ne
  contiennent plus la chaîne de requête (`req.originalUrl.split("?")[0]`) ;
  les numéros de téléphone et coordonnées ne sont plus journalisés (les
  journaux utilisent les codes pseudonymes `code_utilisateur`).

### P2 — PWA, Docker, cache

- PWA `23b34c5` : CSP stricte via balise meta `gopharma-config` (plus de script
  inline), en-têtes de sécurité, Leaflet 1.9.4 auto-hébergé, surcharge locale
  `config/app.local.php` ignorée par git (secrets sortis de `config/app.php`),
  cache SW `gopharma-v14`.
- PWA `3133ee6` : purge du cache `gopharma-data-v1` et message
  `PURGE_DATA_CACHE` au service worker à la déconnexion ; cache SW
  `gopharma-v15`.
- PWA `314f010` : Dockerfile multi-étapes (`node:20-alpine` → `php:8.2-cli`),
  `npm ci`, utilisateur non root `www-data`, `.dockerignore`.

### Changements cassants / points d'attention clients

| Route / réglage | Changement |
|---|---|
| Toutes les routes protégées en production | `AUTH_STRICT_MODE=false` ignoré : un JWT valide est obligatoire (401 sinon). |
| `POST /api/pharmacie/ajouterPharmacie` | `code_gerant` doit correspondre à l'utilisateur du JWT ; un client qui n'envoyait que `code_gerant` sans jeton reçoit 401. |
| `PUT /api/utilisateur/envoyerFCMT` | Identité tirée du JWT ; ne plus compter sur le `code_utilisateur` du body seul. |
| `POST /api/utilisateur/inscription` | Seuls `Assuré`, `Pharmacien`, `Gestionnaire de pharmacie` sont acceptés ; PIN de 4 à 6 chiffres obligatoire. |
| `POST /api/utilisateur/connexion` | Message d'échec générique unique ; un compte avec PIN en clair n'est accepté qu'une fois si la migration bcrypt réussit. |
| `POST /api/utilisateur/deconnexion` | **Nouvelle route** (200 même sans jeton/refresh) pour révoquer le refresh token ; le client PWA l'appelle au mieux avant de vider sa session. |
| Réponses d'erreur | Plus de champ `error` ni de `error.message`, même en développement (message générique). |
| MySQL en production | TLS vérifié obligatoire (le serveur MySQL doit le supporter ; sinon fournir `MYSQL_SSL_CA`). `multipleStatements` désactivé. |
| `TRUST_PROXY` | À définir derrière Railway/Nginx (ex. `1`) pour que rate-limit et IP soient corrects. |
| `POST /api/recoverPassword` | Déjà `501` (inchangé). |

### Tests

- Suite complète API : `npm.cmd test -- --runInBand` → **14 suites, 117 tests OK**.
- Suites ajoutées/étendues : `tests/auth.securite.test.js`,
  `tests/db_config.test.js`, `tests/connexion.test.js`,
  `tests/inscription.test.js`, `tests/erreurs.test.js`,
  `tests/refresh.test.js`, `tests/pharmacie.test.js`.
- Aucune connexion réelle MySQL/Firebase/Cloudinary utilisée par les tests
  (mocks/variables factices).

## Correctifs complémentaires (2026-12-23)

Cette section complète le durcissement ci-dessus : la migration de schéma
idempotente et la révocation persistante des refresh tokens remplacent les
mentions précédentes « sans changement de schéma ».

### Dépendances et shrinkwrap (`1ba07a2`)

- `package.json` et `npm-shrinkwrap.json` régénérés avec `firebase-admin`
  (`^13.7.0`, résolu en `13.10.0`) et `jsonwebtoken` (`^9.0.3`). Le
  shrinkwrap contient bien `node_modules/firebase-admin`.
- `package-lock.json` n'est pas créé et `node_modules/` n'est pas commité
  (il reste suivi par Git mais sans modification).
- Régénération : `npm.cmd install --package-lock-only --ignore-scripts`.

### Migration BDD idempotente (`99977f4`)

- **Nouveau** `database/migrer.js` + script `npm run db:migrer` : sans `DROP`,
  relançable, il crée uniquement si nécessaire :
  - la table `newsletter` (abonnements mobile → pharmacie) ;
  - la colonne `utilisateurs.fcm_tokens` ;
  - la table `jetons_revoques` (refresh tokens révoqués).
- `database/schema.sql` passe à **14 tables** avec `jetons_revoques`
  (`empreinte` SHA-256 hexadécimale en clé primaire, `jti`, `expiration` en
  timestamp Unix, `date_revocation`).
- `database/README.md` documente la migration d'une base existante et signale
  que `npm run db:reconstruire` reste destructif.
- **Déploiement** : exécuter `npm run db:migrer` **avant** de démarrer l'API sur
  une base existante. Le script PWA `scripts/maj-base.php` (`a1c12e8`) signale
  les éléments manquants et indique cette commande.
- Tests : `tests/migration.test.js` (7 tests : création, idempotence, refus
  d'une base sans table `utilisateurs`, TLS, CA illisible).

### Révocation persistante des refresh tokens (`fe672a3`)

- `config/jwt_manager.js` : la révocation reste mise en cache mémoire mais la
  source de vérité devient la table `jetons_revoques`.
  - `POST /api/utilisateur/deconnexion` persiste l'empreinte SHA-256 et le
    `jti` (jamais le jeton en clair), puis purge les entrées expirées ;
  - `verificateurRefreshTokenPersistant` vérifie signature/type/expiration puis
    consulte la base ;
  - `POST /api/utilisateur/refresh` (`models/utilisateur.js`) utilise cette
    vérification : `401` si révoqué, `503` si la table/DB est indisponible ;
  - la déconnexion répond toujours `200` même si l'écriture SQL échoue (la
    révocation mémoire est conservée et l'échec est journalisé).
- Tests : `tests/refresh.test.js`, `tests/refresh.model.test.js` (dont
  persistance après vidage du cache mémoire et indisponibilité SQL).

### Localisation utilisateur (`6d73b39`)

- `envoyerLocalisation` lisait `req.path` (chaîne de chemin) au lieu du corps :
  la position n'était jamais enregistrée et la requête SQL contenait la faute
  `UPADTE`.
- `controllers/controller.utilisateurs.js` : lecture de `req.body` JSON/form,
  identité `req.user` prioritaire puis alias `code_utilisateur` /
  `codeUtilisateur`, validation des coordonnées (numériques et bornes).
- `models/utilisateur.js` : `UPDATE adresse_utilisateur`, `await commit()`,
  `rollback` si utilisateur absent ou erreur, `release()` unique.
- `routes/routes.utilisateur.js` : `verifierIdentite` sur
  `PUT /api/utilisateur/envoyerLocalisation` et l'alias historique
  `/enovyerLocalisation`, documentation Swagger alignée sur le corps JSON/form.
- Tests : `tests/utilisateur.routes.test.js`, `tests/auth.securite.test.js`,
  `tests/utilisateur.localisation.model.test.js`.

### Rate-limit de connexion adapté aux IP partagées (`305f188`)

- **Nouveau** `middleware/rateLimitConnexion.js` :
  - plafond par identité (numéro normalisé en chiffres : `+225 07-01...` et
    `002250701...` sont équivalents) : **10 tentatives / 15 min** ;
  - plafond par IP volontairement large : **100 tentatives / 15 min**, pour ne
    pas bloquer plusieurs utilisateurs légitimes derrière une IP mobile
    partagée ;
  - les requêtes sans numéro restent bornées par le plafond IP.
- `index.js` remplace l'ancien limiteur 10/IP/15 min par ces deux limiteurs.
  `skipSuccessfulRequests` reste inutilisable car un échec de connexion renvoie
  HTTP `200` (`success: false`).
- Réponse de blocage : `429 { success: false, message: "Trop de tentatives de
  connexion. Veuillez réessayer dans quelques minutes." }`.
- Tests : `tests/rate_limit_connexion.test.js`.

### TLS MySQL / `MYSQL_SSL_CA` (`b590dc3`)

- `config/db_config.js` : TLS toujours vérifié en production
  (`rejectUnauthorized: true`, TLS ≥ 1.2) ; un `MYSQL_SSL_CA` illisible lève
  désormais une erreur explicite `Impossible de lire MYSQL_SSL_CA (...)`. Un
  serveur avec certificat auto-signé sans CA reconnue est refusé.
- `database/reconstruire.js` est aligné : TLS vérifié et support de
  `MYSQL_SSL_CA` (remplacement de `rejectUnauthorized: false`).
- `.env.example` : commentaires précisés pour `MYSQL_SSL`, `MYSQL_SSL_CA`,
  `TRUST_PROXY` et `FIREBASE_SERVICE_ACCOUNT` (placeholders sans secret).
  `TRUST_PROXY` est désormais commenté : il ne doit **pas** être défini en local
  (risque d'usurpation de `X-Forwarded-For`), uniquement derrière Railway/Nginx.
- Tests : `tests/db_config.test.js` (CA lisible et CA illisible),
  `tests/migration.test.js`.

### Contrôle d'identité `/api/newsLetters/*` et contrat mobile (`f77f739`)

- `tests/newsLetters.routes.test.js` : tests avec de vrais JWT signés —
  `401` sans jeton, `403` identité étrangère (alias `codeUtilisateur` et
  `code_utilisateur`), `400` identifiant absent avec utilisateur authentifié,
  `200` identité correcte ; vérifie aussi que le contrôleur privilégie
  `req.user` sur le corps.
- **Nouveau** `tests/contrat.mobile.test.js` : simule le contrat attendu par
  l'application mobile (JWT d'accès accepté, jeton de rafraîchissement refusé
  sur route protégée, FCM, abonnements mobile → pharmacie, création de
  pharmacie avec GPS valide en Côte d'Ivoire, refus GPS absent/hors zone, refus
  d'usurpation de gérant, erreurs `500` génériques sans détail interne).
- **Limite** : l'application mobile Flutter n'est pas présente sur la machine
  (aucun `pubspec.yaml`, `.dart`, `.apk` ni SDK `flutter`). Le client réel n'a
  donc pas pu être exécuté ; ces tests de contrat API sont la vérification
  disponible.

### PWA — script de bilan base (`a1c12e8`)

- `D:\Projects\PWA_GoPharma\scripts\maj-base.php` vérifie la présence de
  `newsletter`, `utilisateurs.fcm_tokens` et `jetons_revoques` et affiche
  `npm run db:migrer` en cas d'absence, au lieu d'indiquer « aucune migration
  requise ». `php -l` OK ; `npm.cmd test` PWA OK (contrôles existants).

### Récapitulatif des changements cassants / déploiement

| Élément | Changement / action |
|---|---|
| Base existante | **Migration obligatoire** : `npm run db:migrer` avant déploiement. Sans elle, renouvellement de session `503`, déconnexion non persistante, abonnements/FCM en erreur SQL. |
| MySQL / TLS | Vérification stricte du certificat serveur ; fournir `MYSQL_SSL_CA` si l'autorité est privée (un CA illisible bloque le démarrage). |
| `POST /api/utilisateur/connexion` | Limite par numéro 10 / 15 min ; limite IP 100 / 15 min (plus de blocage à 10 tentatives pour une IP partagée). |
| `TRUST_PROXY` | Commenté par défaut ; à définir uniquement derrière un proxy de confiance. |
| `PUT /api/utilisateur/envoyerLocalisation` | Corps JSON/form requis (`latitude`, `longitude`, alias `code_utilisateur`/`codeUtilisateur`), identité JWT vérifiée. |
| `/api/newsLetters/*` | En mode strict, jeton JWT obligatoire ; l'identifiant du corps doit correspondre au porteur du jeton. |
| `FIREBASE_SERVICE_ACCOUNT` | Placeholder documenté ; aucun secret local créé ni commité. |

### Vérifications finales

- Suite API : `npm.cmd test -- --runInBand` → **19 suites, 169 tests OK**.
- PWA : `npm.cmd test` OK ; `php -l scripts/maj-base.php` OK.
- `node --check` OK sur les fichiers modifiés.
- Aucune connexion réelle MySQL/Firebase/Cloudinary ; tests avec mocks et
  variables factices. Application Flutter réelle non testée (absente).