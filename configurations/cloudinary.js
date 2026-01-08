// configurations/cloudinary.js
const cloudinary = require("cloudinary").v2;
const { CloudinaryStorage } = require("multer-storage-cloudinary");
const dotenv = require("dotenv");

dotenv.config();

// ✅ Configure Cloudinary
cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
});

// ✅ Cloudinary Storage Setup for multer
const storage = new CloudinaryStorage({
  cloudinary,
  params: async (req, file) => {
    let resourceType = "raw";

    if (file.mimetype.startsWith("image/")) {
      resourceType = "image";
    } else if (file.mimetype.startsWith("video/")) {
      resourceType = "video";
    }

    console.log(`📤 Uploading ${file.originalname} as ${resourceType}`);

    return {
      folder: "ai-collab-files",
      resource_type: resourceType,
      public_id: `${Date.now()}-${file.originalname.split(".")[0]}`,
      access_mode: "public",
    };
  },
});

// ✅ Helper: build public URL (for frontend or AI processing)
const getPublicUrl = (publicId, resourceType = "raw") =>
  cloudinary.url(publicId, {
    resource_type: resourceType,
    secure: true,
  });

module.exports = { cloudinary, storage, getPublicUrl };
