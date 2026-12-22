const dataBase = require("../config/db_config.js");
const logger = require("../logger.js");

class NewsLetters {
  //Lister tous les abonnements d'un utilisateur mobile
  static async ListerAbonnementNewsletter(codeUtilisateur) {
    logger.debug(`Récupération liste des abonnements aux pharmacies...`);
    if (!codeUtilisateur) {
      logger.debug(`Tentative listage d'abonnements sans code_utilisateur`);
      return {
        success: false,
        message: "Veuillez vérifier tous les champs",
      };
    }

    let connexion;
    try {
      connexion = await dataBase.getConnection();
      logger.debug(
        `Exécution de la requête pour récupération des abonnements...`,
      );
      const [abonnements] = await connexion.query(
        `SELECT n.id_newsletter,n.date_abonnement,p.code_pharmacie,p.nom_pharmacie,p.numeros_pharmacie,a.latitude,a.longitude,a.adresse_fournit,p.email_pharmacie,sp.libelle_statut as statut_pharmacie,sn.libelle_statut as statut_abonnement FROM newsletter as n INNER JOIN pharmacie as p ON p.code_pharmacie=n.code_pharmacie INNER JOIN adresse_pharmacie as a ON a.code_pharmacie=p.code_pharmacie INNER JOIN statut as sp ON sp.id_statut=p.id_statut INNER JOIN statut as sn ON sn.id_statut=n.id_statut WHERE n.code_utilisateur=?`,
        [codeUtilisateur],
      );

      logger.debug(`Fin d'exécution de la requête`);
      if (!abonnements || abonnements.length === 0) {
        logger.debug(`Aucun abonnement trouvé`);
        return {
          success: false,
          message: "Vous avez aucun abonnement en cours",
        };
      }

      logger.debug(`Liste des abonnements récupérée avec succès`);
      return {
        success: true,
        message: "Liste de vos abonnements Newsletters",
        data: abonnements,
      };
    } catch (error) {
      logger.error(
        `Erreur lors de la récupération des abonnements de l'utilisateur: ${codeUtilisateur} erreur: ${error.message}`,
      );
      return {
        success: false,
        message: "Impossible de récupérer vos abonnements",
      };
    } finally {
      if (connexion) {
        connexion.release();
      }
    }
  }

  //Souscrire à une pharmacie (abonnement mobile)
  static async sabonner(codePharmacie, codeUtilisateur) {
    logger.debug(`Abonnement à une pharmacie`);
    if (!codePharmacie || !codeUtilisateur) {
      logger.debug(
        `Tentative d'abonnement à une pharmacie sans code_utilisateur ou codePharmacie`,
      );
      return {
        success: false,
        message: "Veuillez tous les champs",
      };
    }

    let connexion;
    try {
      connexion = await dataBase.getConnection();
      await connexion.beginTransaction();

      logger.debug(
        `Vérification de l'existence du compte de l'utilisateur ${codeUtilisateur}`,
      );
      const [utilisateurs] = await connexion.query(
        "SELECT code_utilisateur FROM utilisateurs WHERE code_utilisateur=?",
        [codeUtilisateur],
      );
      if (!utilisateurs || utilisateurs.length === 0) {
        await connexion.rollback();
        logger.debug(`Aucun compte n'existe pour cet utilisateur`);
        return {
          success: false,
          message: "Veuillez vous inscrir pour pouvoir vous abonner",
        };
      }

      logger.debug(`Vérification de l'existence de la pharmacie`);
      const [pharmacies] = await connexion.query(
        "SELECT code_pharmacie FROM pharmacie WHERE code_pharmacie=?",
        [codePharmacie],
      );
      if (!pharmacies || pharmacies.length === 0) {
        await connexion.rollback();
        logger.debug(`Cette pharmacie n'existe pas`);
        return {
          success: false,
          message: "Cette pharmacie n'existe pas",
        };
      }

      logger.debug(`Vérifier si pas déjà abonné à la pharmacie`);
      const [abonnementsActifs] = await connexion.query(
        "SELECT id_newsletter FROM newsletter WHERE code_utilisateur=? AND code_pharmacie=? AND id_statut=? ORDER BY date_abonnement DESC LIMIT 1",
        [codeUtilisateur, codePharmacie, 1],
      );
      if (abonnementsActifs && abonnementsActifs.length > 0) {
        await connexion.rollback();
        logger.debug(
          `Un abonnement à cette pharmacie existe déjà pour cet utilisateur ${codeUtilisateur}`,
        );
        return {
          success: false,
          message: "Vous êtes déjà abonné à cette pharmacie",
        };
      }

      logger.debug(
        `Mise à jour du statut du dernier abonnement pour réactivation...`,
      );
      const [anciensAbonnements] = await connexion.query(
        "SELECT id_newsletter FROM newsletter WHERE code_utilisateur=? AND code_pharmacie=? AND id_statut=? ORDER BY date_abonnement DESC LIMIT 1",
        [codeUtilisateur, codePharmacie, 2],
      );

      if (anciensAbonnements && anciensAbonnements.length > 0) {
        logger.debug(`Réactivation du dernier abonnement`);
        await connexion.query(
          "UPDATE newsletter SET date_abonnement=NOW(), id_statut=? WHERE code_utilisateur=? AND code_pharmacie=? AND id_newsletter=?",
          [
            1,
            codeUtilisateur,
            codePharmacie,
            anciensAbonnements[0].id_newsletter,
          ],
        );
      } else {
        logger.debug(`Ajout de l'abonnement...`);
        await connexion.query(
          "INSERT INTO newsletter(code_utilisateur, code_pharmacie) VALUES (?, ?)",
          [codeUtilisateur, codePharmacie],
        );
      }

      await connexion.commit();
      logger.debug(`Abonnement effectué avec succès !`);
      return {
        success: true,
        message: "Abonnement éffectué avec succès !",
      };
    } catch (error) {
      if (connexion) {
        try {
          await connexion.rollback();
        } catch (rollbackError) {
          logger.error(
            `Erreur rollback abonnement : ${rollbackError.message}`,
          );
        }
      }
      logger.error(
        `Erreur lors de l'abonnement à cette pharmacie erreur: ${error.message}`,
      );
      return {
        success: false,
        message: "Impossible d'enregistrer l'abonnement",
      };
    } finally {
      if (connexion) {
        connexion.release();
      }
    }
  }

