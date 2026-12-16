import { NextFunction, Request, Response } from "express";
import * as reviewService from "./review-management.service";

const actorId = (req: Request) => (req as any).user.userId as string;
const respond = (res: Response, data: unknown, status = 200) =>
  res.status(status).json({ success: true, data });
const respondPaginated = (res: Response, result: { data: unknown[]; pagination: unknown }) =>
  res.status(200).json({ success: true, ...result });

export async function createCustomerReview(req: Request, res: Response, next: NextFunction) {
  try {
    return respond(res, await reviewService.createCustomerReview(actorId(req), req.body), 201);
  } catch (error) {
    return next(error);
  }
}

export async function listCustomerReviews(req: Request, res: Response, next: NextFunction) {
  try {
    return respondPaginated(res, await reviewService.listCustomerReviews(actorId(req), req.query as any));
  } catch (error) {
    return next(error);
  }
}

export async function getCustomerReview(req: Request, res: Response, next: NextFunction) {
  try {
    return respond(res, await reviewService.getCustomerReview(actorId(req), String(req.params.id)));
  } catch (error) {
    return next(error);
  }
}

export async function updateCustomerReview(req: Request, res: Response, next: NextFunction) {
  try {
    return respond(res, await reviewService.updateCustomerReview(actorId(req), String(req.params.id), req.body));
  } catch (error) {
    return next(error);
  }
}

export async function deleteCustomerReview(req: Request, res: Response, next: NextFunction) {
  try {
    return respond(res, await reviewService.deleteCustomerReview(actorId(req), String(req.params.id)));
  } catch (error) {
    return next(error);
  }
}

export async function listAdminReviews(req: Request, res: Response, next: NextFunction) {
  try {
    return respondPaginated(res, await reviewService.listAdminReviews(req.query as any));
  } catch (error) {
    return next(error);
  }
}

export async function getAdminReview(req: Request, res: Response, next: NextFunction) {
  try {
    return respond(res, await reviewService.getAdminReview(String(req.params.id)));
  } catch (error) {
    return next(error);
  }
}

export function moderateReview(action: "APPROVE" | "HIDE" | "REJECT" | "RESTORE") {
  return async (req: Request, res: Response, next: NextFunction) => {
    try {
      return respond(res, await reviewService.moderateReview(
        actorId(req),
        String(req.params.id),
        action,
        req.body,
      ));
    } catch (error) {
      return next(error);
    }
  };
}

export async function updateReviewVisibility(req: Request, res: Response, next: NextFunction) {
  try {
    return respond(res, await reviewService.moderateReview(
      actorId(req),
      String(req.params.id),
      "SET_VISIBILITY",
      req.body,
    ));
  } catch (error) {
    return next(error);
  }
}

export async function listAdminReviewSalons(req: Request, res: Response, next: NextFunction) {
  try {
    return respondPaginated(res, await reviewService.listAdminReviewSalons(req.query as any));
  } catch (error) {
    return next(error);
  }
}

export async function getAdminReviewSummary(req: Request, res: Response, next: NextFunction) {
  try {
    return respond(res, await reviewService.getAdminReviewSummary(
      typeof req.query.salonId === "string" ? req.query.salonId : undefined,
    ));
  } catch (error) {
    return next(error);
  }
}

export async function createModerationRequest(req: Request, res: Response, next: NextFunction) {
  try {
    return respond(res, await reviewService.createSalonModerationRequest(
      actorId(req),
      String(req.params.id),
      req.body,
    ), 201);
  } catch (error) {
    return next(error);
  }
}

export async function listVendorModerationRequests(req: Request, res: Response, next: NextFunction) {
  try {
    return respond(res, await reviewService.listVendorReviewModerationRequests(
      actorId(req),
      String(req.params.id),
    ));
  } catch (error) {
    return next(error);
  }
}

export async function listAdminModerationRequests(req: Request, res: Response, next: NextFunction) {
  try {
    return respondPaginated(res, await reviewService.listAdminModerationRequests(req.query as any));
  } catch (error) {
    return next(error);
  }
}

export function decideModerationRequest(decision: "APPROVED" | "REJECTED") {
  return async (req: Request, res: Response, next: NextFunction) => {
    try {
      return respond(res, await reviewService.decideModerationRequest(
        actorId(req),
        String(req.params.requestId),
        decision,
        req.body.reason,
      ));
    } catch (error) {
      return next(error);
    }
  };
}
