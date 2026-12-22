-- ============================================================================
-- AssurAppCI — Données de référence (Côte d'Ivoire)
-- ----------------------------------------------------------------------------
-- À exécuter APRÈS database/schema.sql.
-- Le script est idempotent (INSERT ... ON DUPLICATE KEY UPDATE) : il peut être
-- relancé sans créer de doublons.
--
-- Les valeurs dont l'ID est codé en dur dans l'API sont signalées [HARDCODED].
-- Les villes et assurances ci-dessous sont des données de test / de départ :
-- elles peuvent être complétées ou adaptées à l'application.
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
-- villes de Côte d'Ivoire (données de test)
-- ----------------------------------------------------------------------------
INSERT INTO villes (nom_ville) VALUES
  ('Abidjan'),
  ('Yamoussoukro'),
  ('Bouaké'),
  ('Daloa'),
  ('Korhogo'),
  ('San-Pédro'),
  ('Man'),
  ('Divo'),
  ('Gagnoa'),
  ('Abengourou'),
  ('Anyama'),
  ('Agboville'),
  ('Grand-Bassam'),
  ('Dabou'),
  ('Bingerville'),
  ('Bouaflé'),
  ('Séguéla'),
  ('Odienné'),
  ('Ferkessédougou'),
  ('Boundiali'),
  ('Toumodi'),
  ('Adzopé'),
  ('Soubré'),
  ('Sassandra'),
  ('Tabou'),
  ('Guiglo'),
  ('Duékoué'),
  ('Issia'),
  ('Lakota'),
  ('Tiassalé'),
  ('Bonoua'),
  ('Bouna'),
  ('Bongouanou'),
  ('Dimbokro'),
  ('Mankono'),
  ('Touba'),
  ('Danané'),
  ('Sinfra'),
  ('Vavoua'),
  ('Katiola'),
  ('Tengréla'),
  ('Zuénoula'),
  ('Méagui'),
  ('Fresco'),
  ('Grand-Lahou'),
  ('Jacqueville'),
  ('Sikensi'),
  ('Alépé'),
  ('Oumé'),
  ('Tiébissou'),
  ('Aboisso'),
  ('Adiaké'),
  ('Béoumi'),
  ('Biankouma'),
  ('Bondoukou'),
  ('Dabakala'),
  ('Daoukro'),
  ('Kouto'),
  ('M''Bahiakro'),
  ('M''Bengué'),
  ('Niakaramandougou'),
  ('Ouangolodougou'),
  ('Tanda'),
  ('Dianra'),
  ('Kani'),
  ('Madinani'),
  ('Minignan'),
  ('Samatiguila'),
  ('Koro'),
  ('Ouaninou'),
  ('Nassian'),
  ('Doropo'),
  ('Guéyo'),
  ('Guitry'),
  ('Bloléquin'),
  ('Toulépleu'),
  ('Buyo'),
  ('Kouibly'),
  ('Agnibilékrou')
ON DUPLICATE KEY UPDATE nom_ville = VALUES(nom_ville);

-- ----------------------------------------------------------------------------
-- assurances et mutuelles ivoiriennes (données de test)
-- id_statut = 1 (Actif) ; « Aucune assurance » est utilisée par l'application
-- pour représenter un utilisateur/pharmacie sans assurance.
-- ----------------------------------------------------------------------------
INSERT INTO assurances (nom_assurance, id_statut) VALUES
  ('Aucune assurance', 1),
  ('ACTIVA Assurances', 1),
  ('AFG Assurances', 1),
  ('Allianz Côte d''Ivoire', 1),
  ('AMSA Assurances', 1),
  ('ASCOMA Côte d''Ivoire Santé', 1),
  ('Atlanta Assurances', 1),
  ('Atlantique Assurances Côte d''Ivoire', 1),
  ('AXA Côte d''Ivoire', 1),
  ('CIMEF Assurance', 1),
  ('COMAR Assurances', 1),
  ('Coris Assurances', 1),
  ('GNA Assurances', 1),
  ('IVOIRE SANTE', 1),
  ('L''Africaine des Assurances de Côte d''Ivoire', 1),
  ('Leadway Assurances', 1),
  ('Loyale Assurances', 1),
  ('MUGEF-CI', 1),
  ('MUNASSUR', 1),
  ('NSIA Assurances', 1),
  ('OLEA Assurances', 1),
  ('SAAR Côte d''Ivoire', 1),
  ('SAHAM Assurances Côte d''Ivoire', 1),
  ('Sanlam Côte d''Ivoire', 1),
  ('SCHIBA Assurances SA', 1),
  ('SERENITY SA', 1),
  ('SIDAM SA', 1),
  ('SMABTP Côte d''Ivoire', 1),
  ('SONAM Côte d''Ivoire', 1),
  ('SUNU Assurances Côte d''Ivoire', 1),
  ('Wafa Assurance Côte d''Ivoire', 1)
ON DUPLICATE KEY UPDATE nom_assurance = VALUES(nom_assurance);
