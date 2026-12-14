import { Response } from 'express';
import { AuthRequest } from '../../common/middleware/auth.middleware';
import { bookingService } from './booking.service';
import logger from '../../infrastructure/logger/logger';
import {
  bookingFilterOptionsQuerySchema,
  bookingInventoryConsumptionAdjustmentSchema,
  bookingInventoryConsumptionCreateSchema,
  bookingInventoryConsumptionUpdateSchema,
  bookingInventoryProductQuerySchema,
} from '../../validators/bookings';
import { serviceLookupQuerySchema, serviceLookupTypeSchema } from '../../validators/services';
import { isVendorUser } from '../../common/utils/role.util';
import {
  adjustBookingInventoryConsumption,
  deleteBookingInventoryConsumptionItem,
  estimateBookingInventory,
  getBookingInventoryConsumption,
  listBookingInventoryProducts,
  previewBookingInventoryConsumption,
  replaceDraftBookingInventoryConsumption,
  updateBookingInventoryConsumptionItem,
} from '../inventory/service-consumption.service';

export const bookingController = {
  async getBookingLookups(req: AuthRequest, res: Response) {
    try {
      const { type } = serviceLookupTypeSchema.parse(req.params);
      const query = serviceLookupQuerySchema.parse(req.query);
      const admin = req.user!.roles.some((role) => ['ADMIN', 'SUPER_ADMIN'].includes(role));
      if (type === 'vendors' && !admin) {
        throw { status: 403, code: 'SERVICE_LOOKUP_FORBIDDEN', message: 'Only administrators can select a Vendor.' };
      }
      if (type === 'salons' && admin && !query.vendorId) {
        throw { status: 400, code: 'SERVICE_VENDOR_REQUIRED', message: 'Select a Vendor before loading salons.' };
      }
      if (type === 'branches' && !query.salonId) {
        throw { status: 400, code: 'SERVICE_SALON_REQUIRED', message: 'Select a Salon before loading branches.' };
      }
      const data = await bookingService.getBookingFilterOptions(req.user!, query);
      const options = type === 'vendors' ? data.vendors
        : type === 'salons' ? data.salons
          : type === 'branches' ? data.branches
            : [];
      const compatibleOptions = options.map((option: any) => ({ ...option, label: option.label ?? option.name }));
      const total = data.pagination.totals[type];
      res.json({
        success: true,
        data: compatibleOptions,
        pagination: { page: data.pagination.page, limit: data.pagination.limit, total, totalPages: Math.ceil(total / data.pagination.limit) },
      });
    } catch (error: any) {
      res.status(error.status || 500).json({ success: false, code: error.code, message: error.message });
    }
  },
  async getBookingFilterOptions(req: AuthRequest, res: Response) {
    try {
      const query = bookingFilterOptionsQuerySchema.parse(req.query);
      const data = await bookingService.getBookingFilterOptions(req.user!, query);
      res.json({ success: true, data });
    } catch (error: any) {
      res.status(error.status || 500).json({ success: false, code: error.code, message: error.message });
    }
  },
  async getAllBookings(req: AuthRequest, res: Response) {
    try {
      const rawSalonId = typeof req.params.salonId === 'string' ? req.params.salonId : undefined;
      const requestedSalonId = rawSalonId === 'all' ? undefined : rawSalonId ?? (typeof req.query.salonId === 'string' ? req.query.salonId : undefined);
      const isAdmin = req.user?.roles.includes('ADMIN') || req.user?.roles.includes('SUPER_ADMIN');
      const ownerId = !isAdmin ? req.user?.userId : undefined;
      const safeQuery = { ...req.query } as Record<string, any>;
      delete safeQuery.signal;

      const result = await bookingService.getAllBookings(
        requestedSalonId,
        safeQuery,
        ownerId,
        false,
        Boolean(!isAdmin && req.user && isVendorUser(req.user.roles)),
      );
      if (String(req.query.includeSummary).toLowerCase() === "true" && result?.bookings) {
        const filtered = result.bookings.filter((booking: any) => !["CANCELLED", "NO_SHOW"].includes(booking.status));
        const collected = result.bookings
          .filter((booking: any) => booking.status === "DONE")
          .reduce((sum: number, booking: any) => sum + Number(booking.finalAmount ?? 0), 0);
        const upcomingValue = result.bookings
          .filter((booking: any) => ["CONFIRMED", "PENDING", "CHECKED_IN", "IN_PROGRESS"].includes(booking.status))
          .reduce((sum: number, booking: any) => sum + Number(booking.finalAmount ?? 0), 0);
        (result as any).summary = {
          bookings: filtered.length,
          collected,
          upcomingValue,
        };
      }
      res.json({ success: true, data: result });
    } catch (error: any) {
      const status = error?.status || 500;
      if (status === 403) {
        console.warn('booking_access_denied', {
          requestId: req.header('X-Request-ID'),
          userId: req.user?.userId,
          role: req.user?.roles?.[0] ?? null,
          roles: req.user?.roles ?? [],
          requestedSalonId: req.query.salonId ?? null,
          requestedBranchId: req.query.branchId ?? null,
          route: req.originalUrl,
          code: error?.code ?? 'BOOKING_PERMISSION_DENIED',
          message: error.message,
        });
      }
      res.status(status).json({
        success: false,
        code: error?.code ?? (status === 403 ? 'BOOKING_PERMISSION_DENIED' : 'BOOKING_LIST_FAILED'),
        message: error.message || 'Unable to load bookings',
      });
    }
  },

  async getBookingById(req: AuthRequest, res: Response) {
    try {
      const id = req.params.id as string;
      const result = await bookingService.getBookingById(id, req.user);
      if (!result) return res.status(404).json({ success: false, message: 'Booking not found' });
      res.json({ success: true, data: result });
    } catch (error: any) {
      res.status(error.status || 500).json({ success: false, code: error.code, message: error.message });
    }
  },
  async inventoryConsumptionPreview(req: AuthRequest, res: Response) {
    try {
      const data = await previewBookingInventoryConsumption(req.params.id as string, req.user!);
      res.json({ success: true, data });
    } catch (error: any) {
      res.status(error.status || 500).json({ success: false, code: error.code, message: error.message });
    }
  },
  async inventoryEstimate(req: AuthRequest, res: Response) {
    try {
      const data = await estimateBookingInventory(req.params.id as string, req.user!);
      res.json({ success: true, data });
    } catch (error: any) {
      console.error("booking_inventory_estimate_request_failed", {
        bookingId: req.params.id,
        error: error instanceof Error ? error.message : error,
      });
      res.status(error.status || 500).json({ success: false, code: error.code, message: error.message });
    }
  },
  async inventoryConsumption(req: AuthRequest, res: Response) {
    try {
      const data = await getBookingInventoryConsumption(req.params.id as string, req.user!);
      res.json({ success: true, data });
    } catch (error: any) {
      res.status(error.status || 500).json({ success: false, code: error.code, message: error.message });
    }
  },
  async inventoryConsumptionProducts(req: AuthRequest, res: Response) {
    try {
      const { categoryId } = bookingInventoryProductQuerySchema.parse(req.query);
      const data = await listBookingInventoryProducts(req.params.id as string, req.user!, categoryId);
      res.json({ success: true, data });
    } catch (error: any) {
      res.status(error.status || (error.name === 'ZodError' ? 400 : 500)).json({ success: false, code: error.code, message: error.message });
    }
  },
  async saveInventoryConsumption(req: AuthRequest, res: Response) {
    try {
      const { items } = bookingInventoryConsumptionCreateSchema.parse(req.body);
      const data = await replaceDraftBookingInventoryConsumption(req.params.id as string, req.user!, items);
      res.json({ success: true, data });
    } catch (error: any) {
      res.status(error.status || (error.name === 'ZodError' ? 400 : 500)).json({ success: false, code: error.code, message: error.message });
    }
  },
  async updateInventoryConsumptionItem(req: AuthRequest, res: Response) {
    try {
      const { quantity, adjustmentReason } = bookingInventoryConsumptionUpdateSchema.parse(req.body);
      const data = await updateBookingInventoryConsumptionItem(
        req.params.id as string,
        req.params.consumptionId as string,
        req.user!,
        quantity,
        adjustmentReason,
      );
      res.json({ success: true, data });
    } catch (error: any) {
      res.status(error.status || (error.name === 'ZodError' ? 400 : 500)).json({ success: false, code: error.code, message: error.message });
    }
  },
  async deleteInventoryConsumptionItem(req: AuthRequest, res: Response) {
    try {
      const data = await deleteBookingInventoryConsumptionItem(
        req.params.id as string,
        req.params.consumptionId as string,
        req.user!,
      );
      res.json({ success: true, data });
    } catch (error: any) {
      res.status(error.status || 500).json({ success: false, code: error.code, message: error.message });
    }
  },
  async adjustInventoryConsumption(req: AuthRequest, res: Response) {
    try {
      const { items } = bookingInventoryConsumptionAdjustmentSchema.parse(req.body);
      const data = await adjustBookingInventoryConsumption(req.params.id as string, req.user!, items);
      res.json({ success: true, data });
    } catch (error: any) {
      res.status(error.status || (error.name === 'ZodError' ? 400 : 500)).json({ success: false, code: error.code, message: error.message });
    }
  },

  async createBooking(req: AuthRequest, res: Response) {
    const requestId = req.header('X-Request-ID') ?? String(res.getHeader('X-Request-ID') ?? '');
    try {
      const salonId = req.params.salonId as string;
      const result = await bookingService.createBooking(salonId, req.body, req.user, undefined, requestId || undefined);
      res.status(201).json({ success: true, data: result });
    } catch (error: any) {
      const databaseFailures: Record<string, { status: number; code: string; message: string }> = {
        P2002: {
          status: 409,
          code: 'BOOKING_CONFLICT',
          message: 'A booking or customer record conflicts with another request. Refresh availability and try again.',
        },
        P2003: {
          status: 400,
          code: 'INVALID_BOOKING_REFERENCE',
          message: 'A selected salon, branch, customer, staff member, or service is no longer available.',
        },
        P2025: {
          status: 404,
          code: 'BOOKING_REFERENCE_NOT_FOUND',
          message: 'A selected booking or customer record could not be found. Refresh and try again.',
        },
        P2034: {
          status: 409,
          code: 'BOOKING_SLOT_CONFLICT',
          message: 'Booking availability changed while saving. Refresh availability and try again.',
        },
      };
      const databaseFailure = databaseFailures[error?.code];
      const status = error?.status
        ?? databaseFailure?.status
        ?? 500;
      logger.error('booking_creation_failed', {
        requestId: requestId || undefined,
        salonId: req.params.salonId,
        userId: req.user?.userId,
        location: 'booking.service.createBooking',
        errorName: error?.name,
        errorCode: error?.code,
        errorMessage: error instanceof Error ? error.message : String(error),
      });
      res.status(status).json({
        success: false,
        code: status >= 500 ? 'BOOKING_CREATE_FAILED' : databaseFailure?.code ?? error?.code,
        message: status >= 500 ? 'Unable to save booking right now.' : databaseFailure?.message ?? error?.message ?? 'Invalid booking information.',
        ...(requestId ? { requestId } : {}),
      });
    }
  },

  async updateBooking(req: AuthRequest, res: Response) {
    try {
      const id = req.params.id as string;
      const result = await bookingService.updateBooking(id, req.body, req.user);
      res.json({
        success: true,
        ...(req.body.status === "CHECKED_IN" ? { message: "Customer checked in successfully" } : {}),
        ...(req.body.status === "IN_PROGRESS" ? { message: "Service started successfully" } : {}),
        data: result,
      });
    } catch (error: any) {
      res.status(error.status || 500).json({ success: false, code: error.code, message: error.message });
    }
  },

  async updateBookingServiceStatus(req: AuthRequest, res: Response) {
    try {
      const { id, bookingServiceId } = req.params;
      const result = await bookingService.updateBookingServiceStatus(
        id as string,
        bookingServiceId as string,
        req.body.status,
        req.user,
      );
      res.json({ success: true, data: result });
    } catch (error: any) {
      res.status(error.status || 500).json({ success: false, code: error.code, message: error.message });
    }
  },

  async addPayment(req: AuthRequest, res: Response) {
    try {
      const id = req.params.id as string;
      const result = await bookingService.addPayment(id, req.body, req.user);
      res.status(201).json({ success: true, data: result });
    } catch (error: any) {
      res.status(error.status || 500).json({ success: false, message: error.message });
    }
  },

  async verifyRazorpayPayment(req: AuthRequest, res: Response) {
    try {
      const result = await bookingService.verifyRazorpayPayment(req.params.id as string, req.body, req.user);
      res.json({ success: true, data: result });
    } catch (error: any) { res.status(error.status || 500).json({ success: false, code: error.code, message: error.message }); }
  },

  async cancelBooking(req: AuthRequest, res: Response) {
    try {
      const id = req.params.id as string;
      const result = await bookingService.cancelBooking(id, req.user);
      res.json({ success: true, data: result });
    } catch (error: any) {
      res.status(error.status || 500).json({ success: false, message: error.message });
    }
  },
};
