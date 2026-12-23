-- ============================================================================
-- AssurAppCI — Schéma MySQL reconstitué à partir du code de l'API
-- ----------------------------------------------------------------------------
-- Toutes les tables et colonnes ci-dessous ont été déduites des requêtes SQL
-- présentes dans models/*.js, controllers/*.js, middleware/*.js, services/*.js
-- et tests/*.js.
--
-- Encodage : utf8mb4 / InnoDB.
-- Les deux colonnes « id_adresse » de `utilisateurs` et `pharmacie` sont des
-- références logiques (pas de contrainte FK) car l'insertion se fait dans une
-- transaction en deux temps (adresse créée après l'entité, puis UPDATE).
-- ============================================================================

SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS = 0;

DROP TABLE IF EXISTS utilisateur_gerant;
DROP TABLE IF EXISTS newsletter;
DROP TABLE IF EXISTS jetons_revoques;
DROP TABLE IF EXISTS pharmacie_assurance;
DROP TABLE IF EXISTS adresse_pharmacie;
DROP TABLE IF EXISTS horaires_ouverture;
DROP TABLE IF EXISTS pharmacie;
DROP TABLE IF EXISTS utilisateur_assurance;
DROP TABLE IF EXISTS adresse_utilisateur;
DROP TABLE IF EXISTS utilisateurs;
DROP TABLE IF EXISTS assurances;
DROP TABLE IF EXISTS villes;
DROP TABLE IF EXISTS type_utilisateur;
DROP TABLE IF EXISTS statut;

SET FOREIGN_KEY_CHECKS = 1;

-- ----------------------------------------------------------------------------
-- Tables de référence
-- ----------------------------------------------------------------------------

-- Statuts génériques partagés par plusieurs entités.
-- IDs utilisés en dur dans le code :
--   1 = actif (pharmacie, assurance, utilisateur_gerant…)
--   2 = inactif (désactivation, désabonnement…)
CREATE TABLE statut (
  id_statut      INT NOT NULL,
  libelle_statut VARCHAR(50) NOT NULL,
  PRIMARY KEY (id_statut),
  UNIQUE KEY uq_statut_libelle (libelle_statut)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE type_utilisateur (
  id_type_utilisateur     INT AUTO_INCREMENT NOT NULL,
  libelle_type_utilisateur VARCHAR(50) NOT NULL,
  PRIMARY KEY (id_type_utilisateur),
  UNIQUE KEY uq_type_utilisateur_libelle (libelle_type_utilisateur)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE villes (
  id_ville  INT AUTO_INCREMENT NOT NULL,
  nom_ville VARCHAR(100) NOT NULL,
  PRIMARY KEY (id_ville),
  UNIQUE KEY uq_villes_nom (nom_ville)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE assurances (
  id_assurance  INT AUTO_INCREMENT NOT NULL,
  nom_assurance VARCHAR(150) NOT NULL,
  id_statut     INT NOT NULL DEFAULT 1,
  PRIMARY KEY (id_assurance),
  UNIQUE KEY uq_assurances_nom (nom_assurance),
  KEY idx_assurances_statut (id_statut),
  CONSTRAINT fk_assurances_statut FOREIGN KEY (id_statut) REFERENCES statut (id_statut)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- Utilisateurs et adresses
-- ----------------------------------------------------------------------------

CREATE TABLE utilisateurs (
  code_utilisateur     VARCHAR(50) NOT NULL,
  nom_utilisateur      VARCHAR(100) NOT NULL,
  prenom_utilisateur   VARCHAR(100) NOT NULL,
  numeros_utilisateur  VARCHAR(30) NOT NULL,
  password_hash        VARCHAR(255) NOT NULL, -- hash bcrypt (ou PIN en clair pour anciens comptes)
  id_type_utilisateur  INT NOT NULL,
  id_assurance         INT NULL,
  id_adresse           INT NULL,              -- référence logique vers adresse_utilisateur.id_adresse
  fcm_tokens           TEXT NULL,             -- token(s) FCM pour les notifications push (séparés par des virgules)
  date_inscription     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (code_utilisateur),
  UNIQUE KEY uq_utilisateurs_numero (numeros_utilisateur),
  KEY idx_utilisateurs_type (id_type_utilisateur),
  KEY idx_utilisateurs_assurance (id_assurance),
  KEY idx_utilisateurs_adresse (id_adresse),
  CONSTRAINT fk_utilisateurs_type FOREIGN KEY (id_type_utilisateur) REFERENCES type_utilisateur (id_type_utilisateur),
  CONSTRAINT fk_utilisateurs_assurance FOREIGN KEY (id_assurance) REFERENCES assurances (id_assurance) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE adresse_utilisateur (
  id_adresse      INT AUTO_INCREMENT NOT NULL,
  code_utilisateur VARCHAR(50) NOT NULL,
  adresse_fournit VARCHAR(255) NULL,
  id_ville        INT NULL,
  latitude        DECIMAL(10,8) NULL,
  longitude       DECIMAL(11,8) NULL,
  PRIMARY KEY (id_adresse),
  KEY idx_adresse_utilisateur_code (code_utilisateur),
  KEY idx_adresse_utilisateur_ville (id_ville),
  CONSTRAINT fk_adresse_utilisateur_user FOREIGN KEY (code_utilisateur) REFERENCES utilisateurs (code_utilisateur) ON DELETE CASCADE,
  CONSTRAINT fk_adresse_utilisateur_ville FOREIGN KEY (id_ville) REFERENCES villes (id_ville) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE utilisateur_assurance (
  id_utilisateur_assurance INT AUTO_INCREMENT NOT NULL,
  code_utilisateur         VARCHAR(50) NOT NULL,
  id_assurance             INT NOT NULL,
  PRIMARY KEY (id_utilisateur_assurance),
  UNIQUE KEY uq_utilisateur_assurance (code_utilisateur, id_assurance),
  KEY idx_utilisateur_assurance_assurance (id_assurance),
  CONSTRAINT fk_utilisateur_assurance_user FOREIGN KEY (code_utilisateur) REFERENCES utilisateurs (code_utilisateur) ON DELETE CASCADE,
  CONSTRAINT fk_utilisateur_assurance_assurance FOREIGN KEY (id_assurance) REFERENCES assurances (id_assurance) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- Pharmacies
-- ----------------------------------------------------------------------------

CREATE TABLE pharmacie (
  code_pharmacie      VARCHAR(50) NOT NULL, -- ex. PHARM-20260408-AB12C
  nom_pharmacie       VARCHAR(150) NOT NULL,
  photo_pharmacie     VARCHAR(500) NULL,
  numeros_pharmacie   VARCHAR(30) NOT NULL,
  email_pharmacie     VARCHAR(150) NULL,
  id_statut           INT NOT NULL DEFAULT 1,
  id_adresse          INT NULL,             -- référence logique vers adresse_pharmacie.id_adresse
  est_de_garde        TINYINT(1) NOT NULL DEFAULT 0,
  derniere_maj_garde  DATETIME NULL,
  date_creation       DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (code_pharmacie),
  KEY idx_pharmacie_nom (nom_pharmacie),
  KEY idx_pharmacie_statut (id_statut),
  KEY idx_pharmacie_adresse (id_adresse),
  CONSTRAINT fk_pharmacie_statut FOREIGN KEY (id_statut) REFERENCES statut (id_statut)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE horaires_ouverture (
  id_horaire     INT AUTO_INCREMENT NOT NULL,
  code_pharmacie VARCHAR(50) NOT NULL,
  en_semaine     VARCHAR(50) NOT NULL DEFAULT 'Fermé',
  samedi         VARCHAR(50) NOT NULL DEFAULT 'Fermé',
  dimanche       VARCHAR(50) NOT NULL DEFAULT 'Fermé',
  PRIMARY KEY (id_horaire),
  KEY idx_horaires_pharmacie (code_pharmacie),
  CONSTRAINT fk_horaires_pharmacie FOREIGN KEY (code_pharmacie) REFERENCES pharmacie (code_pharmacie) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE adresse_pharmacie (
  id_adresse      INT AUTO_INCREMENT NOT NULL,
  code_pharmacie  VARCHAR(50) NOT NULL,
  latitude        DECIMAL(10,8) NOT NULL DEFAULT 0,
  longitude       DECIMAL(11,8) NOT NULL DEFAULT 0,
  adresse_fournit VARCHAR(255) NOT NULL,
  id_ville        INT NULL,
  PRIMARY KEY (id_adresse),
  KEY idx_adresse_pharmacie_code (code_pharmacie),
  KEY idx_adresse_pharmacie_ville (id_ville),
  CONSTRAINT fk_adresse_pharmacie_pharmacie FOREIGN KEY (code_pharmacie) REFERENCES pharmacie (code_pharmacie) ON DELETE CASCADE,
  CONSTRAINT fk_adresse_pharmacie_ville FOREIGN KEY (id_ville) REFERENCES villes (id_ville) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE pharmacie_assurance (
  id_pharmacie_assurance INT AUTO_INCREMENT NOT NULL,
  code_pharmacie         VARCHAR(50) NOT NULL,
  id_assurance           INT NOT NULL,
  PRIMARY KEY (id_pharmacie_assurance),
  UNIQUE KEY uq_pharmacie_assurance (code_pharmacie, id_assurance),
  KEY idx_pharmacie_assurance_assurance (id_assurance),
  CONSTRAINT fk_pharmacie_assurance_pharmacie FOREIGN KEY (code_pharmacie) REFERENCES pharmacie (code_pharmacie) ON DELETE CASCADE,
  CONSTRAINT fk_pharmacie_assurance_assurance FOREIGN KEY (id_assurance) REFERENCES assurances (id_assurance) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE utilisateur_gerant (
  id_utilisateur_gerant INT AUTO_INCREMENT NOT NULL,
  code_utilisateur      VARCHAR(50) NOT NULL,
  code_pharmacie        VARCHAR(50) NOT NULL,
  id_statut             INT NOT NULL DEFAULT 1,
  date_affiliation      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id_utilisateur_gerant),
  UNIQUE KEY uq_utilisateur_gerant (code_utilisateur, code_pharmacie),
  KEY idx_gerant_pharmacie (code_pharmacie),
  KEY idx_gerant_statut (id_statut),
  CONSTRAINT fk_gerant_user FOREIGN KEY (code_utilisateur) REFERENCES utilisateurs (code_utilisateur) ON DELETE CASCADE,
  CONSTRAINT fk_gerant_pharmacie FOREIGN KEY (code_pharmacie) REFERENCES pharmacie (code_pharmacie) ON DELETE CASCADE,
  CONSTRAINT fk_gerant_statut FOREIGN KEY (id_statut) REFERENCES statut (id_statut)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Abonnements des utilisateurs mobiles aux pharmacies (notifications push).
-- La pharmacie ne gère pas ces abonnés : seuls les utilisateurs s'abonnent/se désabonnent.
CREATE TABLE newsletter (
  id_newsletter    INT AUTO_INCREMENT NOT NULL,
  code_utilisateur VARCHAR(50) NOT NULL,
  code_pharmacie   VARCHAR(50) NOT NULL,
  date_abonnement  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  id_statut        INT NOT NULL DEFAULT 1,
  PRIMARY KEY (id_newsletter),
  KEY idx_newsletter_user (code_utilisateur),
  KEY idx_newsletter_pharmacie (code_pharmacie),
  KEY idx_newsletter_statut (id_statut),
  CONSTRAINT fk_newsletter_user FOREIGN KEY (code_utilisateur) REFERENCES utilisateurs (code_utilisateur) ON DELETE CASCADE,
  CONSTRAINT fk_newsletter_pharmacie FOREIGN KEY (code_pharmacie) REFERENCES pharmacie (code_pharmacie) ON DELETE CASCADE,
  CONSTRAINT fk_newsletter_statut FOREIGN KEY (id_statut) REFERENCES statut (id_statut)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Refresh tokens révoqués (déconnexion), persistés pour survivre aux redémarrages.
-- `empreinte` = SHA-256 hexadécimal du jeton, `expiration` = timestamp Unix (s).
CREATE TABLE jetons_revoques (
  empreinte       CHAR(64) NOT NULL,
  jti             VARCHAR(64) NULL,
  expiration      BIGINT UNSIGNED NOT NULL,
  date_revocation DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (empreinte),
  KEY idx_jetons_revoques_jti (jti),
  KEY idx_jetons_revoques_expiration (expiration)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;


