const express = require("express");
const modelUtilisateur = require("../models/utilisateur");
const modelJwt = require("../config/jwt_manager");
const logger = require("../logger");

class controllerUtilisateur {
  //Inscription utilisateur
  static async inscription(req, res) {
    const {
      nomUtilisateur,
      prenomUtilisateur,
      numeroUtilisateur,
      codePinUtilisateur,
      type_utilisateur,
      assuranceUtilisateur,
      ville_utilisateur,
      adresseUtilisateur,
    } = req.body;
    const reponse = await modelUtilisateur.inscription(
      nomUtilisateur,
      prenomUtilisateur,
      numeroUtilisateur,
      codePinUtilisateur,
      type_utilisateur,
      assuranceUtilisateur,
      ville_utilisateur,
      adresseUtilisateur,
    );
    return res.json(reponse);
  }

  //Connexion utilisateur
  static async connexion(req, res) {
    try {
      const { numeroUtilisateur, codePinUtilisateur } = req.body;
      const reponse = await modelUtilisateur.connexion(
        numeroUtilisateur,
        codePinUtilisateur,
      );
      return res.json(reponse);
    } catch (error) {
      logger.error(
        `Erreur controller.utilisateurs => connexion erreur: ${error.message}`,
      );
      return res.status(500).json({
        success: false,
        message: "Erreur serveur",
      });
    }
  }

  //Déconnexion : révoque le refresh token fourni
  static async deconnexion(req, res) {
    try {
      const corps = req.body || {};
      let refreshToken = corps.refresh_token || corps.refreshToken || null;
      if (!refreshToken && typeof req.headers.authorization === "string") {
        const [schema, valeur] = req.headers.authorization.split(" ");
        if (schema === "Bearer" && valeur) refreshToken = valeur;
      }

      if (refreshToken) {
        try {
          await modelJwt.revoquerRefreshToken(refreshToken);
        } catch (error) {
          // La révocation mémoire a déjà été appliquée ; on journalise
          // l'échec de persistance sans faire échouer la déconnexion.
          logger.error(
            `Erreur controller.utilisateurs => deconnexion persistance erreur: ${error.message}`,
          );
        }
      }
      return res.status(200).json({
        success: true,
        message: "Déconnexion effectuée",
      });
    } catch (error) {
      logger.error(
        `Erreur controller.utilisateurs => deconnexion erreur: ${error.message}`,
      );
      return res.status(200).json({
        success: true,
        message: "Déconnexion effectuée",
      });
    }
  }

  //Renouveler la session (refresh token)
  static async refresh(req, res) {
    try {
      const corps = req.body || {};
      let refreshToken = corps.refresh_token || corps.refreshToken || null;

      // Repli : jeton fourni dans l'en-tête Authorization: Bearer <token>.
      if (!refreshToken && typeof req.headers.authorization === "string") {
        const [schema, valeur] = req.headers.authorization.split(" ");
        if (schema === "Bearer" && valeur) refreshToken = valeur;
      }

      if (!refreshToken) {
        return res.status(400).json({
          success: false,
          message: "Jeton de rafraîchissement requis",
        });
      }

      const reponse = await modelUtilisateur.rafraichirSession(refreshToken);
      const statut = reponse.success ? 200 : reponse.http_status || 401;

      if (reponse.success) {
        return res.status(statut).json(reponse);
      }

      logger.info(
        `Renouvellement de session refusé (${statut}) : ${reponse.message}`,
      );
      return res.status(statut).json({
        success: false,
        message: reponse.message,
      });
    } catch (error) {
      logger.error(
        `Erreur controller.utilisateurs => refresh erreur: ${error.message}`,
      );
      return res.status(503).json({
        success: false,
        message: "Renouvellement impossible pour le moment. Veuillez réessayer.",
      });
    }
  }

  //Récupérer le profil utilisateur
  static async profilUtilisateur(req, res) {
    try {
      const code_utilisateur =
        (req.user && req.user.code_utilisateur) ||
        req.body.code_utilisateur ||
        req.body.codeUtilisateur;
      const reponse =
        await modelUtilisateur.profilUtilisateur(code_utilisateur);
      return res.json(reponse);
    } catch (error) {
      logger.error(
        `Erreur controller.utilisateurs => prodilUtilisateur erreur: ${error.message}`,
      );
    }
  }

