jest.mock("mysql2/promise", () => ({
  createConnection: jest.fn(),
}));

const mysql = require("mysql2/promise");
const {
  construireConfigSsl,
  executerMigration,
  SQL_CREATE_JETONS_REVOQUES,
} = require("../database/migrer");

function fabriquerConnexion({
  utilisateursExiste = true,
  jetonsRevoquesExiste = false,
} = {}) {
  const appels = [];
  const connexion = {
    query: jest.fn(async (sql, params) => {
      const texte = String(sql).replace(/\s+/g, " ").trim();
      appels.push({ sql: texte, params });
      if (/information_schema\.tables/i.test(texte)) {
        const table = params && params[0];
        if (table === "utilisateurs") {
          return [utilisateursExiste ? [{ 1: 1 }] : []];
        }
        if (table === "jetons_revoques") {
          return [jetonsRevoquesExiste ? [{ 1: 1 }] : []];
        }
      }
      return [{ affectedRows: 1 }];
    }),
  };
  return { connexion, appels };
}

describe("Migration idempotente de la base", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("n'ouvre aucune connexion à la simple importation du module", () => {
    expect(mysql.createConnection).not.toHaveBeenCalled();
  });

  it("crée jetons_revoques s'il est absent et ne recrée pas newsletter/fcm_tokens", async () => {
    const { connexion, appels } = fabriquerConnexion();
    const journal = jest.fn();

    const resultat = await executerMigration(connexion, { journal });

    expect(resultat).toEqual({
      jetonsRevoquesCreee: true,
    });
    const normalise = (sql) => String(sql).replace(/\s+/g, " ").trim();
    expect(appels.some((a) => a.sql === normalise(SQL_CREATE_JETONS_REVOQUES))).toBe(
      true,
    );
    expect(appels.some((a) => /newsletter|fcm_tokens/i.test(a.sql))).toBe(false);
    expect(journal).toHaveBeenCalledTimes(1);
  });

  it("est idempotente quand jetons_revoques est déjà présent", async () => {
    const { connexion, appels } = fabriquerConnexion({
      jetonsRevoquesExiste: true,
    });

    const resultat = await executerMigration(connexion);

    expect(resultat).toEqual({
      jetonsRevoquesCreee: false,
    });
    expect(appels.some((a) => /^(CREATE|ALTER|DROP|DELETE)\b/i.test(a.sql))).toBe(
      false,
    );
    expect(
      appels.every((a) => /^SELECT 1 FROM information_schema/i.test(a.sql)),
    ).toBe(true);
  });

  it("refuse une base sans table utilisateurs", async () => {
    const { connexion } = fabriquerConnexion({ utilisateursExiste: false });

    await expect(executerMigration(connexion)).rejects.toThrow(
      /Table `utilisateurs` introuvable/,
    );
    expect(connexion.query).toHaveBeenCalledTimes(1);
  });
});

describe("Configuration TLS de la migration", () => {
  it("n'active pas TLS sans NODE_ENV=production ni MYSQL_SSL=true", () => {
    expect(
      construireConfigSsl({
        NODE_ENV: "development",
        MYSQL_SSL: "false",
      }),
    ).toBeUndefined();
  });

  it("active TLS vérifié en production", () => {
    expect(construireConfigSsl({ NODE_ENV: "production" })).toEqual(
      expect.objectContaining({
        rejectUnauthorized: true,
        minVersion: "TLSv1.2",
      }),
    );
  });

  it("signale clairement un MYSQL_SSL_CA illisible", () => {
    expect(() =>
      construireConfigSsl({
        NODE_ENV: "production",
        MYSQL_SSL_CA: "D:/chemin/inexistant/ca.pem",
      }),
    ).toThrow(/MYSQL_SSL_CA/);
  });
});
