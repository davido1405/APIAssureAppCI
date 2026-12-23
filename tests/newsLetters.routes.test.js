const request = require("supertest");
const express = require("express");
const jwt = require("jsonwebtoken");

process.env.JWT_KEY = "cle-de-test-newsletters";
process.env.AUTH_STRICT_MODE = "true";

jest.mock("../config/db_config.js", () => ({
  query: jest.fn(),
  getConnection: jest.fn(),
}));
jest.mock("../models/newsLetters", () => ({
  ListerAbonnementNewsletter: jest.fn(),
  sabonner: jest.fn(),
  supprimerabonnement: jest.fn(),
}));
jest.mock("../logger", () => ({
  info: jest.fn(),
  error: jest.fn(),
  debug: jest.fn(),
  http: jest.fn(),
  warn: jest.fn(),
}));

const routesNewsLetters = require("../routes/routes.newsLetters");
const controllerNewsLetters = require("../controllers/controller.newsLetters");
const modelNewsLetters = require("../models/newsLetters");
const { verifierJWT } = require("../middleware/auth");

function jetonAcces(codeUtilisateur) {
  return jwt.sign(
    {
      code_utilisateur: codeUtilisateur,
      type_utilisateur: "Assuré",
      mobile: "+2250700000000",
      role: "Assuré",
    },
    process.env.JWT_KEY,
    { algorithm: "HS256", expiresIn: "15m" },
  );
}

function appAvecJWT() {
  const app = express();
  app.use(express.json());
  app.use(express.urlencoded({ extended: true }));
  app.use("/api", verifierJWT);
  app.use("/api/newsLetters", routesNewsLetters);
  return app;
}

describe("NewsLetters routes (abonnement mobile utilisateur -> pharmacie)", () => {
  const app = express();
  app.use(express.json());
  app.use(express.urlencoded({ extended: true }));
  app.use("/api/newsLetters", routesNewsLetters);

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("POST /abonnement liste les abonnements de l'utilisateur", async () => {
    modelNewsLetters.ListerAbonnementNewsletter.mockResolvedValue({
      success: true,
      data: [{ code_pharmacie: "PHARM-1" }],
    });

    const res = await request(app)
      .post("/api/newsLetters/abonnement")
      .send({ codeUtilisateur: "USER-1" });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(modelNewsLetters.ListerAbonnementNewsletter).toHaveBeenCalledWith(
      "USER-1",
    );
  });

  it("POST /sabonner abonne l'utilisateur à une pharmacie", async () => {
    modelNewsLetters.sabonner.mockResolvedValue({
      success: true,
      message: "Abonnement éffectué avec succès !",
    });

    const res = await request(app)
      .post("/api/newsLetters/sabonner")
      .send({ codePharmacie: "PHARM-1", codeUtilisateur: "USER-1" });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(modelNewsLetters.sabonner).toHaveBeenCalledWith("PHARM-1", "USER-1");
  });

  it("DELETE /supprimerabonnement supprime l'abonnement", async () => {
    modelNewsLetters.supprimerabonnement.mockResolvedValue({
      success: true,
      message: "Votre abonnement pour cette pharmacie a été supprimé avec succès !",
    });

    const res = await request(app)
      .delete("/api/newsLetters/supprimerabonnement")
      .send({ codePharmacie: "PHARM-1", codeUtilisateur: "USER-1" });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(modelNewsLetters.supprimerabonnement).toHaveBeenCalledWith(
      "PHARM-1",
      "USER-1",
    );
  });

  it("répond 500 JSON si le modèle lève une erreur", async () => {
    modelNewsLetters.sabonner.mockRejectedValue(new Error("boom"));

    const res = await request(app)
      .post("/api/newsLetters/sabonner")
      .send({ codePharmacie: "PHARM-1", codeUtilisateur: "USER-1" });

    expect(res.status).toBe(500);
    expect(res.body).toEqual({ success: false, message: "Erreur serveur" });
  });
});

