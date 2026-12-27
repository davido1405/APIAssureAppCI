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

// Pool adapté aux hébergements gratuits (limite de connexions souvent basse) :
// 5 connexions par défaut, plafonné à 20, surchargeable via MYSQL_CONNECTION_LIMIT.
const limiteBrute = Number.parseInt(process.env.MYSQL_CONNECTION_LIMIT, 10);
const connectionLimit = Number.isInteger(limiteBrute)
  ? Math.min(Math.max(limiteBrute, 1), 20)
  : 5;

const timeoutBrut = Number.parseInt(process.env.MYSQL_CONNECT_TIMEOUT, 10);
const connectTimeout =
  Number.isInteger(timeoutBrut) && timeoutBrut >= 1000 ? timeoutBrut : 10000;

const poolBrut = mysql.createPool({
  host: process.env.MYSQLHOST,
  user: process.env.MYSQLUSER,
  // MYSQL_PASSWORD (utilisateur dédié) prioritaire ; repli sur l'ancien nom
  // MYSQL_ROOT_PASSWORD pour ne pas casser les déploiements existants.
  password: process.env.MYSQL_PASSWORD || process.env.MYSQL_ROOT_PASSWORD,
  database: process.env.MYSQL_DATABASE,
  port: process.env.MYSQLPORT,

  dateStrings: true,
  timezone: "+00:00",
  charset: "utf8mb4",

  connectionLimit,
  maxIdle: connectionLimit,
  idleTimeout: 60000,
  waitForConnections: true,
  queueLimit: 0,
  connectTimeout,
  enableKeepAlive: true,
  keepAliveInitialDelay: 10000,

  ssl: sslConfig,

  // Sécurité : les requêtes multiples sont désactivées (aucune requête SQL
  // concaténée ne peut enchaîner plusieurs instructions).
  multipleStatements: false,
});

// Une connexion inactive peut être coupée par l'hébergeur : on journalise
// l'erreur sans laisser le processus planter, le pool recréera une connexion.
if (typeof poolBrut.on === "function") {
  poolBrut.on("connection", (connexion) => {
    if (typeof connexion.on === "function") {
      connexion.on("error", (erreur) => {
        console.error(
          `Erreur connexion MySQL (${erreur.code || "inconnue"}) : ${erreur.message}`,
        );
      });
    }
  });

  poolBrut.on("error", (erreur) => {
    console.error(
      `Erreur pool MySQL (${erreur.code || "inconnue"}) : ${erreur.message}`,
    );
  });
}

// Tester la connexion au démarrage sans faire planter le processus.
if (typeof poolBrut.getConnection === "function") {
  poolBrut.getConnection((err, connection) => {
    if (err) {
      console.error("Erreur connexion MySQL :", err.message);
    } else {
      console.log("MySQL connecté avec succès");
      if (connection && typeof connection.release === "function") {
        connection.release();
      }
    }
  });
}

module.exports = poolBrut.promise();
