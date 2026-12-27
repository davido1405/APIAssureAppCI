const crypto = require("crypto");
const jwt = require("jsonwebtoken");

// Cache mémoire des refresh tokens révoqués (déconnexion), indexé par
// empreinte SHA-256 du jeton et expirant à sa date `exp`. La source de vérité
// est la table `jetons_revoques` (voir `revoquerRefreshToken` et
// `verificateurRefreshTokenPersistant`) pour survivre aux redémarrages ; ce
// cache évite une requête SQL à chaque vérification dans le même processus.
const refreshTokensRevoques = new Map();

function empreinteToken(token) {
  return crypto.createHash("sha256").update(String(token)).digest("hex");
}

function purgerRevoques(maintenantSecondes) {
  for (const [cle, expiration] of refreshTokensRevoques.entries()) {
    if (!expiration || expiration <= maintenantSecondes) {
      refreshTokensRevoques.delete(cle);
    }
  }
}

function baseDonnees() {
  // Import paresseux : évite d'ouvrir le pool MySQL à la simple importation
  // de jwt_manager (utile pour les tests et le démarrage).
  return require("./db_config.js");
}

function erreurRefreshRevoque() {
  const erreur = new Error("Jeton de rafraîchissement révoqué");
  erreur.code = "REFRESH_REVOQUE";
  return erreur;
}

/**
 * Gestion des jetons de l'API.
 *
 * Deux jetons distincts sont émis :
 *  - le jeton d'accès (access token) : courte durée (900 s), envoyé dans
 *    l'en-tête Authorization. C'est le format historique, inchangé ;
 *  - le jeton de rafraîchissement (refresh token) : longue durée (30 jours),
 *    porteur du claim `type: "refresh"`. Il ne sert QU'À obtenir un nouveau
 *    jeton d'accès et n'est jamais accepté par les routes protégées.
 *
 * Le refresh token est signé avec JWT_REFRESH_KEY s'il est défini, sinon avec
 * JWT_KEY (repli) pour ne pas bloquer les environnements existants. Comme les
 * deux jetons peuvent alors partager le même secret, verifierJWT refuse
 * explicitement le claim `type: "refresh"`.
 */
class JwtManager {
  static DUREE_ACCESS_SECONDES = 900;
  static DUREE_REFRESH_SECONDES = 30 * 24 * 60 * 60; // 30 jours

  static _cleRefresh() {
    return process.env.JWT_REFRESH_KEY || process.env.JWT_KEY;
  }

  static generateurJWT(code_utilisateur, type_utilisateur, numero_utilisateur) {
    const dateGeneration = Math.floor(new Date() / 1000);
    const dateExpiration = dateGeneration + JwtManager.DUREE_ACCESS_SECONDES;
    const payload = {
      iss: process.env.DOMAIN_NAME,
      iat: dateGeneration,
      exp: dateExpiration,
      type: "access",
      code_utilisateur: code_utilisateur,
      type_utilisateur: type_utilisateur,
      mobile: numero_utilisateur,
    };

    let cleJWT = jwt.sign(payload, process.env.JWT_KEY, { algorithm: "HS256" });

    return cleJWT;
  }

  /**
   * Génère un jeton de rafraîchissement de longue durée.
   * Le claim `type` permet de le distinguer d'un jeton d'accès.
   */
  static generateurRefreshToken(
    code_utilisateur,
    type_utilisateur,
    numero_utilisateur,
  ) {
    const dateGeneration = Math.floor(new Date() / 1000);
    const payload = {
      iss: process.env.DOMAIN_NAME,
      iat: dateGeneration,
      exp: dateGeneration + JwtManager.DUREE_REFRESH_SECONDES,
      type: "refresh",
      jti: crypto.randomUUID(),
      code_utilisateur: code_utilisateur,
      type_utilisateur: type_utilisateur,
      mobile: numero_utilisateur,
    };

    return jwt.sign(payload, JwtManager._cleRefresh(), {
      algorithm: "HS256",
    });
  }

  static _decoderRefreshToken(token) {
    const decoded = jwt.verify(token, JwtManager._cleRefresh(), {
      algorithms: ["HS256"],
    });

    if (!decoded || decoded.type !== "refresh" || !decoded.code_utilisateur) {
      const erreur = new Error("Jeton de rafraîchissement invalide");
      erreur.code = "REFRESH_INVALIDE";
      throw erreur;
    }

    return decoded;
  }

