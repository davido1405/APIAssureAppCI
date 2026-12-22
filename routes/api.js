const express = require("express");

const router = express.Router();

router.use("/pharmacie", require("./routes.pharmacie"));

router.use("/assurance", require("./routes.assurances"));

router.use("/utilisateur", require("./routes.utilisateur"));

module.exports = router;
