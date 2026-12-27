# Reconstruction et migration de la base de données AssurAppCI

Ce dossier contient le schéma MySQL reconstitué **à partir du code de l'API**.
Toutes les tables et colonnes proviennent des requêtes SQL présentes dans
`models/`, `controllers/`, `middleware/` et `tests/`.

Périmètre actuel : `Abonnement` (forfaits), `notifications` d'annonces,
`Annonces`, `Statistiques`, les **newsletters / abonnements mobiles** et les
**notifications push FCM** sont retirés.

## Fichiers

| Fichier | Rôle |
|---|---|
| `schema.sql` | Création des 13 tables, clés primaires, index et clés étrangères (DROP + CREATE). |
| `seed.sql` | Données de référence minimales (statuts, types d'utilisateurs). Idempotent. |
| `reconstruire.js` | Script Node qui crée la base si besoin puis applique `schema.sql` et `seed.sql`. |
| `migrer.js` | Migration idempotente d'une base existante (sans DROP) : crée uniquement `jetons_revoques` s'il manque. |

## Utilisation

### Option A — script Node (recommandé, utilise les variables de `config/db_config.js`)

Ajoutez les variables MySQL dans `.env` à la racine :

```dotenv
MYSQLHOST=localhost
MYSQLPORT=3306
MYSQLUSER=apiassureappci_app
MYSQL_PASSWORD=change-me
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

- création de la table `jetons_revoques` si absente (persistance des refresh
  tokens révoqués après redémarrage).

Il peut être relancé sans risque : les éléments déjà présents sont ignorés.
Exécutez-le **avant** de déployer l'API qui utilisera `jetons_revoques`, sinon
la déconnexion et le renouvellement de session échoueront sur une base non
migrée.

### Tables et colonnes historiques conservées sans DROP automatique

La migration ne supprime pas les objets historiques suivants, inutilisés depuis
le retrait des newsletters/FCM :

- table `newsletter` ;
- colonne `utilisateurs.fcm_tokens`.

Ils peuvent subsister en production sans gêner l'API. Leur suppression
éventuelle est une décision manuelle, à effectuer **après sauvegarde** et
vérification qu'aucun ancien déploiement n'en dépend encore.

TLS : comme pour l'API, TLS est activé si `NODE_ENV=production` ou
`MYSQL_SSL=true`, avec vérification du certificat serveur. Un certificat
d'autorité privée (ou MySQL managé avec CA dédiée) se fournit via
`MYSQL_SSL_CA=/chemin/vers/ca.pem`.

## Contenu du schéma (13 tables)

**Référentiel**
- `statut` — statuts génériques partagés (1 = Actif, 2 = Inactif).
- `type_utilisateur` — 3 = Gestionnaire de pharmacie (id codé en dur dans
  `models/pharmacie.js` ; libellé envoyé par la PWA à l'inscription).
- `villes` (principales villes ivoiriennes, ex. Abidjan, Yamoussoukro, Bouaké, San-Pédro), `assurances` (compagnies et mutuelles ivoiriennes, ex. NSIA, AXA, SUNU, SAHAM, Allianz, OLEA, plus « Aucune assurance »).

**Utilisateurs**
- `utilisateurs` (`code_utilisateur` clé primaire, `numeros_utilisateur` unique,
  `password_hash` bcrypt).
- `adresse_utilisateur`, `utilisateur_assurance`.

**Pharmacies**
- `pharmacie` (`code_pharmacie` clé primaire, ex. `PHARM-20260408-AB12C`),
  `horaires_ouverture`, `adresse_pharmacie`, `pharmacie_assurance`,
  `utilisateur_gerant` (liaison gérant ↔ pharmacie).

**Sessions**
- `jetons_revoques` (`empreinte` SHA-256 hexadécimale du refresh token clé
  primaire, `jti`, `expiration` en timestamp Unix, `date_revocation`) :
  refresh tokens révoqués à la déconnexion, persistés en base pour survivre
  aux redémarrages de l'API. Les jetons expirés sont purgés.

### Tables retirées

- Monétisation : `forfaits`, `fonctionnalites`, `forfait_fonctionnalites`,
  `utilisation_fonctionnalites`, `abonnements`, `paiements`.
- Notifications d'annonces : `notifications`.
- Annonces et statistiques : `annonce`, `historique_vue`, `vues_pharmacie`,
  `type_annonce`.
- Abonnements mobiles et push : `newsletter` (retirée du schéma de
  reconstruction ; peut subsister en production jusqu'à nettoyage manuel).

## Cartographie API ↔ base ↔ PWA

| Fonctionnalité | Tables | Routes API conservées | PWA |
|---|---|---|---|
| Profil pharmacie / horaires | `pharmacie`, `horaires_ouverture`, `adresse_pharmacie`, `pharmacie_assurance` | `/api/pharmacie/profilpharmacie`, `/api/pharmacie/modifierpharmacie`, `/api/pharmacie/ajouterPharmacie`, `/api/pharmacie/rechercher`, `/api/pharmacie/modifierstatutgarde` | `dashboard.php` (onglet Profil), `assets/js/dashboard.js` |
| Compte utilisateur | `utilisateurs`, `type_utilisateur`, `utilisateur_assurance` | `/api/utilisateur/inscription`, `/api/utilisateur/connexion`, `/api/utilisateur/profilutilisateur`, `/api/utilisateur/refresh`, `/api/utilisateur/deconnexion` | `connexion.php`, `inscription.php` |

## Changements cassants — retrait des newsletters/FCM

Les routes suivantes ne sont plus montées et répondent `404` :

| Méthode et chemin | Fonctionnalité retirée |
|---|---|
| `POST /api/newsLetters/abonnement` | Liste des abonnements mobiles |
| `POST /api/newsLetters/sabonner` | Abonnement mobile à une pharmacie |
| `DELETE /api/newsLetters/supprimerabonnement` | Désabonnement mobile |
| `PUT /api/utilisateur/envoyerFCMT` | Enregistrement du token FCM |

`POST /api/utilisateur/refresh` et `POST /api/utilisateur/deconnexion` restent
disponibles. `PUT /api/pharmacie/modifierstatutgarde` ne fait plus qu'un
`UPDATE` du statut de garde (plus aucune requête `newsletter`/`fcm_tokens`).

Fichiers API supprimés : `routes/routes.newsLetters.js`,
`controllers/controller.newsLetters.js`, `models/newsLetters.js`, ainsi que les
tests associés. `config/firebase.config.js` et `services/NotificationService.js`
sont conservés mais **optionnels** : sans configuration Firebase, l'API démarre
et les notifications push sont désactivées ; la dépendance `firebase-admin`
n'est chargée que si Firebase est configuré (absente de `package.json` et
`npm-shrinkwrap.json` par défaut).

Autres routes déjà retirées : `/api/abonnements/*`, `/api/notifications/*`,
`/api/annonces/*`, `/api/pharmacie/statistiques*`.

## Anomalies SQL corrigées dans le code

- `models/utilisateur.js` — `ajouterAssurance()` interroge désormais la table
  `assurances` (pluriel), utilise `requete2[0].insertId` et attend le `commit()`.
- `models/utilisateur.js` — doubles `release()` supprimés (connexion, profil).
- `models/assurances.js` — doubles `release()` supprimés dans les `catch`.
- `models/pharmacie.js` — `commit()` attendu dans `ajouterAssurance()`, doubles
  `release()` supprimés, bloc de notification push retiré de
  `mettreAJourStatutGarde()`.
- `models/utilisateur.js` — `envoyerLocalisation()` utilise `UPDATE` (faute
  `UPADTE` corrigée) avec transaction fiabilisée.

## Non vérifié

- Aucune connexion réelle à MySQL ou Cloudinary n'a été faite : `schema.sql`,
  `seed.sql` et `reconstruire.js` n'ont pas été exécutés contre une base réelle.
  Les tests Jest mockent la base et les services externes.
- Vérifications effectuées : `npm.cmd test -- --runInBand` (17 suites,
  164 tests OK) et `node --check` sur les fichiers JS modifiés.
- Démarrage en production sans Firebase vérifié : `GET /health` répond `200`,
  les notifications push sont désactivées sans bloquer l'API.