  //Réinitialiser le mot de passe
  static async recoverPassword(req, res) {
    try {
      const { numeroUtilisateur } = req.body;
      const reponse = await modelUtilisateur.recoverPassword(numeroUtilisateur);
      return res.json(reponse);
    } catch (error) {
      logger.error(
        `Erreur controller.utilisateurs => recoverPassword erreur: ${error.message}`,
      );
    }
  }

  //Ajouter assurance utiliser
  static async ajouterAssurance(req, res) {
    try {
      const codeUtilisateur =
        (req.user && req.user.code_utilisateur) ||
        req.body.codeUtilisateur ||
        req.body.code_utilisateur;
      const nom_assurance = req.body.nom_assurance;
      const reponse = await modelUtilisateur.ajouterAssurance(
        codeUtilisateur,
        nom_assurance,
      );
      return res.json(reponse);
    } catch (error) {
      logger.error(
        `Erreur controller.utilisateurs => ajouterAssurance erreur: ${error.message}`,
      );
      return res.status(500).json({ success: false, message: "Erreur serveur" });
    }
  }

  //Envoyer localisation (coordonnées envoyées dans le corps de la requête)
  static async envoyerLocalisation(req, res) {
    try {
      const corps = req.body || {};
      const code_utilisateur =
        (req.user && req.user.code_utilisateur) ||
        corps.code_utilisateur ||
        corps.codeUtilisateur;
      const latitudeBrute = corps.latitude;
      const longitudeBrute = corps.longitude;
      const latitudeFournie =
        latitudeBrute !== undefined &&
        latitudeBrute !== null &&
        String(latitudeBrute).trim() !== "";
      const longitudeFournie =
        longitudeBrute !== undefined &&
        longitudeBrute !== null &&
        String(longitudeBrute).trim() !== "";

      if (!code_utilisateur || !latitudeFournie || !longitudeFournie) {
        return res.status(400).json({
          success: false,
          message: "Veuillez vérifier tous les champs",
        });
      }

      const latitude = Number(latitudeBrute);
      const longitude = Number(longitudeBrute);
      if (
        !Number.isFinite(latitude) ||
        !Number.isFinite(longitude) ||
        latitude < -90 ||
        latitude > 90 ||
        longitude < -180 ||
        longitude > 180
      ) {
        return res.status(400).json({
          success: false,
          message: "Coordonnées invalides",
        });
      }

      const reponse = await modelUtilisateur.envoyerLocalisation(
        code_utilisateur,
        latitude,
        longitude,
      );

      if (reponse) {
        return res.status(200).json(reponse);
      } else {
        return res.status(500).json({
          success: false,
          message: "Erreur serveur",
        });
      }
    } catch (error) {
      logger.error(
        `Erreur controller.utilisateurs => envoyerLocalisation erreur: ${error.message}`,
      );
      return res.status(500).json({
        success: false,
        message: "Erreur serveur",
      });
    }
  }

  //Envoyer le token FCM de l'utilisateur mobile
  static async envoyerFCMToken(req, res) {
    const fcm_token =
      req.body.fcm_token || req.body.fcm_tokens || req.body.fcmToken;
    const code_utilisateur =
      (req.user && req.user.code_utilisateur) ||
      req.body.code_utilisateur ||
      req.body.codeUtilisateur;

    if (!(fcm_token && code_utilisateur)) {
      return res.status(400).json({
        success: false,
        message: "Paramètre manquant. Veuillez vérifier tous les champs",
      });
    }

    try {
      const resultat = await modelUtilisateur.envoyerFCMToken(
        code_utilisateur,
        fcm_token,
      );

      if (resultat.success) {
        return res.status(200).json(resultat);
      }
      return res.status(400).json(resultat);
    } catch (error) {
      logger.error(
        `Erreur controller.utilisateurs => envoyerFCMToken erreur: ${error.message}`,
      );
      return res.status(500).json({
        success: false,
        message: "Erreur serveur",
      });
    }
  }
}

module.exports = controllerUtilisateur;
