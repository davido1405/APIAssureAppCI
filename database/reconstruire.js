#!/usr/bin/env node
/**
 * Recrée la base de données AssurAppCI (schéma + données de référence)
 * à partir des fichiers database/schema.sql et database/seed.sql.
 *
 * Utilisation :
 *   npm run db:reconstruire
 * ou
 *   node database/reconstruire.js
 *
 * Variables d'environnement lues (fichier .env à la racine ou variables
 * d'environnement classiques, mêmes noms que config/db_config.js) :
 *   MYSQLHOST            (défaut : localhost)
 *   MYSQLPORT            (défaut : 3306)
 *   MYSQLUSER            (défaut : root)
 *   MYSQL_ROOT_PASSWORD  (ou MYSQL_PASSWORD)
 *   MYSQL_DATABASE       (défaut : apiassureappci)
 *   MYSQL_SSL            (true/false ; par défaut true sauf sur localhost)
 *   MYSQL_SSL_CA         (chemin PEM d'une autorité privée, facultatif)
 *
 * TLS est vérifié (rejectUnauthorized: true, TLS >= 1.2) : un certificat
 * auto-signé sans CA reconnue est refusé.
 *
 * ⚠️ Le schéma commence par DROP TABLE : toutes les données présentes dans
 *    les tables de cette base seront supprimées puis recréées.
 */

const fs = require("fs");
const path = require("path");
const mysql = require("mysql2/promise");

require("dotenv").config({ path: path.join(__dirname, "..", ".env") });

const host = process.env.MYSQLHOST || "localhost";
const port = Number(process.env.MYSQLPORT) || 3306;
const user = process.env.MYSQLUSER || "root";
const password = process.env.MYSQL_ROOT_PASSWORD || process.env.MYSQL_PASSWORD || "";
const database = process.env.MYSQL_DATABASE || "apiassureappci";
const isLocal = host === "localhost" || host === "127.0.0.1" || host === "::1";
const useSsl =
  process.env.MYSQL_SSL !== undefined
    ? process.env.MYSQL_SSL === "true"
    : !isLocal;

if (!/^[A-Za-z0-9_]+$/.test(database)) {
  console.error(`❌ Nom de base de données invalide : "${database}"`);
  process.exit(1);
}

let sslConfig;
if (useSsl) {
  sslConfig = { rejectUnauthorized: true, minVersion: "TLSv1.2" };
  if (process.env.MYSQL_SSL_CA) {
    try {
      sslConfig.ca = fs.readFileSync(process.env.MYSQL_SSL_CA, "utf8");
    } catch (error) {
      console.error(
        `❌ Impossible de lire MYSQL_SSL_CA (${process.env.MYSQL_SSL_CA}) : ${error.message}`,
      );
      process.exit(1);
    }
  }
}

async function main() {
  console.log(`🔌 Connexion à MySQL ${host}:${port} (utilisateur: ${user})...`);

  // 1. Connexion sans base pour pouvoir la créer si elle n'existe pas.
  const admin = await mysql.createConnection({
    host,
    port,
    user,
    password,
    ssl: sslConfig,
    multipleStatements: true,
  });

  try {
    await admin.query(
      `CREATE DATABASE IF NOT EXISTS \`${database}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`,
    );
    console.log(`✅ Base \`${database}\` prête`);
  } finally {
    await admin.end();
  }

  // 2. Connexion sur la base cible et exécution des scripts SQL.
  const connexion = await mysql.createConnection({
    host,
    port,
    user,
    password,
    database,
    ssl: sslConfig,
    multipleStatements: true,
  });

  try {
    const fichiers = ["schema.sql", "seed.sql"];
    for (const fichier of fichiers) {
      const chemin = path.join(__dirname, fichier);
      const sql = fs.readFileSync(chemin, "utf8");
      console.log(`▶️  Exécution de ${fichier}...`);
      await connexion.query(sql);
      console.log(`✅ ${fichier} appliqué`);
    }

    const [tables] = await connexion.query("SHOW TABLES");
    const noms = tables.map((ligne) => Object.values(ligne)[0]);
    console.log(`\n✅ Reconstruction terminée : ${noms.length} tables créées.`);
    console.log(`   ${noms.join(", ")}`);
    console.log("\nPensez à renseigner .env :");
    console.log(`   MYSQLHOST=${host}`);
    console.log(`   MYSQLPORT=${port}`);
    console.log(`   MYSQLUSER=${user}`);
    console.log(`   MYSQL_DATABASE=${database}`);
    console.log("   MYSQL_ROOT_PASSWORD=********");
  } finally {
    await connexion.end();
  }
}

main().catch((erreur) => {
  console.error("❌ Échec de la reconstruction :", erreur.message);
  if (erreur.code === "ER_ACCESS_DENIED_ERROR") {
    console.error("   Vérifiez MYSQLUSER / MYSQL_ROOT_PASSWORD.");
  }
  if (erreur.code === "ECONNREFUSED") {
    console.error(`   Aucun serveur MySQL joignable sur ${host}:${port}.`);
  }
  process.exit(1);
});
