const mongoose = require("mongoose");

const versionSchema = new mongoose.Schema({
  fileId: { type: mongoose.Schema.Types.ObjectId, ref: "File" },
  versionNumber: Number,
  changes: String,
  updatedAt: { type: Date, default: Date.now },
});

module.exports = mongoose.model("Version", versionSchema);
