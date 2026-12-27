jest.mock("../logger", () => ({
  info: jest.fn(),
  error: jest.fn(),
  debug: jest.fn(),
  http: jest.fn(),
  warn: jest.fn(),
}));

jest.mock(
  "firebase-admin",
  () => ({
    apps: [],
    credential: { cert: jest.fn((compte) => compte) },
    initializeApp: jest.fn(),
    messaging: jest.fn(() => ({
      send: jest.fn(),
      sendEachForMulticast: jest.fn(),
    })),
  }),
  { virtual: true },
);

describe("Configuration Firebase optionnelle", () => {
  const ancienneValeur = process.env.FIREBASE_SERVICE_ACCOUNT;

  afterEach(() => {
    if (ancienneValeur === undefined) {
      delete process.env.FIREBASE_SERVICE_ACCOUNT;
    } else {
      process.env.FIREBASE_SERVICE_ACCOUNT = ancienneValeur;
    }
    jest.resetModules();
  });

  it("démarre sans Firebase : estConfigure() vaut false sans quitter le processus", () => {
    delete process.env.FIREBASE_SERVICE_ACCOUNT;
    jest.resetModules();
    const firebase = require("../config/firebase.config");

    expect(firebase.estConfigure()).toBe(false);
    expect(() => firebase.getMessaging()).toThrow(/non configuré/i);
  });

  it("tolère un FIREBASE_SERVICE_ACCOUNT invalide sans bloquer le démarrage", () => {
    process.env.FIREBASE_SERVICE_ACCOUNT = "{json-invalide";
    jest.resetModules();
    const firebase = require("../config/firebase.config");

    expect(firebase.estConfigure()).toBe(false);
    expect(() => firebase.getMessaging()).toThrow(/invalide/i);
  });

  it("initialise Firebase quand le compte de service est fourni", () => {
    process.env.FIREBASE_SERVICE_ACCOUNT = JSON.stringify({
      project_id: "gopharma-test",
      private_key: "cle-factice",
      client_email: "test@gopharma.example",
    });
    jest.resetModules();
    const admin = require("firebase-admin");
    admin.apps = [];
    admin.initializeApp.mockClear();

    const firebase = require("../config/firebase.config");

    expect(firebase.estConfigure()).toBe(true);
    expect(admin.initializeApp).toHaveBeenCalledWith({
      credential: expect.anything(),
    });
    expect(firebase.getMessaging()).toBeDefined();
  });
});
