const express = require("express");

const modelPharmacie = require("../models/pharmacie");
const { analyserCoordonnees } = require("../utils/coordonnees");

const ImageManagement = require("../services/UploadImages");
const e = require("express");
const logger = require("../logger");
const { error } = require("winston");

class controllerPharmacie {
  //Récupérer le profile de la pharmacie
  static async profilPharmacie(req, res) {
    try {
      const code_gerant =
        (req.user && req.user.code_utilisateur) || req.body.code_gerant;
      const reponse = await modelPharmacie.profilPharmacie(code_gerant);
      return res.json(reponse);
    } catch (error) {
      logger.error(
        `Erreur controller.pharmacie => profilPharmacie erreur: ${error.message}`,
      );
      return res.status(500).json({ success: false, message: "Erreur serveur" });
    }
  }
  //Ajouter une assurance à la liste d'assurance acceptée
  static async ajouterAssurance(req, res) {
    try {
      const { codePharmacie, liste_assurance } = req.body;
      const reponse = await modelPharmacie.ajouterAssurance(
        codePharmacie,
        liste_assurance,
      );
      return res.json(reponse);
    } catch (error) {
      logger.error(
        `Erreur controller.pharmacie => ajouterAssurance erreur: ${error.message}`,
      );
      return res.status(500).json({ success: false, message: "Erreur serveur" });
    }
  }
  //Rechercher une pharmacie
  static async rechercherPharmacie(req, res) {
    try {
      const { terme_saisi, longitude, latitude } = req.query;
      const reponse = await modelPharmacie.rechercherPharmacie(
        terme_saisi,
        longitude,
        latitude,
      );
      return res.json(reponse);
    } catch (error) {
      logger.error(
        `Erreur controller.pharmacie => rechercherPharmacie erreur: ${error.message}`,
      );
      return res.status(500).json({ success: false, message: "Erreur serveur" });
    }
  }
  //Récupérer toutes les pharmacies
  static async toutePharmacies(req, res) {
    try {
      let limits;
      if (req.query && req.query.limits !== undefined) {
        const parsed = parseInt(req.query.limits, 10);
        if (Number.isInteger(parsed) && parsed > 0) {
          limits = parsed;
        }
      }
      const reponse = await modelPharmacie.toutePharmacies(limits);
      return res.json(reponse);
    } catch (error) {
      logger.error(
        `Erreur controller.pharmacie => toutePharmacie erreur: ${error.message}`,
      );
      return res.status(500).json({ success: false, message: "Erreur serveur" });
    }
  }

