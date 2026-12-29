import express from "express";
import authMiddleware from "../middlewares/authMiddleware.js";
import authRoles from "../middlewares/authRole.js";
import qcReadOnly from "../middlewares/qcReadOnly.js";
import { leadQcLock } from "../middlewares/leadQcLock.js";
import { sendToQc } from "../controllers/qc.controller.js";
import {
  uploadAttachmentFile,
  uploadCsvFile,
} from "../middlewares/upload.middleware.js";

import {
  getLeads,
  getKanban,
  getLeadById,
  createLead,
  updateLead,
  updateLeadStage,
  assignLead,
  deleteLead,
  getTimeline,
  addTimelineEntry,
  getChecklist,
  updateChecklist,
  getNotes,
  createNote,
  updateNote,
  deleteNote,
  getAttachments,
  uploadAttachment,
  deleteAttachment,
  importLeads,
  exportLeads,
} from "../controllers/lead.controller.js";

import { validate } from "../middlewares/validate.js";
import {
  createLeadSchema,
  updateLeadSchema,
  updateStageSchema,
  assignLeadSchema,
  addTimelineSchema,
  updateChecklistSchema,
  noteSchema,
} from "../schemas/lead.schema.js";

const router = express.Router();

router.use(authMiddleware);
router.use(qcReadOnly);

// Leads  (/kanban must stay ABOVE /:id, or "kanban" is treated as an id)
router.get("/", authRoles("leads.read"), getLeads); // 2.1
router.get("/kanban", authRoles("leads.read"), getKanban); // 2.2

router.get("/export", authRoles("leads.export"), exportLeads); // 2.21
router.post("/import", authRoles("leads.import"), uploadCsvFile, importLeads); // 2.20

router.post("/", authRoles("leads.create"), validate(createLeadSchema), createLead); // 2.4
router.get("/:id", authRoles("leads.read"), getLeadById); // 2.3
router.post("/:id/qc", authRoles("leads.send_qc"), leadQcLock, sendToQc);
router.put("/:id", authRoles("leads.update"), leadQcLock, validate(updateLeadSchema), updateLead); // 2.5
router.put("/:id/stage", authRoles("leads.update"), leadQcLock, validate(updateStageSchema), updateLeadStage); // 2.6
router.put("/:id/assign", authRoles("leads.assign"), leadQcLock, validate(assignLeadSchema), assignLead); // 2.7
router.delete("/:id", authRoles("leads.delete"), leadQcLock, deleteLead); // 2.8

// Timeline
router.get("/:id/timeline", authRoles("leads.read"), getTimeline); // 2.9
router.post("/:id/timeline", authRoles("leads.update"), leadQcLock, validate(addTimelineSchema), addTimelineEntry); // 2.10

// Go-Live checklist
router.get("/:id/checklist", authRoles("leads.read"), getChecklist); // 2.11
router.put("/:id/checklist", authRoles("leads.update"), leadQcLock, validate(updateChecklistSchema), updateChecklist); // 2.12

// Notes
router.get("/:id/notes", authRoles("leads.read"), getNotes); // 2.13
router.post("/:id/notes", authRoles("leads.update"), leadQcLock, validate(noteSchema), createNote); // 2.14
router.put("/:id/notes/:noteId", authRoles("leads.update"), leadQcLock, validate(noteSchema), updateNote); // 2.15
router.delete("/:id/notes/:noteId", authRoles("leads.update"), leadQcLock, deleteNote); // 2.16

// Attachments
router.get("/:id/attachments", authRoles("leads.read"), getAttachments); // 2.17
router.post(
  "/:id/attachments",
  authRoles("leads.update"),
  leadQcLock,
  uploadAttachmentFile,
  uploadAttachment,
); // 2.18

router.delete(
  "/:id/attachments/:attId",
  authRoles("leads.update"),
  leadQcLock,
  deleteAttachment,
); // 2.19

export default router;
