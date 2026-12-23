#!/usr/bin/env node
/**
 * Migration idempotente d'une base AssurAppCI existante (sans perte de données).
 *
 * Utilisation :
 *   npm run db:migrer
 * ou
 *   node database/migrer.js
 *
 * Opérations effectuées (uniquement si nécessaire) :
 *   - création de la table `newsletter` (abonnements mobile -> pharmacie) ;
 *   - ajout de la colonne `utilisateurs.fcm_tokens` ;
 *   - création de la table `jetons_revoques` (refresh tokens révoqués).
 *
 * Variables d'environnement lues (mêmes noms que config/db_config.js) :
 *   MYSQLHOST, MYSQLPORT, MYSQLUSER, MYSQL_PASSWORD (ou MYSQL_ROOT_PASSWORD),
 *   MYSQL_DATABASE, MYSQL_SSL, MYSQL_SSL_CA, NODE_ENV.
 *
 * TLS : activé si NODE_ENV=production ou MYSQL_SSL=true, avec vérification du
 * certificat serveur (rejectUnauthorized: true, TLS >= 1.2). Fournissez
 * MYSQL_SSL_CA (chemin PEM) pour un certificat d'autorité privée.
 */

const fs = require("fs");
const path = require("path");
const mysql = require("mysql2/promise");

if (require.main === module) {
  require("dotenv").config({
    path: path.join(__dirname, "..", ".env"),
    quiet: true,
  });
}

const SQL_CREATE_NEWSLETTER = `CREATE TABLE IF NOT EXISTS newsletter (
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
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`;

const SQL_CREATE_JETONS_REVOQUES = `CREATE TABLE IF NOT EXISTS jetons_revoques (
  empreinte       CHAR(64) NOT NULL,
  jti             VARCHAR(64) NULL,
  expiration      BIGINT UNSIGNED NOT NULL,
  date_revocation DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (empreinte),
  KEY idx_jetons_revoques_jti (jti),
  KEY idx_jetons_revoques_expiration (expiration)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`;

const ERREUR_TLS =
  /SELF_SIGNED_CERT|UNABLE_TO_VERIFY_LEAF_SIGNATURE|DEPTH_ZERO_SELF_SIGNED_CERT|CERT_HAS_EXPIRED|ERR_TLS_CERT_ALTNAME_INVALID/i;

function construireConfigSsl(env = process.env) {
  const estProduction = env.NODE_ENV === "production";
  const sslDemande = estProduction || env.MYSQL_SSL === "true";
  if (!sslDemande) {
    return undefined;
  }

  const ssl = { rejectUnauthorized: true, minVersion: "TLSv1.2" };
  if (env.MYSQL_SSL_CA) {
    try {
      ssl.ca = fs.readFileSync(env.MYSQL_SSL_CA, "utf8");
    } catch (error) {
      throw new Error(
        `Impossible de lire MYSQL_SSL_CA (${env.MYSQL_SSL_CA}) : ${error.message}`,
      );
    }
  }
  return ssl;
}

async function tableExiste(connexion, nomTable) {
  const [lignes] = await connexion.query(
    "SELECT 1 FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = ? LIMIT 1",
    [nomTable],
  );
  return Array.isArray(lignes) && lignes.length > 0;
}

async function colonneExiste(connexion, nomTable, nomColonne) {
  const [lignes] = await connexion.query(
    "SELECT 1 FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = ? AND column_name = ? LIMIT 1",
    [nomTable, nomColonne],
  );
  return Array.isArray(lignes) && lignes.length > 0;
}

/**
 * Applique la migration sur une connexion mysql2/promise ouverte.
 * Retourne le détail des opérations effectuées.
 */
