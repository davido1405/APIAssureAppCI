// config/firebase.config.js

const fs = require("fs");
const path = require("path");
const logger = require("../logger.js");

let messagingInstance = null;
let initialisationTentee = false;
let derniereErreur = null;

/**
 * Charge le compte de service Firebase depuis FIREBASE_SERVICE_ACCOUNT (JSON)
 * ou, en local, depuis serviceAccountKey.json à la racine du dépôt.
 */
function chargerServiceAccount() {
  if (process.env.FIREBASE_SERVICE_ACCOUNT) {
    try {
      return JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT);
    } catch (error) {
      throw new Error(
        `FIREBASE_SERVICE_ACCOUNT invalide (JSON attendu) : ${error.message}`,
      );
    }
  }

  const cheminCle = path.join(__dirname, "..", "serviceAccountKey.json");
  if (!fs.existsSync(cheminCle)) {
    return null;
  }

  try {
    return JSON.parse(fs.readFileSync(cheminCle, "utf8"));
  } catch (error) {
    throw new Error(
      `serviceAccountKey.json invalide (JSON attendu) : ${error.message}`,
    );
  }
}

/**
 * Retourne l'instance Firebase Messaging. L'initialisation est paresseuse :
 * l'API démarre même si Firebase n'est pas configuré (les push sont alors
 * simplement indisponibles, sans faire échouer les autres routes).
 */
function getMessaging() {
  if (messagingInstance) {
    return messagingInstance;
  }
  if (initialisationTentee && derniereErreur) {
    throw derniereErreur;
  }

  initialisationTentee = true;
  try {
    const serviceAccount = chargerServiceAccount();
    if (!serviceAccount || !serviceAccount.project_id) {
      throw new Error(
        "Service Account Firebase introuvable ou invalide (FIREBASE_SERVICE_ACCOUNT ou serviceAccountKey.json)",
      );
    }

    // Import paresseux : firebase-admin n'est requis que pour l'envoi de push.
    const admin = require("firebase-admin");
    if (!admin.apps || admin.apps.length === 0) {
      admin.initializeApp({
        credential: admin.credential.cert(serviceAccount),
      });
    }

    messagingInstance = admin.messaging();
    logger.info(
      `Firebase Admin initialisé pour les notifications push (project_id: ${serviceAccount.project_id})`,
    );
    return messagingInstance;
  } catch (error) {
    derniereErreur = error;
    throw error;
  }
}

function estConfigure() {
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
