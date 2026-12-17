import { NextFunction, Request, Response } from "express";
import PDFDocument from "pdfkit";
import * as reviewService from "./review-management.service";
import { adminReviewListQuerySchema } from "./review-management.validation";

const actorId = (req: Request) => (req as any).user.userId as string;
const asRecord = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
const text = (value: unknown) => value === undefined || value === null ? "" : String(value);
const customerName = (review: Record<string, unknown>) => {
  const customer = asRecord(review.customer);
  return [customer.firstName, customer.lastName].filter(Boolean).join(" ");
};
const exportRow = (review: Record<string, unknown>) => {
  const salon = asRecord(review.salon);
  const booking = asRecord(review.booking);
  const service = asRecord(review.service);
  const bookingService = asRecord(review.bookingService);
  return [
    customerName(review),
    text(salon.name),
    text(review.reviewType),
    text(service.name || bookingService.name || (review.reviewType === "SALON" ? "N/A" : "")),
    text(booking.bookingNumber),
    text(review.rating),
    text(review.reviewText ?? review.comment),
    review.createdAt instanceof Date ? review.createdAt.toISOString() : text(review.createdAt),
    text(review.status),
  ];
};
const csvCell = (value: string) => {
  const safeValue = /^[\t\r\n ]*[=+\-@]/.test(value) ? `'${value}` : value;
  return `"${safeValue.replace(/"/g, '""')}"`;
};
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

export async function getBookingReviews(req: Request, res: Response, next: NextFunction) {
  try {
    return respond(res, await reviewService.getBookingReviews(actorId(req), String(req.params.bookingId)));
  } catch (error) {
    return next(error);
  }
}

export async function getBookingReviewEligibility(req: Request, res: Response, next: NextFunction) {
  try {
    return respond(res, await reviewService.getBookingReviewEligibility(actorId(req), String(req.params.bookingId)));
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

export async function exportAdminReviews(req: Request, res: Response, next: NextFunction) {
  try {
    const { format, page: _page, limit: _limit, ...rawFilters } = req.query as Record<string, unknown>;
    const filters = adminReviewListQuerySchema.parse(rawFilters);
    const columns = [
      "Customer Name",
      "Salon Name",
      "Review Type",
      "Service Name",
      "Booking Number",
      "Rating",
      "Review Description",
      "Review Date",
      "Status",
    ];
    const fileDate = new Date().toISOString().slice(0, 10);

    if (format === "csv") {
      res.setHeader("Content-Type", "text/csv; charset=utf-8");
      res.setHeader("Content-Disposition", `attachment; filename="reviews-${fileDate}.csv"`);
      res.setHeader("Cache-Control", "private, no-store");
      res.write(`\uFEFF${columns.map(csvCell).join(",")}\r\n`);
      let page = 1;
      while (true) {
        const result = await reviewService.listAdminReviews({ ...filters, page, limit: 100 });
        for (const review of result.data) {
          res.write(`${exportRow(asRecord(review)).map(csvCell).join(",")}\r\n`);
        }
        if (page >= result.pagination.totalPages) break;
        page += 1;
      }
      return res.end();
    }

    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `attachment; filename="reviews-${fileDate}.pdf"`);
    res.setHeader("Cache-Control", "private, no-store");
    const document = new PDFDocument({ size: "A4", layout: "landscape", margin: 32 });
    document.pipe(res);
    document.fontSize(16).font("Helvetica-Bold").text("Review Management Export");
    document.moveDown(0.5).fontSize(8).font("Helvetica").text(columns.join("  |  "));
    document.moveDown(0.5);
    let page = 1;
    while (true) {
      const result = await reviewService.listAdminReviews({ ...filters, page, limit: 100 });
      for (const review of result.data) {
        const row = exportRow(asRecord(review)).map((value) => value.replace(/\s+/g, " ").trim()).join("  |  ");
        if (document.y > document.page.height - 48) document.addPage();
        document.fontSize(7).text(row, { width: document.page.width - 64 });
        document.moveDown(0.4);
      }
      if (page >= result.pagination.totalPages) break;
      page += 1;
    }
    return document.end();
  } catch (error) {
    if (res.headersSent) {
      res.destroy(error instanceof Error ? error : undefined);
      return;
    }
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

export async function deleteAdminReview(req: Request, res: Response, next: NextFunction) {
  try {
    return respond(res, await reviewService.deleteAdminReview(
      actorId(req),
      String(req.params.id),
      req.body ?? {},
    ));
  } catch (error) {
    return next(error);
  }
}

export async function updateAdminReviewStatus(req: Request, res: Response, next: NextFunction) {
  try {
    return respond(res, await reviewService.updateAdminReviewStatus(
      actorId(req),
      String(req.params.id),
      req.body,
    ));
  } catch (error) {
    return next(error);
  }
}

export async function getPublicSalonReviews(req: Request, res: Response, next: NextFunction) {
  try {
    return respondPaginated(res, await reviewService.getPublicSalonReviews(
      String(req.params.salonId),
      req.query as any,
    ));
  } catch (error) {
    return next(error);
  }
}

export async function getPublicServiceReviews(req: Request, res: Response, next: NextFunction) {
  try {
    return respondPaginated(res, await reviewService.getPublicServiceReviews(
      String(req.params.serviceId),
      req.query as any,
    ));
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

export async function listAdminReviewServices(req: Request, res: Response, next: NextFunction) {
  try {
    return respondPaginated(res, await reviewService.listAdminReviewServices(req.query as any));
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
