jest.mock("../config/db_config.js", () => ({ getConnection: jest.fn() }));
jest.mock("../logger.js", () => ({
  info: jest.fn(),
  error: jest.fn(),
  debug: jest.fn(),
  http: jest.fn(),
  warn: jest.fn(),
}));

const dataBase = require("../config/db_config.js");
const NewsLetters = require("../models/newsLetters");

function fabriquerConnexion(reponses = {}) {
  const appels = [];
  const connexion = {
    beginTransaction: jest.fn().mockResolvedValue(),
    commit: jest.fn().mockResolvedValue(),
    rollback: jest.fn().mockResolvedValue(),
    release: jest.fn(),
    query: jest.fn(async (sql, params) => {
      const texte = String(sql).replace(/\s+/g, " ").trim();
      appels.push({ sql: texte, params });

      if (reponses[sql]) return reponses[sql](appels.length);
      if (/^SELECT code_utilisateur FROM utilisateurs/i.test(texte)) {
        return [[{ code_utilisateur: "USER-1" }]];
      }
      if (/^SELECT code_pharmacie FROM pharmacie/i.test(texte)) {
        return [[{ code_pharmacie: "PHARM-1" }]];
      }
      if (/^SELECT id_newsletter FROM newsletter/i.test(texte)) {
        if (params && params[2] === 1) return [[]];
        if (params && params[2] === 2) return [[]];
        return [[]];
      }
      if (/^SELECT n\.id_newsletter/i.test(texte)) {
        return [[{ id_newsletter: 1, code_pharmacie: "PHARM-1" }]];
      }
      return [[], []];
    }),
  };
  return { connexion, appels };
}

