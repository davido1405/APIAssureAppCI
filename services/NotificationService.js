// services/NotificationService.js
//
// Service de notifications push optionnel. Si Firebase n'est pas configuré
// (aucune variable FIREBASE_SERVICE_ACCOUNT, aucun serviceAccountKey.json ou
// dépendance firebase-admin absente), toutes les méthodes retournent un échec
// explicite « notifications push indisponibles / désactivées » sans lever
// d'exception et sans faire échouer les traitements métier.

const logger = require("../logger.js");
const { getMessaging, estConfigure } = require("../config/firebase.config.js");
const dataBase = require("../config/db_config.js");

class NotificationService {
  /**
   * Indique si les notifications push sont disponibles.
   */
  static estDisponible() {
    if (typeof estConfigure === "function") {
      return estConfigure();
    }
    try {
      getMessaging();
      return true;
    } catch (error) {
      return false;
    }
  }

  /**
   * Nettoie et déduplique une liste de tokens FCM.
   */
  static extraireTokens(tokens) {
    if (!Array.isArray(tokens)) {
      return [];
    }
    return Array.from(
      new Set(
        tokens
          .flatMap((token) => String(token || "").split(","))
          .map((token) => token.trim())
          .filter(Boolean),
      ),
    );
  }

  /**
   * Construit le payload FCM commun aux applications mobiles.
   */
  static creerPayload(notificationData = {}) {
    const {
      titre,
      message,
      image_url,
      type,
      priorite = "normal",
      data = {},
    } = notificationData;

    const donnees = Object.fromEntries(
      Object.entries(data)
        .filter(([, valeur]) => valeur !== undefined && valeur !== null)
        .map(([cle, valeur]) => [cle, String(valeur)]),
    );

    return {
      notification: {
        title: titre || "",
        body: message || "",
        image: image_url || undefined,
      },
      data: {
        type: type || "general",
        click_action: "FLUTTER_NOTIFICATION_CLICK",
        ...donnees,
      },
      android: {
        priority: priorite === "high" ? "high" : "normal",
        notification: {
          sound: "default",
          channelId: type || "default",
          clickAction: "FLUTTER_NOTIFICATION_CLICK",
          color: this.getCouleurParType(type),
          icon: "ic_notification",
        },
      },
      apns: {
        payload: {
          aps: {
            sound: "default",
            badge: 1,
            "content-available": 1,
          },
        },
      },
    };
  }

  /**
   * Envoie une notification push à plusieurs tokens FCM.
   * Firebase limite chaque envoi multicast à 500 tokens.
   */
  static async envoyerNotificationMultiple(notificationData, tokens) {
    const tokensValides = this.extraireTokens(tokens);

    if (tokensValides.length === 0) {
      return {
        success: false,
        message: "Aucun token fourni",
        nb_envoyes: 0,
        nb_recus: 0,
        nb_echecs: 0,
      };
    }

    if (!this.estDisponible()) {
      return {
        success: false,
        message: "Notifications push indisponibles (Firebase non configuré)",
        nb_envoyes: 0,
        nb_recus: 0,
        nb_echecs: 0,
        desactive: true,
      };
    }

    let messaging;
    try {
      messaging = getMessaging();
    } catch (error) {
      logger.error(
        `Firebase indisponible pour l'envoi des notifications push : ${error.message}`,
      );
      return {
        success: false,
        message: "Notifications push indisponibles",
        nb_envoyes: 0,
        nb_recus: 0,
        nb_echecs: 0,
        error: error.message,
      };
    }

    const payload = this.creerPayload(notificationData);
    const batchSize = 500;
    let totalEnvoyes = 0;
    let totalRecus = 0;
    const tokensInvalides = [];

    for (let i = 0; i < tokensValides.length; i += batchSize) {
      const batch = tokensValides.slice(i, i + batchSize);
      try {
        const response = await messaging.sendEachForMulticast({
          ...payload,
          tokens: batch,
        });

        totalEnvoyes += batch.length;
        totalRecus += response.successCount || 0;

        if (response.failureCount > 0 && Array.isArray(response.responses)) {
          response.responses.forEach((reponse, index) => {
            if (!reponse.success) {
              const code = reponse.error && reponse.error.code;
              if (
                code === "messaging/invalid-registration-token" ||
                code === "messaging/registration-token-not-registered"
              ) {
                tokensInvalides.push(batch[index]);
              }
            }
          });
        }
      } catch (error) {
        logger.error(
          `Erreur lors de l'envoi d'un batch de notifications push : ${error.message}`,
        );
      }
    }

    if (tokensInvalides.length > 0) {
      logger.warn(
        `${tokensInvalides.length} token(s) FCM invalide(s) détecté(s) lors de l'envoi`,
      );
    }

    return {
      success: totalEnvoyes > 0,
      message: "Notifications envoyées",
      nb_envoyes: totalEnvoyes,
      nb_recus: totalRecus,
      nb_echecs: totalEnvoyes - totalRecus,
    };
  }

