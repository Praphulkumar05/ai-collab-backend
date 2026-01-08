const express = require("express");
const multer = require("multer");
const { storage } = require("../configurations/cloudinary.js");
const { protect } = require("../middleware/authMiddleware.js");

const {
  uploadFile,
  getAllFiles,
  getRecentFiles,
  getFileById,
  renameFile,
  deleteFile,
  getDownloadLink,
  getFilePreview,

  // ⭐ NEW FOR EDITOR FEATURE
  getFileContent,
  saveEditorContent,
} = require("../controllers/fileController.js");

const router = express.Router();
const upload = multer({ storage });

// Upload file
router.post("/upload", protect, upload.single("file"), uploadFile);

// ⭐ NEW — Load file content for Editor.jsx
router.get("/content/:fileId", protect, getFileContent);

// ⭐ NEW — Save editor content
router.post("/save", protect, saveEditorContent);

// Get all files
router.get("/", protect, getAllFiles);

// Recent files
router.get("/recent", protect, getRecentFiles);

// Get file by ID
router.get("/:id", protect, getFileById);

// Rename file
router.put("/:id/rename", protect, renameFile);

// Delete file
router.delete("/:id", protect, deleteFile);

// Download file
router.get("/:id/download", protect, getDownloadLink);

// Preview file
router.get("/:id/preview", protect, getFilePreview);

module.exports = router;
