const express = require("express");
const request = require("supertest");
const {
  normaliserNumero,
  creerLimiteursConnexion,
} = require("../middleware/rateLimitConnexion");

function creerApp(options) {
  const app = express();
  app.use(express.json());
  const { limiteurConnexionIP, limiteurConnexionIdentite } =
    creerLimiteursConnexion(options);
  app.post(
    "/api/utilisateur/connexion",
    limiteurConnexionIP,
    limiteurConnexionIdentite,
    (req, res) => {
      // Comportement réel de l'API : échec de connexion en HTTP 200.
      res.status(200).json({
        success: false,
        message: "Identifiants incorrects.",
      });
    },
  );
  return app;
}

describe("Rate-limit de connexion adapté aux IP partagées", () => {
  it("normalise les formats de numéro", () => {
    expect(normaliserNumero("+225 07-01.02.03.04")).toBe("2250701020304");
    expect(normaliserNumero("00225 0701020304")).toBe("2250701020304");
    expect(normaliserNumero("+2250701020304")).toBe("2250701020304");
    expect(normaliserNumero("")).toBe("");
    expect(normaliserNumero(null)).toBe("");
    expect(normaliserNumero(undefined)).toBe("");
  });

  it("ne bloque pas des utilisateurs différents derrière une même IP partagée", async () => {
    const app = creerApp();
    for (let i = 0; i < 15; i += 1) {
      const res = await request(app)
        .post("/api/utilisateur/connexion")
        .send({ numeroUtilisateur: `+22507000000${String(i).padStart(2, "0")}`, codePinUtilisateur: "0000" });
      expect(res.status).toBe(200);
    }
  });

  it("bloque un même numéro après 10 tentatives, même en HTTP 200", async () => {
    const app = creerApp();
    const formats = [
      "+2250701020304",
      "002250701020304",
      "+225 07 01 02 03 04",
      "+225-07-01-02-03-04",
      "+225.07.01.02.03.04",
    ];

    for (let i = 0; i < 10; i += 1) {
      const res = await request(app)
        .post("/api/utilisateur/connexion")
        .send({
          numeroUtilisateur: formats[i % formats.length],
          codePinUtilisateur: "0000",
        });
      expect(res.status).toBe(200);
    }

    const bloque = await request(app)
      .post("/api/utilisateur/connexion")
      .send({
        numeroUtilisateur: "+2250701020304",
        codePinUtilisateur: "0000",
      });
    expect(bloque.status).toBe(429);
    expect(bloque.body.success).toBe(false);

    const autre = await request(app)
      .post("/api/utilisateur/connexion")
      .send({
        numeroUtilisateur: "+2250709999999",
        codePinUtilisateur: "0000",
      });
    expect(autre.status).toBe(200);
  });

  it("applique un plafond IP large aux requêtes sans numéro ou multi-comptes", async () => {
    const app = creerApp({ maxIp: 5, maxIdentite: 10 });

    for (let i = 0; i < 4; i += 1) {
      const res = await request(app)
        .post("/api/utilisateur/connexion")
        .send({ codePinUtilisateur: "0000" });
      expect(res.status).toBe(200);
    }
    const cinquieme = await request(app)
      .post("/api/utilisateur/connexion")
      .send({ codePinUtilisateur: "0000" });
    expect(cinquieme.status).toBe(200);

    const bloque = await request(app)
      .post("/api/utilisateur/connexion")
      .send({ numeroUtilisateur: "+2250701111111", codePinUtilisateur: "0000" });
    expect(bloque.status).toBe(429);
  });

  it("répond 429 avec le format d'erreur standard", async () => {
    const app = creerApp({ maxIp: 100, maxIdentite: 1 });
    await request(app)
      .post("/api/utilisateur/connexion")
      .send({ numeroUtilisateur: "+2250701020304", codePinUtilisateur: "0000" });

    const res = await request(app)
      .post("/api/utilisateur/connexion")
      .send({ numeroUtilisateur: "+2250701020304", codePinUtilisateur: "0000" });

    expect(res.status).toBe(429);
    expect(res.body).toEqual({
      success: false,
      message:
        "Trop de tentatives de connexion. Veuillez réessayer dans quelques minutes.",
    });
  });
});
