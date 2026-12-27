// config/cloudinary.config.js
const cloudinaryn = require("cloudinary").v2;
require("dotenv").config();

// Aucune valeur d'identification n'est codée en dur : les trois variables
// d'environnement sont obligatoires hors mode mock local (jamais en production).
const modeMock =
  process.env.MOCK_CLOUDINARY === "true" &&
  process.env.NODE_ENV !== "production";
const variablesManquantes = [
  ["CLOUDINARY_CLOUD_NAME", process.env.CLOUDINARY_CLOUD_NAME],
  ["CLOUDINARY_API_KEY", process.env.CLOUDINARY_API_KEY],
  ["CLOUDINARY_API_SECRET", process.env.CLOUDINARY_API_SECRET],
]
  .filter(([, valeur]) => !valeur)
  .map(([nom]) => nom);

if (variablesManquantes.length > 0 && !modeMock) {
  const message = `Configuration Cloudinary incomplète : variables manquantes ${variablesManquantes.join(", ")}`;
  if (process.env.NODE_ENV === "production") {
    throw new Error(message);
  }
  console.warn(message);
}

// Configuration Cloudinary
cloudinaryn.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
  secure: true,
});

module.exports = cloudinaryn;