  /**
   * Envoie une notification push à un seul token FCM.
   */
  static async envoyerNotificationUnique(notificationData, token) {
    const tokenNettoye = String(token || "").trim();
    if (!tokenNettoye) {
      return {
        success: false,
        message: "Aucun token fourni",
      };
    }

    if (!this.estDisponible()) {
      return {
        success: false,
        message: "Notifications push indisponibles (Firebase non configuré)",
        desactive: true,
      };
    }

    let messaging;
    try {
      messaging = getMessaging();
    } catch (error) {
      logger.error(
        `Firebase indisponible pour l'envoi d'une notification push : ${error.message}`,
      );
      return {
        success: false,
        message: "Notifications push indisponibles",
        error: error.message,
      };
    }

    try {
      const payload = this.creerPayload(notificationData);
      const messageId = await messaging.send({
        ...payload,
        token: tokenNettoye,
      });
      return {
        success: true,
        message: "Notification envoyée",
        messageId,
      };
    } catch (error) {
      logger.error(
        `Erreur lors de l'envoi d'une notification push : ${error.message}`,
      );
      return {
        success: false,
        message: "Erreur lors de l'envoi",
        error: error.message,
      };
    }
  }

  /**
   * Notifie les abonnés historiques d'une pharmacie lors d'un changement de
   * statut de garde. Sans Firebase configuré, aucune requête SQL n'est émise
   * et la mise à jour de la pharmacie n'est jamais impactée.
   */
  static async notifierChangementGarde(codePharmacie, estDeGarde) {
    if (!this.estDisponible()) {
      return {
        success: false,
        message: "Notifications push désactivées (Firebase non configuré)",
        desactive: true,
      };
    }

    let connexion;
    try {
      connexion = await dataBase.getConnection();
      const [abonnes] = await connexion.query(
        `SELECT u.fcm_tokens as token, p.nom_pharmacie
         FROM utilisateurs u
         INNER JOIN newsletter n ON n.code_utilisateur = u.code_utilisateur
         INNER JOIN pharmacie p ON p.code_pharmacie = n.code_pharmacie
         WHERE n.code_pharmacie = ?
           AND n.id_statut = 1
           AND u.fcm_tokens IS NOT NULL
           AND u.fcm_tokens != ''`,
        [codePharmacie],
      );

      if (!Array.isArray(abonnes) || abonnes.length === 0) {
        return {
          success: false,
          message: "Aucun abonné à notifier",
          nb_envoyes: 0,
        };
      }

      const nomPharmacie = abonnes[0].nom_pharmacie;
      const tokens = this.extraireTokens(abonnes.map((abonne) => abonne.token));
      if (tokens.length === 0) {
        return {
          success: false,
          message: "Aucun token valide à notifier",
          nb_envoyes: 0,
        };
      }

      return await this.envoyerNotificationMultiple(
        {
          titre: "Mise à jour statut de garde",
          message: estDeGarde
            ? `La pharmacie ${nomPharmacie} est actuellement de garde`
            : `La pharmacie ${nomPharmacie} n'est plus de garde`,
          type: "Information",
          data: {
            code_pharmacie: codePharmacie,
            est_de_garde: estDeGarde ? "true" : "false",
          },
        },
        tokens,
      );
    } catch (error) {
      logger.warn(
        `Notification push non envoyée pour la pharmacie ${codePharmacie} : ${error.message}`,
      );
      return {
        success: false,
        message: "Notifications push indisponibles",
        error: error.message,
      };
    } finally {
      if (connexion && typeof connexion.release === "function") {
        connexion.release();
      }
    }
  }

  /**
   * Couleur Android de la notification selon son type.
   */
  static getCouleurParType(type) {
    switch (type) {
      case "annonce":
      case "promotion":
        return "#FF9800";
      case "urgence":
        return "#F44336";
      case "newsletter":
        return "#9C27B0";
      default:
        return "#2196F3";
    }
  }
}

module.exports = NotificationService;
