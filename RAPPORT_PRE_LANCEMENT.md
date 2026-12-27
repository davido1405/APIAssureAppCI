# Rapport de pré-lancement — GoPharma (API + PWA)

Date : 27 décembre 2026

Périmètre audité et corrigé :

- API Node.js/Express + MySQL : `D:\Projects\APIAssureAppCI`
  - branche `fix/prerequis-pwa`, commit `6137059`
- PWA PHP : `D:\Projects\PWA_GoPharma`
  - branche `fix/prerequis-pwa`, commit `59815a4`

Aucun push, aucune fusion, aucun déploiement, aucune modification de la base de
production. Aucun secret réel n'a été lu, affiché ni commité.

Légende : **OK** = conforme sans changement nécessaire ; **CORRIGÉ** = corrigé
sur la branche ; **BLOQUANT** = point à lever avant mise en production.

---

## 1. Sécurité API (Express)

| Point | Statut | Fichier(s) | Changement / preuve |
|---|---|---|---|
| `dotenv.config()` en première ligne | OK | `index.js` | Chargement de `.env` avant tout autre `require`. |
| `trust proxy` derrière Railway/proxy | CORRIGÉ | `index.js` | `trust proxy = 1` par défaut quand `NODE_ENV=production` ; surcharge possible via `TRUST_PROXY` (nombre, `true`/`false`). Hors production, aucun proxy retenu sauf variable explicite. |
| Helmet + CSP/HSTS | CORRIGÉ | `index.js` | `helmet()` avec CSP stricte `default-src 'none'` (API JSON), `frame-ancestors 'none'`, `base-uri 'none'`, `form-action 'none'`, HSTS `max-age=15552000; includeSubDomains`. Hors production uniquement, CSP assouplie pour permettre Swagger UI. Vérifié sur `GET /health` : `Strict-Transport-Security`, `Content-Security-Policy`, `X-Content-Type-Options`, `X-Frame-Options` présents. |
| Masquage des erreurs en production | OK / CORRIGÉ | `index.js`, `middleware/erreurs.js`, contrôleurs | `NODE_ENV=production` masque pile d'appels et détails ; Swagger (`/docs`, `/api-docs`) n'est pas enregistré en production (`404`). Les contrôleurs renvoient des erreurs JSON génériques sans détail interne. |
| CORS liste blanche stricte sans wildcard | CORRIGÉ | `index.js` | Parsing strict de `CORS_ALLOWED_ORIGINS` : origines `http(s)` valides uniquement, jokers `*` ignorés, doublons supprimés, aucune origine autorisée par défaut en production. En développement, origines locales par défaut dont `http://localhost:8080`. Vérifié : `Origin: http://localhost:3000` → `Access-Control-Allow-Origin` présent ; origine inconnue → aucun en-tête CORS. |
| Rate limiting routes sensibles | CORRIGÉ | `index.js`, `middleware/rateLimitConnexion.js` | Limiteur global 100 req/15 min/IP (exemption `/health` pour Betterstack Uptime, exemption loopback hors production) ; connexion : limiteurs IP + identité dédiés ; inscription 20/15 min ; récupération PIN 10/15 min ; déconnexion 120/15 min ; refresh 120/15 min ; écritures pharmacie 60/15 min ; écritures utilisateur (assurance, localisation) 60/15 min. |
| Secrets non hardcodés | CORRIGÉ | `config/cloudinary.config.js`, `config/jwt_manager.js` | Repli `cloud_name` codé en dur supprimé (`djy78ind6`). Les 3 variables Cloudinary sont obligatoires hors mode mock local ; échec explicite en production si absentes. Aucune clé Firebase/JWT/Mapbox/Cloudinary en dur dans le code. |
| Swagger et messages de démarrage | CORRIGÉ | `index.js` | `/docs` et `/api-docs` exposés uniquement hors production ; le message de démarrage n'annonce plus `/docs` en production. |

Fichiers API modifiés pour ce point : `index.js`, `config/cloudinary.config.js`,
`.env.example`, `DEPLOIEMENT.md`.

---

## 2. Retrait complet des newsletters, abonnements et notifications FCM

