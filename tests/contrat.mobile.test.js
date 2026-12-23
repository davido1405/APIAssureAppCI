const request = require("supertest");
const express = require("express");
const jwt = require("jsonwebtoken");

process.env.JWT_KEY = "cle-de-test-contrat-mobile";
process.env.AUTH_STRICT_MODE = "true";

jest.mock("../config/db_config.js", () => ({
  query: jest.fn(),
  getConnection: jest.fn(),
}));
jest.mock("../models/utilisateur", () => ({
  envoyerFCMToken: jest.fn(),
  profilUtilisateur: jest.fn(),
  ajouterAssurance: jest.fn(),
  envoyerLocalisation: jest.fn(),
  rafraichirSession: jest.fn(),
}));
jest.mock("../models/newsLetters", () => ({
  ListerAbonnementNewsletter: jest.fn(),
  sabonner: jest.fn(),
  supprimerabonnement: jest.fn(),
}));
jest.mock("../models/pharmacie", () => ({
  ajouterPharmacie: jest.fn(),
  modifierPharmacie: jest.fn(),
  mettreAJourStatutGarde: jest.fn(),
  profilPharmacie: jest.fn(),
  ajouterAssurance: jest.fn(),
  rechercherPharmacie: jest.fn(),
  toutePharmacies: jest.fn(),
}));
jest.mock("../services/UploadImages", () => ({
  uploadFromBuffer: jest.fn(),
}));
jest.mock("../logger", () => ({
  info: jest.fn(),
  error: jest.fn(),
  debug: jest.fn(),
  http: jest.fn(),
  warn: jest.fn(),
}));

const { verifierJWT } = require("../middleware/auth");
const routesUtilisateur = require("../routes/routes.utilisateur");
const routesNewsLetters = require("../routes/routes.newsLetters");
const routesPharmacie = require("../routes/routes.pharmacie");
const modelUtilisateur = require("../models/utilisateur");
const modelNewsLetters = require("../models/newsLetters");
const modelPharmacie = require("../models/pharmacie");

function jetonAcces(codeUtilisateur, options = {}) {
  return jwt.sign(
    {
      code_utilisateur: codeUtilisateur,
      type_utilisateur: "Gestionnaire de pharmacie",
      mobile: "+2250701020304",
      role: "Gestionnaire de pharmacie",
      ...options,
    },
    process.env.JWT_KEY,
    { algorithm: "HS256", expiresIn: "15m" },
  );
}

function creerAppMobile() {
  const app = express();
  app.use(express.json());
  app.use(express.urlencoded({ extended: true }));
  app.use("/api", verifierJWT);
  app.use("/api/utilisateur", routesUtilisateur);
  app.use("/api/newsLetters", routesNewsLetters);
  app.use("/api/pharmacie", routesPharmacie);
  return app;
}

function corpsPharmacieValide(overrides = {}) {
  return {
    code_gerant: "GERANT001",
    nom_pharmacie: "Pharmacie du Contrat",
    numero_pharmacie: "0102030405",
    email_pharmacie: "contact@pharmacie.ci",
    ville_pharmacie: "Abidjan",
    adresse_fournit: "Cocody, Rue 12",
    horaires_en_semaine: "08:00-18:00",
    horaires_samedi: "08:00-13:00",
    horaires_dimanche: "Fermé",
    latitudePharmacie: "5.359951",
    longitudePharmacie: "-4.008256",
    liste_assurance_accepte: JSON.stringify(["NSIA"]),
    ...overrides,
  };
}

