const mongoose = require("mongoose");

const fileSchema = new mongoose.Schema(
  {
    fileName: { type: String, required: true },
    fileUrl: { type: String, required: true },
    fileType: { type: String },
    size: { type: Number },

    cloudinaryPublicId: { type: String },
    cloudinaryUrl: { type: String },
    cloudinaryUploadedAt: { type: Date },

    uploadedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },

    extractedText: { type: String, default: "" },
    editorContent: { type: String, default: "" },   // <-- ADD THIS

  },
  { timestamps: true }
);

module.exports = mongoose.models.File || mongoose.model("File", fileSchema);
