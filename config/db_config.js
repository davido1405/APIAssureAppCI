const fs = require("fs");
const mysql = require("mysql2");

// TLS MySQL :
//  - en production, TLS est toujours actif avec vérification du certificat
//    serveur (rejectUnauthorized: true). Un certificat d'autorité privée peut
//    être fourni via MYSQL_SSL_CA (chemin d'un fichier PEM). Un serveur muni
//    d'un certificat auto-signé sans CA reconnue est refusé.
//  - en développement, TLS n'est activé que si MYSQL_SSL=true (même vérification).
const estProduction = process.env.NODE_ENV === "production";
const sslDemande = estProduction || process.env.MYSQL_SSL === "true";
let sslConfig;
if (sslDemande) {
  sslConfig = { rejectUnauthorized: true, minVersion: "TLSv1.2" };
  if (process.env.MYSQL_SSL_CA) {
    try {
      sslConfig.ca = fs.readFileSync(process.env.MYSQL_SSL_CA, "utf8");
    } catch (error) {
      throw new Error(
        `Impossible de lire MYSQL_SSL_CA (${process.env.MYSQL_SSL_CA}) : ${error.message}`,
      );
    }
  }
}

const connexion = mysql.createPool({
  host: process.env.MYSQLHOST,
  user: process.env.MYSQLUSER,
  // MYSQL_PASSWORD (utilisateur dédié) prioritaire ; repli sur l'ancien nom
  // MYSQL_ROOT_PASSWORD pour ne pas casser les déploiements existants.
  password: process.env.MYSQL_PASSWORD || process.env.MYSQL_ROOT_PASSWORD,
  database: process.env.MYSQL_DATABASE,
  port: process.env.MYSQLPORT,

  dateStrings: true,
  timezone: "+00:00",

  connectionLimit: 10, // Nombre max de connexions
  waitForConnections: true, // Attendre si pool plein
  queueLimit: 0, // Pas de limite de queue
  enableKeepAlive: true, // Garder connexions actives
  keepAliveInitialDelay: 0,

  ssl: sslConfig,

  // Sécurité : les requêtes multiples sont désactivées (aucune requête SQL
  // concaténée ne peut enchaîner plusieurs instructions).
  multipleStatements: false,
});

// Tester la connexion au démarrage
connexion.getConnection((err, connection) => {
  if (err) {
    console.error("Erreur connexion MySQL :", err.message);
  } else {
    console.log("MySQL connecté avec succès");
    connection.release();
  }
});

module.exports = connexion.promise();
