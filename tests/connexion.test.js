const bcrypt = require("bcrypt");

jest.mock("../config/db_config.js", () => ({ getConnection: jest.fn() }));
jest.mock("../config/jwt_manager.js", () => ({
  generateurJWT: jest.fn(() => "access-token"),
  generateurRefreshToken: jest.fn(() => "refresh-token"),
  DUREE_ACCESS_SECONDES: 900,
}));
jest.mock("../logger.js", () => ({
  info: jest.fn(),
  error: jest.fn(),
  debug: jest.fn(),
  http: jest.fn(),
  warn: jest.fn(),
}));

const dataBase = require("../config/db_config.js");
const jwt = require("../config/jwt_manager.js");
const Utilisateur = require("../models/utilisateur");

const MESSAGE_GENERIQUE =
  "Identifiants incorrects. Vérifiez votre numéro et votre code PIN.";

function ligneUtilisateur(password_hash) {
  return {
    code_utilisateur: "USER-1",
    nom_utilisateur: "Nom",
    prenom_utilisateur: "Prenom",
    numeros_utilisateur: "+2250700000000",
    password_hash,
    libelle_type_utilisateur: "Gestionnaire de pharmacie",
    nom_assurance: "Assurance",
    adresse_fournit: "Adresse",
    ville_utilisateur: "Abidjan",
  };
}

function preparerConnexion(...reponses) {
  const connexion = {
    query: jest.fn(),
    release: jest.fn(),
  };
  reponses.forEach((reponse) => {
    if (reponse instanceof Error) {
      connexion.query.mockRejectedValueOnce(reponse);
    } else {
      connexion.query.mockResolvedValueOnce(reponse);
    }
  });
  dataBase.getConnection.mockResolvedValue(connexion);
  return connexion;
}

describe("Connexion utilisateur", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jwt.generateurJWT.mockReturnValue("access-token");
    jwt.generateurRefreshToken.mockReturnValue("refresh-token");
  });

  it("renvoie un message générique pour un numéro inconnu", async () => {
    preparerConnexion([[]]);
    const reponse = await Utilisateur.connexion("+2250700000000", "1234");
    expect(reponse.success).toBe(false);
    expect(reponse.message).toBe(MESSAGE_GENERIQUE);
    expect(jwt.generateurJWT).not.toHaveBeenCalled();
  });

  it("renvoie le même message générique pour un PIN erroné", async () => {
    const hash = bcrypt.hashSync("1234", 4);
    preparerConnexion([[ligneUtilisateur(hash)]]);
    const reponse = await Utilisateur.connexion("+2250700000000", "9999");
    expect(reponse.success).toBe(false);
    expect(reponse.message).toBe(MESSAGE_GENERIQUE);
    expect(jwt.generateurJWT).not.toHaveBeenCalled();
  });

  it("migre un ancien PIN en clair et délivre les jetons", async () => {
    const connexion = preparerConnexion(
      [[ligneUtilisateur("1234")]],
      [{ affectedRows: 1 }],
    );
    const reponse = await Utilisateur.connexion("+2250700000000", "1234");
    expect(reponse.success).toBe(true);
    expect(connexion.query).toHaveBeenCalledTimes(2);
    const [sql, params] = connexion.query.mock.calls[1];
    expect(sql).toContain("UPDATE utilisateurs SET password_hash = ?");
    expect(params[1]).toBe("USER-1");
    expect(params[0].startsWith("$2")).toBe(true);
    expect(bcrypt.compareSync("1234", params[0])).toBe(true);
    expect(jwt.generateurJWT).toHaveBeenCalledWith(
      "USER-1",
      "Gestionnaire de pharmacie",
      "+2250700000000",
    );
  });

  it("refuse la connexion si la migration du PIN en clair échoue", async () => {
    preparerConnexion(
      [[ligneUtilisateur("1234")]],
      new Error("écriture impossible"),
    );
    const reponse = await Utilisateur.connexion("+2250700000000", "1234");
    expect(reponse.success).toBe(false);
    expect(reponse.message).toBe(MESSAGE_GENERIQUE);
    expect(jwt.generateurJWT).not.toHaveBeenCalled();
  });
});
