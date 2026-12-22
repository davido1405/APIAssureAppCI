const modelNewsletter = require("../models/newsLetters");
const logger = require("../logger");

class controllerNewsletters {
  //Récupérer la liste des abonnements d'un utilisateur mobile
  static async ListerAbonnementNewsletter(req, res) {
    try {
      const codeUtilisateur =
        (req.user && req.user.code_utilisateur) ||
        req.body.codeUtilisateur ||
        req.body.code_utilisateur;
      const reponse =
        await modelNewsletter.ListerAbonnementNewsletter(codeUtilisateur);
      return res.json(reponse);
    } catch (error) {
      logger.error(
        `Erreur controller.newsLetters => ListerAbonnementNewsletter erreur: ${error.message}`,
      );
      return res.status(500).json({
        success: false,
        message: "Erreur serveur",
      });
    }
  }

  //Souscrire à une pharmacie
  static async sabonner(req, res) {
    try {
      const codePharmacie =
        req.body.codePharmacie || req.body.code_pharmacie;
      const codeUtilisateur =
        (req.user && req.user.code_utilisateur) ||
        req.body.codeUtilisateur ||
        req.body.code_utilisateur;
      const reponse = await modelNewsletter.sabonner(
        codePharmacie,
        codeUtilisateur,
      );
      return res.json(reponse);
    } catch (error) {
      logger.error(
        `Erreur controller.newsLetters => sabonner erreur: ${error.message}`,
      );
      return res.status(500).json({
        success: false,
        message: "Erreur serveur",
      });
    }
  }

  //Supprimer l'abonnement
  static async supprimerabonnement(req, res) {
    try {
      const codePharmacie =
        req.body.codePharmacie || req.body.code_pharmacie;
      const codeUtilisateur =
        (req.user && req.user.code_utilisateur) ||
        req.body.codeUtilisateur ||
        req.body.code_utilisateur;
      const reponse = await modelNewsletter.supprimerabonnement(
        codePharmacie,
        codeUtilisateur,
      );
      return res.json(reponse);
    } catch (error) {
      logger.error(
        `Erreur controller.newsLetters => supprimerabonnement erreur: ${error.message}`,
      );
      return res.status(500).json({
        success: false,
        message: "Erreur serveur",
      });
    }
  }
}

module.exports = controllerNewsletters;
