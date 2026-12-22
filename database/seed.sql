-- ============================================================================
-- AssurAppCI — Données de référence minimales
-- ----------------------------------------------------------------------------
-- À exécuter APRÈS database/schema.sql.
-- Le script est idempotent (INSERT ... ON DUPLICATE KEY UPDATE) : il peut être
-- relancé sans créer de doublons.
--
-- Les valeurs dont l'ID est codé en dur dans l'API sont signalées [HARDCODED].
-- Les libellés non codés en dur sont des valeurs de départ à adapter à
-- l'application.
-- ============================================================================

SET NAMES utf8mb4;

-- ----------------------------------------------------------------------------
-- statuts [HARDCODED : 1 et 2]
-- ----------------------------------------------------------------------------
INSERT INTO statut (id_statut, libelle_statut) VALUES
  (1, 'Actif'),
  (2, 'Inactif'),
  (3, 'En attente'),
  (4, 'Suspendu'),
  (5, 'Expiré'),
  (6, 'Supprimé')
ON DUPLICATE KEY UPDATE libelle_statut = VALUES(libelle_statut);

-- ----------------------------------------------------------------------------
-- types d'utilisateurs
-- [HARDCODED] id 3 = gestionnaire de pharmacie : models/pharmacie.js met à jour
-- id_type_utilisateur = 3 lorsqu'un utilisateur crée une pharmacie, et la PWA
-- envoie `type_utilisateur = "Gestionnaire de pharmacie"` à l'inscription.
-- ----------------------------------------------------------------------------
INSERT INTO type_utilisateur (id_type_utilisateur, libelle_type_utilisateur) VALUES
  (1, 'Assuré'),
  (2, 'Pharmacien'),
  (3, 'Gestionnaire de pharmacie'),
  (4, 'Admin')
ON DUPLICATE KEY UPDATE libelle_type_utilisateur = VALUES(libelle_type_utilisateur);

-- ----------------------------------------------------------------------------
-- types d'annonces
-- L'application envoie le libellé via le champ `type_annonce`
-- (Information, Promotion, Urgence).
-- ----------------------------------------------------------------------------
INSERT INTO type_annonce (id_type_annonce, libelle_type_annonce) VALUES
  (1, 'Information'),
  (2, 'Promotion'),
  (3, 'Urgence')
ON DUPLICATE KEY UPDATE libelle_type_annonce = VALUES(libelle_type_annonce);