  //Ajouter une pharmacie
  static async ajouterPharmacie(req, res) {
    try {
      console.log("=== DONNÉES REÇUES ===");
      logger.debug(`Corps et fichier reçus (clés): ${Object.keys(req.body || {}).join(",")} ; fichier: ${req.file ? req.file.size + " octets" : "aucun"}`);

      const {
        code_gerant,
        nom_pharmacie,
        numero_pharmacie,
        email_pharmacie,
        ville_pharmacie,
        adresse_fournit,
        horaires_en_semaine,
        horaires_samedi,
        horaires_dimanche,
        horraires_ouverture,
        latitudePharmacie,
        longitudePharmacie,
        liste_assurance_accepte,
      } = req.body;

      logger.info(
        `Ajout d'une nouvelle pharmacie... => pharmacie: ${nom_pharmacie} date: ${new Date().toISOString()} origine: ${req.hostname}`,
      );

      // ✅ Validation AVANT upload.
      //    L'identité du gérant, les champs de base et la position GPS de la
      //    pharmacie sont exigés. La photo et l'email restent facultatifs.
      const champsManquants = [];
      if (!code_gerant) champsManquants.push("code_gerant");
      if (!nom_pharmacie) champsManquants.push("nom_pharmacie");
      if (!numero_pharmacie) champsManquants.push("numero_pharmacie");
      if (!ville_pharmacie) champsManquants.push("ville_pharmacie");
      if (!adresse_fournit) champsManquants.push("adresse_fournit");

      if (champsManquants.length > 0) {
        logger.info(
          `Tentative d'ajout d'une pharmacie avec des informations manquante => champs: ${champsManquants.join(",")} origine: ${req.hostname}`,
        );
        return res.status(400).json({
          success: false,
          message: "Tous les champs requis doivent être remplis",
          failed_fields: champsManquants,
        });
      }

      // ✅ Email facultatif, mais validé s'il est fourni
      const emailNormalise = String(email_pharmacie || "").trim();
      if (emailNormalise) {
        const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
        if (!emailRegex.test(emailNormalise)) {
          return res.status(400).json({
            success: false,
            message: "Format d'email invalide",
          });
        }
      }

      // ✅ Coordonnées GPS obligatoires et situées en Côte d'Ivoire
      const analysePosition = analyserCoordonnees(
        latitudePharmacie,
        longitudePharmacie,
      );
      if (analysePosition.statut !== "ok") {
        logger.info(
          `Tentative d'ajout d'une pharmacie avec des coordonnées invalides => statut: ${analysePosition.statut} origine: ${req.hostname}`,
        );
        return res.status(400).json({
          success: false,
          message: analysePosition.message,
          failed_fields: ["latitudePharmacie", "longitudePharmacie"],
        });
      }
      const { latitude, longitude } = analysePosition;

      // ✅ Parser les assurances (facultatif : tableau vide par défaut)
      let assurances = [];
      if (
        liste_assurance_accepte !== undefined &&
        liste_assurance_accepte !== null &&
        String(liste_assurance_accepte).trim() !== ""
      ) {
        try {
          assurances = JSON.parse(liste_assurance_accepte);
          console.log("✅ Assurances parsées:", assurances);
        } catch (e) {
          console.error("❌ Erreur parsing assurances:", e);
          return res.status(400).json({
            success: false,
            message: "Format des assurances invalide",
          });
        }

        if (!Array.isArray(assurances)) {
          return res.status(400).json({
            success: false,
            message: "Format des assurances invalide",
          });
        }
      }

      // ✅ Upload vers Cloudinary
      let photo_pharmacie = null;

      if (req.file && req.file.buffer) {
        logger.info(
          `Uploading photo de pharmacie vers cloudinary... => pharmacie: ${nom_pharmacie}`,
        );
        try {
          const fileName = `PHARM-${Date.now()}-${code_gerant}`;
          console.log("📤 Upload vers Cloudinary...");

          const uploadResult = await ImageManagement.uploadFromBuffer(
            req.file.buffer,
            fileName,
          );

          photo_pharmacie = uploadResult.secure_url;
          logger.info(
            `Photo uploadé avec succès => pharmacie: ${nom_pharmacie} nom_fichier: ${fileName}`,
          );
        } catch (uploadError) {
          logger.warn(
            `Echec uploading photo => pharmacie: ${nom_pharmacie} cause: ${uploadError.message}`,
          );
          console.error("❌ Erreur upload Cloudinary:", uploadError);
          return res.status(500).json({
            success: false,
            message: "Erreur lors de l'upload de la photo",
            error:
              process.env.NODE_ENV === "development"
                ? uploadError.message
                : undefined,
          });
        }
      } else {
        console.log("⚠️ Aucune photo fournie ou buffer manquant");
      }

      // ✅ Horaires : « Fermée » par défaut si non renseignés
      const horaireSemaine = horaires_en_semaine || "Fermée";
      const horaireSamedi = horaires_samedi || "Fermée";
      const horaireDimanche = horaires_dimanche || "Fermée";

      console.log("=== COORDONNÉES ===");
      console.log("Latitude:", latitude);
      console.log("Longitude:", longitude);

      console.log("=== AVANT APPEL MODÈLE ===");
      console.log("photo_pharmacie:", photo_pharmacie);
      console.log("latitude:", latitude);
      console.log("longitude:", longitude);

      // ✅ Appeler le modèle
      console.log("=== APPEL MODÈLE ===");
      const reponse = await modelPharmacie.ajouterPharmacie(
        code_gerant,
        nom_pharmacie,
        photo_pharmacie,
        numero_pharmacie,
        horaireSemaine,
        horaireSamedi,
        horaireDimanche,
        latitude, // ✅ Nombre validé (Côte d'Ivoire)
        longitude, // ✅ Nombre validé (Côte d'Ivoire)
        ville_pharmacie,
        adresse_fournit,
        emailNormalise || null,
        assurances,
      );

      console.log("=== RÉPONSE MODÈLE ===");
      console.log(reponse);

      return res.status(reponse.success ? 201 : 400).json(reponse);
    } catch (error) {
      logger.error(
        `Erreur controller.pharmacie => ajouterPharmacie erreur: ${error.message}`,
      );
      return res.status(500).json({
        success: false,
        message: "Erreur serveur",
        error:
          process.env.NODE_ENV === "development" ? error.message : undefined,
      });
    }
  }

