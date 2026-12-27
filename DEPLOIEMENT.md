# Déploiement — API APIAssureAppCI

Ce document décrit la procédure de préproduction, de mise en production et de
retour arrière. **Aucun déploiement automatique n'est configuré** : le workflow
`.github/workflows/ci.yml` vérifie uniquement les tests et la migration sur un
MySQL jetable. Le déploiement reste une action manuelle après validation de la CI.

URL de production finale :

- API : `https://apiassureappci-production-7708.up.railway.app/api`
- Santé / supervision : `https://apiassureappci-production-7708.up.railway.app/health`

## 1. Variables d'environnement

Noms uniquement — aucune valeur ne doit être versionnée ni écrite dans les logs.

- Application : `NODE_ENV`, `PORT`, `DOMAIN_NAME`
- Authentification : `JWT_KEY`, `JWT_REFRESH_KEY`, `AUTH_STRICT_MODE`
- CORS : `CORS_ALLOWED_ORIGINS` (liste blanche stricte, jamais de `*`)
- MySQL : `MYSQLHOST`, `MYSQLPORT`, `MYSQLUSER`, `MYSQL_PASSWORD`,
  `MYSQL_DATABASE`, `MYSQL_SSL`, `MYSQL_SSL_CA`, `MYSQL_CONNECTION_LIMIT`,
  `MYSQL_CONNECT_TIMEOUT`
  - `MYSQL_ROOT_PASSWORD` n'est accepté que comme repli de compatibilité si
    `MYSQL_PASSWORD` est absent ; ne pas l'utiliser pour l'application.
- Proxy : `TRUST_PROXY`
- Cloudinary : `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`,
  `CLOUDINARY_API_SECRET`, `MOCK_CLOUDINARY` (mock local uniquement)
- Journaux : `LOG_LEVEL`, `LOGTAIL_TOKEN`
- PWA (côté front) : `APP_ENV=prod`, hôte public HTTPS pour la redirection
  obligatoire et le cache-busting.

Points d'attention :

- En production, `NODE_ENV=production` impose l'authentification stricte, le
  TLS MySQL vérifié (`rejectUnauthorized: true`, TLS ≥ 1.2), Helmet avec
  CSP/HSTS et `trust proxy = 1` par défaut (surchargeable via `TRUST_PROXY`).
- `NODE_ENV=production` masque les piles d'appels et détails internes ; Swagger
  (`/docs`, `/api-docs`) n'est pas exposé et répond `404`.
- Fournir `MYSQL_SSL_CA` si le certificat MySQL est émis par une autorité privée ;
  un chemin illisible ou un certificat non reconnu empêche le démarrage.
- Le pool MySQL utilise 5 connexions par défaut (plafonné à 20 via
  `MYSQL_CONNECTION_LIMIT`) pour rester compatible avec les offres gratuites.
- `TRUST_PROXY` ne doit être défini que derrière un proxy de confiance
  (Railway/Nginx) ; ne pas le définir en local.
- Les secrets Cloudinary et `LOGTAIL_TOKEN` doivent être stockés dans le
  gestionnaire de secrets de l'hébergeur, pas dans le dépôt.
- Firebase est **optionnel** : aucune variable Firebase n'est nécessaire pour
  déployer. Sans `FIREBASE_SERVICE_ACCOUNT` ni `serviceAccountKey.json`, l'API
  démarre normalement et les notifications push sont désactivées (journal
  « Notifications push désactivées », aucun `process.exit`). Pour les activer
  plus tard : fournir le compte de service et installer `firebase-admin`.

## 2. Préproduction

1. Vérifier que la CI est verte sur le commit à déployer (`npm ci` depuis
   `npm-shrinkwrap.json`, `npm test -- --runInBand`, migration MySQL jetable).
2. Préparer une base MySQL de préproduction dédiée (jamais la production), avec
   un utilisateur limité à cette base et TLS activé. Restaurer éventuellement
   une copie récente de la base de production, sans écrire dans celle-ci.
3. Appliquer `npm run db:migrer` sur cette base de préproduction, puis relancer
   une seconde fois pour vérifier l'idempotence (« la base est déjà à jour »).
4. Démarrer l'API de préproduction avec `NODE_ENV=production` et les variables
   de préproduction (dont `MYSQL_SSL_CA` si nécessaire).
5. Vérifier `GET /health`, l'accès CORS depuis le domaine PWA de préproduction,
   la connexion/renouvellement/déconnexion avec un compte de test, et les
   journaux (aucune erreur TLS, SQL ou secret).
6. Ne jamais exécuter `npm run db:reconstruire` sur une base existante :
   `database/reconstruire.js` et `database/schema.sql` sont destructifs (DROP)
   et réservés à une base vide ou jetable.

