const request = require("supertest");
const express = require("express");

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
const modelNewsLetters = require("../models/newsLetters");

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
