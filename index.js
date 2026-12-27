require("dotenv").config();

const express = require("express");
const cors = require("cors");
const rateLimit = require("express-rate-limit");
const helmet = require("helmet");
const promClient = require("prom-client");

// Collecter CPU, RAM automatiquement
promClient.collectDefaultMetrics();

//initialiser les routes
const routes = require("./routes/api");
const expressJsdocSwagger = require("express-jsdoc-swagger");

const bodyParser = require("body-parser");
const logger = require("./logger");
const firebase = require("./config/firebase.config");
const { verifierJWT } = require("./middleware/auth");
const { gestionnaireErreurs } = require("./middleware/erreurs");
const { creerLimiteursConnexion } = require("./middleware/rateLimitConnexion");

const app = express();

// Configuration du proxy de confiance. Derrière Railway/Nginx (1 proxy),
// req.ip doit être l'IP réelle du client pour que le rate-limit soit efficace.
// En production, 1 proxy est retenu par défaut ; TRUST_PROXY permet de
// surcharger (nombre de sauts, "false" pour désactiver, ou motif Express).
// Hors production, aucun proxy n'est retenu sauf TRUST_PROXY explicite.
function configurerTrustProxy() {
  const valeurBrute = process.env.TRUST_PROXY;
  if (valeurBrute === undefined || String(valeurBrute).trim() === "") {
    if (process.env.NODE_ENV === "production") {
      app.set("trust proxy", 1);
    }
    return;
  }
  const valeur = String(valeurBrute).trim();
  if (/^\d+$/.test(valeur)) {
    app.set("trust proxy", Number(valeur));
  } else if (valeur.toLowerCase() === "true") {
    app.set("trust proxy", 1);
  } else if (valeur.toLowerCase() === "false") {
    app.set("trust proxy", false);
  } else {
    app.set("trust proxy", valeur);
  }
}
configurerTrustProxy();

// Documentation Swagger : exposée UNIQUEMENT hors production.
// En production, /docs et /api-docs ne sont pas enregistrés du tout -> 404.
const exposeSwagger = process.env.NODE_ENV !== "production";

const options = {
  info: {
    title: "Documentation API AssurAppCI",
    description: "Documentation de l'API pour le projet AssurAppCI",
    version: "1.0.0",
  },
  baseDir: __dirname,
  filesPattern: "./routes/*.js",
  swaggerUIPath: "/docs",
  exposeSwaggerUI: exposeSwagger,
  exposeApiDocs: exposeSwagger,
  apiDocsPath: "/api-docs",
};

expressJsdocSwagger(app)(options);

// En-têtes de sécurité : CSP stricte (API JSON), HSTS, anti-sniffing, etc.
// Hors production, la CSP autorise uniquement les ressources locales/inline
// nécessaires à Swagger UI ; en production elle reste strictement fermée.
const directivesCsp = exposeSwagger
  ? {
      defaultSrc: ["'self'"],
      baseUri: ["'self'"],
      formAction: ["'self'"],
      frameAncestors: ["'none'"],
      scriptSrc: ["'self'", "'unsafe-inline'"],
      styleSrc: ["'self'", "'unsafe-inline'"],
      imgSrc: ["'self'", "data:"],
    }
  : {
      defaultSrc: ["'none'"],
      baseUri: ["'none'"],
      formAction: ["'none'"],
      frameAncestors: ["'none'"],
    };
app.use(
  helmet({
    contentSecurityPolicy: { directives: directivesCsp },
    hsts: {
      maxAge: 15552000,
      includeSubDomains: true,
      preload: false,
    },
  }),
);

// CORS : liste blanche stricte, jamais de joker "*".
function parserOriginesAutorisees(valeur) {
  const brut = String(valeur || "")
    .split(",")
    .map((origine) => origine.trim())
    .filter(Boolean);
  const valides = [];
  for (const origine of brut) {
    if (origine.includes("*")) {
      console.warn("CORS : origine avec joker ignorée");
      continue;
    }
    try {
      const url = new URL(origine);
      if (
        (url.protocol === "https:" || url.protocol === "http:") &&
        url.origin === origine.replace(/\/$/, "")
      ) {
        valides.push(url.origin);
      }
    } catch (error) {
      console.warn("CORS : origine invalide ignorée");
    }
  }
  return Array.from(new Set(valides));
}

