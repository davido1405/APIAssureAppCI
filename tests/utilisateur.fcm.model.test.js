jest.mock("../config/db_config.js", () => ({ getConnection: jest.fn() }));
jest.mock("../logger.js", () => ({
  info: jest.fn(),
  error: jest.fn(),
  debug: jest.fn(),
  http: jest.fn(),
  warn: jest.fn(),
}));
jest.mock("../config/jwt_manager.js", () => ({}));

const dataBase = require("../config/db_config.js");
const Utilisateur = require("../models/utilisateur");

function fabriquerConnexion({ utilisateurExiste = true } = {}) {
  const appels = [];
  const connexion = {
    release: jest.fn(),
    query: jest.fn(async (sql, params) => {
      appels.push({ sql: String(sql).replace(/\s+/g, " ").trim(), params });
      if (/^SELECT code_utilisateur FROM utilisateurs/i.test(sql)) {
        return [utilisateurExiste ? [{ code_utilisateur: "USER-1" }] : []];
      }
      if (/^UPDATE utilisateurs SET fcm_tokens/i.test(sql)) {
        return [{ affectedRows: 1 }];
      }
      return [[], []];
    }),
  };
  return { connexion, appels };
}

describe("modèle utilisateur - enregistrement du token FCM", () => {
  beforeEach(() => jest.clearAllMocks());

  it("enregistre le token FCM de l'utilisateur", async () => {
    const { connexion, appels } = fabriquerConnexion();
    dataBase.getConnection.mockResolvedValue(connexion);

    const reponse = await Utilisateur.envoyerFCMToken("USER-1", "token-fcm-1");

    expect(reponse.success).toBe(true);
    const miseAJour = appels.find((a) =>
      /^UPDATE utilisateurs SET fcm_tokens/i.test(a.sql),
    );
    expect(miseAJour).toBeDefined();
    expect(miseAJour.params).toEqual(["token-fcm-1", "USER-1"]);
    expect(connexion.release).toHaveBeenCalled();
  });

  it("refuse un utilisateur inconnu", async () => {
    const { connexion } = fabriquerConnexion({ utilisateurExiste: false });
    dataBase.getConnection.mockResolvedValue(connexion);

    const reponse = await Utilisateur.envoyerFCMToken("INCONNU", "token-fcm-1");

    expect(reponse.success).toBe(false);
    expect(reponse.message).toMatch(/Aucun utilisateur/i);
    expect(connexion.release).toHaveBeenCalled();
  });

  it("refuse un paramètre manquant sans ouvrir de connexion", async () => {
    const reponse = await Utilisateur.envoyerFCMToken("USER-1", "");
    expect(reponse.success).toBe(false);
    expect(dataBase.getConnection).not.toHaveBeenCalled();
  });
});
