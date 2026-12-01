import { NextFunction, Response } from "express";
import { AuthRequest } from "../../common/middleware/auth.middleware";
import * as reportService from "./inventory-report.service";
import {
  dailyInventoryReportHistoryQuerySchema,
  dailyInventoryReportIdParamsSchema,
  dailyInventoryReportSettingsQuerySchema,
  dailyInventoryReportSettingsSchema,
  dailyInventoryReportTestSchema,
} from "./inventory-report.validation";

const actor = (req: AuthRequest) => ({ userId: req.user!.userId, roles: req.user!.roles });

export const inventoryReportController = {
  async getSettings(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const { salonId, branchId } = dailyInventoryReportSettingsQuerySchema.parse(req.query);
      res.json({ success: true, data: await reportService.getDailyReportSettings(salonId, actor(req), branchId) });
    } catch (error) { next(error); }
  },
  async preview(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const { salonId, reportDate, branchId, period } = dailyInventoryReportSettingsQuerySchema.parse(req.query);
      res.json({ success: true, data: await reportService.previewDailyInventoryReport(salonId, actor(req), reportDate, branchId, period) });
    } catch (error) { next(error); }
  },
  async saveSettings(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const input = dailyInventoryReportSettingsSchema.parse(req.body);
      res.json({ success: true, data: await reportService.saveDailyReportSettings(input, actor(req)) });
    } catch (error) { next(error); }
  },
  async history(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const query = dailyInventoryReportHistoryQuerySchema.parse(req.query);
      res.json({ success: true, data: await reportService.listDailyReports(query.salonId, actor(req), query.limit, query.branchId, query.period) });
    } catch (error) { next(error); }
  },
  async retry(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const { id } = dailyInventoryReportIdParamsSchema.parse(req.params);
      res.json({ success: true, data: await reportService.retryDailyReport(id, actor(req)) });
    } catch (error) { next(error); }
  },
  async test(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const { salonId, branchId } = dailyInventoryReportTestSchema.parse(req.body);
      res.json({ success: true, data: await reportService.sendDailyInventoryReportTest(salonId, actor(req), branchId) });
    } catch (error) { next(error); }
  },
};
