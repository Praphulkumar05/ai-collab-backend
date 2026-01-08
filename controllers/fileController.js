const fs = require("fs");
const axios = require("axios");
const File = require("../models/File.js");
const { cloudinary } = require("../configurations/cloudinary.js");
const { extractTextFromFile } = require("../controllers/aiController.js");
const jwt = require("jsonwebtoken");

// ====================== UPLOAD FILE ============================
const uploadFile = async (req, res) => {
  try {
    const uploadedFile = req.file;
    if (!uploadedFile) return res.status(400).json({ message: "No file uploaded" });

    let fileUrl = uploadedFile.path || uploadedFile.secure_url || uploadedFile.url || "";
    let publicId = uploadedFile.public_id || uploadedFile.filename || null;

    if (!fileUrl || !(fileUrl.startsWith("http") || fileUrl.includes("res.cloudinary.com"))) {
      const uploadResult = await cloudinary.uploader.upload(uploadedFile.path, { resource_type: "auto", folder: "ai-collab-files" });
      fileUrl = uploadResult.secure_url;
      publicId = uploadResult.public_id;

      try { if (fs.existsSync(uploadedFile.path)) fs.unlinkSync(uploadedFile.path); } catch (e) {}
    }

    const extractedText = await extractTextFromFile(fileUrl, uploadedFile.mimetype);

    const newFile = await File.create({
      uploadedBy: req.user._id,
      fileName: uploadedFile.originalname,
      fileUrl,
      fileType: uploadedFile.mimetype,
      size: uploadedFile.size || 0,
      cloudinaryPublicId: publicId || "",
      cloudinaryUrl: fileUrl,
      cloudinaryUploadedAt: new Date(),
      extractedText,
    });

    res.status(201).json({
      success: true,
      message: "✅ File uploaded and text extracted successfully!",
      fileId: newFile._id,
      fileName: newFile.fileName,
      fileUrl: newFile.fileUrl,
      fileType: newFile.fileType,
      file: newFile,
    });

  } catch (error) {
    console.error("Upload error:", error.message || error);
    res.status(500).json({
      message: "File upload failed",
      error: error.message || error,
    });
  }
};

// ====================== DOWNLOAD LINK ============================
const getDownloadLink = async (req, res) => {
  const fileId = req.params.id;
  const userId = req.user._id;

  try {
    const file = await File.findOne({ _id: fileId, uploadedBy: userId });
    if (!file) {
      return res.status(404).json({ message: "File not found or access denied." });
    }

    let resourceType = "raw";
    if (file.fileType && file.fileType.startsWith("image/")) resourceType = "image";
    if (file.fileType && file.fileType.startsWith("video/")) resourceType = "video";

    const temporaryUrl = cloudinary.url(file.cloudinaryPublicId || file.cloudinaryUrl || file.fileUrl, {
      resource_type: resourceType,
      sign_url: true,
      secure: true,
    });

    res.json({
      url: temporaryUrl,
      fileType: file.fileType,
      fileName: file.fileName,
    });
  } catch (error) {
    console.error("Download link generation error:", error);
    res.status(500).json({ message: "Failed to process download request.", error: error.message || error });
  }
};

// ====================== FILE PREVIEW ============================
const getFilePreview = async (req, res) => {
  const fileId = req.params.id;

  try {
    const token = req.query.token;
    if (!token) return res.status(401).json({ message: "Not authorized, no token" });

    let decoded;
    try {
      decoded = jwt.verify(token, process.env.JWT_SECRET);
    } catch {
      return res.status(401).json({ message: "Token verification failed" });
    }

    const userId = decoded.id;
    const file = await File.findOne({ _id: fileId, uploadedBy: userId });
    if (!file) return res.status(404).json({ message: "File not found or access denied." });

    let finalUrl = file.cloudinaryUrl || file.fileUrl;

    if (file.fileType === "application/pdf" || file.fileType === "application/zip") {
      if (finalUrl && finalUrl.includes("/image/upload/"))
        finalUrl = finalUrl.replace("/image/upload/", "/raw/upload/");
    }

    const response = await axios.get(finalUrl, { responseType: "arraybuffer" });
    res.set({
      "Content-Type": file.fileType,
      "Content-Disposition": `inline; filename="${file.fileName}"`,
    });
    res.send(response.data);
  } catch (error) {
    console.error("Preview error:", error.message || error);
    res.status(500).json({ message: "Failed to load preview.", error: error.message || error });
  }
};