const originesConfigurees = parserOriginesAutorisees(
  process.env.CORS_ALLOWED_ORIGINS,
);
const originesDevParDefaut = [
  "http://localhost:8080",
  "http://127.0.0.1:8080",
  "http://localhost:8081",
  "http://127.0.0.1:8081",
  "http://localhost:3000",
  "http://localhost:5173",
];
const originesAutorisees =
  process.env.NODE_ENV === "production"
    ? originesConfigurees
    : originesConfigurees.length > 0
      ? originesConfigurees
      : originesDevParDefaut;

if (process.env.NODE_ENV === "production" && originesAutorisees.length === 0) {
  logger.warn(
    "CORS_ALLOWED_ORIGINS absent ou invalide en production : aucun navigateur tiers ne sera autorisé",
  );
}

const corsOptions = {
  allowedHeaders: ["Authorization", "Content-Type"],
  methods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
  origin: (origin, callback) => {
    // Requêtes sans en-tête Origin (clients mobiles, serveur à serveur, curl).
    if (!origin) return callback(null, true);
    return callback(null, originesAutorisees.includes(origin));
  },
};
app.use(cors(corsOptions));

app.use(bodyParser.json());

// Limiteur global : 100 requêtes / 15 min / IP. /health est exempté pour ne
// pas perturber la supervision Betterstack Uptime. En développement, les IP
// locales sont exemptées pour ne pas gêner les tests de sécurité locaux.
app.use(
  rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 100,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      success: false,
      message:
        "Trop de requêtes. Veuillez réessayer dans quelques minutes.",
    },
    skip: (req) => {
      if (req.path === "/health") return true;
      if (process.env.NODE_ENV === "production") return false;
      const ip =
        req.ip ||
        req.connection?.remoteAddress ||
        req.socket?.remoteAddress ||
        "";
      return (
        ip === "127.0.0.1" ||
        ip === "::1" ||
        ip === "::ffff:127.0.0.1" ||
        ip === "localhost"
      );
    },
  }),
);

app.use((req, res, next) => {
  const debut = Date.now();
  res.on("finish", () => {
    const tempsExecution = Date.now() - debut;
    logger.http(
      `methode: ${req.method} route: ${String(req.originalUrl || "").split("?")[0]} origine: ${req.hostname} statusRequete: ${res.statusCode} tempsExecution: ${tempsExecution}ms`,
    );
  });

  next();
});

// Routes publiques (exemptées de JWT) — l'app Flutter les appelle sans token
const ROUTES_PUBLIQUES = [
  "^/api/utilisateur/inscription$",
  "^/api/utilisateur/connexion$",
  "^/api/utilisateur/refresh$",
  "^/api/utilisateur/recoverPassword$",
  "^/api/pharmacie/rechercher",
  "^/api/pharmacie$",
  "^/api/assurance$",
];

function estRoutePublique(url) {
  // IMPORTANT : on teste sur le CHEMIN SEUL (sans la chaîne de requête).
  // Sinon les motifs ancrés par « $ » (ex. ^/api/pharmacie$) ne matchent plus
  // dès qu'un ?query est présent, et une route publique devient protégée
  // (ex. GET /api/pharmacie?limits=10 -> 401 au lieu de 200).
  const chemin = String(url).split("?")[0];
  return ROUTES_PUBLIQUES.some((pattern) => new RegExp(pattern).test(chemin));
}

// Middleware d'authentification JWT (mode STRICT par défaut).
// Les routes publiques sont exemptées. Sur toutes les autres routes, un jeton
// valide est exigé. Hors production uniquement, AUTH_STRICT_MODE=false
// rétablit le mode compatibilité (période de transition pour les clients
// historiques qui n'envoient pas encore le token). En production, le mode
// strict est toujours imposé (voir middleware/auth.js).
app.use("/api", (req, res, next) => {
  if (estRoutePublique(req.originalUrl)) {
    return next();
  }
  return verifierJWT(req, res, next);
});

// --- Rate-limit DÉDIÉ aux routes d'authentification et d'écriture sensibles ---
function creerLimiteurDedie(limit, message) {
  return rateLimit({
    windowMs: 15 * 60 * 1000,
    limit,
    standardHeaders: true,
    legacyHeaders: false,
    message: { success: false, message },
  });
}

