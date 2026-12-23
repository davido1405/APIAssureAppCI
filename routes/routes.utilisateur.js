const express = require("express");

const routes = express.Router();

const controllerUtilisateur = require("../controllers/controller.utilisateurs");
const logger = require("../logger");
const { verifierIdentite } = require("../middleware/auth");

/**
 * @typedef {object} informationInscription
 * @property {string} nomUtilisateur.required -Nom de l'utilisateur
 * @property {string} prenomUtilisateur.required -Prenom de l'utilisateur
 * @property {string} numeroUtilisateur.required -Numéro de téléphone de l'utilisateur
 * @property {string} codePinUtilisateur.required -Code pin de l'utilisateur
 * @property {string} type_utilisateur.required -Numéro de téléphone de l'utilisateur
 * @property {string} assuranceUtilisateur -Nom de l'assurance de l'utilisateur
 * @property {string} ville_utilisateur.required -Ville de résidence de l'utilisateur
 * @property {string} adresseUtilisateur -Adresse que l'utilisateur fourni
 */
//Inscription utilisateur
/**
 * POST /api/utilisateur/inscription
 * @summary Inscription utilisateur
 * @tags Utilisateur
 * @param {informationInscription} request.body.required -paramètre de requete
 * @return {object} 201 - Utilisateur créé avec succès
 * @return {object} 400 - Données invalides
 * @return {object} 409 - Utilisateur déjà existant
 * @return {object} 500 - Erreur serveur
 */
routes.post("/inscription", (req, res) => {
  return controllerUtilisateur.inscription(req, res);
});

//Connexion utilisateur
/**
 * @typedef {object} connexionInfos
 * @property {string} numeroUtilisateur.required -Numéro de téléphone de l'utilisateur pour la connexion
 * @property {string} codePinUtilisateur.required -Code pin utilisateur pour la connexion
 */
/**
 * POST /api/utilisateur/connexion
 * @summary Connexion utilisateur
 * @tags Utilisateur
 * @param {connexionInfos} request.body.required -Paramètre de requete
 * @return {object} 201 - Utilisateur connecté avec succès
 * @return {object} 400 - Données invalides
 * @return {object} 409 - Utilisateur introuvable
 * @return {object} 500 - Erreur serveur
 */
routes.post("/connexion", (req, res) => {
  return controllerUtilisateur.connexion(req, res);
});

/**
 * POST /api/utilisateur/deconnexion
 * @summary Révoquer le refresh token (déconnexion)
 * @tags Utilisateur
 * @param {string} refresh_token.required - Jeton de rafraîchissement à révoquer
 * @return {object} 200 - Déconnexion effectuée
 */
routes.post("/deconnexion", (req, res) => {
  return controllerUtilisateur.deconnexion(req, res);
});

/**
 * @typedef {object} refreshInfos
 * @property {string} refresh_token.required - Jeton de rafraîchissement reçu à la connexion
 */
/**
 * POST /api/utilisateur/refresh
 * @summary Renouveler le jeton d'accès
 * @tags Utilisateur
 * @param {refreshInfos} request.body.required - Jeton de rafraîchissement
 * @return {object} 200 - Nouveaux jetons (jwt_tokens, refresh_token, expires_in)
 * @return {object} 400 - Jeton manquant
 * @return {object} 401 - Jeton invalide ou expiré
 * @return {object} 503 - Renouvellement momentanément indisponible
 */
routes.post("/refresh", (req, res) => {
  return controllerUtilisateur.refresh(req, res);
});

/**
 * @typedef {object} InfoSession -Profil de l'utilisateur
 * @property {string} nomUtilisateur -Nom de l'utilisateur
 * @property {string} prenomUtilisateur -Prenom de l'utilisateur
 * @property {string} numeroUtilisateur -Numéro de l'utilisateur
 * @property {string} typeUtilisateur -Le type d'utilisateur qu'il est
 * @property {string} nomAssurance -Le nom de l'assurance de l'utilisateur
 * @property {string} adresseUtilisateur -Adresse de l'utilisateur
 * @property {string} ville_utilisateur - Ville de résidence de l'utilisateur
 * @property {string} jeton_jwt -Jeton JWT pour la sécurisation des requetes
 */