// ====================== GET ALL FILES ============================
const getAllFiles = async (req, res) => {
  try {
    const files = await File.find().sort({ createdAt: -1 }).populate("uploadedBy", "name email");
    res.json(files);
  } catch (err) {
    res.status(500).json({ message: "Failed to fetch files", error: err.message });
  }
};

// ====================== GET RECENT FILES ============================
const getRecentFiles = async (req, res) => {
  try {
    const recentFiles = await File.find().sort({ createdAt: -1 }).limit(5).populate("uploadedBy", "name email");
    res.json(recentFiles);
  } catch (err) {
    res.status(500).json({ message: "Failed to fetch recent files", error: err.message });
  }
};

// ====================== GET FILE BY ID ============================
const getFileById = async (req, res) => {
  try {
    const file = await File.findById(req.params.id).populate("uploadedBy", "name email");
    if (!file) return res.status(404).json({ message: "File not found" });
    res.json(file);
  } catch (err) {
    res.status(500).json({ message: "Failed to fetch file", error: err.message });
  }
};

// ====================== RENAME FILE ============================
const renameFile = async (req, res) => {
  try {
    const { newName } = req.body;
    if (!newName || !newName.trim()) {
      return res.status(400).json({ message: "New name required" });
    }

    const file = await File.findById(req.params.id);
    if (!file) return res.status(404).json({ message: "File not found" });

    file.fileName = newName.trim();
    await file.save();

    res.json({ message: "File renamed successfully", file });
  } catch (err) {
    res.status(500).json({ message: "Failed to rename file", error: err.message });
  }
};

// ====================== DELETE FILE ============================
const deleteFile = async (req, res) => {
  try {
    const file = await File.findById(req.params.id);
    if (!file) return res.status(404).json({ message: "File not found" });

    const pubId = file.cloudinaryPublicId || null;
    if (pubId) {
      await cloudinary.uploader.destroy(pubId, { resource_type: "raw" }).catch((e) =>
        console.warn("Cloudinary destroy warning:", e.message)
      );
    }

    await file.deleteOne();

    res.json({ message: "File deleted successfully", deletedFile: file.fileName });
  } catch (err) {
    res.status(500).json({ message: "Failed to delete file", error: err.message });
  }
};



// ===================================================================================
// ⭐⭐⭐ NEW: LOAD EDITOR CONTENT
// ===================================================================================
const getFileContent = async (req, res) => {
  try {
    const file = await File.findById(req.params.fileId);
    if (!file) return res.status(404).json({ message: "File not found" });

    return res.json({
      content: file.editorContent || file.extractedText || "",
      fileName: file.fileName,
    });
  } catch (err) {
    console.error("GET FILE ERROR:", err);
    res.status(500).json({ message: "Failed to load file" });
  }
};


// ===================================================================================
// ⭐⭐⭐ NEW: SAVE EDITOR CONTENT
// ===================================================================================
const saveEditorContent = async (req, res) => {
  try {
    const { fileId, content } = req.body;

    if (!content) {
      return res.status(400).json({ message: "Content required" });
    }

    let file;

    if (fileId) {
      file = await File.findByIdAndUpdate(
        fileId,
        {
          editorContent: content,
          extractedText: content,
        },
        { new: true }
      );
    } else {
      file = await File.create({
        uploadedBy: req.user._id,
        fileName: "Untitled.txt",
        fileUrl: "editor://inline",
        fileType: "text/plain",
        editorContent: content,
        extractedText: content,
      });
    }

    return res.json({
      success: true,
      fileId: file._id,
      message: "Saved successfully",
    });
  } catch (err) {
    console.error("SAVE FILE ERROR:", err);
    res.status(500).json({ message: "Failed to save editor content" });
  }
};


// ===================================================================================

module.exports = {
  uploadFile,
  getDownloadLink,
  getFilePreview,
  getAllFiles,
  getRecentFiles,
  getFileById,
  renameFile,
  deleteFile,

  // ⭐ NEW FUNCTIONS
  getFileContent,
  saveEditorContent,
};
