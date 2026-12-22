/* Validation des coordonnées GPS des pharmacies.
 *
 * Une pharmacie enregistrée doit se trouver en Côte d'Ivoire : les
 * coordonnées vides, nulles (0,0), hors zone ou visiblement inversées
 * sont refusées pour éviter les fiches localisées dans l'océan.
 */

const ZONE_CI = Object.freeze({
  latitudeMin: 4.0,
  latitudeMax: 11.0,
  longitudeMin: -9.0,
  longitudeMax: -2.0,
});

function estVide(valeur) {
  return (
    valeur === undefined ||
    valeur === null ||
    String(valeur).trim() === ""
  );
}

/* Retourne { statut, message, latitude?, longitude? } avec statut parmi :
   'vide', 'incomplet', 'invalide', 'inverse', 'hors-zone', 'ok'. */
function analyserCoordonnees(latitudeBrute, longitudeBrute) {
  const latVide = estVide(latitudeBrute);
  const lonVide = estVide(longitudeBrute);

  if (latVide && lonVide) {
    return {
      statut: "vide",
      message:
        "Position requise : renseignez la latitude et la longitude de la pharmacie.",
    };
  }
  if (latVide || lonVide) {
    return {
      statut: "incomplet",
      message:
        "Renseignez la latitude ET la longitude (ou utilisez la position actuelle).",
    };
  }

  const latitude = Number(String(latitudeBrute).trim());
  const longitude = Number(String(longitudeBrute).trim());
  if (
    !Number.isFinite(latitude) ||
    !Number.isFinite(longitude) ||
    latitude < -90 ||
    latitude > 90 ||
    longitude < -180 ||
    longitude > 180
  ) {
    return { statut: "invalide", message: "Coordonnées GPS invalides" };
  }

  if (latitude === 0 && longitude === 0) {
    return {
      statut: "hors-zone",
      message:
        "Coordonnées GPS non renseignées (0,0). Renseignez la position de la pharmacie.",
    };
  }

  if (
    latitude < ZONE_CI.latitudeMin ||
    latitude > ZONE_CI.latitudeMax ||
    longitude < ZONE_CI.longitudeMin ||
    longitude > ZONE_CI.longitudeMax
  ) {
    const inversees =
      latitude >= ZONE_CI.longitudeMin &&
      latitude <= ZONE_CI.longitudeMax &&
      longitude >= ZONE_CI.latitudeMin &&
      longitude <= ZONE_CI.latitudeMax;
    if (inversees) {
      return {
        statut: "inverse",
        message:
          "Latitude et longitude semblent inversées. Corrigez-les ou utilisez votre position actuelle.",
      };
    }
    return {
      statut: "hors-zone",
      message:
        "Cette position n'est pas en Côte d'Ivoire. Renseignez la position de la pharmacie.",
    };
  }

  return {
    statut: "ok",
    latitude,
    longitude,
    message: "Position valide.",
  };
}

module.exports = { ZONE_CI, estVide, analyserCoordonnees };
