// Controller for Founder Reports (Module 9)
import prisma from "../lib/prisma.js";
import { sendSuccess, sendError } from "../lib/response.js";
import * as reportsService from "../services/founder-reports.service.js";

/**
 * 9.1 GET /founder/reports
 */
export const getReports = async (req, res, next) => {
  try {
    const data = await reportsService.getReportsCatalogue();
    return sendSuccess(res, data);
  } catch (err) {
    return next(err);
  }
};

/**
 * 9.2 GET /founder/reports/:type/download
 * Downloads PDF or Excel report
 */
export const downloadReport = async (req, res, next) => {
  try {
    const { type } = req.params;
    const format = (req.query.format || "pdf").toLowerCase();
    const period = req.query.period || "current";
    if (!["pdf", "xlsx"].includes(format)) {
      return sendError(res, 400, "VALIDATION_ERROR", "format must be pdf or xlsx");
    }
    reportsService.reportWindow(type, period);

    if (format === "xlsx") {
      const buffer = await reportsService.generateExcelReportBuffer(type, period);
      res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
      res.setHeader("Content-Disposition", `attachment; filename="zippsalon-${type}-${period}.xlsx"`);
      return res.send(buffer);
    }

    // Default: PDF
    const buffer = await reportsService.generatePdfReportBuffer(type, period);
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `attachment; filename="zippsalon-${type}-${period}.pdf"`);
    return res.send(buffer);
  } catch (err) {
    return next(err);
  }
};

/**
 * 9.3 POST /founder/reports/generate
 * Async generation, returns 202 Accepted
 */
export const generateReport = async (req, res, next) => {
  try {
    const { type = "annual", period = "current", format = "pdf" } = req.body;

    const job = await reportsService.createReportJob({
      type,
      period,
      format,
      requestedBy: req.userId,
    });

    return res.status(202).json({
      success: true,
      data: {
        jobId: job.id,
        status: job.status,
        type: job.type,
        period: job.period,
        format: job.format,
        message: "Report generated; download uses current records for the selected period",
      },
      meta: { asOf: new Date().toISOString(), cached: false },
    });
  } catch (err) {
    return next(err);
  }
};

/**
 * 9.4 GET /founder/reports/jobs/:jobId
 * Poll status (queued, running, done, failed)
 */
export const getReportJobStatus = async (req, res, next) => {
  try {
    const { jobId } = req.params;
    const job = await prisma.reportJob.findUnique({ where: { id: jobId } });
    if (!job) {
      return sendError(res, 404, "NOT_FOUND", "Report job not found");
    }

    return sendSuccess(res, {
      jobId: job.id,
      status: job.status,
      type: job.type,
      period: job.period,
      format: job.format,
      fileUrl: job.fileUrl || null,
      error: job.error || null,
    });
  } catch (err) {
    return next(err);
  }
};

/**
 * 9.5 POST /founder/reports/email
 */
export const emailReport = async (req, res, next) => {
  try {
    // No report-email transport exists. Never claim that an email was queued.
    return sendError(res, 501, "NOT_IMPLEMENTED", "Report email delivery is not configured; use the download endpoint");
  } catch (err) {
    return next(err);
  }
};

