const request = require("supertest");
const express = require("express");

// mock model utilisateur to avoid DB if required transitively
jest.mock("../models/utilisateur", () => ({
  envoyerFCMToken: jest.fn(),
  profilUtilisateur: jest.fn(),
  ajouterAssurance: jest.fn(),
  envoyerLocalisation: jest.fn(),
}));
jest.mock("../logger", () => ({ info: jest.fn(), error: jest.fn(), debug: jest.fn(), http: jest.fn(), warn: jest.fn() }));

const routesUtilisateur = require("../routes/routes.utilisateur");
const modelUtilisateur = require("../models/utilisateur");

describe("Utilisateur routes", () => {
  const app = express();
  app.use(express.json());
  app.use(express.urlencoded({ extended: true }));
  app.use("/api/utilisateur", routesUtilisateur);

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("POST /recoverPassword -> 501", async () => {
    const res = await request(app).post("/api/utilisateur/recoverPassword");
    expect(res.status).toBe(501);
    expect(res.body).toEqual({
      success: false,
      message: "Récupération du code PIN non disponible pour le moment",
    });
  });

  it("PUT /envoyerFCMT enregistre le token FCM -> 200", async () => {
    modelUtilisateur.envoyerFCMToken.mockResolvedValue({
      success: true,
      message: "FCM Tokens mis à jour avec succès !",
    });

    const res = await request(app)
      .put("/api/utilisateur/envoyerFCMT")
      .send({ code_utilisateur: "USER-1", fcm_token: "token-fcm-1" });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(modelUtilisateur.envoyerFCMToken).toHaveBeenCalledWith(
      "USER-1",
      "token-fcm-1",
    );
  });

  it("PUT /envoyerFCMT sans token -> 400", async () => {
    const res = await request(app)
      .put("/api/utilisateur/envoyerFCMT")
      .send({ code_utilisateur: "USER-1" });

    expect(res.status).toBe(400);
    expect(modelUtilisateur.envoyerFCMToken).not.toHaveBeenCalled();
  });

  it("PUT /envoyerFCMT utilisateur inconnu -> 400", async () => {
    modelUtilisateur.envoyerFCMToken.mockResolvedValue({
      success: false,
      message: "Aucun utilisateur trouvé. Veuillez vous inscrire",
    });

    const res = await request(app)
      .put("/api/utilisateur/envoyerFCMT")
      .send({ code_utilisateur: "INCONNU", fcm_token: "token-fcm-1" });

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
  });

  it("PUT /envoyerFCMT erreur modèle -> 500 JSON", async () => {
    modelUtilisateur.envoyerFCMToken.mockRejectedValue(new Error("boom"));

    const res = await request(app)
      .put("/api/utilisateur/envoyerFCMT")
      .send({ code_utilisateur: "USER-1", fcm_token: "token-fcm-1" });

    expect(res.status).toBe(500);
    expect(res.body).toEqual({ success: false, message: "Erreur serveur" });
  });
});

describe("Utilisateur routes - localisation", () => {
  const app = express();
  app.use(express.json());
  app.use(express.urlencoded({ extended: true }));
  app.use("/api/utilisateur", routesUtilisateur);

  beforeEach(() => jest.clearAllMocks());

  it.each(["/envoyerLocalisation", "/enovyerLocalisation"])(
    "PUT %s lit latitude/longitude dans le corps et non dans req.path",
    async (chemin) => {
      modelUtilisateur.envoyerLocalisation.mockResolvedValue({
        success: true,
        message: "Position envoyé",
      });

      const res = await request(app)
        .put(`/api/utilisateur${chemin}`)
        .send({
          code_utilisateur: "USER-1",
          latitude: "5.359951",
          longitude: "-4.008256",
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(modelUtilisateur.envoyerLocalisation).toHaveBeenCalledWith(
        "USER-1",
        5.359951,
        -4.008256,
      );
    },
  );

  it("PUT /envoyerLocalisation accepte l'alias codeUtilisateur", async () => {
    modelUtilisateur.envoyerLocalisation.mockResolvedValue({
      success: true,
      message: "Position envoyé",
    });

    const res = await request(app)
      .put("/api/utilisateur/envoyerLocalisation")
      .send({
        codeUtilisateur: "USER-2",
        latitude: 5.4,
        longitude: -4.0,
      });

    expect(res.status).toBe(200);
    expect(modelUtilisateur.envoyerLocalisation).toHaveBeenCalledWith(
      "USER-2",
      5.4,
      -4.0,
    );
  });

  it("PUT /envoyerLocalisation sans coordonnées -> 400 sans appeler le modèle", async () => {
    const res = await request(app)
      .put("/api/utilisateur/envoyerLocalisation")
      .send({ code_utilisateur: "USER-1" });

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(modelUtilisateur.envoyerLocalisation).not.toHaveBeenCalled();
  });

  it("PUT /envoyerLocalisation coordonnées non numériques -> 400", async () => {
    const res = await request(app)
      .put("/api/utilisateur/envoyerLocalisation")
      .send({ code_utilisateur: "USER-1", latitude: "abc", longitude: "-4" });

    expect(res.status).toBe(400);
    expect(res.body).toEqual({
      success: false,
      message: "Coordonnées invalides",
    });
    expect(modelUtilisateur.envoyerLocalisation).not.toHaveBeenCalled();
  });

  it("PUT /envoyerLocalisation coordonnées hors bornes -> 400", async () => {
    const res = await request(app)
      .put("/api/utilisateur/envoyerLocalisation")
      .send({ code_utilisateur: "USER-1", latitude: "95", longitude: "-4" });

    expect(res.status).toBe(400);
    expect(modelUtilisateur.envoyerLocalisation).not.toHaveBeenCalled();
  });

  it("PUT /envoyerLocalisation erreur modèle -> 500 JSON", async () => {
    modelUtilisateur.envoyerLocalisation.mockRejectedValue(new Error("boom"));

    const res = await request(app)
      .put("/api/utilisateur/envoyerLocalisation")
      .send({ code_utilisateur: "USER-1", latitude: "5.3", longitude: "-4" });

    expect(res.status).toBe(500);
    expect(res.body).toEqual({ success: false, message: "Erreur serveur" });
  });
});
