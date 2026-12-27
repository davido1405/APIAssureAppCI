const jwt = require("jsonwebtoken");
const logger = require("../logger");
const dataBase = require("../config/db_config.js");

/**
 * Middleware d'authentification JWT (mode strict par défaut).
 *
 * Comportement :
 *  - Si un en-tête Authorization: Bearer <token> est présent : il est vérifié.
 *    En cas d'échec -> 401/403.
 *  - Si aucun token n'est présent :
 *    * MODE STRICT (défaut, ou AUTH_STRICT_MODE=true) : rejet 401.
 *    * MODE COMPATIBILITÉ (uniquement si AUTH_STRICT_MODE=false) : la requête
 *      passe, req.user reste undefined. Les contrôleurs peuvent alors continuer
 *      à lire l'identité depuis le body (période de transition pour l'app
 *      Flutter qui n'envoie pas encore le token).
 *
 * Variables d'environnement :
 *  - AUTH_STRICT_MODE : "false" pour désactiver le contrôle (mode compatibilité)
 *                       uniquement hors production. En production, le mode
 *                       strict est toujours imposé, même si la variable vaut
 *                       "false" (garde-fou contre une configuration erronée).
 *                       Toute autre valeur, ou absence de variable, active le
 *                       mode strict.
 *  - JWT_KEY : secret de signature (déjà utilisé par jwt_manager).
 */

let avertissementStrictProdEmis = false;

function estModeStrict() {
  const compatibiliteDemandee = process.env.AUTH_STRICT_MODE === "false";
  const estProduction = process.env.NODE_ENV === "production";
  if (compatibiliteDemandee && estProduction) {
    if (!avertissementStrictProdEmis) {
      logger.warn(
        "AUTH_STRICT_MODE=false ignoré en production : le mode strict est imposé",
      );
      avertissementStrictProdEmis = true;
    }
    return true;
  }
  return !compatibiliteDemandee;
}

function verifierJWT(req, res, next) {
  const authHeader = req.headers["authorization"];
  let token = null;

  if (authHeader && authHeader.startsWith("Bearer ")) {
    token = authHeader.split(" ")[1];
  }

  // Strict par défaut : seule AUTH_STRICT_MODE=false (hors production)
  // désactive le contrôle.
  const strictMode = estModeStrict();

  if (!token) {
    if (strictMode) {
      logger.warn(`Accès refusé sans token : ${req.method} ${req.originalUrl}`);
      return res.status(401).json({
        success: false,
        message: "Token d'authentification requis",
      });
    }
    // Mode compatibilité : on passe, req.user reste undefined
    return next();
  }

  jwt.verify(token, process.env.JWT_KEY, { algorithms: ["HS256"] }, (err, decoded) => {
    // Un refresh token ne doit jamais ouvrir une route protégée : il ne sert
    // qu'à obtenir un nouveau jeton d'accès via /api/utilisateur/refresh.
    // (Les deux jetons peuvent partager le même secret si JWT_REFRESH_KEY
    // n'est pas défini, d'où ce contrôle explicite du claim `type`.)
    if (err || (decoded && decoded.type === "refresh")) {
      logger.warn(
        `Token invalide ou expiré : ${req.method} ${req.originalUrl} (${
          err ? err.message : "jeton de rafraîchissement refusé"
        })`,
      );
      return res.status(403).json({
        success: false,
        message: "Token invalide ou expiré",
      });
    }
    // Attacher l'identité décodée à la requête
    req.user = {
      code_utilisateur: decoded.code_utilisateur,
      type_utilisateur: decoded.type_utilisateur,
      mobile: decoded.mobile,
      role: decoded.role || decoded.type_utilisateur,
    };
    next();
  });
}

function estAdmin(req, res, next) {
  if (!req.user) {
    return res.status(401).json({
      success: false,
      message: "Authentification requise",
    });
  }
  // Comparaison insensible à la casse : le seed stocke « Admin » alors que
  // les anciens jetons pouvaient contenir « admin » ou « Administrateur ».
  const rolesAdmin = ["admin", "administrateur"];
  const role = String(req.user.role || "").trim().toLowerCase();
  const type = String(req.user.type_utilisateur || "").trim().toLowerCase();
  if (!rolesAdmin.includes(role) && !rolesAdmin.includes(type)) {
    return res.status(403).json({
      success: false,
      message: "Accès réservé aux administrateurs",
    });
  }
  next();
}

/**
 * Rassemble les codes d'identité présents dans la requête.
 * Accepte un ou plusieurs noms de champs (alias historiques inclus) et
 * contrôle tous les champs fournis par le client.
 *
 * @param {object} req
 * @param {string|string[]} champBody
 * @param {string} [champParam]
 * @param {string} [champQuery]
 * @returns {string[]}
 */
