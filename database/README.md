# Reconstruction de la base de données AssurAppCI

Ce dossier contient le schéma MySQL reconstitué **à partir du code de l'API**
(il n'existait aucun fichier `.sql` dans l'historique Git). Toutes les tables et
colonnes proviennent des requêtes SQL présentes dans `models/`, `controllers/`,
`middleware/`, `services/` et `tests/`.

Le périmètre correspond à l'état actuel de l'API : `Abonnement` (forfaits),
`notifications` d'annonces, `Annonces` et `Statistiques` sont retirés, tandis
que l'abonnement mobile **utilisateur → pharmacie** (`newsletter`) et les
notifications push FCM lors de la mise à jour du statut de garde sont conservés.

## Fichiers

| Fichier | Rôle |
|---|---|
| `schema.sql` | Création des 14 tables, clés primaires, index et clés étrangères (DROP + CREATE). |
| `seed.sql` | Données de référence minimales (statuts, types d'utilisateurs). Idempotent. |
| `reconstruire.js` | Script Node qui crée la base si besoin puis applique `schema.sql` et `seed.sql`. |
| `migrer.js` | Migration idempotente d'une base existante (sans DROP) : `newsletter`, `utilisateurs.fcm_tokens`, `jetons_revoques`. |

## Utilisation

### Option A — script Node (recommandé, utilise les variables de `config/db_config.js`)

Ajoutez les variables MySQL dans `.env` à la racine :

```dotenv
MYSQLHOST=localhost
MYSQLPORT=3306
MYSQLUSER=root
MYSQL_ROOT_PASSWORD=mon_mot_de_passe
MYSQL_DATABASE=apiassureappci
```

Puis :

```bash
npm run db:reconstruire
# ou
node database/reconstruire.js
```

### Option B — client MySQL

```bash
mysql -h HOST -P PORT -u USER -p -e "CREATE DATABASE IF NOT EXISTS apiassureappci CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;"
mysql -h HOST -P PORT -u USER -p apiassureappci < database/schema.sql
mysql -h HOST -P PORT -u USER -p apiassureappci < database/seed.sql
```

> ⚠️ `schema.sql` supprime puis recrée les tables : ne l'exécutez pas sur une
> base contenant des données à conserver.

### Migrer une base existante (sans perte de données)

Pour une base déjà en production (contenant des comptes et des pharmacies),
n'utilisez **pas** `db:reconstruire` mais la migration idempotente :

```bash
npm run db:migrer
# ou
node database/migrer.js
```

Le script vérifie chaque élément avant de l'ajouter :

- création de la table `newsletter` si absente ;
- ajout de la colonne `utilisateurs.fcm_tokens` si absente ;
- création de la table `jetons_revoques` si absente (persistance des refresh
  tokens révoqués après redémarrage).

Il peut être relancé sans risque : les éléments déjà présents sont ignorés.
Exécutez-le **avant** de déployer l'API qui utilisera `jetons_revoques`, sinon
la déconnexion et le renouvellement de session échoueront sur une base non
migrée.

TLS : comme pour l'API, TLS est activé si `NODE_ENV=production` ou
`MYSQL_SSL=true`, avec vérification du certificat serveur. Un certificat
d'autorité privée (ou MySQL managé avec CA dédiée) se fournit via
`MYSQL_SSL_CA=/chemin/vers/ca.pem`.

## Contenu du schéma (14 tables)

**Référentiel**
- `statut` — statuts génériques partagés (1 = Actif, 2 = Inactif).
- `type_utilisateur` — 3 = Gestionnaire de pharmacie (id codé en dur dans
  `models/pharmacie.js` ; libellé envoyé par la PWA à l'inscription).
- `villes` (principales villes ivoiriennes, ex. Abidjan, Yamoussoukro, Bouaké, San-Pédro), `assurances` (compagnies et mutuelles ivoiriennes, ex. NSIA, AXA, SUNU, SAHAM, Allianz, OLEA, plus « Aucune assurance »).

**Utilisateurs**
- `utilisateurs` (`code_utilisateur` clé primaire, `numeros_utilisateur` unique,
  `password_hash` bcrypt, colonne `fcm_tokens` pour les tokens FCM des
  notifications push mobiles).
- `adresse_utilisateur`, `utilisateur_assurance`.

**Pharmacies**
- `pharmacie` (`code_pharmacie` clé primaire, ex. `PHARM-20260408-AB12C`),
  `horaires_ouverture`, `adresse_pharmacie`, `pharmacie_assurance`,
  `utilisateur_gerant` (liaison gérant ↔ pharmacie).
- `newsletter` (`id_newsletter` clé primaire, `code_utilisateur`,
  `code_pharmacie`, `date_abonnement`, `id_statut`) : abonnement d'un
  utilisateur mobile à une pharmacie pour recevoir les notifications push.
  La pharmacie ne gère pas ces abonnés ; seules les routes utilisateur
  permettent de s'abonner, lister ses abonnements ou se désabonner.

**Sessions**
- `jetons_revoques` (`empreinte` SHA-256 hexadécimale du refresh token clé
  primaire, `jti`, `expiration` en timestamp Unix, `date_revocation`) :
  refresh tokens révoqués à la déconnexion, persistés en base pour survivre
  aux redémarrages de l'API. Les jetons expirés sont purgés.

### Tables retirées

Les tables suivantes ont été supprimées avec les fonctionnalités correspondantes :

- Monétisation : `forfaits`, `fonctionnalites`, `forfait_fonctionnalites`,
  `utilisation_fonctionnalites`, `abonnements`, `paiements`.
- Notifications d'annonces : `notifications`.
- Annonces et statistiques : `annonce`, `historique_vue`, `vues_pharmacie`,
  `type_annonce`.

## Cartographie API ↔ base ↔ PWA

| Fonctionnalité | Tables | Routes API conservées | PWA |
|---|---|---|---|
| Profil pharmacie / horaires | `pharmacie`, `horaires_ouverture`, `adresse_pharmacie`, `pharmacie_assurance` | `/api/pharmacie/profilpharmacie`, `/api/pharmacie/modifierpharmacie`, `/api/pharmacie/ajouterPharmacie`, `/api/pharmacie/rechercher`, `/api/pharmacie/modifierstatutgarde` | `dashboard.php` (onglet Profil), `assets/js/dashboard.js` |
| Compte utilisateur | `utilisateurs`, `type_utilisateur`, `utilisateur_assurance` | `/api/utilisateur/inscription`, `/api/utilisateur/connexion`, `/api/utilisateur/profilutilisateur`, `/api/utilisateur/rafraichir` | `connexion.php`, `inscription.php` |
| Abonnement mobile utilisateur → pharmacie | `newsletter`, `utilisateurs`, `pharmacie`, `adresse_pharmacie`, `statut` | `POST /api/newsLetters/abonnement`, `POST /api/newsLetters/sabonner`, `DELETE /api/newsLetters/supprimerabonnement` | Aucune gestion côté pharmacie (mobile uniquement) |
| Notifications push FCM | `utilisateurs.fcm_tokens`, `newsletter` | `PUT /api/utilisateur/envoyerFCMT` ; envoi automatique via `PUT /api/pharmacie/modifierstatutgarde` | Aucune (application mobile) |

## Données de référence et hypothèses

1. **IDs codés en dur dans le code** : `statut` 1/2, `type_utilisateur` 3.
   Ils sont respectés dans `seed.sql`.
2. **Libellés des types d'utilisateurs** (`Assuré`, `Pharmacien`,
   `Gestionnaire de pharmacie`, `Admin`) : le code cherche le libellé envoyé
   par l'application. Si le client envoie d'autres chaînes, ajustez la table
   `type_utilisateur`.
3. Les colonnes `utilisateurs.id_adresse` et `pharmacie.id_adresse` sont des
   références logiques (pas de FK) car le code insère l'entité puis crée
   l'adresse et fait un `UPDATE` dans la même transaction.

## Abonnement mobile et notifications push (restaurés)

- **Routes restaurées** :
  - `PUT /api/utilisateur/envoyerFCMT` : enregistre le token FCM d'un utilisateur mobile.
  - `POST /api/newsLetters/abonnement` : liste les abonnements de l'utilisateur.
  - `POST /api/newsLetters/sabonner` : abonne l'utilisateur à une pharmacie.
  - `DELETE /api/newsLetters/supprimerabonnement` : désabonne l'utilisateur d'une pharmacie.
- **Comportement rétabli** : `PUT /api/pharmacie/modifierstatutgarde` envoie une notification push FCM aux utilisateurs abonnés (`newsletter.id_statut = 1`) disposant d'un `fcm_tokens`. Un échec Firebase n'annule pas la mise à jour du statut.
- **Aucune gestion des abonnés côté pharmacie** : il n'existe pas de route permettant à la pharmacie de lister, ajouter ou supprimer ses abonnés ; elle met simplement à jour ses informations et son statut de garde.
- **Configuration Firebase** : `FIREBASE_SERVICE_ACCOUNT` (JSON) ou `serviceAccountKey.json` local ; initialisation paresseuse pour que l'API démarre sans Firebase. Dépendance `firebase-admin`.
- **Fichiers ajoutés/restaurés** : `config/firebase.config.js`, `services/NotificationService.js`, `models/newsLetters.js`, `controllers/controller.newsLetters.js`, `routes/routes.newsLetters.js`, route `envoyerFCMT` dans `routes/routes.utilisateur.js`, méthode `envoyerFCMToken` dans `models/utilisateur.js` et `controllers/controller.utilisateurs.js`, appel push dans `models/pharmacie.js`, montage dans `routes/api.js`.
- **Schéma** : ajout de la table `newsletter`, de la colonne `utilisateurs.fcm_tokens` et de la table `jetons_revoques` (14 tables).
- **Non restaurés** : `/api/abonnements/*` (forfaits/paiements), `/api/notifications/*` (notifications d'annonces), `/api/newsLetters` côté pharmacie, annonces et statistiques.

## Changements cassants (retrait Abonnement / notifications / newsletters)

### Routes supprimées

| Méthode et chemin | Fonctionnalité retirée |
|---|---|
| `GET /api/abonnements/forfaits` | Forfaits (route publique) |
| `GET /api/abonnements/actif` | Abonnement actif de la pharmacie |
| `POST /api/abonnements/verifier-acces` | Contrôle d'accès par forfait |
| `POST /api/abonnements/souscrire` | Souscription / paiement |
| `GET /api/abonnements/historique/:code_pharmacie` | Historique des abonnements |
| `GET /api/notifications` | Liste des notifications d'annonces |
| `PUT /api/notifications/lireNotifications` | Marquer une notification d'annonce lue |
| `DELETE /api/notifications/supprimerNotification` | Supprimer une notification d'annonce |
| `GET /api/pharmacie/statistiques/avancees/:code_pharmacie` | Statistiques avancées (Premium) |

> Les routes `/api/newsLetters/*` et `PUT /api/utilisateur/envoyerFCMT` avaient
> aussi été supprimées puis ont été **restaurées** pour l'abonnement mobile et
> les notifications push (voir section précédente).

### Réponses et comportements modifiés

- `POST /api/annonces/envoyer` (route supprimée) n'envoie plus de push.
- `GET /api/utilisateur/profilutilisateur` et la connexion ne renvoient pas le
  champ `fcm_tokens` (comportement inchangé).
- `PUT /api/pharmacie/modifierstatutgarde` : la notification push aux abonnés
  est rétablie (voir section précédente).
- Middleware `verifierAcces` et contrôle d'accès par forfait supprimés.

### Fichiers API supprimés

`routes/routes.abonnements.js`, `routes/routes.notifications.js`,
`controllers/controller.abonnements.js`, `controllers/controller.notifications.js`,
`models/abonnements.js`, `models/notifications.js`,
`middleware/verifierAcces.js`, `services/paiementWave.js`,
`Jobs/expirationAbonnemnet.js`, `tests/notifications.routes.test.js`.

### Fichiers API restaurés

`routes/routes.newsLetters.js`, `controllers/controller.newsLetters.js`,
`models/newsLetters.js`, `services/NotificationService.js`,
`config/firebase.config.js` (et route `envoyerFCMT`).

Dépendance `firebase-admin` retirée puis réintroduite pour les notifications push.

### Fichiers PWA modifiés

- `dashboard.php` : suppression des vues et entrées de menu Newsletter,
  Abonnement, des modules verrouillés par forfait et des cartes associées.
- `assets/js/dashboard.js` : suppression des appels
  `verifierAcces`, `abonnementActif`, `forfaits`, `abonnesNewsletter`,
  de l'état newsletter/abonnement et des statistiques d'abonnés.
- `assets/js/api.js` : suppression des endpoints abonnements/newsletter/accès.
- `assets/js/config.js` : suppression de `FONCTIONNALITES` et
  `MODE_PAIEMENT_DEFAUT`.
- `index.php` : suppression des sections Forfaits et Newsletter / Abonnements.
- `connexion.php` : textes sans mention d'abonnement.
- `sw.js` : incrément de `CACHE_NAME`.

## Changements cassants (retrait Annonces / Statistiques)

### Routes supprimées

| Méthode et chemin | Fonctionnalité retirée |
|---|---|
| `POST /api/annonces/envoyer` | Publication d'une annonce |
| `GET /api/annonces/pharmacie` | Liste des annonces d'une pharmacie |
| `GET /api/annonces/toutes` | Fil d'actualité public (route publique) |
| `DELETE /api/annonces/:id_annonce` | Suppression d'une annonce |
| `GET /api/pharmacie/statistiques` | Statistiques de la pharmacie (vues, annonces actives, assurances) |

Les requêtes vers ces chemins répondent désormais `404` (ou `401` sans jeton
sur les routes qui n'étaient pas publiques).

### Tables supprimées

`annonce`, `historique_vue`, `vues_pharmacie`, `type_annonce`.

### Fichiers API supprimés

`routes/routes.annonces.js`, `controllers/controller.annonces.js`,
`models/annonces.js`.

### Fichiers API modifiés

- `routes/api.js` : démontage du routeur `/annonces`.
- `index.js` : retrait de `^/api/annonces/toutes$` de `ROUTES_PUBLIQUES`.
- `routes/routes.pharmacie.js` : retrait de `GET /statistiques`.
- `controllers/controller.pharmacie.js` : retrait de `recupererStatistiques`.
- `models/pharmacie.js` : retrait de `recupererStatistiques`.
- `database/schema.sql` : retrait des 4 tables `annonce`, `historique_vue`, `vues_pharmacie`, `type_annonce`.
- `database/seed.sql` : retrait du seed `type_annonce`.

### Fichiers PWA modifiés

- `dashboard.php` : retrait des entrées de menu, cartes d'accueil et vues
  Annonces et Statistiques.
- `assets/js/dashboard.js` : retrait de l'état, des chargements, des rendus,
  de la publication/suppression d'annonces et des statistiques.
- `assets/js/api.js` : retrait des endpoints `annonces`, `envoyerAnnonce`,
  `supprimerAnnonce`.
- `assets/js/charts.js` : supprimé (graphiques réservés aux statistiques).
- `assets/js/ui.js` : retrait des icônes devenues inutiles (`megaphone`,
  `chart`, `eye`, `trash`, `calendar`).
- `index.php`, `connexion.php` : textes et sections sans mention d'annonces ou
  de statistiques.
- `sw.js` : retrait de `charts.js` du cache et incrément de `CACHE_NAME`.
- `README.md`, scripts et tests adaptés aux routes supprimées.

## Anomalies repérées dans le code (non corrigées ici)

Ces points empêcheront certaines routes de fonctionner même avec une base
correcte :

- `models/utilisateur.js` — `ajouterAssurance()` : requête sur la table
  `assurance` (singulier) au lieu de `assurances`, et `requete2.insertId` au
  lieu de `requete2[0].insertId`.
- Double `release()` de connexion signalée dans certains blocs `finally`
  (`connexion` notamment).
- `models/utilisateur.js` — `envoyerLocalisation()` : la faute `UPADTE` est
  corrigée en `UPDATE`, avec transaction fiabilisée (`await commit()`,
  rollback si l'utilisateur est absent).

## Non vérifié

- Aucune connexion réelle à MySQL, Firebase ou Cloudinary n'a été faite :
  `schema.sql`, `seed.sql` et `reconstruire.js` n'ont pas été exécutés contre
  une base réelle. Les tests Jest mockent la base et Firebase.
- Vérifications effectuées : `npm.cmd test -- --runInBand` (9 suites, 74 tests
  OK) et `node --check` sur les fichiers JS ajoutés/modifiés.
