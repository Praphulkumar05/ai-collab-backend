// routes/aiRoutes.js
const express = require("express");
const router = express.Router();
const multer = require("multer");
const { storage } = require("../configurations/cloudinary.js");
const upload = multer({ storage });
const { protect } = require("../middleware/authMiddleware.js");

const {
  uploadFileToAI,
  summarizeFile,
  chatWithAI,
  askQuestionAboutFile,
} = require("../controllers/aiController.js");

// Test routes
router.get("/test", (req, res) => res.json({ message: "AI Routes Working ✅" }));
router.get("/me", protect, (req, res) => res.json(req.user));

// Upload file
router.post("/upload", protect, upload.single("file"), uploadFileToAI);

// Summarize file
router.post("/summarize", protect, summarizeFile);

// Chat with AI about file
router.post("/chat", protect, chatWithAI);

// Question about file
router.post("/ask/:fileId", protect, askQuestionAboutFile);

// Backwards compatibility
router.post("/ask", protect, async (req, res, next) => {
  const { prompt, fileId, question } = req.body;
  try {
    if (fileId) {
      req.params.fileId = fileId;
      req.body.question = prompt || question;
      return require("../controllers/aiController.js").askQuestionAboutFile(req, res);
    }
    req.body.prompt = prompt || question;
    return require("../controllers/aiController.js").chatWithAI(req, res);
  } catch (err) {
    next(err);
  }
});

module.exports = router;
