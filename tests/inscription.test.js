jest.mock("../config/db_config.js", () => ({ getConnection: jest.fn() }));
jest.mock("../logger.js", () => ({
  info: jest.fn(),
  error: jest.fn(),
  debug: jest.fn(),
  http: jest.fn(),
  warn: jest.fn(),
}));
jest.mock("../config/jwt_manager.js", () => ({}));

const dataBase = require("../config/db_config.js");
const Utilisateur = require("../models/utilisateur");

describe("Inscription - contrôle du type d'utilisateur", () => {
  beforeEach(() => jest.clearAllMocks());

  it.each([["Admin"], ["Administrateur"], ["admin"], [""], [undefined]])(
    "refuse le type non autorisé %p sans ouvrir de connexion",
    async (type) => {
      const reponse = await Utilisateur.inscription(
        "Nom",
        "Prenom",
        "+2250700000000",
        "1234",
        type,
        "Aucune assurance",
        "Abidjan",
        "Adresse",
      );

      expect(reponse.success).toBe(false);
      expect(reponse.message).toBe("Type d'utilisateur non autorisé");
      expect(dataBase.getConnection).not.toHaveBeenCalled();
    },
  );

  it.each(["12", "1234567", "abcd", "", "12a4"])(
    "refuse le code PIN invalide %p sans ouvrir de connexion",
    async (pin) => {
      const reponse = await Utilisateur.inscription(
        "Nom",
        "Prenom",
        "+2250700000000",
        pin,
        "Gestionnaire de pharmacie",
        "Aucune assurance",
        "Abidjan",
        "Adresse",
      );

      expect(reponse.success).toBe(false);
      expect(reponse.message).toBe(
        "Le code PIN doit comporter entre 4 et 6 chiffres.",
      );
      expect(dataBase.getConnection).not.toHaveBeenCalled();
    },
  );

  it("autorise les rôles publics prévus", () => {
    expect(Utilisateur.TYPES_INSCRIPTION_AUTORISES).toEqual(
      expect.arrayContaining([
        "Assuré",
        "Pharmacien",
        "Gestionnaire de pharmacie",
      ]),
    );
    expect(Utilisateur.TYPES_INSCRIPTION_AUTORISES).not.toContain("Admin");
  });
});
