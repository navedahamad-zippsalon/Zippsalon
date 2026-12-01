import { Response } from 'express';
import { AuthRequest } from '../../common/middleware/auth.middleware';
import { customerService } from './customer.service';
import logger from '../../infrastructure/logger/logger';

const createCustomerError = (req: AuthRequest, res: Response, error: any) => {
  const status = error?.status || 500;
  const requestId = req.header('X-Request-ID') ?? String(res.getHeader('X-Request-ID') ?? '');
  if (status >= 500) {
    logger.error('customer_creation_failed', {
      requestId: requestId || undefined,
      location: 'customer.service.findOrCreateCustomer',
      errorName: error?.name,
      errorCode: error?.code,
    });
  }
  return res.status(status).json({
    success: false,
    ...(status >= 500 ? { code: 'CUSTOMER_CREATE_FAILED' } : error?.code ? { code: error.code } : {}),
    message: status >= 500 ? 'Unable to create customer right now.' : error?.message || 'Unable to create customer.',
    ...(requestId ? { requestId } : {}),
  });
};

const customerResponse = (customer: any) => ({
  id: customer.id,
  firstName: customer.firstName,
  lastName: customer.lastName,
  mobile: customer.phone.startsWith('+') ? customer.phone : `${customer.countryCode}${customer.phone.replace(/^0+/, '')}`,
  phone: customer.phone,
  countryCode: customer.countryCode,
  gender: customer.gender,
  address: customer.address,
  email: customer.email?.endsWith('@guest.zippsalon.local') ? null : customer.email,
});

export const customerController = {
  async getAllCustomers(req: AuthRequest, res: Response) {
    try {
      const rawSalonId = typeof req.params.salonId === 'string' ? req.params.salonId : undefined;
      const salonId = rawSalonId === 'all' ? undefined : rawSalonId ?? (typeof req.query.salonId === 'string' ? req.query.salonId : undefined);
      const isAdmin = req.user?.roles.includes('ADMIN') || req.user?.roles.includes('SUPER_ADMIN');
      const ownerId = !isAdmin ? req.user?.userId : undefined;
      const safeQuery = { ...req.query } as Record<string, any>;
      delete safeQuery.signal;

      const result = await customerService.getAllCustomers(salonId, safeQuery, ownerId);
      res.json({ success: true, data: result });
    } catch (error: any) {
      const status = error?.status || 500;
      if (status === 403) {
        console.warn('customer_access_denied', {
          requestId: req.header('X-Request-ID'),
          userId: req.user?.userId,
          role: req.user?.roles?.[0] ?? null,
          roles: req.user?.roles ?? [],
          requestedSalonId: req.query.salonId ?? null,
          requestedBranchId: req.query.branchId ?? null,
          route: req.originalUrl,
          code: error?.code ?? 'CUSTOMER_PERMISSION_DENIED',
          message: error.message,
        });
      }
      res.status(status).json({ success: false, code: error?.code ?? 'CUSTOMER_PERMISSION_DENIED', message: error.message || 'Customer access denied' });
    }
  },

  async searchCustomers(req: AuthRequest, res: Response) {
    try {
      const query = req.query.query as string;
      const result = await customerService.searchCustomers(query);
      res.json({ success: true, data: result });
    } catch (error: any) {
      res.status(error.status || 500).json({ success: false, message: error.message });
    }
  },

  async createCustomer(req: AuthRequest, res: Response) {
    try {
      const salonId = req.params.salonId as string;
      const payload = req.body.newCustomer
        ? { ...req.body.newCustomer, userId: req.body.userId }
        : req.body;
      const requestId = req.header('X-Request-ID') ?? String(res.getHeader('X-Request-ID') ?? '');
      const result = await customerService.findOrCreateCustomer(salonId, payload, req.user!, requestId || undefined);
      res.status(201).json({ success: true, data: customerResponse(result.customer) });
    } catch (error: any) {
      createCustomerError(req, res, error);
    }
  },

  async lookupCustomer(req: AuthRequest, res: Response) {
    try {
      const { mobile, countryCode, salonId } = req.body;
      const customer = await customerService.lookupCustomerByMobile(salonId, mobile, countryCode, req.user!);
      if (!customer) {
        return res.json({ success: true, exists: false, message: 'New customer', data: null });
      }
      const mobileNumber = customer.phone.startsWith('+')
        ? customer.phone
        : `${customer.countryCode}${customer.phone.replace(/^0+/, '')}`;
      return res.json({
        success: true,
        exists: true,
        message: 'Customer found successfully',
        data: { ...customerResponse(customer), mobile: mobileNumber },
      });
    } catch (error: any) {
      res.status(error.status || 500).json({ success: false, code: error.code, message: error.message });
    }
  },

  async createCustomerForSalon(req: AuthRequest, res: Response) {
    try {
      const { salonId, ...payload } = req.body;
      const requestId = req.header('X-Request-ID') ?? String(res.getHeader('X-Request-ID') ?? '');
      const result = await customerService.findOrCreateCustomer(salonId, payload, req.user!, requestId || undefined);
      res.status(result.created ? 201 : 200).json({
        success: true,
        message: result.created ? 'Customer created successfully' : 'Customer found successfully',
        data: customerResponse(result.customer),
      });
    } catch (error: any) {
      createCustomerError(req, res, error);
    }
  },

  async getCustomerById(req: AuthRequest, res: Response) {
    try {
      const salonId = req.params.salonId as string;
      const customerId = req.params.id as string;
      const result = await customerService.getCustomerById(salonId, customerId);
      if (!result) return res.status(404).json({ success: false, message: 'Customer not found' });
      res.json({ success: true, data: result });
    } catch (error: any) {
      res.status(error.status || 500).json({ success: false, message: error.message });
    }
  },

  async getCustomerFullDetails(req: AuthRequest, res: Response) {
    try {
      const salonId = req.params.salonId === 'all' ? undefined : req.params.salonId as string;
      const userId = req.params.id as string;
      const result = await customerService.getCustomerFullDetails(userId, salonId);
      res.json({ success: true, data: result });
    } catch (error: any) {
      res.status(error.status || 500).json({ success: false, message: error.message });
    }
  },
};