  //Supprimer l'abonnement d'un utilisateur mobile à une pharmacie
  static async supprimerabonnement(codePharmacie, codeUtilisateur) {
    logger.debug(`Suppression d'un abonnement...`);
    if (!codePharmacie || !codeUtilisateur) {
      logger.debug(
        `Tentative de suppression d'abonnement sans code_pharmacie ou code_utilisateur`,
      );
      return {
        success: false,
        message: "Veuillez vérifier tous les champs",
      };
    }

    let connexion;
    try {
      connexion = await dataBase.getConnection();

      logger.debug(`Vérification de l'existence du compte utilisateur`);
      const [utilisateurs] = await connexion.query(
        "SELECT code_utilisateur FROM utilisateurs WHERE code_utilisateur=?",
        [codeUtilisateur],
      );
      if (!utilisateurs || utilisateurs.length === 0) {
        logger.debug(`Compte utilisateur inexistant`);
        return {
          success: false,
          message: "Veuillez vous inscrir pour pouvoir vous abonner",
        };
      }

      logger.debug(`Vérification de l'existence de la pharmacie`);
      const [pharmacies] = await connexion.query(
        "SELECT code_pharmacie FROM pharmacie WHERE code_pharmacie=?",
        [codePharmacie],
      );
      if (!pharmacies || pharmacies.length === 0) {
        logger.debug(`La pharmacie n'existe pas`);
        return {
          success: false,
          message: "Cette pharmacie n'existe pas",
        };
      }

      logger.debug(
        `Vérification de l'existence d'un abonnement pour cette pharmacie... =>utilisateur: ${codeUtilisateur} pharmacie: ${codePharmacie}`,
      );
      const [abonnements] = await connexion.query(
        "SELECT id_newsletter FROM newsletter WHERE code_utilisateur=? AND code_pharmacie=?",
        [codeUtilisateur, codePharmacie],
      );
      if (!abonnements || abonnements.length === 0) {
        logger.debug(
          `Aucun abonnement trouvé pour utilisateur: ${codeUtilisateur} pharmacie: ${codePharmacie}`,
        );
        return {
          success: false,
          message: "Vous n'avez aucun abonnement en cours pour cette pharmacie",
        };
      }

      logger.debug(`Suppression de l'abonnement...`);
      await connexion.query(
        "DELETE FROM newsletter WHERE code_utilisateur=? AND code_pharmacie=?",
        [codeUtilisateur, codePharmacie],
      );
      logger.debug(`Abonnement supprimé avec succès !`);

      return {
        success: true,
        message:
          "Votre abonnement pour cette pharmacie a été supprimé avec succès !",
      };
    } catch (error) {
      logger.error(
        `Erreur lors de la suppression de l'abonnement. utilisateur: ${codeUtilisateur} pharmacie: ${codePharmacie} erreur: ${error.message}`,
      );
      return {
        success: false,
        message: "Impossible de supprimer votre abonnement réesayez plus tard",
      };
    } finally {
      if (connexion) {
        connexion.release();
      }
    }
  }
}

module.exports = NewsLetters;