| Point | Statut | Fichier(s) | Changement / preuve |
|---|---|---|---|
| Suppression des modules newsletters/FCM | CORRIGÉ | API | Fichiers supprimés : `routes/routes.newsLetters.js`, `controllers/controller.newsLetters.js`, `models/newsLetters.js`. Tests supprimés : `tests/newsLetters.model.test.js`, `tests/newsLetters.routes.test.js`, `tests/utilisateur.fcm.model.test.js`. Firebase est désormais **optionnel** : `config/firebase.config.js` et `services/NotificationService.js` ne bloquent jamais le démarrage ; sans configuration, les notifications push sont désactivées. Nouveaux tests : `tests/firebase.config.test.js`, `tests/notification.service.test.js` (17 suites / 164 tests). |
| Démontage des routes | CORRIGÉ | `routes/api.js`, `routes/routes.utilisateur.js` | Montage `/newsLetters` retiré. Route `PUT /api/utilisateur/envoyerFCMT` retirée. Les routes retirées répondent `401` sans jeton (middleware JWT global) et `404` avec un jeton valide / dans les routeurs montés sans JWT (couvert par tests). |
| Retrait des appels dans contrôleurs/modèles | CORRIGÉ | `controllers/controller.utilisateurs.js`, `models/utilisateur.js`, `models/pharmacie.js` | Contrôleur et méthode `envoyerFCMToken` supprimés. `mettreAJourStatutGarde` ne fait qu'un `UPDATE` ; après succès, il appelle le service push optionnel qui ne fait aucune requête et ne lève rien si Firebase n'est pas configuré. Une panne Firebase n'échoue jamais la mise à jour de garde. |
| Retrait de la dépendance Firebase | CORRIGÉ | `package.json`, `npm-shrinkwrap.json`, `config/firebase.config.js` | `firebase-admin` désinstallé (`npm.cmd uninstall firebase-admin --ignore-scripts`) et chargé uniquement en `require` paresseux si Firebase est configuré. `protobufjs` conservé pour `winston-loki`. Aucun `package-lock.json` suivi. Déploiement possible sans aucune variable ni fichier Firebase : `index.js` journalise « Notifications push: désactivées (Firebase non configuré) ». |
| Schéma et migration | CORRIGÉ | `database/schema.sql`, `database/migrer.js`, `database/README.md`, `.github/workflows/ci.yml` | `newsletter` et `utilisateurs.fcm_tokens` retirées du schéma de reconstruction et de la migration. `migrer.js` ne crée plus que `jetons_revoques`. Workflow CI aligné. |
| Tables SQL historiques | OK (signalé) | — | En production, la table `newsletter` et la colonne `utilisateurs.fcm_tokens` ne sont **pas supprimées automatiquement** (aucun `DROP`). Elles sont inutilisées et sans effet sur l'API. Leur suppression reste une décision manuelle après sauvegarde et vérification. |
| Statut des annonces / stats | OK | — | `routes.annonces.js`, `routes.abonnements.js` et les routes de statistiques pharmacie étaient déjà absents du dépôt ; `/api/annonces/*`, `/api/abonnements/*` et les statistiques restent retirés. |
| Références PWA résiduelles | CORRIGÉ | PWA | Nettoyage de `index.php`, `connexion.php`, `pharmacies.php`, `carte.php`, scripts smoke et docs : plus de mention annonces, newsletter, abonnement, forfait, statistique, publicité ou notification. Textes remplacés par « Inscrivez-vous depuis cette page » et « Installable sur mobile et ordinateur ». |

**Changement de comportement à valider** : le retrait de `/api/newsLetters/*`,
de `PUT /api/utilisateur/envoyerFCMT` et des push FCM au changement de garde
casse les clients mobiles qui utilisaient ces endpoints, contrairement à
l'ancienne consigne « ne pas casser les clients existants ». Ce retrait découle
du pivot du modèle économique et est signalé ici comme exception assumée.

---

## 3. Base MySQL, pool et injections SQL