/**
 * POST /api/utilisateur/profilutilisateur
 * @summary Profil utilisateur
 * @tags Utilisateur
 * @param {string} code_utilisateur.required - Code de l'utilisateur dont on veut le profil
 * @return {InfoSession} 201 - Profil utilisateur obtenu avec succès
 * @return {object} 400 - Données invalides
 * @return {object} 409 - Profil utilisateur introuvable
 * @return {object} 500 - Erreur serveur
 *
 */
routes.post("/profilutilisateur", verifierIdentite("code_utilisateur"), (req, res) => {
  return controllerUtilisateur.profilUtilisateur(req, res);
});
//Envoyer la position
/**
 * @typedef {object} infosLocalisation
 * @property {string} code_utilisateur.required - Code de l'utilisateur qui envoie sa position
 * @property {number} latitude.required - Latitude de la position (corps JSON/form)
 * @property {number} longitude.required - Longitude de la position (corps JSON/form)
 */
/**
 * PUT /api/utilisateur/enovyerLocalisation
 * @summary Envoyer position utilisateur (alias historique)
 * @tags Utilisateur
 * @param {infosLocalisation} request.body.required - Code utilisateur, latitude et longitude
 * @return {object} 200 - Position envoyee avec succes
 * @return {object} 400 - Impossible d'envoyer la position
 * @return {object} 500 - Erreur serveur
 */
routes.put(
  "/enovyerLocalisation",
  verifierIdentite(["code_utilisateur", "codeUtilisateur"]),
  (req, res) => {
    return controllerUtilisateur.envoyerLocalisation(req, res);
  },
);

// Alias correct (faute historique conservee pour compatibilite)
routes.put(
  "/envoyerLocalisation",
  verifierIdentite(["code_utilisateur", "codeUtilisateur"]),
  (req, res) => {
    return controllerUtilisateur.envoyerLocalisation(req, res);
  },
);
//Récupérer mot de passe
/**
 * POST /api/utilisateur/recoverpassword
 * @summary Récupérer le mot passe
 * @tags Utilisateur
 * @param {string} numeros_utilisateur.required -Numéro envoyer pour vérifier qui récupère le mot de passe
 * @return {object} 201 - Numéros vérifié avec succès
 * @return {object} 400 - Données invalides
 * @return {object} 409 - Utilisateur introuvable
 * @return {object} 500 - Erreur serveur
 */
routes.post("/recoverPassword", (req, res) => {
  return res.status(501).json({
    success: false,
    message: "Récupération du code PIN non disponible pour le moment",
  });
});

//ajouter assurances de l'utilisateur
/**
 * @typedef {object} informationAjoutAssuranceUtilisateur
 * @property {string} codeUtilisateur.required - Code de l'utilisateur dont on ajoute la liste d'assurance
 * @property {array<string>} liste_assurance.required - Liste des assurances qu'on veut ajouter à la liste d'assurance de l'utilisateur
 */
/**
 * POST /api/utilisateur/ajouterAssurance
 * @summary Ajouter une assurance à un utilisateur
 * @tags Utilisateur
 * @param {informationAjoutAssuranceUtilisateur} request.body.required - Informations d'ajout d'assurance
 * @return {object} 201 - Assurance ajouté avec succès
 * @return {object} 400 - Impossible d'ajouter les assurances
 * @return {object} 500 - Erreur serveur
 */
routes.post("/ajouterAssurance", verifierIdentite("codeUtilisateur"), (req, res) => {
  return controllerUtilisateur.ajouterAssurance(req, res);
});

//Envoyer le token FCM de l'utilisateur mobile
/**
 * @typedef {object} envoyerFCMTBody
 * @property {string} fcm_token.required - Le FCM Token de l'utilisateur
 * @property {string} code_utilisateur.required - Code de l'utilisateur dont on veut mettre à jour le FCM token
 */
/**
 * PUT /api/utilisateur/envoyerFCMT
 * @summary Envoyer le FCM token pour les notifications push
 * @tags Utilisateur
 * @param {envoyerFCMTBody} request.body.required - FCM token et code utilisateur
 * @return {object} 200 - FCM Token envoyé avec succès
 * @return {object} 400 - Impossible de trouver l'utilisateur ou paramètre manquant
 * @return {object} 500 - Erreur serveur
 */
routes.put(
  "/envoyerFCMT",
  verifierIdentite(["code_utilisateur", "codeUtilisateur"]),
  (req, res) => {
    return controllerUtilisateur.envoyerFCMToken(req, res);
  },
);

module.exports = routes;
