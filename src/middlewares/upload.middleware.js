import multer from "multer";

// File types we accept for lead attachments (documents, images, voice notes)
const ALLOWED_ATTACHMENT_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/pdf",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "text/csv",
  "audio/mpeg",
  "audio/mp4",
  "audio/x-m4a",
  "audio/aac",
  "audio/wav",
  "audio/webm",
  "audio/ogg",
];

// 1) Attachments: kept in memory, then the controller sends them to Supabase
const attachmentUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024, files: 1 }, // 10 MB, one file
  fileFilter: (req, file, cb) => {
    if (ALLOWED_ATTACHMENT_TYPES.includes(file.mimetype)) return cb(null, true);
    cb(new Error("This file type is not allowed"));
  },
});

// 2) CSV import: kept in memory (we read it and throw it away)
const csvUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 2 * 1024 * 1024, files: 1 }, // 2 MB, one file
  fileFilter: (req, file, cb) => {
    if (file.originalname.toLowerCase().endsWith(".csv")) return cb(null, true);
    cb(new Error("Only .csv files are allowed"));
  },
});

// Multer reports problems through an error. This turns them into our JSON format.
const runMulter = (middleware) => (req, res, next) => {
  middleware(req, res, (error) => {
    if (!error) return next();

    let message = error.message;
    if (error.code === "LIMIT_FILE_SIZE") message = "File is too large";
    if (error.code === "LIMIT_UNEXPECTED_FILE") {
      message = "Send exactly one file in a field named 'file'";
    }

    return res.status(400).json({ success: false, message });
  });
};

export const uploadAttachmentFile = runMulter(attachmentUpload.single("file"));
export const uploadCsvFile = runMulter(csvUpload.single("file"));
