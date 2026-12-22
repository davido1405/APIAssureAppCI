# Reconstruction de la base de données AssurAppCI

Ce dossier contient le schéma MySQL reconstitué **à partir du code de l'API**
(il n'existait aucun fichier `.sql` dans l'historique Git). Toutes les tables et
colonnes proviennent des requêtes SQL présentes dans `models/`, `controllers/`,
`middleware/`, `services/` et `tests/`.

Le périmètre correspond à l'état de l'API **après retrait** des fonctionnalités
`Abonnement`, `notifications` (push/FCM) et `news_letters`.

## Fichiers

| Fichier | Rôle |
|---|---|
| `schema.sql` | Création des 16 tables, clés primaires, index et clés étrangères (DROP + CREATE). |
| `seed.sql` | Données de référence minimales (statuts, types d'utilisateurs, types d'annonces). Idempotent. |
| `reconstruire.js` | Script Node qui crée la base si besoin puis applique `schema.sql` et `seed.sql`. |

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

## Contenu du schéma (16 tables)

**Référentiel**
- `statut` — statuts génériques partagés (1 = Actif, 2 = Inactif).
- `type_utilisateur` — 3 = Gestionnaire de pharmacie (id codé en dur dans
  `models/pharmacie.js` ; libellé envoyé par la PWA à l'inscription).
- `type_annonce` — `Information`, `Promotion`, `Urgence`.
- `villes`, `assurances`.

**Utilisateurs**
- `utilisateurs` (`code_utilisateur` clé primaire, `numeros_utilisateur` unique,
  `password_hash` bcrypt).
- `adresse_utilisateur`, `utilisateur_assurance`.

**Pharmacies**
- `pharmacie` (`code_pharmacie` clé primaire, ex. `PHARM-20260408-AB12C`),
  `horaires_ouverture`, `adresse_pharmacie`, `pharmacie_assurance`,
  `utilisateur_gerant` (liaison gérant ↔ pharmacie).

**Annonces et statistiques**
- `annonce`, `historique_vue` (déduplication des vues par utilisateur),
  `vues_pharmacie` (vues agrégées de la fiche pharmacie).

### Tables retirées

Les tables suivantes existaient dans la première version reconstituée (24
tables) et ont été supprimées avec les fonctionnalités correspondantes :

- Monétisation : `forfaits`, `fonctionnalites`, `forfait_fonctionnalites`,
  `utilisation_fonctionnalites`, `abonnements`, `paiements`.
- Push / notifications : `notifications`.
- Newsletter : `newsletter`.
- Colonne `utilisateurs.fcm_tokens`.

## Cartographie API ↔ base ↔ PWA

| Fonctionnalité | Tables | Routes API conservées | PWA |
|---|---|---|---|
| Profil pharmacie / horaires | `pharmacie`, `horaires_ouverture`, `adresse_pharmacie`, `pharmacie_assurance` | `/api/pharmacie/profilpharmacie`, `/api/pharmacie/modifierpharmacie`, `/api/pharmacie/ajouterPharmacie`, `/api/pharmacie/rechercher`, `/api/pharmacie/modifierstatutgarde` | `dashboard.php` (onglet Profil), `assets/js/dashboard.js` |
| Annonces | `annonce`, `type_annonce`, `historique_vue` | `/api/annonces/envoyer`, `/api/annonces/pharmacie`, `/api/annonces/toutes`, `/api/annonces/:id` | `dashboard.php` (onglet Annonces) |
| Statistiques | `annonce`, `historique_vue`, `vues_pharmacie` | `/api/pharmacie/statistiques` | `dashboard.php` (onglet Statistiques) |
| Compte utilisateur | `utilisateurs`, `type_utilisateur`, `utilisateur_assurance` | `/api/utilisateur/inscription`, `/api/utilisateur/connexion`, `/api/utilisateur/profilutilisateur`, `/api/utilisateur/rafraichir` | `connexion.php`, `inscription.php` |

## Données de référence et hypothèses

1. **IDs codés en dur dans le code** : `statut` 1/2, `type_utilisateur` 3.
   Ils sont respectés dans `seed.sql`.
2. **Libellés des types d'utilisateurs** (`Assuré`, `Pharmacien`,
   `Gestionnaire de pharmacie`, `Admin`) : le code cherche le libellé envoyé
   par l'application. Si le client envoie d'autres chaînes, ajustez la table
   `type_utilisateur`.
3. **Types d'annonces** : `Information`, `Promotion`, `Urgence` sont ceux
   documentés par Swagger et utilisés par la PWA. Le filtre sur l'ancien type
   `Annonces` (id 7) a été retiré de `models/annonces.js`.
