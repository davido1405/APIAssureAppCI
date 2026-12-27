// config/firebase.config.js
//
// Firebase est OPTIONNEL : l'API doit démarrer sans aucun secret Firebase et
// sans fichier serviceAccountKey.json. Dans ce cas les notifications push sont
// simplement désactivées (aucun process.exit, aucune erreur bloquante).
//
// Pour activer les notifications push :
//   - définir FIREBASE_SERVICE_ACCOUNT (JSON complet du compte de service), ou
//     placer serviceAccountKey.json à la racine du dépôt (ignoré par git) ;
//   - installer la dépendance optionnelle firebase-admin.
// La dépendance n'est chargée qu'au premier envoi : elle n'est jamais requise
// au démarrage si Firebase n'est pas configuré.

const fs = require("fs");
const path = require("path");
const logger = require("../logger.js");

const CHEMIN_CLE_LOCALE = path.join(__dirname, "..", "serviceAccountKey.json");

let etat = {
  signature: null,
  initialise: false,
  messaging: null,
  derniereErreur: null,
};
let avertissementEmisPour = null;

function signatureConfiguration() {
  const valeurEnv = process.env.FIREBASE_SERVICE_ACCOUNT;
  if (valeurEnv && String(valeurEnv).trim() !== "") {
    return `env:${String(valeurEnv).trim()}`;
  }
  try {
    if (fs.existsSync(CHEMIN_CLE_LOCALE)) {
      const stat = fs.statSync(CHEMIN_CLE_LOCALE);
      return `fichier:${stat.mtimeMs}`;
    }
  } catch (error) {
    return "fichier:illisible";
  }
  return "absent";
}

function reinitialiserSiConfigurationChangee() {
  const signature = signatureConfiguration();
  if (etat.signature !== signature) {
    etat = {
      signature,
      initialise: false,
      messaging: null,
      derniereErreur: null,
    };
  }
}

function journaliserDesactivation(message) {
  const signature = signatureConfiguration();
  if (avertissementEmisPour === signature) {
    return;
  }
  avertissementEmisPour = signature;
  logger.warn(
    `Notifications push désactivées : ${message} (déploiement sans Firebase pris en charge)`,
  );
}

/**
 * Charge le compte de service Firebase depuis FIREBASE_SERVICE_ACCOUNT (JSON)
 * ou, en local, depuis serviceAccountKey.json à la racine du dépôt.
 * Retourne null si aucune configuration n'est fournie.
 */
function chargerServiceAccount() {
  const valeurEnv = process.env.FIREBASE_SERVICE_ACCOUNT;
  if (valeurEnv && String(valeurEnv).trim() !== "") {
    try {
      const serviceAccount = JSON.parse(String(valeurEnv).trim());
      if (!serviceAccount || !serviceAccount.project_id) {
        throw new Error("project_id manquant");
      }
      return serviceAccount;
    } catch (error) {
      throw new Error(
        `FIREBASE_SERVICE_ACCOUNT invalide (JSON avec project_id attendu) : ${error.message}`,
      );
    }
  }

  if (!fs.existsSync(CHEMIN_CLE_LOCALE)) {
    return null;
  }

  try {
    const serviceAccount = JSON.parse(
      fs.readFileSync(CHEMIN_CLE_LOCALE, "utf8"),
    );
    if (!serviceAccount || !serviceAccount.project_id) {
      throw new Error("project_id manquant");
    }
    return serviceAccount;
  } catch (error) {
    throw new Error(
      `serviceAccountKey.json invalide (JSON avec project_id attendu) : ${error.message}`,
    );
  }
}

/**
 * Retourne l'instance Firebase Messaging si Firebase est configuré.
 * Lève une erreur explicite sinon ; les appelants doivent la rattraper pour
 * désactiver proprement les notifications push.
 */
function getMessaging() {
  reinitialiserSiConfigurationChangee();

  if (etat.messaging) {
    return etat.messaging;
  }
  if (etat.initialise && etat.derniereErreur) {
    throw etat.derniereErreur;
  }

  etat.initialise = true;
  try {
    const serviceAccount = chargerServiceAccount();
    if (!serviceAccount) {
      throw new Error(
        "Firebase non configuré (FIREBASE_SERVICE_ACCOUNT ou serviceAccountKey.json absent)",
      );
    }

    let admin;
    try {
      // Import paresseux : firebase-admin n'est requis que si Firebase est configuré.
      admin = require("firebase-admin");
    } catch (error) {
      throw new Error(
        "dépendance firebase-admin absente (notifications push désactivées)",
      );
    }

    if (!admin.apps || admin.apps.length === 0) {
      admin.initializeApp({
        credential: admin.credential.cert(serviceAccount),
      });
    }

    etat.messaging = admin.messaging();
    logger.info(
      `Firebase Admin initialisé pour les notifications push (project_id: ${serviceAccount.project_id})`,
    );
    return etat.messaging;
  } catch (error) {
    etat.derniereErreur = error;
    journaliserDesactivation(error.message);
    throw error;
  }
}

/**
 * Indique si Firebase est utilisable pour les notifications push. Ne fait
 * jamais planter le processus et ne journalise qu'un avertissement par
 * configuration.
 */
function estConfigure() {
  if (etat.messaging) {
    return true;
  }
  try {
    getMessaging();
    return true;
  } catch (error) {
    return false;
  }
}

module.exports = {
  getMessaging,
  estConfigure,
};