// Connexion : limiteurs par identité (10 / 15 min) et par IP (100 / 15 min).
// L'API répond HTTP 200 même en cas d'identifiants invalides : on ne peut pas
// utiliser skipSuccessfulRequests pour ne compter que les échecs.
const { limiteurConnexionIP, limiteurConnexionIdentite } =
  creerLimiteursConnexion();
app.post(
  "/api/utilisateur/connexion",
  limiteurConnexionIP,
  limiteurConnexionIdentite,
);

const limiteurInscription = creerLimiteurDedie(
  20,
  "Trop de tentatives d'inscription. Veuillez réessayer dans quelques minutes.",
);
app.post("/api/utilisateur/inscription", limiteurInscription);

const limiteurRecoverPassword = creerLimiteurDedie(
  10,
  "Trop de demandes de récupération. Veuillez réessayer dans quelques minutes.",
);
app.post("/api/utilisateur/recoverPassword", limiteurRecoverPassword);

const limiteurDeconnexion = creerLimiteurDedie(
  120,
  "Trop de demandes de déconnexion. Veuillez réessayer dans quelques minutes.",
);
app.post("/api/utilisateur/deconnexion", limiteurDeconnexion);

// Limiteur dédié au renouvellement de session. Le refresh token n'est pas
// devinable (JWT signé) : ce plafond protège surtout la base de données d'un
// client qui boucle. 120 renouvellements / 15 min / IP laisse largement la
// place à plusieurs postes derrière une même connexion.
const limiteurRefresh = creerLimiteurDedie(
  120,
  "Trop de demandes de renouvellement. Veuillez réessayer dans quelques minutes.",
);
app.post("/api/utilisateur/refresh", limiteurRefresh);

// Écritures utilisateur et pharmacie : plafond dédié pour limiter les abus
// (création/modification de fiches, uploads, changement de garde).
const limiteurEcriturePharmacie = creerLimiteurDedie(
  60,
  "Trop de modifications de pharmacie. Veuillez réessayer dans quelques minutes.",
);
app.use("/api/pharmacie", (req, res, next) => {
  if (["POST", "PUT", "PATCH", "DELETE"].includes(req.method)) {
    return limiteurEcriturePharmacie(req, res, next);
  }
  return next();
});

const limiteurEcritureUtilisateur = creerLimiteurDedie(
  60,
  "Trop de demandes. Veuillez réessayer dans quelques minutes.",
);
app.post("/api/utilisateur/ajouterAssurance", limiteurEcritureUtilisateur);
app.put(
  ["/api/utilisateur/envoyerLocalisation", "/api/utilisateur/enovyerLocalisation"],
  limiteurEcritureUtilisateur,
);

// Route de santé pour le monitor
app.get("/health", (req, res) => {
  res.status(200).json({
    status: "ok",
    uptime: process.uptime(),
    timestamp: new Date().toISOString(),
    // Indique au harnais si le mock Cloudinary local est actif (jamais en prod).
    cloudinaryMock:
      process.env.MOCK_CLOUDINARY === "true" &&
      process.env.NODE_ENV !== "production",
  });
});

app.use("/api", routes);

// Gestionnaire d'erreurs GLOBAL — TOUJOURS en dernier.
// Garantit qu'aucune pile d'appels ni détail interne ne sort dans la réponse
// HTTP, quel que soit NODE_ENV (voir middleware/erreurs.js).
app.use(gestionnaireErreurs);

const port = process.env.PORT || 4000;
app.listen(port, "0.0.0.0", () => {
  console.log(`Server lancé sur le port ${port}`);
  if (exposeSwagger) {
    console.log(`Documentation sur: http://localhost:${port}/docs`);
  }
  logger.info(`Serveur démarré à ${new Date().toISOString()}`);
  // Firebase est optionnel : sans configuration, l'API démarre normalement
  // et les notifications push restent désactivées.
  const notificationsPushActives = firebase.estConfigure();
  console.log(
    `Notifications push: ${notificationsPushActives ? "activées" : "désactivées (Firebase non configuré)"}`,
  );
});