4. **`vues_pharmacie`** est lue par `recupererStatistiques` mais aucune route
   actuelle n'y insère de ligne : le comptage des vues de fiche pharmacie reste
   à implémenter côté API.
5. Les colonnes `utilisateurs.id_adresse` et `pharmacie.id_adresse` sont des
   références logiques (pas de FK) car le code insère l'entité puis crée
   l'adresse et fait un `UPDATE` dans la même transaction.

## Changements cassants (retrait Abonnement / notifications / newsletters)

### Routes supprimées

| Méthode et chemin | Fonctionnalité retirée |
|---|---|
| `GET /api/abonnements/forfaits` | Forfaits (route publique) |
| `GET /api/abonnements/actif` | Abonnement actif de la pharmacie |
| `POST /api/abonnements/verifier-acces` | Contrôle d'accès par forfait |
| `POST /api/abonnements/souscrire` | Souscription / paiement |
| `GET /api/abonnements/historique/:code_pharmacie` | Historique des abonnements |
| `GET /api/notifications` | Liste des notifications utilisateur |
| `PUT /api/notifications/lireNotifications` | Marquer une notification lue |
| `DELETE /api/notifications/supprimerNotification` | Supprimer une notification |
| `POST /api/newsLetters/abonnement` | Liste des abonnements newsletter |
| `POST /api/newsLetters/sabonner` | S'abonner à une newsletter |
| `DELETE /api/newsLetters/supprimerabonnement` | Se désabonner d'une newsletter |
| `PUT /api/utilisateur/envoyerFCMT` | Enregistrement du token FCM |
| `GET /api/pharmacie/statistiques/avancees/:code_pharmacie` | Statistiques avancées (Premium) |

### Réponses et comportements modifiés

- `POST /api/annonces/envoyer` : n'envoie plus de notification push et n'insère
  plus dans `notifications` ; la réponse contient toujours `success`, `message`
  et `id_annonce` (plus de champ lié aux notifications).
- `GET /api/annonces/pharmacie` : ne filtre plus sur le type d'annonce id 7 ;
  renvoie toutes les annonces de la pharmacie.
- `GET /api/pharmacie/statistiques` : ne lit plus la table `newsletter` ; la
  réponse contient `stats_base` (`total_vues`, `annonces_actives`),
  `vues_par_jour` et `assurances`.
- `PUT /api/pharmacie/modifierstatutgarde` : ne notifie plus les abonnés à la
  newsletter.
- `GET /api/utilisateur/profilutilisateur` et la connexion : ne renvoient plus
  le champ `fcm_tokens` de `utilisateurs`.
- Middleware `verifierAcces` et contrôle d'accès par forfait supprimés.

### Fichiers API supprimés

`routes/routes.abonnements.js`, `routes/routes.notifications.js`,
`routes/routes.newsLetters.js`, `controllers/controller.abonnements.js`,
`controllers/controller.notifications.js`, `controllers/controller.newsLetters.js`,
`models/abonnements.js`, `models/notifications.js`, `models/newsLetters.js`,
`middleware/verifierAcces.js`, `services/NotificationService.js`,
`services/paiementWave.js`, `Jobs/expirationAbonnemnet.js`,
`config/firebase.config.js`, `tests/notifications.routes.test.js`.

Dépendance `firebase-admin` retirée de `package.json` et `npm-shrinkwrap.json`.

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

## Anomalies repérées dans le code (non corrigées ici)

Ces points empêcheront certaines routes de fonctionner même avec une base
correcte :

- `models/utilisateur.js` — `ajouterAssurance()` : requête sur la table
  `assurance` (singulier) au lieu de `assurances`, et `requete2.insertId` au
  lieu de `requete2[0].insertId`.
- `models/utilisateur.js` — `envoyerLocalisation()` : faute de frappe `UPADTE`
  au lieu de `UPDATE` ; la méthode échoue donc systématiquement.
- `models/pharmacie.js` — `recupererStatistiques()` : référence à la variable
  `topAnnonces` non définie, ce qui provoque une erreur après les requêtes ; de
  plus `req1[0][0].code_pharmacie` plante si la pharmacie n'existe pas.
- `models/annonces.js` — colonne `code_pharmacie` lue/écrite selon les requêtes
  existantes ; vérifier la cohérence des alias avant toute évolution.
- Double `release()` de connexion signalée dans certains blocs `finally`.

## Non vérifié

- Aucun serveur MySQL local ni fichier `.env` n'étaient disponibles pendant le
  travail : `schema.sql`, `seed.sql` et `reconstruire.js` n'ont pas été exécutés
  contre une base réelle. Les scripts ont seulement été relus et vérifiés
  statiquement (syntaxe JS avec `node --check`).
- Les tests Jest n'ont pas pu être relancés (`jest` absent de
  `node_modules`).