describe("NewsLetters routes - contrôle d'identité avec vrai JWT", () => {
  let app;

  beforeEach(() => {
    jest.clearAllMocks();
    app = appAvecJWT();
  });

  it("refuse l'accès sans jeton", async () => {
    const res = await request(app)
      .post("/api/newsLetters/sabonner")
      .send({ codePharmacie: "PHARM-1", codeUtilisateur: "USER-1" });

    expect(res.status).toBe(401);
    expect(res.body).toEqual({
      success: false,
      message: "Token d'authentification requis",
    });
    expect(modelNewsLetters.sabonner).not.toHaveBeenCalled();
  });

  it("refuse un codeUtilisateur étranger au porteur du jeton (403)", async () => {
    const res = await request(app)
      .post("/api/newsLetters/sabonner")
      .set("Authorization", `Bearer ${jetonAcces("USER-1")}`)
      .send({ codePharmacie: "PHARM-1", codeUtilisateur: "VICTIME" });

    expect(res.status).toBe(403);
    expect(res.body).toEqual({
      success: false,
      message: "Accès non autorisé à cette ressource",
    });
    expect(modelNewsLetters.sabonner).not.toHaveBeenCalled();
  });

  it("refuse un alias code_utilisateur étranger au porteur du jeton (403)", async () => {
    const res = await request(app)
      .post("/api/newsLetters/abonnement")
      .set("Authorization", `Bearer ${jetonAcces("USER-1")}`)
      .send({ code_utilisateur: "VICTIME" });

    expect(res.status).toBe(403);
    expect(modelNewsLetters.ListerAbonnementNewsletter).not.toHaveBeenCalled();
  });

  it("refuse une requête authentifiée sans identifiant dans le corps (400)", async () => {
    const res = await request(app)
      .delete("/api/newsLetters/supprimerabonnement")
      .set("Authorization", `Bearer ${jetonAcces("USER-1")}`)
      .send({ codePharmacie: "PHARM-1" });

    expect(res.status).toBe(400);
    expect(res.body).toEqual({
      success: false,
      message: "Identifiant de l'utilisateur requis",
    });
    expect(modelNewsLetters.supprimerabonnement).not.toHaveBeenCalled();
  });

  it("accepte l'identité correcte et transmet l'utilisateur du jeton au modèle", async () => {
    modelNewsLetters.sabonner.mockResolvedValue({
      success: true,
      message: "Abonnement éffectué avec succès !",
    });

    const res = await request(app)
      .post("/api/newsLetters/sabonner")
      .set("Authorization", `Bearer ${jetonAcces("USER-1")}`)
      .send({ codePharmacie: "PHARM-1", codeUtilisateur: "USER-1" });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(modelNewsLetters.sabonner).toHaveBeenCalledWith("PHARM-1", "USER-1");
  });

  it("accepte l'alias code_utilisateur quand il correspond au jeton", async () => {
    modelNewsLetters.ListerAbonnementNewsletter.mockResolvedValue({
      success: true,
      data: [],
    });

    const res = await request(app)
      .post("/api/newsLetters/abonnement")
      .set("Authorization", `Bearer ${jetonAcces("USER-2")}`)
      .send({ code_utilisateur: "USER-2" });

    expect(res.status).toBe(200);
    expect(modelNewsLetters.ListerAbonnementNewsletter).toHaveBeenCalledWith(
      "USER-2",
    );
  });

  it("le contrôleur privilégie l'identité req.user sur le corps", async () => {
    modelNewsLetters.sabonner.mockResolvedValue({ success: true });
    const req = {
      user: { code_utilisateur: "USER-JWT" },
      body: { codePharmacie: "PHARM-1", codeUtilisateur: "VICTIME" },
    };
    const res = {
      json: jest.fn(),
      status: jest.fn(() => res),
    };

    await controllerNewsLetters.sabonner(req, res);

    expect(modelNewsLetters.sabonner).toHaveBeenCalledWith(
      "PHARM-1",
      "USER-JWT",
    );
  });
});
