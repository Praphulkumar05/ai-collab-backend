// controllers/aiController.js

const fs = require("fs");
const path = require("path");
const axios = require("axios");
const pdfParse = require("pdf-parse");
const mammoth = require("mammoth");
const Tesseract = require("tesseract.js");
const File = require("../models/File");

// =============================
// ⭐ GEMINI REST v1 CONFIG
// =============================
const GEMINI_API_KEY = process.env.GEMINI_API_KEY;
const GEMINI_MODEL = process.env.GEMINI_MODEL || "gemini-2.0-flash"; // safe default

if (!GEMINI_API_KEY) {
  console.warn("⚠️ GEMINI_API_KEY is missing in .env — AI routes will fail!");
}

// Generic REST call to Gemini v1
const callGemini = async (prompt) => {
  if (!GEMINI_API_KEY) {
    throw new Error("GEMINI_API_KEY is not set");
  }

  const modelName = GEMINI_MODEL.replace(/^models\//, ""); // just in case
  const url = `https://generativelanguage.googleapis.com/v1/models/${modelName}:generateContent?key=${GEMINI_API_KEY}`;

  const body = {
    contents: [
      {
        role: "user",
        parts: [{ text: prompt }],
      },
    ],
  };

  const resp = await axios.post(url, body);
  const text =
    resp.data?.candidates?.[0]?.content?.parts?.[0]?.text ||
    resp.data?.candidates?.[0]?.output_text ||
    "";

  return text.trim();
};

// =============================
// ⭐ Helper: Download File
// =============================
const downloadFileFromUrl = async (url) => {
  const tempPath = path.join(__dirname, `../temp/temp-${Date.now()}`);
  await fs.promises.mkdir(path.dirname(tempPath), { recursive: true });

  const writer = fs.createWriteStream(tempPath);
  const response = await axios({ url, method: "GET", responseType: "stream" });

  response.data.pipe(writer);

  return new Promise((resolve, reject) => {
    writer.on("finish", () => resolve(tempPath));
    writer.on("error", reject);
  });
};

// =============================
// ⭐ Extract text (PDF, DOCX, Image)
// =============================
const extractTextFromFile = async (fileUrlOrLocalPath, mimetype) => {
  let tempPath;

  try {
    if (!fileUrlOrLocalPath) return "";

    // Remote URL → download locally
    if (typeof fileUrlOrLocalPath === "string" && fileUrlOrLocalPath.startsWith("http")) {
      tempPath = await downloadFileFromUrl(fileUrlOrLocalPath);
    } else {
      tempPath = fileUrlOrLocalPath;
    }

    if (!tempPath || !fs.existsSync(tempPath)) return "";

    // PDF
    if (mimetype && mimetype.includes("pdf")) {
      const buffer = fs.readFileSync(tempPath);
      const data = await pdfParse(buffer);
      return data.text || "";
    }

    // DOCX / Word
    if (
      mimetype?.includes("word") ||
      mimetype?.includes("docx") ||
      path.extname(tempPath).toLowerCase() === ".docx"
    ) {
      const result = await mammoth.extractRawText({ path: tempPath });
      return result.value || "";
    }

    // Image → OCR
    if (mimetype && mimetype.startsWith("image/")) {
      const result = await Tesseract.recognize(tempPath, "eng");
      return result.data.text || "";
    }

    // Fallback attempts: try as PDF
    try {
      const buffer = fs.readFileSync(tempPath);
      const pdfData = await pdfParse(buffer);
      if (pdfData.text) return pdfData.text;
    } catch (e) {}

    // Fallback: try as DOCX
    try {
      const docResult = await mammoth.extractRawText({ path: tempPath });
      if (docResult.value) return docResult.value;
    } catch (e) {}

    return "";
  } catch (err) {
    console.error("❌ TEXT EXTRACTION ERROR:", err.message || err);
    return "";
  } finally {
    try {
      if (tempPath && tempPath.includes("temp-") && fs.existsSync(tempPath)) {
        fs.unlinkSync(tempPath);
      }
    } catch (e) {}
  }
};

// =============================
// ⭐ UPLOAD + Extract text (AI upload route)
// =============================
const uploadFileToAI = async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ message: "No file uploaded" });

    const { originalname, mimetype, size, filename, path: cloudinaryPath } = req.file;
    const fileUrl = req.file.path; // cloudinary URL from multer-storage-cloudinary

    console.log("📤 AI Upload:", {
      originalname,
      mimetype,
      fileUrl,
    });

    const extractedText = await extractTextFromFile(fileUrl, mimetype);

    const fileDoc = new File({
      fileName: originalname,
      fileUrl,
      fileType: mimetype,
      size,
      cloudinaryPublicId: filename,
      cloudinaryUrl: fileUrl,
      uploadedBy: req.user._id,
      extractedText,
    });

    await fileDoc.save();

    return res.json({
      message: "File uploaded successfully",
      fileId: fileDoc._id,
      extractedText,
      fileUrl,
    });
  } catch (err) {
    console.error("UPLOAD ERROR:", err);
    return res.status(500).json({ message: "Upload failed", error: err.message });
  }
};