| Point | Statut | Fichier(s) | Changement / preuve |
|---|---|---|---|
| Pool adapté aux hébergements gratuits | CORRIGÉ | `config/db_config.js` | `connectionLimit` 5 par défaut, plafonné entre 1 et 20 via `MYSQL_CONNECTION_LIMIT` ; `maxIdle`, `idleTimeout` 60 s, `waitForConnections`, `connectTimeout` 10 s (surcharge `MYSQL_CONNECT_TIMEOUT` ≥ 1 s), `enableKeepAlive`, `keepAliveInitialDelay` 10 s. |
| Reconnexion et robustesse | CORRIGÉ | `config/db_config.js` | Écouteurs `error` sur le pool et les connexions pour journaliser sans faire planter le processus ; test de connexion au démarrage sans crash si MySQL est momentanément indisponible. |
| Sécurité TLS / SQL | OK / CORRIGÉ | `config/db_config.js`, modèles | TLS strict conservé (`rejectUnauthorized: true`, TLS ≥ 1.2, `MYSQL_SSL_CA`), `multipleStatements: false`, `charset: utf8mb4`. Audit : aucune interpolation de variable dans les requêtes SQL (`${...}` absent des requêtes), requêtes paramétrées par placeholders `?`. |
| Fuites de connexions et transactions | CORRIGÉ | `models/utilisateur.js`, `models/pharmacie.js`, `models/assurances.js` | Doubles `release()` supprimés (`utilisateur.connexion`, `profilUtilisateur`, `assurances.*`, `pharmacie.ajouterPharmacie`, `modifierPharmacie`). `await connexion.commit()` ajouté dans `pharmacie.ajouterAssurance` et `utilisateur.ajouterAssurance`. |
| Anomalies SQL corrigées | CORRIGÉ | `models/utilisateur.js`, `controllers/controller.assurances.js` | `ajouterAssurance` utilise la table `assurances` (pluriel), `requete2[0].insertId` et attend le commit ; validation des champs ajoutée. `controller.assurances.js` importe `logger` et renvoie `500` JSON sur erreur. `inscription`, `profilUtilisateur`, `recoverPassword` protégés par `try/catch` avec réponse `500` JSON. |
| Migration idempotente | CORRIGÉ | `database/migrer.js` | Migration limitée à `jetons_revoques` ; testée dans `tests/migration.test.js` (création, idempotence, refus base sans `utilisateurs`, TLS). |

---

## 4. PWA : service worker, cache, manifeste et HTTPS

| Point | Statut | Fichier(s) | Changement / preuve |
|---|---|---|---|
| Service worker sans JWT périmé | CORRIGÉ | `sw.js` | Aucune requête GET `/api/` portant `Authorization` n'est mise en cache (réseau seul, JSON hors ligne). Seuls les GET API publics explicitement autorisés et sans `Authorization` sont mis en cache. |
| Cache-busting et bundle obsolète | CORRIGÉ | `config/app.php`, pages PHP, `assets/js/pwa.js`, `sw.js`, `router.php` | `version_assets()` (hash des fichiers) et `asset_url()` avec `?v=<hash>` ; `ASSET_VERSION` surchargeable. SW enregistré avec `/sw.js?v=<assetVersion>`. SW `gopharma-v17`, data cache `gopharma-data-v2` ; réseau d'abord pour navigations et assets non versionnés, cache d'abord pour `?v=` et `/assets/vendor/` ; purge des anciens caches à l'activation ; `sw.js` jamais mis en cache long. Purge des caches data à la déconnexion (`assets/js/api.js`). |
| `manifest.json` / `manifest.webmanifest` complet | CORRIGÉ | `manifest.webmanifest` | Ajout `id`, `lang`, `dir`, `orientation`, catégories, icônes `any`/`maskable`, raccourcis, description/start_url/scope/display/thème. |
| HTTPS sur routes sensibles | CORRIGÉ | `config/app.php`, `.htaccess`, `router.php` | En `APP_ENV=prod` sur hôte public : GET/HEAD HTTP redirigés en 301 vers HTTPS ; autres méthodes refusées en 403 JSON ; localhost/réseaux privés conservés en HTTP local. HSTS/CSP et en-têtes de sécurité PWA. Fichiers internes exclus (`404`). |
| Nettoyage landing et pages | CORRIGÉ | `index.php`, `pharmacies.php`, `carte.php`, `connexion.php`, docs | Références aux modules retirés supprimées ; smoke tests adaptés. |

Vérifications PWA :

