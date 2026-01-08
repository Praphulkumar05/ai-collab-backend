const express = require("express");
const { createVersion, getVersions } = require("../controllers/versionController.js");

const router = express.Router();

router.post("/", createVersion);
router.get("/:fileId", getVersions);

module.exports = router;
