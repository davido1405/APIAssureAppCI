const request = require("supertest");
const express = require("express");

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
jest.mock("../config/db_config.js", () => ({
  query: jest.fn(),
  getConnection: jest.fn(),
}));
jest.mock("../logger", () => ({
  info: jest.fn(),
  error: jest.fn(),
  debug: jest.fn(),
  http: jest.fn(),
  warn: jest.fn(),
}));

const routesUtilisateur = require("../routes/routes.utilisateur");
const routesNewsLetters = require("../routes/routes.newsLetters");
const routesPharmacie = require("../routes/routes.pharmacie");
const modelUtilisateur = require("../models/utilisateur");
const modelNewsLetters = require("../models/newsLetters");
const dataBase = require("../config/db_config.js");
const {
  verifierJWT,
  verifierIdentite,
  verifierProprietairePharmacie,
  estAdmin,
  estModeStrict,
} = require("../middleware/auth");

function appAvecUtilisateur(codeUtilisateur) {
  const app = express();
  app.use(express.json());
  app.use(express.urlencoded({ extended: true }));
  app.use((req, res, next) => {
    if (codeUtilisateur) {
      req.user = {
        code_utilisateur: codeUtilisateur,
        type_utilisateur: "Gestionnaire de pharmacie",
        role: "Gestionnaire de pharmacie",
      };
    }
    next();
  });
  app.use("/api/utilisateur", routesUtilisateur);
  app.use("/api/newsLetters", routesNewsLetters);
  app.use("/api/pharmacie", routesPharmacie);
  return app;
}