describe("modèle newsLetters - abonnement mobile à une pharmacie", () => {
  beforeEach(() => jest.clearAllMocks());

  it("abonne un utilisateur à une pharmacie (nouvel abonnement)", async () => {
    const { connexion, appels } = fabriquerConnexion();
    dataBase.getConnection.mockResolvedValue(connexion);

    const reponse = await NewsLetters.sabonner("PHARM-1", "USER-1");

    expect(reponse.success).toBe(true);
    const insertion = appels.find((a) => /^INSERT INTO newsletter/i.test(a.sql));
    expect(insertion).toBeDefined();
    expect(insertion.sql).toMatch(/code_utilisateur, code_pharmacie/i);
    expect(insertion.params).toEqual(["USER-1", "PHARM-1"]);
    expect(connexion.commit).toHaveBeenCalled();
    expect(connexion.release).toHaveBeenCalled();
  });

  it("réactive un ancien abonnement inactif au lieu d'en créer un doublon", async () => {
    const { connexion, appels } = fabriquerConnexion();
    connexion.query.mockImplementation(async (sql, params) => {
      const texte = String(sql).replace(/\s+/g, " ").trim();
      appels.push({ sql: texte, params });
      if (/^SELECT code_utilisateur FROM utilisateurs/i.test(texte)) {
        return [[{ code_utilisateur: "USER-1" }]];
      }
      if (/^SELECT code_pharmacie FROM pharmacie/i.test(texte)) {
        return [[{ code_pharmacie: "PHARM-1" }]];
      }
      if (/^SELECT id_newsletter FROM newsletter/i.test(texte)) {
        if (params[2] === 1) return [[]];
        if (params[2] === 2) return [[{ id_newsletter: 42 }]];
      }
      return [[], []];
    });
    dataBase.getConnection.mockResolvedValue(connexion);

    const reponse = await NewsLetters.sabonner("PHARM-1", "USER-1");

    expect(reponse.success).toBe(true);
    const reactivation = appels.find((a) => /^UPDATE newsletter/i.test(a.sql));
    expect(reactivation).toBeDefined();
    expect(reactivation.params).toEqual([1, "USER-1", "PHARM-1", 42]);
    expect(appels.find((a) => /^INSERT INTO newsletter/i.test(a.sql))).toBeUndefined();
    expect(connexion.commit).toHaveBeenCalled();
  });

  it("refuse un abonnement déjà actif", async () => {
    const { connexion } = fabriquerConnexion();
    connexion.query.mockImplementation(async (sql, params) => {
      const texte = String(sql).replace(/\s+/g, " ").trim();
      if (/^SELECT code_utilisateur FROM utilisateurs/i.test(texte)) {
        return [[{ code_utilisateur: "USER-1" }]];
      }
      if (/^SELECT code_pharmacie FROM pharmacie/i.test(texte)) {
        return [[{ code_pharmacie: "PHARM-1" }]];
      }
      if (/^SELECT id_newsletter FROM newsletter/i.test(texte)) {
        if (params[2] === 1) return [[{ id_newsletter: 7 }]];
        return [[]];
      }
      return [[], []];
    });
    dataBase.getConnection.mockResolvedValue(connexion);

    const reponse = await NewsLetters.sabonner("PHARM-1", "USER-1");

    expect(reponse.success).toBe(false);
    expect(reponse.message).toBe("Vous êtes déjà abonné à cette pharmacie");
    expect(connexion.rollback).toHaveBeenCalled();
    expect(connexion.release).toHaveBeenCalled();
  });

  it("refuse une pharmacie inexistante", async () => {
    const { connexion } = fabriquerConnexion();
    connexion.query.mockImplementation(async (sql) => {
      const texte = String(sql).replace(/\s+/g, " ").trim();
      if (/^SELECT code_utilisateur FROM utilisateurs/i.test(texte)) {
        return [[{ code_utilisateur: "USER-1" }]];
      }
      if (/^SELECT code_pharmacie FROM pharmacie/i.test(texte)) return [[]];
      return [[], []];
    });
    dataBase.getConnection.mockResolvedValue(connexion);

    const reponse = await NewsLetters.sabonner("PHARM-X", "USER-1");

    expect(reponse.success).toBe(false);
    expect(reponse.message).toBe("Cette pharmacie n'existe pas");
    expect(connexion.rollback).toHaveBeenCalled();
  });

  it("liste les abonnements avec les informations pharmacie", async () => {
    const { connexion } = fabriquerConnexion();
    dataBase.getConnection.mockResolvedValue(connexion);

    const reponse = await NewsLetters.ListerAbonnementNewsletter("USER-1");

    expect(reponse.success).toBe(true);
    expect(reponse.data).toHaveLength(1);
    expect(reponse.data[0].code_pharmacie).toBe("PHARM-1");
    expect(connexion.release).toHaveBeenCalled();
  });

  it("supprime un abonnement existant", async () => {
    const { connexion, appels } = fabriquerConnexion();
    connexion.query.mockImplementation(async (sql, params) => {
      const texte = String(sql).replace(/\s+/g, " ").trim();
      appels.push({ sql: texte, params });
      if (/^SELECT code_utilisateur FROM utilisateurs/i.test(texte)) {
        return [[{ code_utilisateur: "USER-1" }]];
      }
      if (/^SELECT code_pharmacie FROM pharmacie/i.test(texte)) {
        return [[{ code_pharmacie: "PHARM-1" }]];
      }
      if (/^SELECT id_newsletter FROM newsletter/i.test(texte)) {
        return [[{ id_newsletter: 3 }]];
      }
      return [[], []];
    });
    dataBase.getConnection.mockResolvedValue(connexion);

    const reponse = await NewsLetters.supprimerabonnement("PHARM-1", "USER-1");

    expect(reponse.success).toBe(true);
    const suppression = appels.find((a) => /^DELETE FROM newsletter/i.test(a.sql));
    expect(suppression).toBeDefined();
    expect(suppression.params).toEqual(["USER-1", "PHARM-1"]);
    expect(connexion.release).toHaveBeenCalled();
  });

  it("refuse la suppression quand la pharmacie ou l'utilisateur manque", async () => {
    const reponse = await NewsLetters.supprimerabonnement("PHARM-1", undefined);
    expect(reponse.success).toBe(false);
    expect(dataBase.getConnection).not.toHaveBeenCalled();
  });
});
