jest.mock("../config/db_config.js", () => ({ getConnection: jest.fn() }));
jest.mock("../logger.js", () => ({
  info: jest.fn(),
  error: jest.fn(),
  debug: jest.fn(),
  http: jest.fn(),
  warn: jest.fn(),
}));
jest.mock("../services/NotificationService.js", () => ({
  envoyerNotificationMultiple: jest.fn(),
}));
jest.mock("../utils/calculdistances.js", () => ({
  degreesToRadians: jest.fn(),
  distance: jest.fn(),
}));

const dataBase = require("../config/db_config.js");
const NotificationService = require("../services/NotificationService.js");
const Pharmacie = require("../models/pharmacie");

function fabriquerConnexion({ affectedRows = 1, abonnes = [] } = {}) {
  const appels = [];
  const connexion = {
    release: jest.fn(),
    query: jest.fn(async (sql, params) => {
      const texte = String(sql).replace(/\s+/g, " ").trim();
      appels.push({ sql: texte, params });

      if (/^UPDATE pharmacie/i.test(texte)) return [{ affectedRows }];
      if (/FROM utilisateurs u/i.test(texte) && /newsletter/i.test(texte)) {
        return [abonnes];
      }
      return [[], []];
    }),
  };
  return { connexion, appels };
}

describe("modèle pharmacie - notifications push au changement de garde", () => {
  beforeEach(() => jest.clearAllMocks());

  it("notifie les abonnés mobiles quand la pharmacie passe de garde", async () => {
    const { connexion, appels } = fabriquerConnexion({
      abonnes: [
        { token: "token-1, token-2", nom_pharmacie: "Pharmacie Test" },
        { token: "token-2, token-3", nom_pharmacie: "Pharmacie Test" },
      ],
    });
    dataBase.getConnection.mockResolvedValue(connexion);
    NotificationService.envoyerNotificationMultiple.mockResolvedValue({
      success: true,
      nb_envoyes: 4,
      nb_recus: 4,
    });

    const reponse = await Pharmacie.mettreAJourStatutGarde("PHARM-1", true);

    expect(reponse.success).toBe(true);
    expect(reponse.est_de_garde).toBe(true);

    const requeteAbonnes = appels.find(
      (a) => /FROM utilisateurs u/i.test(a.sql) && /newsletter/i.test(a.sql),
    );
    expect(requeteAbonnes).toBeDefined();
    expect(requeteAbonnes.sql).toMatch(/n\.id_statut = 1/i);
    expect(requeteAbonnes.sql).toMatch(/u\.fcm_tokens IS NOT NULL/i);
    expect(requeteAbonnes.params).toEqual(["PHARM-1"]);

    expect(NotificationService.envoyerNotificationMultiple).toHaveBeenCalledWith(
      expect.objectContaining({
        titre: "Mise à jour statut de garde",
        message: "La pharmacie Pharmacie Test est actuellement de garde",
        type: "Information",
        data: { code_pharmacie: "PHARM-1", est_de_garde: "true" },
      }),
      ["token-1", "token-2", "token-3"],
    );
    expect(connexion.release).toHaveBeenCalled();
  });

  it("adapte le message quand la pharmacie n'est plus de garde", async () => {
    const { connexion } = fabriquerConnexion({
      abonnes: [{ token: "token-1", nom_pharmacie: "Pharmacie Test" }],
    });
    dataBase.getConnection.mockResolvedValue(connexion);
    NotificationService.envoyerNotificationMultiple.mockResolvedValue({
      success: true,
    });

    const reponse = await Pharmacie.mettreAJourStatutGarde("PHARM-1", false);

    expect(reponse.success).toBe(true);
    expect(
      NotificationService.envoyerNotificationMultiple.mock.calls[0][0].message,
    ).toBe("La pharmacie Pharmacie Test n'est plus de garde");
    expect(
      NotificationService.envoyerNotificationMultiple.mock.calls[0][0].data
        .est_de_garde,
    ).toBe("false");
  });

  it("ne notifie personne s'il n'y a aucun abonné", async () => {
    const { connexion } = fabriquerConnexion({ abonnes: [] });
    dataBase.getConnection.mockResolvedValue(connexion);

    const reponse = await Pharmacie.mettreAJourStatutGarde("PHARM-1", true);

    expect(reponse.success).toBe(true);
    expect(NotificationService.envoyerNotificationMultiple).not.toHaveBeenCalled();
  });

  it("réussit la mise à jour même si l'envoi push échoue", async () => {
    const { connexion } = fabriquerConnexion({
      abonnes: [{ token: "token-1", nom_pharmacie: "Pharmacie Test" }],
    });
    dataBase.getConnection.mockResolvedValue(connexion);
    NotificationService.envoyerNotificationMultiple.mockRejectedValue(
      new Error("Firebase indisponible"),
    );

    const reponse = await Pharmacie.mettreAJourStatutGarde("PHARM-1", true);

    expect(reponse.success).toBe(true);
    expect(connexion.release).toHaveBeenCalled();
  });

  it("retourne une erreur si la pharmacie est introuvable", async () => {
    const { connexion } = fabriquerConnexion({ affectedRows: 0 });
    dataBase.getConnection.mockResolvedValue(connexion);

    const reponse = await Pharmacie.mettreAJourStatutGarde("PHARM-X", true);

    expect(reponse.success).toBe(false);
    expect(reponse.message).toBe("Pharmacie introuvable");
    expect(NotificationService.envoyerNotificationMultiple).not.toHaveBeenCalled();
    expect(connexion.release).toHaveBeenCalled();
  });
});
