import { NextFunction, Request, Response } from "express";
import { discoverNearbySalons } from "./customer-discovery.service";
import { nearbySalonQuerySchema } from "../../validators/customer-discovery";

export async function nearbySalons(req: Request, res: Response, next: NextFunction) {
  try {
    const data = await discoverNearbySalons(nearbySalonQuerySchema.parse(req.query));
    return res.json({
      success: true,
      message: data.salons.length
        ? "Nearby salons fetched successfully"
        : "No salons available in your search area",
      data,
    });
  } catch (error) {
    return next(error);
  }
}