## 3. Sauvegarde de la base avant migration

Avant toute migration en production :

1. Déclencher une sauvegarde/snapshot de la base selon l'offre de l'hébergeur.
2. Effectuer également un dump logique vérifié (commandes indicatives, ne pas
   écrire le mot de passe dans l'historique du shell) :

   ```bash
   mysqldump --single-transaction --routines --triggers \
     -h <hôte> -P <port> -u <utilisateur> -p <base> > sauvegarde_avant_migration.sql
   ```

3. Vérifier que le fichier est non vide, stocké dans un emplacement chiffré et
   accessible uniquement aux personnes autorisées.
4. Tester la restauration de cette sauvegarde sur un environnement jetable.

## 4. Ordre de mise en production

1. **Sauvegarder** la base (section 3).
2. **Migrer avant de démarrer la nouvelle version**, avec les variables de
   production (TLS et `MYSQL_SSL_CA` inclus) :

   ```bash
   npm run db:migrer
   ```

   La migration est idempotente et additive : elle crée uniquement la table
   `jetons_revoques` si elle manque. Elle ne supprime pas et ne recrée pas les
   tables/colonnes historiques `newsletter` et `utilisateurs.fcm_tokens`
   (inutilisées depuis le retrait des abonnements et des notifications push).
   La relancer une seconde fois doit afficher « la base est déjà à jour ».
   En cas d'échec, ne pas démarrer la nouvelle version et corriger l'accès
   MySQL/TLS/CA avant de recommencer.
3. **Déployer l'API** sur le service cible (Railway ou autre) avec les variables
   de production. Ne pas lancer `db:reconstruire`.
4. **Déployer la PWA** séparément si son lot est concerné, après l'API.
5. Effectuer les vérifications post-déploiement ci-dessous.

## 5. Vérifications après déploiement

- `GET https://apiassureappci-production-7708.up.railway.app/health` répond `200`
  avec `status: "ok"` et `cloudinaryMock: false`.
- En production, `GET /docs` et `GET /api-docs` répondent `404`.
- Une requête préflight/`OPTIONS` depuis le domaine PWA autorisé renvoie les
  en-têtes CORS attendus ; un domaine non autorisé reçoit l'en-tête `Origin`
  refusé (pas d'`Access-Control-Allow-Origin`).
- Les réponses portent `Strict-Transport-Security`, `Content-Security-Policy`,
  `X-Content-Type-Options` et `X-Frame-Options`.
- `POST /api/newsLetters/sabonner` et `PUT /api/utilisateur/envoyerFCMT`
  répondent `404` (modules retirés).
- Connexion avec un compte de test : jeton d'accès accepté, renouvellement de
  session valide, déconnexion suivie d'un renouvellement refusé (`401`).
- Les routes publiques attendues (`GET /api/assurance`, recherche pharmacie)
  répondent sans jeton ; une route protégée sans jeton répond `401`.
- Vérifier en lecture seule dans MySQL que `jetons_revoques` existe, et que les
  journaux ne contiennent ni secret, ni jeton, ni mot de passe.
- Si aucun secret Firebase n'est fourni, vérifier que le démarrage réussit et
  que les journaux indiquent « Notifications push: désactivées (Firebase non
  configuré) » sans erreur bloquante.
- Confirmer dans Betterstack (Logtail + Uptime) que la source pointe vers
  l'URL finale de production `https://apiassureappci-production-7708.up.railway.app`
  et que le monitor `/health` est vert.
- Parcours mobile/PWA critique validé en préproduction au préalable ; aucune
  connexion réelle n'est faite depuis la CI.

## 6. Retour arrière

1. Redéployer l'artefact/déploiement API précédent dans l'hébergeur, sans
   supprimer la table `jetons_revoques` (compatible avec l'ancienne version et
   évite une perte de données).
2. Si la PWA a été déployée, redéployer son image/commit précédent.
3. Ne pas rétrograder le schéma par des `DROP` manuels. En cas de corruption
   avérée des données, restaurer la sauvegarde de la section 3 uniquement après
   arrêt des écritures et décision explicite (les écritures postérieures à la
   sauvegarde seraient perdues).
4. Revalider `GET /health`, la connexion, le renouvellement et les journaux.
5. En cas de doute sur TLS/CA, corriger d'abord la configuration
   `MYSQL_SSL_CA` : une vérification TLS stricte ne doit jamais être désactivée
   en production.

> **Interdit sur une base existante** : `npm run db:reconstruire` et le
> chargement direct de `database/schema.sql` (qui contient des `DROP TABLE`).