function collecterCodes(req, champBody, champParam, champQuery) {
  const champs = Array.isArray(champBody)
    ? champBody
    : champBody
      ? [champBody]
      : [];
  const codes = [];

  for (const champ of champs) {
    if (req.body && req.body[champ] !== undefined) {
      codes.push(req.body[champ]);
    } else if (req.params && req.params[champ] !== undefined) {
      codes.push(req.params[champ]);
    } else if (req.query && req.query[champ] !== undefined) {
      codes.push(req.query[champ]);
    }
  }
  if (champParam && req.params && req.params[champParam] !== undefined) {
    codes.push(req.params[champParam]);
  }
  if (champQuery && req.query && req.query[champQuery] !== undefined) {
    codes.push(req.query[champQuery]);
  }

  return codes.filter((code) => code !== null && code !== undefined);
}

/**
 * Middleware de comparaison d'identité.
 * Vérifie que l'utilisateur authentifié (req.user) est bien le propriétaire
 * de la ressource visée par le champ d'identité de la requête.
 *
 * @param {string|string[]} champBody - Nom(s) du/des champ(s) dans req.body
 *                                      (alias acceptés, ex: code_utilisateur / codeUtilisateur)
 * @param {string} champParam - Nom du paramètre d'URL (req.params) si applicable
 * @param {string} champQuery - Nom du query param (req.query) si applicable
 */
function verifierIdentite(champBody, champParam, champQuery) {
  return function (req, res, next) {
    // Mode compatibilité / tests isolés : pas d'utilisateur authentifié.
    // En mode strict, verifierJWT a déjà bloqué les requêtes sans jeton.
    if (!req.user) {
      return next();
    }

    const codesVises = collecterCodes(req, champBody, champParam, champQuery);

    // Fail-closed : en présence d'un utilisateur authentifié, un identifiant
    // attendu mais absent ne doit pas laisser passer la requête.
    if (codesVises.length === 0) {
      return res.status(400).json({
        success: false,
        message: "Identifiant de l'utilisateur requis",
      });
    }

    const codeUtilisateurAuth = req.user.code_utilisateur;
    const codeEtranger = codesVises.find(
      (code) => String(code) !== String(codeUtilisateurAuth),
    );

    if (codeEtranger !== undefined) {
      logger.warn(
        `Tentative d'accès à la ressource d'un autre utilisateur : visé="${codeEtranger}", authentifié="${codeUtilisateurAuth}" (${req.method} ${req.originalUrl})`,
      );
      return res.status(403).json({
        success: false,
        message: "Accès non autorisé à cette ressource",
      });
    }

    next();
  };
}

/**
 * Vérifie que la pharmacie visée appartient bien à l'utilisateur authentifié.
 *
 * Le code pharmacie (ex. PHARM001) et le code utilisateur (ex. GERANT001) sont
 * deux identifiants distincts : la propriété est portée par la table de liaison
 * utilisateur_gerant. Une simple égalité de chaînes — comme dans
 * verifierIdentite — rejetterait donc le propriétaire légitime.
 *
 * @param {string|string[]} champBody champ(s) du corps contenant le code pharmacie
 * @param {string} champParam champ d'URL contenant le code pharmacie
 * @param {string} champQuery champ de query contenant le code pharmacie
 */
function verifierProprietairePharmacie(champBody, champParam, champQuery) {
  return async function (req, res, next) {
    // Mode compatibilité / tests isolés : pas d'utilisateur authentifié.
    if (!req.user) {
      return next();
    }

    const codesPharmacie = collecterCodes(
      req,
      champBody,
      champParam,
      champQuery,
    ).filter((code) => String(code).trim() !== "");

    // Fail-closed : un utilisateur authentifié doit désigner la pharmacie visée.
    if (codesPharmacie.length === 0) {
      return res.status(400).json({
        success: false,
        message: "Code de la pharmacie requis",
      });
    }

    try {
      for (const codePharmacie of codesPharmacie) {
        const [rows] = await dataBase.query(
          "SELECT 1 FROM utilisateur_gerant WHERE code_utilisateur = ? AND code_pharmacie = ? LIMIT 1",
          [req.user.code_utilisateur, String(codePharmacie)],
        );

        if (!rows.length) {
          logger.warn(
            `Tentative d'accès à la pharmacie d'un autre utilisateur : visée="${codePharmacie}", authentifié="${req.user.code_utilisateur}" (${req.method} ${req.originalUrl})`,
          );
          return res.status(403).json({
            success: false,
            message: "Accès non autorisé à cette ressource",
          });
        }
      }

      return next();
    } catch (err) {
      logger.error(
        `Erreur de vérification du propriétaire de la pharmacie : ${err.message}`,
      );
      return res.status(500).json({
        success: false,
        message: "Vérification d'accès impossible pour le moment",
      });
    }
  };
}

module.exports = {
  verifierJWT,
  estAdmin,
  estModeStrict,
  verifierIdentite,
  verifierProprietairePharmacie,
};