// =============================
// ⭐ Summarize File
// =============================
const summarizeFile = async (req, res) => {
  try {
    const { fileId } = req.body;
    if (!fileId) return res.status(400).json({ message: "fileId required" });

    const file = await File.findById(fileId);
    if (!file) return res.status(404).json({ message: "File not found" });

    let text = file.extractedText || "";

    // If for some reason extractedText is empty, re-extract from Cloudinary
    if (!text.trim()) {
      console.log("ℹ️ No extractedText in DB, re-extracting from Cloudinary...");
      text = await extractTextFromFile(file.cloudinaryUrl || file.fileUrl, file.fileType);
      file.extractedText = text;
      await file.save();
    }

    if (!text.trim()) {
      return res.status(400).json({ message: "File contains no readable text" });
    }

    const prompt = `
Summarize this document into clear, structured bullet points and short paragraphs.
Focus ONLY on the information present in the document.

--- DOCUMENT START ---
${text.slice(0, 15000)}
--- DOCUMENT END ---
`;

    const summary = await callGemini(prompt);

    return res.json({ message: "Summary generated", summary });
  } catch (err) {
    console.error("SUMMARY ERROR:", err);
    return res.status(500).json({ message: "Summarization failed", error: err.message });
  }
};

// =============================
// ⭐ Chat with AI (document-aware)
// =============================
const chatWithAI = async (req, res) => {
  try {
    const { prompt, fileId, fileUrl } = req.body;
    if (!prompt) return res.status(400).json({ message: "Prompt required" });

    let context = "";
    let usedFile = null;

    // 1️⃣ Preferred: fileId
    if (fileId) {
      usedFile = await File.findById(fileId);
    }

    // 2️⃣ If no fileId but fileUrl is sent, use that (NOT stored)
    if (!usedFile && fileUrl) {
      console.log("ℹ️ Using direct fileUrl for context (not stored)...");
      context = await extractTextFromFile(fileUrl, null);
    }

    // 3️⃣ Fallback: latest file of this user
    if (!usedFile && req.user?._id) {
      usedFile = await File.findOne({ uploadedBy: req.user._id }).sort({ createdAt: -1 });
    }

    if (usedFile) {
      context = usedFile.extractedText || "";
      if (!context.trim()) {
        // Re-extract if DB text is empty
        console.log("ℹ️ Re-extracting text for chat from Cloudinary...");
        context = await extractTextFromFile(
          usedFile.cloudinaryUrl || usedFile.fileUrl,
          usedFile.fileType
        );
        usedFile.extractedText = context;
        await usedFile.save();
      }
    }

    const finalContext = (context || "").slice(0, 15000);

    const fullPrompt = finalContext
      ? `
You are a document analysis assistant.
You MUST answer ONLY using the content of the document below.
If the answer is not present in the document, say
"I cannot find this information in the document."

--- DOCUMENT START ---
${finalContext}
--- DOCUMENT END ---

User message: ${prompt}
`
      : `
You are a helpful assistant. The user tried to chat about a document,
but I could not load any document text. Answer normally.

User message: ${prompt}
`;

    const answer = await callGemini(fullPrompt);

    return res.json({
      success: true,
      answer,
      usedFileId: usedFile ? usedFile._id : null,
    });
  } catch (err) {
    console.error("CHAT ERROR:", err);
    return res.status(500).json({ message: "Chat failed", error: err.message });
  }
};

// =============================
// ⭐ Ask question about file — STRICT document-based
// =============================
const askQuestionAboutFile = async (req, res) => {
  try {
    const { fileId } = req.params;
    const { question } = req.body;

    if (!question) return res.status(400).json({ message: "Question required" });

    const file = await File.findById(fileId);
    if (!file) return res.status(404).json({ message: "File not found" });

    let context = file.extractedText || "";

    if (!context.trim()) {
      console.log("ℹ️ No extractedText in DB, re-extracting for askQuestion...");
      context = await extractTextFromFile(file.cloudinaryUrl || file.fileUrl, file.fileType);
      file.extractedText = context;
      await file.save();
    }

    if (!context.trim()) {
      return res.status(400).json({ message: "File contains no readable text" });
    }

    const finalContext = context.slice(0, 15000);

    const prompt = `
You are an expert assistant.
Answer the user's question based STRICTLY on the document below.
If the answer is not in the document, say clearly:
"I cannot find this information in the document."

--- DOCUMENT START ---
${finalContext}
--- DOCUMENT END ---

Question: ${question}
`;

    const answer = await callGemini(prompt);

    return res.json({ answer });
  } catch (err) {
    console.error("ASK ERROR:", err);
    return res.status(500).json({ message: "AI Q&A failed", error: err.message });
  }
};

// =============================
// ⭐ EXPORTS
// =============================
module.exports = {
  extractTextFromFile,
  uploadFileToAI,
  summarizeFile,
  chatWithAI,
  askQuestionAboutFile,
};
