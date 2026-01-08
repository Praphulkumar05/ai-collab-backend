require("dotenv").config();
const express = require("express");
const http = require("http");
const cors = require("cors");
const { Server } = require("socket.io");
const path = require("path");

const connectDB = require("./configurations/db.js");
const authRoutes = require("./routes/authRoutes.js");
const fileRoutes = require("./routes/fileRoutes.js");
const versionRoutes = require("./routes/versionRoutes.js");
const aiRoutes = require("./routes/aiRoutes.js");

connectDB();

const app = express();
const server = http.createServer(app);

// ====================== CORS ======================
const allowedOrigin = "http://localhost:3000";

app.use(
  cors({
    origin: allowedOrigin,
    methods: ["GET", "POST", "PUT", "DELETE", "PATCH", "OPTIONS"],
    credentials: true,
  })
);

// Preflight
app.options(/.*/, cors({ origin: allowedOrigin, credentials: true }));

// ====================== Parsers ======================
app.use(express.json({ limit: "10mb" }));
app.use(express.urlencoded({ extended: true }));

// ====================== Routes ======================
app.use("/api/auth", authRoutes);
app.use("/api/files", fileRoutes);
app.use("/api/version", versionRoutes);
app.use("/api/ai", aiRoutes);

console.log("✅ AI Routes Loaded Successfully");

// Diagnostic route logger
const listEndpoints = require("express-list-endpoints");
console.table(listEndpoints(app));

// Serve uploads if needed
app.use("/uploads", express.static(path.join(__dirname, "uploads")));

// Root
app.get("/", (req, res) => res.send("✅ AI Collaboration Backend Running"));

// ====================== SOCKET.IO ======================
const io = new Server(server, {
  cors: { origin: allowedOrigin, credentials: true },
});

io.on("connection", (socket) => {
  console.log("🟢 User connected:", socket.id);

  // Join File Room
  socket.on("join-file", (fileId) => {
    socket.join(fileId);
    console.log(`📄 ${socket.id} joined file room: ${fileId}`);
  });

  // Leave File Room
  socket.on("leave-file", (fileId) => {
    socket.leave(fileId);
    console.log(`↩️ ${socket.id} left file room: ${fileId}`);
  });

  // Broadcast text changes to other users
  socket.on("edit-file", ({ fileId, content }) => {
    socket.to(fileId).emit("file-updated", content);
  });

  socket.on("disconnect", () => {
    console.log("🔴 Disconnected:", socket.id);
  });
});

// ====================== API 404 Handler ======================
app.use((req, res, next) => {
  if (req.originalUrl.startsWith("/api")) {
    return res.status(404).json({
      message: `API Endpoint not found: ${req.originalUrl}`,
    });
  }
  next();
});

// ====================== Global Error Handler ======================
app.use((err, req, res, next) => {
  console.error("🔥 Error:", err.stack);
  const statusCode = err.status || 500;
  res.status(statusCode).json({ message: err.message || "Server Error" });
});

// ====================== Start Server ======================
const PORT = process.env.PORT || 5000;
server.listen(PORT, () => console.log(`🚀 Server running on port ${PORT}`));
