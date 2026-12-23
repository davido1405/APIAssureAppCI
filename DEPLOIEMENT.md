# Déploiement — API APIAssureAppCI

Ce document décrit la procédure de préproduction, de mise en production et de
retour arrière. **Aucun déploiement automatique n'est configuré** : le workflow
`.github/workflows/ci.yml` vérifie uniquement les tests et la migration sur un
MySQL jetable. Le déploiement reste une action manuelle après validation de la CI.

## 1. Variables d'environnement

Noms uniquement — aucune valeur ne doit être versionnée ni écrite dans les logs.

- Application : `NODE_ENV`, `PORT`, `DOMAIN_NAME`
- Authentification : `JWT_KEY`, `JWT_REFRESH_KEY`, `AUTH_STRICT_MODE`
- CORS : `CORS_ALLOWED_ORIGINS`
- MySQL : `MYSQLHOST`, `MYSQLPORT`, `MYSQLUSER`, `MYSQL_PASSWORD`,
  `MYSQL_DATABASE`, `MYSQL_SSL`, `MYSQL_SSL_CA`
  - `MYSQL_ROOT_PASSWORD` n'est accepté que comme repli de compatibilité si
    `MYSQL_PASSWORD` est absent ; ne pas l'utiliser pour l'application.
- Proxy : `TRUST_PROXY`
- Cloudinary : `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`,
  `CLOUDINARY_API_SECRET`, `MOCK_CLOUDINARY`
- Firebase : `FIREBASE_SERVICE_ACCOUNT` (ou fichier local ignoré
  `serviceAccountKey.json`, jamais commité)
- Journaux : `LOG_LEVEL`, `LOGTAIL_TOKEN`

Points d'attention :

- En production, `NODE_ENV=production` impose l'authentification stricte et le
  TLS MySQL vérifié (`rejectUnauthorized: true`, TLS ≥ 1.2), même si
  `MYSQL_SSL=false` ou `AUTH_STRICT_MODE=false` sont définis.
- Fournir `MYSQL_SSL_CA` si le certificat MySQL est émis par une autorité privée ;
  un chemin illisible ou un certificat non reconnu empêche le démarrage.
- `TRUST_PROXY` ne doit être défini que derrière un proxy de confiance
  (Railway/Nginx) ; ne pas le définir en local.
- `FIREBASE_SERVICE_ACCOUNT` et les secrets Cloudinary doivent être stockés dans
  le gestionnaire de secrets de l'hébergeur, pas dans le dépôt.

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

   La migration est idempotente et additive : elle crée `newsletter`,
   `utilisateurs.fcm_tokens` et `jetons_revoques` uniquement s'ils manquent.
   La relancer une seconde fois doit afficher « la base est déjà à jour ».
   En cas d'échec, ne pas démarrer la nouvelle version et corriger l'accès
   MySQL/TLS/CA avant de recommencer.
3. **Déployer l'API** sur le service cible (Railway ou autre) avec les variables
   de production. L'ancienne version reste compatible avec le schéma additive
   pendant la migration ; ne pas lancer `db:reconstruire`.
4. **Déployer la PWA** séparément si son lot est concerné, après l'API.
5. Effectuer les vérifications post-déploiement ci-dessous.

## 5. Vérifications après déploiement

- `GET /health` répond `200` avec `status: "ok"` et `cloudinaryMock: false`.
- En production, `GET /docs` et `GET /api-docs` répondent `404`.
- Une requête préflight/`OPTIONS` depuis le domaine PWA autorisé renvoie les
  en-têtes CORS attendus ; un domaine non autorisé ne l'est pas.
- Connexion avec un compte de test : jeton d'accès accepté, renouvellement de
  session valide, déconnexion suivie d'un renouvellement refusé (`401`).
- Les routes publiques attendues (`GET /api/assurance`, recherche pharmacie)
  répondent sans jeton ; une route protégée sans jeton répond `401`.
- Vérifier en lecture seule dans MySQL que `newsletter`, `jetons_revoques` et
  `utilisateurs.fcm_tokens` existent, et que les journaux ne contiennent ni
  secret, ni jeton, ni mot de passe.
- Parcours mobile/PWA critique validé en préproduction au préalable ; aucune
  connexion réelle n'est faite depuis la CI.

## 6. Retour arrière

1. Redéployer l'artefact/déploiement API précédent dans l'hébergeur, sans
   supprimer les tables ni la colonne ajoutées (elles sont compatibles avec
   l'ancienne version et évitent une perte de données).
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
