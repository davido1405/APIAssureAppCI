jest.mock("../config/firebase.config.js", () => ({
  getMessaging: jest.fn(),
}));
jest.mock("../logger", () => ({
  info: jest.fn(),
  error: jest.fn(),
  debug: jest.fn(),
  http: jest.fn(),
  warn: jest.fn(),
}));

const { getMessaging } = require("../config/firebase.config.js");
const NotificationService = require("../services/NotificationService.js");

describe("NotificationService", () => {
  beforeEach(() => jest.clearAllMocks());

  it("retourne un échec sans token sans initialiser Firebase", async () => {
    const reponse = await NotificationService.envoyerNotificationMultiple(
      { titre: "Test", message: "Message" },
      [],
    );

    expect(reponse.success).toBe(false);
    expect(reponse.nb_envoyes).toBe(0);
    expect(getMessaging).not.toHaveBeenCalled();
  });

  it("envoie une notification multicast aux tokens dédupliqués", async () => {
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

  it("retourne un échec propre si Firebase n'est pas configuré", async () => {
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
});