describe("Sécurité des contrôles d'identité", () => {
  beforeEach(() => jest.clearAllMocks());

  it("refuse un alias codeUtilisateur visant un autre utilisateur sur envoyerFCMT", async () => {
    const app = appAvecUtilisateur("USER-1");
    const res = await request(app)
      .put("/api/utilisateur/envoyerFCMT")
      .send({ codeUtilisateur: "VICTIME", fcm_token: "token-attaquant" });

    expect(res.status).toBe(403);
    expect(modelUtilisateur.envoyerFCMToken).not.toHaveBeenCalled();
  });

  it("refuse code_utilisateur visant un autre utilisateur sur envoyerFCMT", async () => {
    const app = appAvecUtilisateur("USER-1");
    const res = await request(app)
      .put("/api/utilisateur/envoyerFCMT")
      .send({ code_utilisateur: "VICTIME", fcm_token: "token-attaquant" });

    expect(res.status).toBe(403);
    expect(modelUtilisateur.envoyerFCMToken).not.toHaveBeenCalled();
  });

  it("accepte l'utilisateur authentifié sur envoyerFCMT", async () => {
    modelUtilisateur.envoyerFCMToken.mockResolvedValue({ success: true });
    const app = appAvecUtilisateur("USER-1");
    const res = await request(app)
      .put("/api/utilisateur/envoyerFCMT")
      .send({ codeUtilisateur: "USER-1", fcm_token: "mon-token" });

    expect(res.status).toBe(200);
    expect(modelUtilisateur.envoyerFCMToken).toHaveBeenCalledWith(
      "USER-1",
      "mon-token",
    );
  });

  it("refuse un identifiant absent quand un utilisateur est authentifié", async () => {
    const app = appAvecUtilisateur("USER-1");
    const res = await request(app)
      .put("/api/utilisateur/envoyerFCMT")
      .send({ fcm_token: "mon-token" });

    expect(res.status).toBe(400);
    expect(modelUtilisateur.envoyerFCMToken).not.toHaveBeenCalled();
  });

  it("refuse l'alias code_utilisateur d'un autre utilisateur sur newsLetters", async () => {
    const app = appAvecUtilisateur("USER-1");
    const res = await request(app)
      .post("/api/newsLetters/sabonner")
      .send({ codePharmacie: "PHARM-1", code_utilisateur: "VICTIME" });

    expect(res.status).toBe(403);
    expect(modelNewsLetters.sabonner).not.toHaveBeenCalled();
  });

  it("accepte l'utilisateur authentifié sur newsLetters", async () => {
    modelNewsLetters.sabonner.mockResolvedValue({ success: true });
    const app = appAvecUtilisateur("USER-1");
    const res = await request(app)
      .post("/api/newsLetters/sabonner")
      .send({ codePharmacie: "PHARM-1", codeUtilisateur: "USER-1" });

    expect(res.status).toBe(200);
    expect(modelNewsLetters.sabonner).toHaveBeenCalledWith("PHARM-1", "USER-1");
  });

  it("refuse une localisation envoyée pour un autre utilisateur", async () => {
    const app = appAvecUtilisateur("USER-1");
    const res = await request(app)
      .put("/api/utilisateur/envoyerLocalisation")
      .send({ code_utilisateur: "VICTIME", latitude: 5.3, longitude: -4 });

    expect(res.status).toBe(403);
    expect(modelUtilisateur.envoyerLocalisation).not.toHaveBeenCalled();
  });

  it("accepte la localisation de l'utilisateur authentifié", async () => {
    modelUtilisateur.envoyerLocalisation.mockResolvedValue({
      success: true,
      message: "Position envoyé",
    });
    const app = appAvecUtilisateur("USER-1");
    const res = await request(app)
      .put("/api/utilisateur/envoyerLocalisation")
      .send({ codeUtilisateur: "USER-1", latitude: 5.3, longitude: -4 });

    expect(res.status).toBe(200);
    expect(modelUtilisateur.envoyerLocalisation).toHaveBeenCalledWith(
      "USER-1",
      5.3,
      -4,
    );
  });

  it("refuse des alias contradictoires", async () => {
    const app = appAvecUtilisateur("USER-1");
    const res = await request(app)
      .put("/api/utilisateur/envoyerFCMT")
      .send({
        code_utilisateur: "USER-1",
        codeUtilisateur: "VICTIME",
        fcm_token: "x",
      });

    expect(res.status).toBe(403);
    expect(modelUtilisateur.envoyerFCMToken).not.toHaveBeenCalled();
  });

  it("refuse de créer une pharmacie pour un autre code_gerant", async () => {
    const app = appAvecUtilisateur("USER-1");
    const res = await request(app)
      .post("/api/pharmacie/ajouterPharmacie")
      .send({ code_gerant: "VICTIME" });

    expect(res.status).toBe(403);
  });

  it("laisse passer la création de pharmacie pour son propre code_gerant", async () => {
    const app = appAvecUtilisateur("USER-1");
    const res = await request(app)
      .post("/api/pharmacie/ajouterPharmacie")
      .send({ code_gerant: "USER-1" });

    expect(res.status).toBe(400);
  });

  it.each([["Admin"], ["admin"], ["Administrateur"]])(
    "estAdmin accepte le rôle %s",
    async (role) => {
      const app = express();
      app.use((req, res, next) => {
        req.user = { code_utilisateur: "ADMIN-1", type_utilisateur: role };
        next();
      });
      app.get("/admin", estAdmin, (req, res) => res.json({ success: true }));

      const res = await request(app).get("/admin");
      expect(res.status).toBe(200);
    },
  );

  it("estAdmin refuse un utilisateur non administrateur", async () => {
    const app = express();
    app.use((req, res, next) => {
      req.user = {
        code_utilisateur: "USER-1",
        type_utilisateur: "Gestionnaire de pharmacie",
      };
      next();
    });
    app.get("/admin", estAdmin, (req, res) => res.json({ success: true }));

    const res = await request(app).get("/admin");
    expect(res.status).toBe(403);
  });

  it("force le mode strict en production même si AUTH_STRICT_MODE=false", async () => {
    const ancienEnv = process.env.NODE_ENV;
    const ancienStrict = process.env.AUTH_STRICT_MODE;
    process.env.NODE_ENV = "production";
    process.env.AUTH_STRICT_MODE = "false";
    try {
      expect(estModeStrict()).toBe(true);
      const app = express();
      app.get("/protege", verifierJWT, (req, res) =>
        res.json({ success: true }),
      );
      const res = await request(app).get("/protege");
      expect(res.status).toBe(401);
    } finally {
      process.env.NODE_ENV = ancienEnv;
      process.env.AUTH_STRICT_MODE = ancienStrict;
    }
  });

  it("autorise le mode compatibilité uniquement hors production", () => {
    const ancienEnv = process.env.NODE_ENV;
    const ancienStrict = process.env.AUTH_STRICT_MODE;
    process.env.NODE_ENV = "development";
    process.env.AUTH_STRICT_MODE = "false";
    try {
      expect(estModeStrict()).toBe(false);
    } finally {
      process.env.NODE_ENV = ancienEnv;
      process.env.AUTH_STRICT_MODE = ancienStrict;
    }
  });

  it("verifierProprietairePharmacie refuse sans code pharmacie", async () => {
    const app = express();
    app.use(express.json());
    app.use((req, res, next) => {
      req.user = { code_utilisateur: "USER-1" };
      next();
    });
    app.put(
      "/test",
      verifierProprietairePharmacie("code_pharmacie"),
      (req, res) => res.json({ success: true }),
    );

    const res = await request(app).put("/test").send({});
    expect(res.status).toBe(400);
    expect(dataBase.query).not.toHaveBeenCalled();
  });

  it("verifierProprietairePharmacie refuse une pharmacie d'un autre gérant", async () => {
    dataBase.query.mockResolvedValue([[]]);
    const app = express();
    app.use(express.json());
    app.use((req, res, next) => {
      req.user = { code_utilisateur: "USER-1" };
      next();
    });
    app.put(
      "/test",
      verifierProprietairePharmacie("code_pharmacie"),
      (req, res) => res.json({ success: true }),
    );

    const res = await request(app)
      .put("/test")
      .send({ code_pharmacie: "PHARM-AUTRE" });
    expect(res.status).toBe(403);
    expect(dataBase.query).toHaveBeenCalledWith(
      "SELECT 1 FROM utilisateur_gerant WHERE code_utilisateur = ? AND code_pharmacie = ? LIMIT 1",
      ["USER-1", "PHARM-AUTRE"],
    );
  });
});
