const Version = require("../models/Version.js");

const createVersion = async (req, res) => {
  try {
    const { fileId, changes } = req.body;
    const latest = await Version.find({ fileId }).sort({ versionNumber: -1 }).limit(1);
    const versionNumber = latest.length ? latest[0].versionNumber + 1 : 1;

    const version = await Version.create({ fileId, versionNumber, changes });
    res.json({ message: "Version saved", version });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

const getVersions = async (req, res) => {
  const versions = await Version.find({ fileId: req.params.fileId });
  res.json(versions);
};

module.exports = { createVersion, getVersions };
