const { ipKeyGenerator, rateLimit } = require("express-rate-limit");

const MESSAGE_TROP_TENTATIVES = {
  success: false,
  message:
    "Trop de tentatives de connexion. Veuillez réessayer dans quelques minutes.",
};

/**
 * Normalise un numéro de téléphone pour le suivi des tentatives de connexion :
 * supprime espaces, tirets, points et indicatif « + » / « 00 » initial.
 * Ex. « +225 07-01.02.03.04 » et « 002250701020304 » donnent le même résultat.
 */
function normaliserNumero(numero) {
  if (numero === undefined || numero === null) return "";
  const chiffres = String(numero).replace(/\D/g, "");
  return chiffres.replace(/^00/, "");
}

function cleIp(req) {
  const ip = req.ip || (req.socket && req.socket.remoteAddress) || "inconnu";
  return ipKeyGenerator(ip);
}

function cleIdentite(req) {
  const numero = normaliserNumero(
    req.body && req.body.numeroUtilisateur,
  );
  return `identite:${numero}`;
}

/**
 * Limiteurs dédiés à POST /api/utilisateur/connexion.
 *
 * L'API répond HTTP 200 même lorsque les identifiants sont invalides
 * (`success: false` dans le corps) : `skipSuccessfulRequests` ne peut donc pas
 * servir à ne compter que les échecs. On compte toutes les requêtes, mais :
 *  - le plafond par identité (numéro normalisé, 10 / 15 min) empêche le
 *    brute-force sur un compte ;
 *  - le plafond par IP est volontairement large (100 / 15 min) pour ne pas
 *    bloquer plusieurs utilisateurs légitimes derrière une IP mobile partagée.
 *    Les requêtes sans numéro (mal formées) restent bornées par le plafond IP.
 */
function creerLimiteursConnexion({
  windowMs = 15 * 60 * 1000,
  maxIdentite = 10,
  maxIp = 100,
} = {}) {
  const limiteurParIp = rateLimit({
    windowMs,
    limit: maxIp,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: cleIp,
    message: MESSAGE_TROP_TENTATIVES,
  });

  const limiteurParIdentite = rateLimit({
    windowMs,
    limit: maxIdentite,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: cleIdentite,
    skip: (req) =>
      !normaliserNumero(req.body && req.body.numeroUtilisateur),
    message: MESSAGE_TROP_TENTATIVES,
  });

  return {
    limiteurConnexionIP: limiteurParIp,
    limiteurConnexionIdentite: limiteurParIdentite,
  };
}

module.exports = {
  MESSAGE_TROP_TENTATIVES,
  normaliserNumero,
  creerLimiteursConnexion,
};
