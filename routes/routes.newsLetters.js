const express = require("express");
const controllerNewsletters = require("../controllers/controller.newsLetters");
const routes = express.Router();
const { verifierIdentite } = require("../middleware/auth");

//Abonnement des utilisateurs mobiles aux pharmacies (notifications push)

/**
 * POST /api/newsLetters/abonnement
 * @summary Liste des abonnements de l'utilisateur
 * @tags NewsLetters
 * @param {string} codeUtilisateur.required - Code de l'utilisateur dont on veut la liste d'abonnements - application/json
 * @return {object} 200 - Liste des abonnements récupérée avec succès
 * @return {object} 400 - Aucun abonnement en cours
 * @return {object} 500 - Erreur serveur
 */
routes.post(
  "/abonnement",
  verifierIdentite(["codeUtilisateur", "code_utilisateur"]),
  (req, res) => {
    return controllerNewsletters.ListerAbonnementNewsletter(req, res);
  },
);

/**
 * @typedef {object} infosAbonnement
 * @property {string} codePharmacie.required - Code de la pharmacie à laquelle on veut s'abonner
 * @property {string} codeUtilisateur.required - Code de l'utilisateur qui s'abonne à la pharmacie
 */
/**
 * POST /api/newsLetters/sabonner
 * @summary S'abonner aux notifications d'une pharmacie
 * @tags NewsLetters
 * @param {infosAbonnement} request.body.required - Paramètres d'abonnement à une pharmacie
 * @return {object} 200 - Abonnement effectué avec succès
 * @return {object} 400 - Données invalides ou pharmacie introuvable
 * @return {object} 500 - Erreur serveur
 */
routes.post(
  "/sabonner",
  verifierIdentite(["codeUtilisateur", "code_utilisateur"]),
  (req, res) => {
    return controllerNewsletters.sabonner(req, res);
  },
);

/**
 * DELETE /api/newsLetters/supprimerabonnement
 * @summary Supprimer l'abonnement d'un utilisateur à une pharmacie
 * @tags NewsLetters
 * @param {infosAbonnement} request.body.required - Infos nécessaires à la suppression de l'abonnement
 * @return {object} 200 - Abonnement supprimé avec succès
 * @return {object} 400 - Abonnement introuvable
 * @return {object} 500 - Erreur serveur
 */
routes.delete(
  "/supprimerabonnement",
  verifierIdentite(["codeUtilisateur", "code_utilisateur"]),
  (req, res) => {
    return controllerNewsletters.supprimerabonnement(req, res);
  },
);

module.exports = routes;