  /**
   * Vérifie un jeton de rafraîchissement (signature, expiration, type) et
   * consulte le cache mémoire des révocations. Ne consulte pas la base :
   * préférez `verificateurRefreshTokenPersistant` dans les flux applicatifs.
   *
   * @returns {object} le contenu décodé du jeton
   */
  static verificateurRefreshToken(token) {
    const decoded = JwtManager._decoderRefreshToken(token);

    if (JwtManager.estRefreshTokenRevoque(token, decoded)) {
      throw erreurRefreshRevoque();
    }

    return decoded;
  }

  /**
   * Vérifie un jeton de rafraîchissement en incluant les révocations
   * persistées en base (table `jetons_revoques`). Utilisé par le
   * renouvellement de session pour qu'une déconnexion reste effective après un
   * redémarrage de l'API.
   *
   * @returns {Promise<object>} le contenu décodé du jeton
   */
  static async verificateurRefreshTokenPersistant(token) {
    const decoded = JwtManager._decoderRefreshToken(token);

    if (JwtManager.estRefreshTokenRevoque(token, decoded)) {
      throw erreurRefreshRevoque();
    }

    const maintenant = Math.floor(Date.now() / 1000);
    let lignes;
    try {
      [lignes] = await baseDonnees().query(
        "SELECT 1 FROM jetons_revoques WHERE (empreinte = ? OR jti = ?) AND expiration > ? LIMIT 1",
        [empreinteToken(token), decoded.jti || null, maintenant],
      );
    } catch (error) {
      const erreur = new Error(
        "Vérification des jetons révoqués impossible pour le moment",
      );
      erreur.code = "REVOQUES_INDISPONIBLE";
      erreur.cause = error;
      throw erreur;
    }

    if (Array.isArray(lignes) && lignes.length > 0) {
      const expiration = decoded.exp || maintenant + 60;
      refreshTokensRevoques.set(empreinteToken(token), expiration);
      if (decoded.jti) {
        refreshTokensRevoques.set(decoded.jti, expiration);
      }
      throw erreurRefreshRevoque();
    }

    return decoded;
  }

  /**
   * Indique si un refresh token a été révoqué dans le cache mémoire.
   */
  static estRefreshTokenRevoque(token, decoded = null) {
    purgerRevoques(Math.floor(Date.now() / 1000));
    if (decoded && decoded.jti && refreshTokensRevoques.has(decoded.jti)) {
      return true;
    }
    return refreshTokensRevoques.has(empreinteToken(token));
  }

  /**
   * Révoque un refresh token valide (déconnexion) en mémoire et en base.
   * Retourne true si le jeton a bien été reconnu et révoqué, false sinon.
   * En cas d'échec SQL, la révocation mémoire est conservée et l'erreur est
   * propagée à l'appelant (le contrôleur journalise sans échouer la réponse).
   */
  static async revoquerRefreshToken(token) {
    if (!token) return false;
    let decoded;
    try {
      decoded = jwt.verify(token, JwtManager._cleRefresh(), {
        algorithms: ["HS256"],
      });
    } catch (error) {
      return false;
    }
    if (!decoded || decoded.type !== "refresh") return false;

    const maintenant = Math.floor(Date.now() / 1000);
    const expiration = decoded.exp || maintenant + 60;
    const empreinte = empreinteToken(token);
    purgerRevoques(maintenant);
    refreshTokensRevoques.set(empreinte, expiration);
    if (decoded.jti) {
      refreshTokensRevoques.set(decoded.jti, expiration);
    }

    const base = baseDonnees();
    await base.query(
      "INSERT INTO jetons_revoques (empreinte, jti, expiration) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE expiration = VALUES(expiration), date_revocation = CURRENT_TIMESTAMP",
      [empreinte, decoded.jti || null, expiration],
    );
    // Purge opportuniste des jetons expirés pour borner la taille de la table.
    await base.query("DELETE FROM jetons_revoques WHERE expiration <= ?", [
      maintenant,
    ]);
    return true;
  }

  /**
   * Vide le cache mémoire des jetons révoqués (tests). La table
   * `jetons_revoques` n'est pas modifiée.
   */
  static reinitialiserRevoques() {
    refreshTokensRevoques.clear();
  }

  static verificateurJWT(req, res, next) {
    const token = req.headers["authorization"]?.split(" ")[1];
    if (!token) {
      return res.status(401).json({ message: "Token manquant" });
    }

    jwt.verify(
      token,
      process.env.JWT_KEY,
      { algorithms: ["HS256"] },
      (err, decoded) => {
        if (err || (decoded && decoded.type === "refresh")) {
          return res.status(403).json({ message: "Token invalide ou expiré" });
        }

        req.user = decoded; // contient code_participant + mobile
        next();
      },
    );
  }
}

module.exports = JwtManager;
