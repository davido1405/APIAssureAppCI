jest.mock("../config/firebase.config.js", () => ({
  getMessaging: jest.fn(),
  estConfigure: jest.fn(),
}));
jest.mock("../config/db_config.js", () => ({
  getConnection: jest.fn(),
}));
jest.mock("../logger.js", () => ({
  info: jest.fn(),
  error: jest.fn(),
  debug: jest.fn(),
  http: jest.fn(),
  warn: jest.fn(),
}));

const { getMessaging, estConfigure } = require("../config/firebase.config.js");
const dataBase = require("../config/db_config.js");
const NotificationService = require("../services/NotificationService.js");

describe("NotificationService - Firebase optionnel", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("retourne un échec sans token sans initialiser Firebase", async () => {
    const reponse = await NotificationService.envoyerNotificationMultiple(
      { titre: "Test", message: "Message" },
      [],
    );

    expect(reponse.success).toBe(false);
    expect(reponse.nb_envoyes).toBe(0);
    expect(getMessaging).not.toHaveBeenCalled();
  });

  it("désactive proprement l'envoi multiple si Firebase n'est pas configuré", async () => {
    estConfigure.mockReturnValue(false);

    const reponse = await NotificationService.envoyerNotificationMultiple(
      { titre: "Test", message: "Message" },
      ["token-1"],
    );

    expect(reponse.success).toBe(false);
    expect(reponse.desactive).toBe(true);
    expect(reponse.message).toMatch(/indisponibles|désactiv/i);
    expect(getMessaging).not.toHaveBeenCalled();
  });

  it("désactive proprement l'envoi unique si Firebase n'est pas configuré", async () => {
    estConfigure.mockReturnValue(false);

    const reponse = await NotificationService.envoyerNotificationUnique(
      { titre: "Test", message: "Message" },
      "token-1",
    );

    expect(reponse.success).toBe(false);
    expect(reponse.desactive).toBe(true);
    expect(getMessaging).not.toHaveBeenCalled();
  });

  it("envoie une notification multicast aux tokens dédupliqués", async () => {
    estConfigure.mockReturnValue(true);
    const sendEachForMulticast = jest.fn().mockResolvedValue({
      successCount: 1,
      failureCount: 1,
      responses: [
        { success: true },
        {
          success: false,
          error: { code: "messaging/registration-token-not-registered" },
        },
      ],
    });
    getMessaging.mockReturnValue({ sendEachForMulticast });

    const reponse = await NotificationService.envoyerNotificationMultiple(
      {
        titre: "Mise à jour statut de garde",
        message: "La pharmacie Test est de garde",
        type: "Information",
        data: { code_pharmacie: "PHARM-1" },
      },
      ["token-1", " token-2 ", "token-1", ""],
    );

    expect(reponse.success).toBe(true);
    expect(reponse.nb_envoyes).toBe(2);
    expect(reponse.nb_recus).toBe(1);
    expect(reponse.nb_echecs).toBe(1);
    expect(sendEachForMulticast).toHaveBeenCalledTimes(1);
    const payload = sendEachForMulticast.mock.calls[0][0];
    expect(payload.tokens).toEqual(["token-1", "token-2"]);
    expect(payload.notification.title).toBe("Mise à jour statut de garde");
    expect(payload.data.code_pharmacie).toBe("PHARM-1");
  });

  it("retourne un échec propre si l'initialisation Firebase échoue", async () => {
    estConfigure.mockReturnValue(true);
    getMessaging.mockImplementation(() => {
      throw new Error("Service Account Firebase introuvable");
    });

    const reponse = await NotificationService.envoyerNotificationMultiple(
      { titre: "Test", message: "Message" },
      ["token-1"],
    );

    expect(reponse.success).toBe(false);
    expect(reponse.message).toMatch(/indisponibles/i);
  });

  it("envoie une notification unique", async () => {
    estConfigure.mockReturnValue(true);
    const send = jest.fn().mockResolvedValue("message-id");
    getMessaging.mockReturnValue({ send });

    const reponse = await NotificationService.envoyerNotificationUnique(
      { titre: "Test", message: "Message", type: "Information" },
      "token-1",
    );

    expect(reponse.success).toBe(true);
    expect(reponse.messageId).toBe("message-id");
    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({ token: "token-1" }),
    );
  });

  it("ne requête aucun abonné lors du changement de garde si Firebase est absent", async () => {
    estConfigure.mockReturnValue(false);

    const reponse = await NotificationService.notifierChangementGarde(
      "PHARM-1",
      true,
    );

    expect(reponse.success).toBe(false);
    expect(reponse.desactive).toBe(true);
    expect(dataBase.getConnection).not.toHaveBeenCalled();
  });

  it("notifie les abonnés historiques lorsque Firebase est configuré", async () => {
    estConfigure.mockReturnValue(true);
    const sendEachForMulticast = jest.fn().mockResolvedValue({
      successCount: 1,
      failureCount: 0,
      responses: [{ success: true }],
    });
    getMessaging.mockReturnValue({ sendEachForMulticast });
    const connexion = {
      query: jest.fn().mockResolvedValue([
        [
          { token: "token-1, token-2", nom_pharmacie: "Pharmacie Test" },
          { token: "token-2", nom_pharmacie: "Pharmacie Test" },
        ],
      ]),
      release: jest.fn(),
    };
    dataBase.getConnection.mockResolvedValue(connexion);

    const reponse = await NotificationService.notifierChangementGarde(
      "PHARM-1",
      true,
    );

    expect(reponse.success).toBe(true);
    const [sql, params] = connexion.query.mock.calls[0];
    expect(sql).toMatch(/JOIN newsletter/i);
    expect(params).toEqual(["PHARM-1"]);
    expect(sendEachForMulticast).toHaveBeenCalledWith(
      expect.objectContaining({
        tokens: ["token-1", "token-2"],
        notification: expect.objectContaining({
          title: "Mise à jour statut de garde",
        }),
      }),
    );
    expect(connexion.release).toHaveBeenCalledTimes(1);
  });

  it("échoue proprement sans lever si la requête abonnés échoue", async () => {
    estConfigure.mockReturnValue(true);
    const connexion = {
      query: jest.fn().mockRejectedValue(new Error("table newsletter absente")),
      release: jest.fn(),
    };
    dataBase.getConnection.mockResolvedValue(connexion);

    const reponse = await NotificationService.notifierChangementGarde(
      "PHARM-1",
      false,
    );

    expect(reponse.success).toBe(false);
    expect(connexion.release).toHaveBeenCalledTimes(1);
  });
});
