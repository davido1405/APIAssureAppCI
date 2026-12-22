// services/NotificationService.js

const logger = require("../logger.js");
const { getMessaging } = require("../config/firebase.config.js");

class NotificationService {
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
