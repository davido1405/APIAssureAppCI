const fs = require("fs");
const os = require("os");
const path = require("path");

function chargerDb(env) {
  jest.resetModules();
  const anciens = { ...process.env };
  const mysql = require("mysql2");
  const pool = {
    on: jest.fn(),
    getConnection: jest.fn((cb) => cb(null, { release: jest.fn() })),
    promise: jest.fn(() => ({ query: jest.fn() })),
  };
  const spy = jest.spyOn(mysql, "createPool").mockReturnValue(pool);
  try {
    Object.assign(process.env, env);
    require("../config/db_config.js");
    return spy.mock.calls[0][0];
  } finally {
    spy.mockRestore();
    process.env = anciens;
  }
}

describe("Configuration MySQL sécurisée et adaptée aux hébergeurs gratuits", () => {
  const envBase = {
    NODE_ENV: "development",
    MYSQLHOST: "localhost",
    MYSQLPORT: "3306",
    MYSQLUSER: "app",
    MYSQL_PASSWORD: "secret-dedie",
    MYSQL_ROOT_PASSWORD: "root-secret",
    MYSQL_DATABASE: "apiassureappci",
    MYSQL_SSL: "false",
    MYSQL_SSL_CA: "",
  };

  afterEach(() => jest.restoreAllMocks());

  it("désactive les requêtes multiples", () => {
    const options = chargerDb(envBase);
    expect(options.multipleStatements).toBe(false);
  });

  it("utilise l'utilisateur dédié et MYSQL_PASSWORD en priorité", () => {
    const options = chargerDb(envBase);
    expect(options.user).toBe("app");
    expect(options.password).toBe("secret-dedie");
  });

  it("limite le pool à 5 connexions par défaut", () => {
    const options = chargerDb(envBase);
    expect(options.connectionLimit).toBe(5);
    expect(options.maxIdle).toBe(5);
    expect(options.waitForConnections).toBe(true);
  });

  it("accepte MYSQL_CONNECTION_LIMIT dans la borne 1..20", () => {
    expect(
      chargerDb({ ...envBase, MYSQL_CONNECTION_LIMIT: "10" }).connectionLimit,
    ).toBe(10);
    expect(
      chargerDb({ ...envBase, MYSQL_CONNECTION_LIMIT: "80" }).connectionLimit,
    ).toBe(20);
    expect(
      chargerDb({ ...envBase, MYSQL_CONNECTION_LIMIT: "0" }).connectionLimit,
    ).toBe(1);
    expect(
      chargerDb({ ...envBase, MYSQL_CONNECTION_LIMIT: "abc" }).connectionLimit,
    ).toBe(5);
  });

  it("configure les timeouts et le keepalive pour survivre aux coupures", () => {
    const options = chargerDb(envBase);
    expect(options.connectTimeout).toBe(10000);
    expect(options.enableKeepAlive).toBe(true);
    expect(options.idleTimeout).toBe(60000);
    expect(
      chargerDb({ ...envBase, MYSQL_CONNECT_TIMEOUT: "2500" }).connectTimeout,
    ).toBe(2500);
  });

  it("active TLS vérifié en production", () => {
    const options = chargerDb({ ...envBase, NODE_ENV: "production" });
    expect(options.ssl).toEqual(
      expect.objectContaining({
        rejectUnauthorized: true,
        minVersion: "TLSv1.2",
      }),
    );
  });

  it("refuse TLS non vérifié en développement", () => {
    const options = chargerDb(envBase);
    expect(options.ssl).toBeUndefined();
  });

  it("active TLS vérifié à la demande hors production", () => {
    const options = chargerDb({ ...envBase, MYSQL_SSL: "true" });
    expect(options.ssl).toEqual(
      expect.objectContaining({ rejectUnauthorized: true }),
    );
  });

  it("charge une CA lisible depuis MYSQL_SSL_CA", () => {
    const dossier = fs.mkdtempSync(path.join(os.tmpdir(), "ca-mysql-"));
    const fichierCa = path.join(dossier, "ca.pem");
    const contenu =
      "-----BEGIN CERTIFICATE-----\nCERTIFICAT-TEST\n-----END CERTIFICATE-----\n";
    fs.writeFileSync(fichierCa, contenu, "utf8");
    try {
      const options = chargerDb({
        ...envBase,
        NODE_ENV: "production",
        MYSQL_SSL_CA: fichierCa,
      });
      expect(options.ssl).toEqual(
        expect.objectContaining({
          rejectUnauthorized: true,
          ca: contenu,
        }),
      );
    } finally {
      fs.rmSync(dossier, { recursive: true, force: true });
    }
  });

  it("signale clairement un MYSQL_SSL_CA illisible", () => {
    const fichierAbsent = path.join(
      os.tmpdir(),
      "ca-mysql-inexistante",
      "absent.pem",
    );
    expect(() =>
      chargerDb({
        ...envBase,
        NODE_ENV: "production",
        MYSQL_SSL_CA: fichierAbsent,
      }),
    ).toThrow(/Impossible de lire MYSQL_SSL_CA/);
  });
});