  //Mettre à jour infos pharmacie

  static async modifierPharmacie(req, res) {
    try {
      console.log("=== MODIFICATION PHARMACIE ===");
      logger.debug(`Corps et fichier reçus (clés): ${Object.keys(req.body || {}).join(",")} ; fichier: ${req.file ? req.file.size + " octets" : "aucun"}`);

      const {
        code_pharmacie,
        nom_pharmacie,
        numero_pharmacie,
        email_pharmacie,
        ville_pharmacie,
        adresse_fournit,
        horaires_en_semaine,
        horaires_samedi,
        horaires_dimanche,
        latitudePharmacie,
        longitudePharmacie,
        liste_assurance_accepte,
      } = req.body;

      // ✅ Validation du code pharmacie (obligatoire)
      if (!code_pharmacie) {
        logger.info(`Code pharmacie manquant: ${req.hostname}`);
        return res.status(400).json({
          success: false,
          message: "Code pharmacie manquant",
        });
      }

      // ✅ Coordonnées GPS optionnelles à la modification, mais validées si
      //    fournies : les deux valeurs sont exigées et doivent être en Côte
      //    d'Ivoire (pas de (0,0) ni de valeurs aberrantes).
      const latitudeFournie =
        latitudePharmacie !== undefined &&
        latitudePharmacie !== null &&
        String(latitudePharmacie).trim() !== "";
      const longitudeFournie =
        longitudePharmacie !== undefined &&
        longitudePharmacie !== null &&
        String(longitudePharmacie).trim() !== "";

      let latitude;
      let longitude;
      if (latitudeFournie || longitudeFournie) {
        const analysePosition = analyserCoordonnees(
          latitudePharmacie,
          longitudePharmacie,
        );
        if (analysePosition.statut !== "ok") {
          return res.status(400).json({
            success: false,
            message: analysePosition.message,
          });
        }
        latitude = analysePosition.latitude;
        longitude = analysePosition.longitude;
      }

      // ✅ Parser les assurances si présentes
      let assurances = null;
      if (liste_assurance_accepte) {
        try {
          assurances = JSON.parse(liste_assurance_accepte);
          console.log("✅ Assurances parsées:", assurances);
        } catch (e) {
          console.error("❌ Erreur parsing assurances:", e);
          return res.status(400).json({
            success: false,
            message: "Format des assurances invalide",
          });
        }
      } else {
        logger.info(
          `Pas de nouvelle(s) assurance(s) acceptée(s) => pharmacie: ${code_pharmacie} origin: ${req.hostname}`,
        );
      }

      // ✅ Upload photo si présente
      let photo_pharmacie = null;

      if (req.file && req.file.buffer) {
        try {
          const fileName = `PHARM-${Date.now()}-${code_pharmacie}`;
          console.log("📤 Upload vers Cloudinary...");

          const uploadResult = await ImageManagement.uploadFromBuffer(
            req.file.buffer,
            fileName,
          );

          photo_pharmacie = uploadResult.secure_url;
          console.log("✅ Photo uploadée:", photo_pharmacie);
        } catch (uploadError) {
          console.error("❌ Erreur upload Cloudinary:", uploadError);
          return res.status(500).json({
            success: false,
            message: "Erreur lors de l'upload de la photo",
            error:
              process.env.NODE_ENV === "development"
                ? uploadError.message
                : undefined,
          });
        }
      } else {
        console.log("⚠️ Aucune nouvelle photo fournie");
      }

      console.log("=== COORDONNÉES ===");
      console.log("Latitude:", latitude);
      console.log("Longitude:", longitude);

      console.log("=== AVANT APPEL MODÈLE ===");

      const debut = Date.now();
      logger.info(
        `Mise à jour profile... => pharmacie: ${code_pharmacie} date: ${new Date().toISOString()}`,
      );
      // ✅ Appeler le modèle
      const reponse = await modelPharmacie.modifierPharmacie(
        code_pharmacie,
        nom_pharmacie,
        photo_pharmacie, // Peut être null
        numero_pharmacie,
        horaires_en_semaine,
        horaires_samedi,
        horaires_dimanche,
        latitude, // Peut être undefined
        longitude, // Peut être undefined
        ville_pharmacie,
        adresse_fournit,
        email_pharmacie,
        assurances, // Peut être null
      );

      console.log("=== RÉPONSE MODÈLE ===");
      console.log(reponse);

      const duree = Date.now() - debut;

      if (reponse.success) {
        logger.info(
          `Profil pharmacie mis à jour avec succès =>pharmacie: ${code_pharmacie} temps_execution=${duree}`,
        );
      } else {
        logger.info(
          `Impossible de mettre à jour le profil de la pharmacie =>pharmacie: ${code_pharmacie} temps_execution=${duree}`,
        );
      }
      return res.status(reponse.success ? 200 : 400).json(reponse);
    } catch (error) {
      logger.error(
        `Erreur controller.pharmacie => modifierPharmacie erreur: ${error.message}`,
      );
      return res.status(500).json({
        success: false,
        message: "Erreur serveur",
        error:
          process.env.NODE_ENV === "development" ? error.message : undefined,
      });
    }
  }