async function executerMigration(connexion, { journal = () => {} } = {}) {
  const resultat = {
    newsletterCreee: false,
    fcmTokensAjoutee: false,
    jetonsRevoquesCreee: false,
  };

  if (!(await tableExiste(connexion, "utilisateurs"))) {
    throw new Error(
      "Table `utilisateurs` introuvable : la base ne semble pas initialisée (utilisez npm run db:reconstruire sur une base vide).",
    );
  }

  if (!(await tableExiste(connexion, "newsletter"))) {
    await connexion.query(SQL_CREATE_NEWSLETTER);
    resultat.newsletterCreee = true;
    journal("Table `newsletter` créée.");
  } else {
    journal("Table `newsletter` déjà présente (ignorée).");
  }

  if (!(await colonneExiste(connexion, "utilisateurs", "fcm_tokens"))) {
    await connexion.query(
      "ALTER TABLE utilisateurs ADD COLUMN fcm_tokens TEXT NULL AFTER id_adresse",
    );
    resultat.fcmTokensAjoutee = true;
    journal("Colonne `utilisateurs.fcm_tokens` ajoutée.");
  } else {
    journal("Colonne `utilisateurs.fcm_tokens` déjà présente (ignorée).");
  }

  if (!(await tableExiste(connexion, "jetons_revoques"))) {
    await connexion.query(SQL_CREATE_JETONS_REVOQUES);
    resultat.jetonsRevoquesCreee = true;
    journal("Table `jetons_revoques` créée.");
  } else {
    journal("Table `jetons_revoques` déjà présente (ignorée).");
  }

  return resultat;
}

async function main() {
  const host = process.env.MYSQLHOST || "localhost";
  const port = Number(process.env.MYSQLPORT) || 3306;
  const user = process.env.MYSQLUSER || "root";
  const password =
    process.env.MYSQL_PASSWORD || process.env.MYSQL_ROOT_PASSWORD || "";
  const database = process.env.MYSQL_DATABASE || "apiassureappci";

  if (!/^[A-Za-z0-9_]+$/.test(database)) {
    console.error(`Nom de base de données invalide : "${database}"`);
    process.exit(1);
  }

  const ssl = construireConfigSsl(process.env);

  console.log(
    `Connexion à MySQL ${host}:${port} (base: ${database}, utilisateur: ${user})...`,
  );

  const connexion = await mysql.createConnection({
    host,
    port,
    user,
    password,
    database,
    ssl,
  });

  try {
    const resultat = await executerMigration(connexion, {
      journal: (message) => console.log(` - ${message}`),
    });
    const modifie =
      resultat.newsletterCreee ||
      resultat.fcmTokensAjoutee ||
      resultat.jetonsRevoquesCreee;
    console.log(
      modifie
        ? "Migration terminée : des éléments ont été ajoutés."
        : "Migration terminée : la base est déjà à jour.",
    );
  } finally {
    await connexion.end();
  }
}

if (require.main === module) {
  main().catch((erreur) => {
    console.error("Échec de la migration :", erreur.message);
    if (erreur.code === "ER_ACCESS_DENIED_ERROR") {
      console.error("   Vérifiez MYSQLUSER / MYSQL_PASSWORD.");
    }
    if (erreur.code === "ECONNREFUSED") {
      console.error(
        `   Aucun serveur MySQL joignable sur ${process.env.MYSQLHOST || "localhost"}:${process.env.MYSQLPORT || 3306}.`,
      );
    }
    if (erreur.code === "ER_BAD_DB_ERROR") {
      console.error(
        "   La base n'existe pas : créez-la ou exécutez npm run db:reconstruire (destructif).",
      );
    }
    if (ERREUR_TLS.test(String(erreur.message || ""))) {
      console.error(
        "   Certificat MySQL non reconnu : fournissez le certificat d'autorité via MYSQL_SSL_CA.",
      );
    }
    process.exit(1);
  });
}

module.exports = {
  construireConfigSsl,
  executerMigration,
  SQL_CREATE_NEWSLETTER,
  SQL_CREATE_JETONS_REVOQUES,
};