describe("Contrat API avec l'application mobile (JWT, GPS, erreurs)", () => {
  let app;

  beforeEach(() => {
    jest.clearAllMocks();
    app = creerAppMobile();
  });

  it("refuse une route protégée sans jeton avec le format d'erreur attendu", async () => {
    const res = await request(app)
      .put("/api/utilisateur/envoyerFCMT")
      .send({ code_utilisateur: "USER-1", fcm_token: "token-fcm" });

    expect(res.status).toBe(401);
    expect(res.body).toEqual({
      success: false,
      message: "Token d'authentification requis",
    });
  });

  it("refuse un jeton invalide ou expiré avec le format d'erreur attendu", async () => {
    const res = await request(app)
      .put("/api/utilisateur/envoyerFCMT")
      .set("Authorization", "Bearer jeton.invalide.signature")
      .send({ code_utilisateur: "USER-1", fcm_token: "token-fcm" });

    expect(res.status).toBe(403);
    expect(res.body).toEqual({
      success: false,
      message: "Token invalide ou expiré",
    });
  });

  it("refuse un refresh token sur une route protégée", async () => {
    const refreshToken = jetonAcces("USER-1", { type: "refresh" });
    const res = await request(app)
      .put("/api/utilisateur/envoyerFCMT")
      .set("Authorization", `Bearer ${refreshToken}`)
      .send({ code_utilisateur: "USER-1", fcm_token: "token-fcm" });

    expect(res.status).toBe(403);
    expect(modelUtilisateur.envoyerFCMToken).not.toHaveBeenCalled();
  });

  it("accepte le jeton d'accès mobile sur envoyerFCMT", async () => {
    modelUtilisateur.envoyerFCMToken.mockResolvedValue({
      success: true,
      message: "FCM Tokens mis à jour avec succès !",
    });

    const res = await request(app)
      .put("/api/utilisateur/envoyerFCMT")
      .set("Authorization", `Bearer ${jetonAcces("USER-1")}`)
      .send({ code_utilisateur: "USER-1", fcm_token: "token-fcm" });

    expect(res.status).toBe(200);
    expect(modelUtilisateur.envoyerFCMToken).toHaveBeenCalledWith(
      "USER-1",
      "token-fcm",
    );
  });

  it("refuse l'usurpation d'identité sur les abonnements mobile -> pharmacie", async () => {
    const res = await request(app)
      .post("/api/newsLetters/sabonner")
      .set("Authorization", `Bearer ${jetonAcces("USER-1")}`)
      .send({ codePharmacie: "PHARM-1", codeUtilisateur: "VICTIME" });

    expect(res.status).toBe(403);
    expect(modelNewsLetters.sabonner).not.toHaveBeenCalled();
  });

  it("accepte un abonnement mobile légitime avec le codeUtilisateur du jeton", async () => {
    modelNewsLetters.sabonner.mockResolvedValue({
      success: true,
      message: "Abonnement éffectué avec succès !",
    });

    const res = await request(app)
      .post("/api/newsLetters/sabonner")
      .set("Authorization", `Bearer ${jetonAcces("USER-1")}`)
      .send({ codePharmacie: "PHARM-1", codeUtilisateur: "USER-1" });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      success: true,
      message: "Abonnement éffectué avec succès !",
    });
    expect(modelNewsLetters.sabonner).toHaveBeenCalledWith("PHARM-1", "USER-1");
  });

  it("crée une pharmacie lorsque le gérant fournit une position GPS valide en Côte d'Ivoire", async () => {
    modelPharmacie.ajouterPharmacie.mockResolvedValue({
      success: true,
      message: "Pharmacie ajoutée avec succès",
    });

    const res = await request(app)
      .post("/api/pharmacie/ajouterPharmacie")
      .set("Authorization", `Bearer ${jetonAcces("GERANT001")}`)
      .field(corpsPharmacieValide());

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(modelPharmacie.ajouterPharmacie).toHaveBeenCalledWith(
      "GERANT001",
      "Pharmacie du Contrat",
      null,
      "0102030405",
      "08:00-18:00",
      "08:00-13:00",
      "Fermé",
      5.359951,
      -4.008256,
      "Abidjan",
      "Cocody, Rue 12",
      "contact@pharmacie.ci",
      ["NSIA"],
    );
  });

  it("refuse la création d'une pharmacie sans coordonnées GPS", async () => {
    const corps = corpsPharmacieValide();
    delete corps.latitudePharmacie;
    delete corps.longitudePharmacie;

    const res = await request(app)
      .post("/api/pharmacie/ajouterPharmacie")
      .set("Authorization", `Bearer ${jetonAcces("GERANT001")}`)
      .field(corps);

    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/Position requise/i);
    expect(modelPharmacie.ajouterPharmacie).not.toHaveBeenCalled();
  });

  it("refuse la création d'une pharmacie avec des coordonnées hors Côte d'Ivoire", async () => {
    const res = await request(app)
      .post("/api/pharmacie/ajouterPharmacie")
      .set("Authorization", `Bearer ${jetonAcces("GERANT001")}`)
      .field(
        corpsPharmacieValide({
          latitudePharmacie: "-38",
          longitudePharmacie: "69",
        }),
      );

    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/Côte d'Ivoire/);
    expect(modelPharmacie.ajouterPharmacie).not.toHaveBeenCalled();
  });

  it("refuse la création d'une pharmacie pour un autre gérant", async () => {
    const res = await request(app)
      .post("/api/pharmacie/ajouterPharmacie")
      .set("Authorization", `Bearer ${jetonAcces("GERANT001")}`)
      .field(corpsPharmacieValide({ code_gerant: "GERANT-AUTRE" }));

    expect(res.status).toBe(403);
    expect(modelPharmacie.ajouterPharmacie).not.toHaveBeenCalled();
  });

  it("ne divulgue aucun détail interne lors d'une erreur serveur pharmacie", async () => {
    modelPharmacie.ajouterPharmacie.mockRejectedValue(
      new Error("detail interne secret"),
    );

    const res = await request(app)
      .post("/api/pharmacie/ajouterPharmacie")
      .set("Authorization", `Bearer ${jetonAcces("GERANT001")}`)
      .field(corpsPharmacieValide());

    expect(res.status).toBe(500);
    expect(res.body).toEqual({ success: false, message: "Erreur serveur" });
    expect(JSON.stringify(res.body)).not.toContain("detail interne secret");
  });

  it("ne divulgue aucun détail interne lors d'une erreur serveur utilisateur", async () => {
    modelUtilisateur.envoyerFCMToken.mockRejectedValue(
      new Error("detail interne base"),
    );

    const res = await request(app)
      .put("/api/utilisateur/envoyerFCMT")
      .set("Authorization", `Bearer ${jetonAcces("USER-1")}`)
      .send({ code_utilisateur: "USER-1", fcm_token: "token-fcm" });

    expect(res.status).toBe(500);
    expect(res.body).toEqual({ success: false, message: "Erreur serveur" });
    expect(JSON.stringify(res.body)).not.toContain("detail interne base");
  });
});
