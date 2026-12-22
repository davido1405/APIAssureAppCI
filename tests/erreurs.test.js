const request = require("supertest");
const express = require("express");

jest.mock("../logger", () => ({
  info: jest.fn(),
  error: jest.fn(),
  debug: jest.fn(),
  http: jest.fn(),
  warn: jest.fn(),
}));

const { gestionnaireErreurs } = require("../middleware/erreurs");

function appAvecErreur(status, message) {
  const app = express();
  app.get("/erreur", (req, res, next) => {
    const erreur = new Error(message);
    erreur.status = status;
    next(erreur);
  });
  app.use(gestionnaireErreurs);
  return app;
}

describe("Gestionnaire d'erreurs global", () => {
  it("masque error.message en 400", async () => {
    const res = await request(appAvecErreur(400, "détail interne sensible")).get(
      "/erreur",
    );
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ success: false, message: "Requête invalide" });
  });

  it("renvoie un message générique en 500", async () => {
    const res = await request(appAvecErreur(500, "SELECT * secret")).get(
      "/erreur",
    );
    expect(res.status).toBe(500);
    expect(res.body).toEqual({ success: false, message: "Erreur serveur" });
  });
});
