// middleware/authMiddleware.js
const jwt = require("jsonwebtoken");
const User = require("../models/User.js");

const protect = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      return res.status(401).json({ message: "No token provided. Please log in again." });
    }

    const token = authHeader.split(" ")[1];
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    req.user = await User.findById(decoded.id).select("-password");

    if (!req.user) {
      return res.status(401).json({ message: "User not found. Please log in again." });
    }

    next();
  } catch (error) {
    console.error("🔒 Auth error:", error.message);
    return res.status(401).json({ message: "Invalid or expired token. Please log in again." });
  }
};

module.exports = { protect };
