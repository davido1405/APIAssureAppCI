jest.mock("../config/db_config.js", () => ({
  getConnection: jest.fn(),
  query: jest.fn(),
}));
jest.mock("../logger.js", () => ({
  info: jest.fn(),
  error: jest.fn(),
  debug: jest.fn(),
  http: jest.fn(),
  warn: jest.fn(),
}));

const dataBase = require("../config/db_config.js");
const Utilisateur = require("../models/utilisateur");

function fabriquerConnexion({
  utilisateurExiste = true,
  echecUpdate = null,
} = {}) {
  const appels = [];
  const connexion = {
    beginTransaction: jest.fn().mockResolvedValue(),
    commit: jest.fn().mockResolvedValue(),
    rollback: jest.fn().mockResolvedValue(),
    release: jest.fn(),
    query: jest.fn(async (sql, params) => {
      appels.push({ sql: String(sql).replace(/\s+/g, " ").trim(), params });
      if (/^SELECT code_utilisateur FROM utilisateurs/i.test(sql)) {
        return [utilisateurExiste ? [{ code_utilisateur: "USER-1" }] : []];
      }
      if (/^UPDATE adresse_utilisateur/i.test(sql)) {
        if (echecUpdate) throw echecUpdate;
        return [{ affectedRows: 1 }];
      }
      return [[], []];
    }),
  };
  return { connexion, appels };
}

describe("Modèle utilisateur - envoyerLocalisation", () => {
  beforeEach(() => jest.clearAllMocks());

  it("met à jour adresse_utilisateur avec une requête UPDATE valide", async () => {
    const { connexion, appels } = fabriquerConnexion();
    dataBase.getConnection.mockResolvedValue(connexion);

    const reponse = await Utilisateur.envoyerLocalisation(
      "USER-1",
      5.359951,
      -4.008256,
    );

    expect(reponse).toEqual({ success: true, message: "Position envoyé" });
    const maj = appels.find((a) => /^UPDATE adresse_utilisateur/i.test(a.sql));
    expect(maj).toBeDefined();
    expect(maj.sql).toBe(
      "UPDATE adresse_utilisateur SET latitude=?,longitude=? WHERE code_utilisateur=?",
    );
    expect(maj.params).toEqual([5.359951, -4.008256, "USER-1"]);
    expect(connexion.beginTransaction).toHaveBeenCalled();
    expect(connexion.commit).toHaveBeenCalled();
    expect(connexion.rollback).not.toHaveBeenCalled();
    expect(connexion.release).toHaveBeenCalled();
  });

  it("annule la transaction et refuse un utilisateur inconnu", async () => {
    const { connexion } = fabriquerConnexion({ utilisateurExiste: false });
    dataBase.getConnection.mockResolvedValue(connexion);

    const reponse = await Utilisateur.envoyerLocalisation("INCONNU", 5.3, -4);

    expect(reponse.success).toBe(false);
    expect(connexion.rollback).toHaveBeenCalled();
    expect(connexion.commit).not.toHaveBeenCalled();
    expect(connexion.release).toHaveBeenCalled();
  });

  it("annule la transaction si la mise à jour échoue", async () => {
    const { connexion } = fabriquerConnexion({
      echecUpdate: new Error("boom"),
    });
    dataBase.getConnection.mockResolvedValue(connexion);

    const reponse = await Utilisateur.envoyerLocalisation("USER-1", 5.3, -4);

    expect(reponse.success).toBe(false);
    expect(connexion.rollback).toHaveBeenCalled();
    expect(connexion.release).toHaveBeenCalled();
  });
});