- `php -l` OK sur `config/app.php`, `router.php`, `index.php`, `carte.php`,
  `connexion.php`, `dashboard.php`, `inscription.php`, `pharmacies.php`,
  `scripts/maj-base.php`.
- `node --check` OK sur les scripts smoke modifiés.
- `npm.cmd test` : **15/15** landing, **14/14** connexion, **32/32** inscription,
  **26/26** création, **18/18** dashboard, **13/13** pharmacies ; IDs et liens OK.
- `GET http://localhost:8080/` → `200`.
- Vérification HTTP des pages `/`, `/index.php`, `/pharmacies.php`, `/carte.php`,
  `/connexion.php` : `200`, aucun terme interdit résiduel.

---

## 5. Tests et parcours E2E

### Tests automatisés exécutés

| Suite | Commande | Résultat |
|---|---|---|
| Tests API (Jest, mocks MySQL/Cloudinary) | `npm.cmd test -- --runInBand` dans `APIAssureAppCI` | **17 suites / 164 tests OK** |
| Syntaxe JS API | `node --check` sur `index.js`, `config/`, `controllers/`, `database/`, `middleware/`, `models/`, `routes/`, `services/`, `tests/` | **OK** |
| Tests PWA (smoke + IDs + liens) | `npm.cmd test` dans `PWA_GoPharma` | **Tous OK** (voir détail ci-dessus) |
| Lint PHP PWA | `php -l` sur les fichiers PHP modifiés | **OK** |
| API locale redémarrée | `GET http://localhost:4000/health` | **200** `{"status":"ok",...}` |
| Déploiement sans Firebase | `NODE_ENV=production` port 4101 sans `FIREBASE_SERVICE_ACCOUNT` ni `serviceAccountKey.json` | **Démarre**, `GET /health` **200**, log « Notifications push: désactivées (Firebase non configuré) », aucune erreur Firebase |
| Routes retirées | `POST /api/newsLetters/sabonner`, `PUT /api/utilisateur/envoyerFCMT` sans jeton | **401** (JWT global) ; **404** dans les tests avec routeur monté sans JWT / jeton valide |
| En-têtes de sécurité API | `GET /health` | HSTS, CSP, `X-Content-Type-Options`, `X-Frame-Options` présents |
| CORS API | Origine autorisée `http://localhost:3000` / origine inconnue | Autorisée / aucun en-tête `Access-Control-Allow-Origin` |

### Parcours E2E à consigner et état réel

Les scénarios suivants sont **couvertes par les smoke tests PWA** (jsdom,
API mockée) mais **pas exécutés en navigateur réel avec l'API de préproduction**.
Playwright n'est pas installé/navigateur absent dans l'environnement local.

| Scénario E2E | Couverture automatisée | E2E navigateur réel |
|---|---|---|
| Inscription utilisateur (gérant / client) | `smoke-inscription.js` : 32/32 OK ; validation champs, normalisation `+225`, envoi API | **BLOQUANT — à exécuter en préprod** |
| Connexion utilisateur et pharmacie | `smoke-connexion.js` : 14/14 OK ; gérant accepté, client refusé, PIN transmis, session | **BLOQUANT — à exécuter en préprod** |
| Recherche géolocalisée | `smoke-pharmacies.js` / `smoke-creation.js` : coordonnées GPS, validation Côte d'Ivoire, lat/long inversées | **BLOQUANT — à exécuter en préprod** |
| Filtre assurance | `smoke-pharmacies.js` : 13/13 OK ; liste assurances, exclusion « Aucune assurance », filtre, ville | **BLOQUANT — à exécuter en préprod** |
| Pharmacies de garde temps réel | `smoke-dashboard.js` : 18/18 OK ; statut de garde affiché, mise à jour sans push (choix de retrait FCM) | **BLOQUANT — à exécuter en préprod avec données réelles** |
| Modification profil pharmacie | `smoke-dashboard.js` : 18/18 OK ; upload photo `PUT`, horaires, assurances, code pharmacie | **BLOQUANT — à exécuter en préprod, upload Cloudinary réel inclus** |
| Token invalide / expiré propre | `tests/contrat.mobile.test.js`, `tests/auth.securite.test.js`, `tests/refresh.test.js` : 401 sans jeton, 403 token invalide/expiré, refus refresh token sur route protégée | **OK côté API (tests unitaires/intégration)** ; à confirmer côté PWA navigateur |

