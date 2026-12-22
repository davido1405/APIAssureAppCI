function chargerDb(env) {
  jest.resetModules();
  const anciens = { ...process.env };
  Object.assign(process.env, env);
  const mysql = require("mysql2");
  const pool = {
    getConnection: jest.fn((cb) => cb(null, { release: jest.fn() })),
    promise: jest.fn(() => ({ query: jest.fn() })),
  };
  const spy = jest.spyOn(mysql, "createPool").mockReturnValue(pool);
  require("../config/db_config.js");
  const options = spy.mock.calls[0][0];
  spy.mockRestore();
  process.env = anciens;
  return options;
}

describe("Configuration MySQL sécurisée", () => {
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

  it("active TLS vérifié en production", () => {
    const options = chargerDb({ ...envBase, NODE_ENV: "production" });
    expect(options.ssl).toEqual(
      expect.objectContaining({ rejectUnauthorized: true }),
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
});
