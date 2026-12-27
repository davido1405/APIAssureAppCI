jest.mock("../config/db_config.js", () => ({ getConnection: jest.fn() }));
jest.mock("../logger.js", () => ({
  info: jest.fn(),
  error: jest.fn(),
  debug: jest.fn(),
  http: jest.fn(),
  warn: jest.fn(),
}));
jest.mock("../utils/calculdistances.js", () => ({
  degreesToRadians: jest.fn(),
  distance: jest.fn(),
}));

const dataBase = require("../config/db_config.js");
const NotificationService = require("../services/NotificationService.js");
const Pharmacie = require("../models/pharmacie");

function fabriquerConnexion({ affectedRows = 1 } = {}) {
  const appels = [];
  const connexion = {
    release: jest.fn(),
    query: jest.fn(async (sql, params) => {
      const texte = String(sql).replace(/\s+/g, " ").trim();
      appels.push({ sql: texte, params });

      if (/^UPDATE pharmacie/i.test(texte)) return [{ affectedRows }];
      return [[], []];
    }),
  };
  return { connexion, appels };
}

describe("modèle pharmacie - changement de garde", () => {
  beforeEach(() => jest.clearAllMocks());
  afterEach(() => jest.restoreAllMocks());

  it("met à jour le statut de garde et libère la connexion", async () => {
    const { connexion, appels } = fabriquerConnexion();
    dataBase.getConnection.mockResolvedValue(connexion);

    const reponse = await Pharmacie.mettreAJourStatutGarde("PHARM-1", true);

    expect(reponse.success).toBe(true);
    expect(reponse.est_de_garde).toBe(true);
    const requete = appels.find((a) => /^UPDATE pharmacie/i.test(a.sql));
    expect(requete).toBeDefined();
    expect(requete.params).toContain("PHARM-1");
    expect(connexion.release).toHaveBeenCalledTimes(1);
    // Plus aucune requête newsletter / FCM ne doit être émise.
    expect(appels.some((a) => /newsletter|fcm_tokens/i.test(a.sql))).toBe(false);
  });

  it("positionne est_de_garde à 0 quand la pharmacie n'est plus de garde", async () => {
    const { connexion, appels } = fabriquerConnexion();
    dataBase.getConnection.mockResolvedValue(connexion);

    const reponse = await Pharmacie.mettreAJourStatutGarde("PHARM-1", false);

    expect(reponse.success).toBe(true);
    expect(reponse.est_de_garde).toBe(false);
    const requete = appels.find((a) => /^UPDATE pharmacie/i.test(a.sql));
    expect(requete.params[0]).toBe(false);
    expect(connexion.release).toHaveBeenCalledTimes(1);
  });

  it("retourne une erreur si la pharmacie est introuvable", async () => {
    const { connexion } = fabriquerConnexion({ affectedRows: 0 });
    dataBase.getConnection.mockResolvedValue(connexion);

    const reponse = await Pharmacie.mettreAJourStatutGarde("PHARM-X", true);

    expect(reponse.success).toBe(false);
    expect(reponse.message).toBe("Pharmacie introuvable");
    expect(connexion.release).toHaveBeenCalledTimes(1);
  });

  it("retourne une erreur et libère la connexion si la requête échoue", async () => {
    const { connexion } = fabriquerConnexion();
    connexion.query.mockRejectedValue(new Error("panne SQL"));
    dataBase.getConnection.mockResolvedValue(connexion);

    const reponse = await Pharmacie.mettreAJourStatutGarde("PHARM-1", true);

    expect(reponse.success).toBe(false);
    expect(connexion.release).toHaveBeenCalledTimes(1);
  });

  it("sollicite le service push optionnel quand Firebase est configuré", async () => {
    const { connexion } = fabriquerConnexion();
    dataBase.getConnection.mockResolvedValue(connexion);
    const notifier = jest
      .spyOn(NotificationService, "notifierChangementGarde")
      .mockResolvedValue({ success: true });

    const reponse = await Pharmacie.mettreAJourStatutGarde("PHARM-1", true);

    expect(reponse.success).toBe(true);
    expect(notifier).toHaveBeenCalledWith("PHARM-1", true);
    expect(connexion.release).toHaveBeenCalledTimes(1);
  });

  it("réussit la mise à jour même si Firebase échoue au moment du push", async () => {
    const { connexion } = fabriquerConnexion();
    dataBase.getConnection.mockResolvedValue(connexion);
    jest
      .spyOn(NotificationService, "notifierChangementGarde")
      .mockRejectedValue(new Error("Firebase indisponible"));

    const reponse = await Pharmacie.mettreAJourStatutGarde("PHARM-1", true);

    expect(reponse.success).toBe(true);
    expect(reponse.est_de_garde).toBe(true);
    expect(connexion.release).toHaveBeenCalledTimes(1);
  });
});