---

## 6. Supervision Betterstack (Logtail + Uptime)

| Point | Statut | Preuve / action |
|---|---|---|
| URL finale de production | CORRIGÉ (documentation) | URL retenue : `https://apiassureappci-production-7708.up.railway.app/api` ; santé : `https://apiassureappci-production-7708.up.railway.app/health`. Documentée dans `DEPLOIEMENT.md`, `database/README.md`, `.env.example` et la doc PWA. |
| Uptime monitor API | **BLOQUANT — à confirmer** | La route `/health` est exemptée du rate-limit et répond `200`. Aucun accès à la console Betterstack n'a permis de vérifier que le moniteur pointe bien vers `-7708` (et non l'ancien domaine `apiassureappci-production.up.railway.app`). |
| Uptime monitor PWA | **BLOQUANT — à confirmer** | À configurer sur l'URL HTTPS finale de la page d'accueil PWA (`200`). |
| Logs Logtail | **BLOQUANT — à confirmer** | `LOGTAIL_TOKEN` doit être défini dans les variables secrètes de production (jamais dans le dépôt). Source Betterstack à vérifier sur le service `-7708`. |

---

## Points bloquants avant mise en production

1. **E2E navigateur réel non exécutés** : Playwright/browser absent localement.
   Exécuter les parcours inscription/connexion, recherche géolocalisée, filtre
   assurance, garde temps réel, modification profil pharmacie et token
   invalide/expiré sur une préproduction avec l'API réelle.
2. **Betterstack non vérifié** : confirmer dans la console Uptime et Logs que
   les moniteurs et la source pointent vers l'URL finale `-7708`, et que
   `/health` est vert.
3. **Migration MySQL réelle non exécutée** : `npm run db:migrer` a été testé en
   Jest (mocks) et via le workflow CI (MySQL jetable), mais aucun MySQL réel
   n'est disponible localement (Docker absent). Exécuter la migration sur la
   préproduction après sauvegarde, puis relancer pour vérifier l'idempotence.
4. **Upload Cloudinary réel non testé** : les tests mockent Cloudinary. Valider
   un upload de photo de pharmacie en préproduction avec les vraies variables
   `CLOUDINARY_*`.
5. **Confirmation du changement cassant** : valider que le retrait de
   `/api/newsLetters/*`, `PUT /api/utilisateur/envoyerFCMT` et des notifications
   push FCM est bien accepté pour les clients mobiles existants.
6. **Nettoyage SQL historique** : décider, après sauvegarde, de supprimer ou non
   manuellement `newsletter` et `utilisateurs.fcm_tokens` (conservées sans
   `DROP` automatique).

Points non bloquants / limites de l'environnement : Docker absent, application
Flutter absente (contrats mobiles vérifiés par tests API uniquement), aucun
accès à la base de production ni aux consoles externes.

---

## Verdict GO / NO-GO

**NO-GO en l'état pour la mise en production immédiate.**

Les correctifs de code demandés sont appliqués, testés et commités sur les
branches `fix/prerequis-pwa` (sans push). Le **GO** pourra être prononcé après
levée des points bloquants ci-dessus, en priorité : exécution des E2E navigateur
sur préproduction, confirmation Betterstack vers l'URL `-7708`, migration MySQL
réelle avec sauvegarde et validation d'un upload Cloudinary réel.

### Synthèse des statuts

- **OK** : configuration `.env`/`dotenv`, masquage des erreurs, Swagger hors prod,
  TLS MySQL, absence de secrets hardcodés côté code, nettoyage PWA landing,
  tests unitaires API et smoke PWA, audit injections SQL.
- **CORRIGÉ** : `trust proxy`, Helmet CSP/HSTS, CORS strict, rate limiting,
  retrait complet newsletters/FCM/abonnements et dépendance Firebase, pool MySQL
  (5/20 + keepalive + reconnexion), anomalies SQL et doubles `release()`,
  service worker/cache-busting/manifeste/HTTPS PWA, migration et CI alignées.
- **BLOQUANT** : E2E navigateur réel, confirmation Betterstack `-7708`, migration
  MySQL réelle, upload Cloudinary réel, validation du changement cassant
  newsletters/FCM.