  //Modifier statut de garde

  static async mettreAJourStatutGarde(req, res) {
    try {
      const { code_pharmacie, est_de_garde } = req.body;

      console.log("=== CONTROLLER: STATUT GARDE ===");
      logger.debug(`Corps reçu (clés): ${Object.keys(req.body || {}).join(",")}`);

      // ✅ Validation
      if (!code_pharmacie) {
        return res.status(400).json({
          success: false,
          message: "Code pharmacie requis",
        });
      }

      if (typeof est_de_garde !== "boolean") {
        return res.status(400).json({
          success: false,
          message: "est_de_garde doit être un boolean",
        });
      }

      // ✅ Appeler le modèle
      const resultat = await modelPharmacie.mettreAJourStatutGarde(
        code_pharmacie,
        est_de_garde,
      );

      console.log("Résultat modèle:", resultat);

      // ✅ IMPORTANT : Retourner la réponse au client
      const statusCode = resultat.success ? 200 : 400;
      return res.status(statusCode).json(resultat);
    } catch (error) {
      logger.error(
        `Erreur controller.pharmacie => mettreAJourStatutGarde erreur: ${error.message}`,
      );
      return res.status(500).json({
        success: false,
        message: "Erreur serveur",
        error:
          process.env.NODE_ENV === "development" ? error.message : undefined,
      });
    }
  }
}
module.exports = controllerPharmacie;
