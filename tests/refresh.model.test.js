process.env.JWT_KEY = "cle-de-test-refresh-modele";
process.env.JWT_REFRESH_KEY = "cle-refresh-modele-test";

jest.mock("../config/db_config.js", () => ({
  query: jest.fn(),
  getConnection: jest.fn(),
}));
jest.mock("../logger.js", () => ({
  info: jest.fn(),
  error: jest.fn(),
  debug: jest.fn(),
  http: jest.fn(),
  warn: jest.fn(),
}));

const crypto = require("crypto");
const dataBase = require("../config/db_config.js");
const jwtManager = require("../config/jwt_manager");
const Utilisateur = require("../models/utilisateur");

function preparerConnexionUtilisateur() {
  const connexion = {
    query: jest.fn().mockResolvedValue([[{ code_utilisateur: "USER-1" }]]),
    release: jest.fn(),
  };
  dataBase.getConnection.mockResolvedValue(connexion);
  return connexion;
}

describe("Modèle utilisateur - renouvellement avec révocation persistée", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jwtManager.reinitialiserRevoques();
  });

  it("refuse un refresh token révoqué en base après redémarrage", async () => {
    const token = jwtManager.generateurRefreshToken(
      "USER-1",
      "Assuré",
      "+2250700000000",
    );
    const empreinte = crypto.createHash("sha256").update(token).digest("hex");
    dataBase.query.mockImplementation(async (sql, params) => {
      if (/^SELECT 1 FROM jetons_revoques/i.test(sql)) {
        return [params[0] === empreinte ? [{ 1: 1 }] : []];
      }
      return [[]];
    });
    const connexion = preparerConnexionUtilisateur();

    const reponse = await Utilisateur.rafraichirSession(token);

    expect(reponse.success).toBe(false);
    expect(reponse.http_status).toBe(401);
    expect(dataBase.getConnection).not.toHaveBeenCalled();
    expect(connexion.query).not.toHaveBeenCalled();
  });

  it("renouvelle la session d'un refresh token non révoqué", async () => {
    const token = jwtManager.generateurRefreshToken(
      "USER-1",
      "Assuré",
      "+2250700000000",
    );
    dataBase.query.mockResolvedValue([[]]);
    const connexion = preparerConnexionUtilisateur();

    const reponse = await Utilisateur.rafraichirSession(token);

    expect(reponse.success).toBe(true);
    expect(reponse.data.jwt_tokens).toBeTruthy();
    expect(reponse.data.refresh_token).toBeTruthy();
    expect(connexion.query).toHaveBeenCalledWith(
      "SELECT code_utilisateur FROM utilisateurs WHERE code_utilisateur = ?",
      ["USER-1"],
    );
    expect(connexion.release).toHaveBeenCalled();
  });

  it("retourne 503 si la base des révocations est indisponible", async () => {
    const token = jwtManager.generateurRefreshToken(
      "USER-1",
      "Assuré",
      "+2250700000000",
    );
    dataBase.query.mockRejectedValue(new Error("connexion perdue"));
    preparerConnexionUtilisateur();

    const reponse = await Utilisateur.rafraichirSession(token);

    expect(reponse.success).toBe(false);
    expect(reponse.http_status).toBe(503);
    expect(dataBase.getConnection).not.toHaveBeenCalled();
  });
});
