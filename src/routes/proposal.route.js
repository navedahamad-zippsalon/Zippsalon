import express from "express";
import authMiddleware from "../middlewares/authMiddleware.js";
import authRoles from "../middlewares/authRole.js";
import { proposalQcLock } from "../middlewares/leadQcLock.js";
import { validate } from "../middlewares/validate.js";
import {
    createProposalSchema,
    updateProposalSchema,
    sendProposalSchema,
    signProposalSchema,
} from "../schemas/proposal.schema.js";

import {
    getProposals,
    getProposalStats,
    getProposalById,
    createProposal,
    updateProposal,
    sendProposal,
    getProposalPdf,
    signProposal,
    deleteProposal,
} from "../controllers/proposal.controller.js";

const router = express.Router();

router.use(authMiddleware);

// /stats must stay ABOVE /:id, or "stats" is treated as an id
router.get("/", authRoles("proposals.read"), getProposals); // 5.1
router.get("/stats", authRoles("proposals.read"), getProposalStats); // 5.2
router.get("/:id", authRoles("proposals.read"), getProposalById); // 5.3
router.post("/", authRoles("proposals.create"), proposalQcLock, validate(createProposalSchema), createProposal); // 5.4
router.put("/:id", authRoles("proposals.update"), proposalQcLock, validate(updateProposalSchema), updateProposal); // 5.5
router.post("/:id/send", authRoles("proposals.send"), proposalQcLock, validate(sendProposalSchema), sendProposal); // 5.6
router.get("/:id/pdf", authRoles("proposals.read"), getProposalPdf); // 5.7
router.post("/:id/sign", authRoles("proposals.sign"), proposalQcLock, validate(signProposalSchema), signProposal); // 5.8
router.delete("/:id", authRoles("proposals.delete"), proposalQcLock, deleteProposal); // 5.9

export default router;
