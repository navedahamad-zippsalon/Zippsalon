/**
 * Comprehensive OpenAPI 3.0 Schemas for Zippsalon Backend
 */

export const openapiSchemas = {
  // 1. Error Schemas
  Error: {
    type: "object",
    properties: {
      success: { type: "boolean", example: false },
      message: { type: "string", example: "Resource not found" },
    },
    required: ["success", "message"],
  },
  CouponManagementInput: {
    type: "object",
    required: ["discountType", "discountValue", "startAt", "endAt"],
    allOf: [
      { anyOf: [{ required: ["code"] }, { required: ["couponCode"] }] },
      { anyOf: [{ required: ["title"] }, { required: ["name"] }, { required: ["couponName"] }] },
    ],
    properties: {
      code: { type: "string", minLength: 1, maxLength: 100, example: "SAVE10", description: "Use code or couponCode." },
      couponCode: { type: "string", minLength: 1, maxLength: 100, example: "SAVE10" },
      title: { type: "string", minLength: 1, maxLength: 160, example: "10% off services", description: "Use title, name, or couponName." },
      name: { type: "string", minLength: 1, maxLength: 160 },
      couponName: { type: "string", minLength: 1, maxLength: 160 },
      description: { type: "string", nullable: true },
      imageUrl: { type: "string", format: "uri", nullable: true },
      discountType: { type: "string", enum: ["PERCENTAGE", "PERCENT", "FIXED", "FIXED_AMOUNT"] },
      discountValue: { type: "number", exclusiveMinimum: 0, example: 10 },
      minimumOrderAmount: { type: "number", minimum: 0, default: 0 },
      minimumBillAmount: { type: "number", minimum: 0 },
      maximumDiscount: { type: "number", nullable: true },
      startAt: { type: "string", format: "date-time" },
      startDate: { type: "string", format: "date-time" },
      endAt: { type: "string", format: "date-time" },
      expiryDate: { type: "string", format: "date-time" },
      usageLimit: { type: "integer", minimum: 1, nullable: true },
      usagePerCustomer: { type: "integer", minimum: 1, nullable: true },
      perCustomerLimit: { type: "integer", minimum: 1, nullable: true },
      usagePerSalon: { type: "integer", minimum: 1, nullable: true },
      maximumUsagePerSalon: { type: "integer", minimum: 1, nullable: true },
      customerEligibility: { type: "string", enum: ["ALL", "NEW_CUSTOMERS", "EXISTING_CUSTOMERS", "SELECTED_CUSTOMERS"], default: "ALL" },
      customerIds: { type: "array", items: { type: "string", format: "uuid" }, description: "Required when customerEligibility is SELECTED_CUSTOMERS." },
      firstBookingOnly: { type: "boolean", default: false },
      stackable: { type: "boolean", default: true },
      bookingTypes: { type: "array", items: { type: "string", enum: ["IN_SALON", "ONLINE", "APP", "PHONE", "PARTNER_APP"] } },
      paymentMethods: { type: "array", items: { type: "string" } },
      salonIds: { type: "array", items: { type: "string", format: "uuid" } },
      salonId: { type: "string", format: "uuid" },
      branchIds: { type: "array", items: { type: "string", format: "uuid" } },
      branchId: { type: "string", format: "uuid" },
      serviceIds: { type: "array", items: { type: "string", format: "uuid" } },
      applicableServices: { type: "array", items: { type: "string", format: "uuid" } },
      productIds: { type: "array", items: { type: "string", format: "uuid" } },
      applicableProducts: { type: "array", items: { type: "string", format: "uuid" } },
      serviceCategoryIds: { type: "array", items: { type: "string", format: "uuid" } },
      productCategoryIds: { type: "array", items: { type: "string", format: "uuid" } },
      isActive: { type: "boolean", default: false },
      status: { type: "string", enum: ["ACTIVE", "INACTIVE"] },
    },
  },
  BillingCouponPreview: {
    type: "object",
    required: ["valid", "coupon", "subtotal", "eligibleSubtotal", "discount", "taxableAmount", "totalGst", "grandTotal", "gstEnabled"],
    properties: {
      valid: { type: "boolean", example: true },
      coupon: { type: "object", properties: { id: { type: "string", format: "uuid" }, code: { type: "string" }, discountType: { type: "string", enum: ["PERCENTAGE", "FIXED"] }, discountValue: { type: "number" } } },
      subtotal: { type: "number", example: 1000 },
      eligibleSubtotal: { type: "number", example: 600 },
      discount: { type: "number", example: 60 },
      taxableAmount: { type: "number", example: 940 },
      serviceGst: { type: "number" },
      productGst: { type: "number" },
      totalGst: { type: "number" },
      grandTotal: { type: "number" },
      finalAmount: { type: "number" },
      gstEnabled: { type: "boolean" },
      taxType: { type: "string", enum: ["CGST_SGST", "IGST"], nullable: true },
      pricingMode: { type: "string", enum: ["INCLUSIVE", "EXCLUSIVE"] },
    },
  },
  RbacMenuPermission: {
    type: "object",
    properties: {
      id: { type: "string", format: "uuid" },
      menuId: { type: "string", format: "uuid" },
      permissionId: { type: "string", format: "uuid" },
      permission: {
        type: "object",
        properties: {
          id: { type: "string", format: "uuid" },
          action: { type: "string", example: "booking-finance.view" },
          description: { type: "string", nullable: true },
        },
        required: ["id", "action"],
      },
    },
    required: ["id", "menuId", "permissionId", "permission"],
  },
  RbacMenuNode: {
    type: "object",
    properties: {
      id: { type: "string", format: "uuid" },
      label: { type: "string", example: "भुगतान और वॉलेट" },
      originalLabel: { type: "string", example: "Payment & Wallet" },
      localizedLabel: { type: "string", example: "भुगतान और वॉलेट" },
      key: { type: "string", example: "payment.wallet" },
      translationKey: { type: "string", example: "payment.wallet" },
      icon: { type: "string", nullable: true, example: "WalletCards" },
      path: { type: "string", nullable: true, example: "/booking-finance" },
      parentId: { type: "string", format: "uuid", nullable: true },
      order: { type: "integer", example: 17 },
      showInSidebar: { type: "boolean", example: true },
      menuPermissions: {
        type: "array",
        items: { $ref: "#/components/schemas/RbacMenuPermission" },
      },
      children: {
        type: "array",
        items: { $ref: "#/components/schemas/RbacMenuNode" },
      },
    },
    required: ["id", "label", "path", "order", "showInSidebar", "menuPermissions"],
  },
  RbacMenusResponse: {
    type: "object",
    properties: {
      success: { type: "boolean", example: true },
      message: { type: "string", example: "Menus fetched successfully" },
      data: {
        type: "array",
        items: { $ref: "#/components/schemas/RbacMenuNode" },
      },
    },
    required: ["success", "message", "data"],
  },
  ValidationError: {
    type: "object",
    properties: {
      success: { type: "boolean", example: false },
      message: { type: "string", example: "Validation Error" },
      errors: {
        type: "array",
        items: {
          type: "object",
          properties: {
            field: { type: "string", example: "email" },
            message: { type: "string", example: "Invalid email format" },
          },
          required: ["field", "message"],
        },
      },
    },
    required: ["success", "message", "errors"],
  },

  // 2. Pagination Schema
  Pagination: {
    type: "object",
    properties: {
      total: { type: "integer", example: 42 },
      page: { type: "integer", example: 1 },
      limit: { type: "integer", example: 10 },
      pages: { type: "integer", example: 5 },
    },
    required: ["total", "page", "limit", "pages"],
  },

  // 3. User Schema
  User: {
    type: "object",
    properties: {
      id: { type: "string", format: "uuid", example: "123e4567-e89b-12d3-a456-426614174000" },
      firstName: { type: "string", example: "John" },
      lastName: { type: "string", nullable: true, example: "Doe" },
      email: { type: "string", format: "email", example: "john.doe@example.com" },
      phone: { type: "string", nullable: true, example: "+919876543210" },
      countryCode: { type: "string", default: "+91", example: "+91" },
      role: { type: "string", enum: ["ADMIN", "SUPER_ADMIN", "SALON_OWNER", "STAFF", "USER"], example: "SALON_OWNER" },
      avatar: { type: "string", nullable: true, example: "/uploads/avatars/avatar.jpg" },
      timings: { type: "object", nullable: true },
      createdAt: { type: "string", format: "date-time" },
      updatedAt: { type: "string", format: "date-time" },
    },
    required: ["id", "firstName", "email", "createdAt", "updatedAt"],
  },

  // 4. Role Schema
  Role: {
    type: "object",
    properties: {
      id: { type: "string", format: "uuid" },
      name: { type: "string", example: "SALON_OWNER" },
      description: { type: "string", nullable: true, example: "Salon owner administrator" },
      createdAt: { type: "string", format: "date-time" },
      updatedAt: { type: "string", format: "date-time" },
    },
    required: ["id", "name"],
  },

  // 5. Salon Schema
  Salon: {
    type: "object",
    properties: {
      id: { type: "string", format: "uuid" },
      name: { type: "string", example: "Luxe Glow Salon" },
      description: { type: "string", nullable: true, example: "Premium hair and beauty lounge" },
      ownerId: { type: "string", format: "uuid" },
      avgPrice: { type: "number", example: 450.0 },
      avgWaitTime: { type: "integer", example: 15 },
      timings: { type: "object", nullable: true },
      isActive: { type: "boolean", default: true },
      address: {
        type: "object",
        properties: {
          line1: { type: "string", example: "Shop 12, Main Street" },
          line2: { type: "string", example: "Sector 4" },
          city: { type: "string", example: "Mumbai" },
          state: { type: "string", example: "Maharashtra" },
          pincode: { type: "string", example: "400001" },
          country: { type: "string", example: "India" },
        },
      },
      contacts: {
        type: "array",
        items: {
          type: "object",
          properties: {
            phone: { type: "string", example: "+919876543210" },
            countryCode: { type: "string", example: "+91" },
            email: { type: "string", example: "contact@luxeglow.com" },
            isPrimary: { type: "boolean" },
            isWhatsapp: { type: "boolean" },
          },
        },
      },
      images: {
        type: "array",
        items: { type: "string", example: "/uploads/salon/photo1.jpg" },
      },
      parentId: { type: "string", format: "uuid", nullable: true },
      createdAt: { type: "string", format: "date-time" },
      updatedAt: { type: "string", format: "date-time" },
    },
    required: ["id", "name", "ownerId"],
  },

  // 6. Staff Schema
  Staff: {
    type: "object",
    properties: {
      id: { type: "string", format: "uuid" },
      userId: { type: "string", format: "uuid" },
      salonId: { type: "string", format: "uuid" },
      staffRoleId: { type: "string", format: "uuid", nullable: true },
      user: { $ref: "#/components/schemas/User" },
      role: { type: "string", example: "Senior Stylist" },
      createdAt: { type: "string", format: "date-time" },
      updatedAt: { type: "string", format: "date-time" },
    },
    required: ["id", "userId", "salonId"],
  },
  StaffShift: {
    type: "object",
    properties: {
      startTime: { type: "string", nullable: true, example: "10:00 AM" },
      endTime: { type: "string", nullable: true, example: "07:00 PM" },
      weeklyOff: { type: "boolean", example: false },
      working: { type: "boolean", example: true },
      breakStartTime: { type: "string", nullable: true, example: "01:00 PM" },
      breakEndTime: { type: "string", nullable: true, example: "01:30 PM" },
    },
  },
  StaffScheduleSummary: {
    type: "object",
    properties: {
      totalBookings: { type: "integer", example: 2 },
      totalBookingValue: { type: "number", example: 5700 },
      staffEarnings: { type: "number", example: 1710 },
    },
    required: ["totalBookings", "totalBookingValue", "staffEarnings"],
  },
  StaffScheduleSlot: {
    type: "object",
    properties: {
      slotId: { type: "string", example: "booking_123" },
      startAt: { type: "string", format: "date-time" },
      endAt: { type: "string", format: "date-time" },
      startTime: { type: "string", example: "10:00" },
      endTime: { type: "string", example: "10:30" },
      durationMinutes: { type: "integer", example: 30 },
      slotStatus: { type: "string", enum: ["COMPLETED", "IN_SERVICE", "BOOKED", "OPEN", "BLOCKED"] },
      status: { type: "string", enum: ["COMPLETED", "IN_SERVICE", "BOOKED", "OPEN", "BLOCKED"] },
      bookingId: { type: "string", nullable: true },
      customerName: { type: "string", nullable: true },
      customerPhone: { type: "string", nullable: true },
      serviceName: { type: "string", nullable: true },
      serviceDuration: { type: "integer", nullable: true },
      serviceAmount: { type: "number", nullable: true },
      bookingAmount: { type: "number", nullable: true },
      bookingStatus: { type: "string", nullable: true },
      paymentStatus: { type: "string", enum: ["COMPLETED", "PARTIALLY_PAID", "PENDING"], nullable: true },
      staffCommission: { type: "number" },
      isEnabled: { type: "boolean" },
    },
    required: ["slotId", "startAt", "endAt", "startTime", "endTime", "durationMinutes", "slotStatus", "isEnabled"],
  },
  StaffScheduleAvailability: {
    type: "object",
    properties: {
      status: { type: "string", enum: ["ACTIVE", "INACTIVE", "BUSY", "OFFLINE"] },
      attendanceStatus: { type: "string", enum: ["PRESENT", "HALF_DAY", "ABSENT"], nullable: true },
      checkInTime: { type: "string", format: "date-time", nullable: true },
      checkOutTime: { type: "string", format: "date-time", nullable: true },
      totalWorkingMinutes: { type: "integer", nullable: true },
    },
  },
  StaffAttendanceCheckInResponse: {
    type: "object",
    properties: {
      success: { type: "boolean", example: true },
      message: { type: "string", example: "Successfully checked in" },
      data: {
        type: "object",
        properties: {
          attendance: {
            type: "object",
            properties: {
              id: { type: "string" },
              staffId: { type: "string", format: "uuid" },
              date: { type: "string", format: "date" },
              status: { type: "string", enum: ["PRESENT", "HALF_DAY", "ABSENT"] },
              checkInTime: { type: "string", format: "date-time" },
              checkOutTime: { type: "string", format: "date-time", nullable: true },
              totalWorkingMinutes: { type: "integer", nullable: true },
            },
            additionalProperties: true,
          },
          shift: { $ref: "#/components/schemas/StaffShift" },
          availability: { $ref: "#/components/schemas/StaffScheduleAvailability" },
          todaySchedule: {
            type: "object",
            properties: {
              summary: { $ref: "#/components/schemas/StaffScheduleSummary" },
              slots: { type: "array", items: { $ref: "#/components/schemas/StaffScheduleSlot" } },
            },
          },
        },
      },
    },
  },
  StaffAttendanceCheckOutResponse: {
    type: "object",
    properties: {
      success: { type: "boolean", example: true },
      message: { type: "string", example: "Successfully checked out" },
      data: {
        type: "object",
        properties: {
          attendance: {
            type: "object",
            properties: {
              id: { type: "string" },
              staffId: { type: "string", format: "uuid" },
              date: { type: "string", format: "date" },
              status: { type: "string", enum: ["PRESENT", "HALF_DAY", "ABSENT"] },
              checkInTime: { type: "string", format: "date-time" },
              checkOutTime: { type: "string", format: "date-time" },
              totalWorkingMinutes: { type: "integer" },
            },
            additionalProperties: true,
          },
          availabilityStatus: { type: "string", enum: ["OFFLINE"] },
        },
      },
    },
  },
  StaffAvailabilityResponse: {
    type: "object",
    properties: {
      success: { type: "boolean", example: true },
      message: { type: "string", example: "Staff availability updated successfully" },
      data: {
        type: "object",
        properties: {
          staffId: { type: "string", format: "uuid" },
          branchId: { type: "string", format: "uuid" },
          status: { type: "string", enum: ["ACTIVE", "INACTIVE", "BUSY", "OFFLINE"] },
          updatedAt: { type: "string", format: "date-time" },
          attendanceStatus: { type: "string", enum: ["PRESENT", "HALF_DAY", "ABSENT"], nullable: true },
          attendance: { type: "object", nullable: true, additionalProperties: true },
          shift: { allOf: [{ $ref: "#/components/schemas/StaffShift" }], nullable: true },
          currentService: { allOf: [{ $ref: "#/components/schemas/StaffScheduleSlot" }], nullable: true },
          availableSlots: { type: "array", items: { $ref: "#/components/schemas/StaffScheduleSlot" } },
          history: { type: "array", items: { type: "object", additionalProperties: true } },
        },
      },
    },
  },
  StaffScheduleResponse: {
    type: "object",
    properties: {
      success: { type: "boolean", example: true },
      data: {
        type: "object",
        properties: {
          staffId: { type: "string", format: "uuid" },
          staffName: { type: "string" },
          branchId: { type: "string", format: "uuid" },
          timezone: { type: "string", example: "Asia/Kolkata" },
          date: { type: "string", format: "date", nullable: true },
          shift: { allOf: [{ $ref: "#/components/schemas/StaffShift" }], nullable: true },
          summary: { $ref: "#/components/schemas/StaffScheduleSummary" },
          availability: { $ref: "#/components/schemas/StaffScheduleAvailability" },
          slots: { type: "array", items: { $ref: "#/components/schemas/StaffScheduleSlot" } },
          days: { type: "array", items: { type: "object", additionalProperties: true } },
        },
      },
    },
  },
  StaffAvailabilitySlotsResponse: {
    type: "object",
    properties: {
      success: { type: "boolean", example: true },
      data: {
        type: "object",
        properties: {
          staffId: { type: "string", format: "uuid" },
          branchId: { type: "string", format: "uuid" },
          date: { type: "string", format: "date" },
          timezone: { type: "string" },
          slots: { type: "array", items: { $ref: "#/components/schemas/StaffScheduleSlot" } },
        },
      },
    },
  },
  StaffSlotUpdateResponse: {
    type: "object",
    properties: {
      success: { type: "boolean", example: true },
      message: { type: "string", example: "Open slot updated successfully" },
      data: {
        type: "object",
        properties: {
          isEnabled: { type: "boolean" },
          slotId: { type: "string" },
          blockId: { type: "string" },
          date: { type: "string", format: "date" },
          startTime: { type: "string", example: "10:00" },
          endTime: { type: "string", example: "10:30" },
        },
      },
    },
  },
  StaffServiceActionResponse: {
    type: "object",
    properties: {
      success: { type: "boolean", example: true },
      message: { type: "string" },
      data: { type: "object", additionalProperties: true },
    },
  },
  StaffDashboardResponse: {
    type: "object",
    properties: {
      success: { type: "boolean", example: true },
      data: {
        type: "object",
        properties: {
          profile: { type: "object", additionalProperties: true },
          shift: { allOf: [{ $ref: "#/components/schemas/StaffShift" }], nullable: true },
          availability: {
            type: "object",
            properties: {
              status: { type: "string", enum: ["ACTIVE", "INACTIVE", "BUSY", "OFFLINE"] },
              label: { type: "string" },
            },
          },
          attendance: {
            type: "object",
            properties: {
              status: { type: "string", enum: ["PRESENT", "HALF_DAY", "ABSENT"], nullable: true },
              checkInTime: { type: "string", format: "date-time", nullable: true },
              checkInTimeLabel: { type: "string", nullable: true, example: "09:48 AM" },
              checkOutTime: { type: "string", format: "date-time", nullable: true },
              workingDuration: { type: "string", example: "4h 22m" },
              canCheckOut: { type: "boolean" },
            },
          },
          currentService: { allOf: [{ $ref: "#/components/schemas/StaffScheduleSlot" }], nullable: true },
          currentTimeSlot: { type: "object", nullable: true, additionalProperties: true },
          remainingSlots: { type: "array", items: { $ref: "#/components/schemas/StaffScheduleSlot" } },
          todaySummary: { $ref: "#/components/schemas/StaffScheduleSummary" },
        },
      },
    },
  },

  // 7. Customer Schema
  Customer: {
    type: "object",
    properties: {
      id: { type: "string", format: "uuid" },
      firstName: { type: "string", example: "Alice" },
      lastName: { type: "string", nullable: true, example: "Smith" },
      email: { type: "string", format: "email", example: "alice@example.com" },
      phone: { type: "string", example: "+919123456789" },
      countryCode: { type: "string", example: "+91" },
      salons: {
        type: "array",
        items: { type: "string", format: "uuid" },
      },
      totalBookings: { type: "integer", example: 3 },
      totalSpent: { type: "number", example: 1250.0 },
      createdAt: { type: "string", format: "date-time" },
    },
    required: ["id", "firstName", "phone"],
  },
  CustomerVisitProfile: {
    type: "object",
    properties: {
      segment: { type: "string", enum: ["NEW", "REPEAT", "LOYAL"] },
      completedVisits: { type: "integer", minimum: 0 },
      cancelled: { type: "integer", minimum: 0 },
      upcoming: { type: "integer", minimum: 0 },
      totalSpent: { type: "number", minimum: 0 },
      avgTicket: { type: "number", minimum: 0 },
      firstVisit: { type: "string", format: "date-time", nullable: true },
      lastVisit: { type: "string", format: "date-time", nullable: true },
      favouriteService: {
        type: "object",
        nullable: true,
        properties: { id: { type: "string", format: "uuid" }, name: { type: "string" } },
      },
      preferredStaff: {
        type: "object",
        nullable: true,
        properties: { id: { type: "string", format: "uuid" }, name: { type: "string" } },
      },
    },
    required: ["segment", "completedVisits", "cancelled", "upcoming", "totalSpent", "avgTicket"],
  },

  // 8. Service Schema
  Service: {
    type: "object",
    properties: {
      id: { type: "string", format: "uuid" },
      salonId: { type: "string", format: "uuid" },
      categoryId: { type: "string", format: "uuid", nullable: true },
      name: { type: "string", example: "Signature Haircut & Wash" },
      description: { type: "string", nullable: true, example: "Classic cut including shampoo and blow dry" },
      duration: { type: "integer", description: "Duration in minutes", example: 45 },
      price: { type: "number", example: 500.0 },
      isActive: { type: "boolean", default: true },
      createdAt: { type: "string", format: "date-time" },
      updatedAt: { type: "string", format: "date-time" },
    },
    required: ["id", "salonId", "name", "duration", "price"],
  },

  // 9. Booking Schema
  Booking: {
    type: "object",
    properties: {
      id: { type: "string", format: "uuid" },
      salonId: { type: "string", format: "uuid" },
      customerId: { type: "string", format: "uuid" },
      staffId: { type: "string", format: "uuid" },
      bookingDate: { type: "string", format: "date-time" },
      appointmentDate: { type: "string", format: "date-time", description: "Canonical appointment date/time instant, matching bookingDate." },
      appointmentLocalDate: { type: "string", format: "date", description: "Appointment calendar date in the configured booking timezone." },
      appointmentTime: { type: "string", format: "date-time", description: "Appointment start instant, matching startTime." },
      startTime: { type: "string", format: "date-time", description: "Appointment start instant." },
      endTime: { type: "string", format: "date-time", description: "Appointment end instant, calculated from selected service durations." },
      durationMinutes: { type: "integer", minimum: 0, description: "Combined duration of active booking services, including quantity." },
      status: {
        type: "string",
        enum: ["PENDING", "CONFIRMED", "IN_PROGRESS", "CHECKED_IN", "DONE", "CANCELLED", "NO_SHOW"],
        example: "CONFIRMED",
      },
      totalAmount: { type: "number", example: 1000.0 },
      discount: { type: "number", example: 10.0 },
      discountAmount: { type: "number", example: 100.0 },
      taxableAmount: { type: "number", example: 900.0 },
      cgstAmount: { type: "number", example: 81.0 },
      sgstAmount: { type: "number", example: 81.0 },
      igstAmount: { type: "number", example: 0.0 },
      totalTaxAmount: { type: "number", example: 162.0 },
      finalAmount: { type: "number", example: 1062.0 },
      totalPaid: { type: "number", example: 1062.0 },
      notes: { type: "string", nullable: true, example: "Prefers organic shampoo" },
      services: {
        type: "array",
        items: {
          type: "object",
          properties: {
            id: { type: "string", format: "uuid" },
            name: { type: "string", example: "Haircut" },
            price: { type: "number", example: 500.0 },
          },
        },
      },
      payments: {
        type: "array",
        items: { $ref: "#/components/schemas/Payment" },
      },
      customer: { $ref: "#/components/schemas/Customer" },
      staff: { $ref: "#/components/schemas/Staff" },
      createdAt: { type: "string", format: "date-time" },
      updatedAt: { type: "string", format: "date-time" },
    },
    required: ["id", "salonId", "customerId", "staffId", "bookingDate", "status", "finalAmount"],
  },

  // 10. Payment Schema
  Payment: {
    type: "object",
    properties: {
      id: { type: "string", format: "uuid" },
      bookingId: { type: "string", format: "uuid" },
      amount: { type: "number", example: 1062.0 },
      method: {
        type: "string",
        enum: ["CASH", "CARD", "UPI", "WALLET", "NET_BANKING", "OTHER"],
        example: "UPI",
      },
      status: {
        type: "string",
        enum: ["PENDING", "COMPLETED", "FAILED", "REFUNDED"],
        example: "COMPLETED",
      },
      transactionId: { type: "string", nullable: true, example: "UPI12345678" },
      createdAt: { type: "string", format: "date-time" },
    },
    required: ["id", "bookingId", "amount", "method", "status"],
  },

  // 11. Lead Schema
  Lead: {
    type: "object",
    properties: {
      id: { type: "string", format: "uuid" },
      name: { type: "string", example: "Rajesh Sharma" },
      email: { type: "string", format: "email", example: "rajesh@example.com" },
      phone: { type: "string", example: "+919876543210" },
      countryCode: { type: "string", default: "+1", example: "+91" },
      status: {
        type: "string",
        enum: ["PENDING", "CONTACTED", "QUALIFIED", "CONVERTED", "LOST"],
        example: "PENDING",
      },
      message: { type: "string", nullable: true, example: "Interested in onboarding a 5-chair salon" },
      metadata: { type: "object", nullable: true },
      createdAt: { type: "string", format: "date-time" },
      updatedAt: { type: "string", format: "date-time" },
    },
    required: ["id", "name", "email", "phone", "status"],
  },

  // 12. GST Configuration Schema
  GSTConfiguration: {
    type: "object",
    properties: {
      id: { type: "string", format: "uuid" },
      salonId: { type: "string", format: "uuid" },
      gstName: { type: "string", nullable: true },
      gstNumber: { type: "string", nullable: true },
      gstPercentage: { type: "number", nullable: true, example: 18 },
      gstEnabled: { type: "boolean", default: false },
      gstType: { type: "string", enum: ["INCLUSIVE", "EXCLUSIVE"], default: "EXCLUSIVE" },
      applyToServices: { type: "boolean", default: true },
      applyToProducts: { type: "boolean", default: true },
      cgstRate: { type: "number", example: 0 },
      sgstRate: { type: "number", example: 0 },
      igstRate: { type: "number", example: 0 },
      isActive: { type: "boolean", default: false },
      createdAt: { type: "string", format: "date-time" },
      updatedAt: { type: "string", format: "date-time" },
    },
    required: ["id", "salonId", "gstName", "gstPercentage", "gstEnabled", "gstType", "applyToServices", "applyToProducts"],
  },
  VendorGSTSettingsInput: {
    type: "object",
    properties: {
      gstName: { type: "string", nullable: true, maxLength: 200 },
      gstNumber: { type: "string", nullable: true, pattern: "^\\d{2}[A-Z0-9]{13}$" },
      gstPercentage: { type: "number", minimum: 0, maximum: 100, default: 0 },
      gstEnabled: { type: "boolean", default: false },
      gstType: { type: "string", enum: ["INCLUSIVE", "EXCLUSIVE"], default: "EXCLUSIVE" },
      applyToServices: { type: "boolean", default: true },
      applyToProducts: { type: "boolean", default: true },
      businessName: { type: "string", nullable: true },
      businessAddress: { type: "string", nullable: true },
      businessState: { type: "string", nullable: true },
      placeOfSupplyStateCode: { type: "string", nullable: true, pattern: "^\\d{2}$" },
    },
  },

  // 13. Menu Schema
  Menu: {
    type: "object",
    properties: {
      id: { type: "string", format: "uuid" },
      name: { type: "string", example: "Appointments" },
      path: { type: "string", example: "/appointments" },
      icon: { type: "string", nullable: true, example: "calendar" },
      order: { type: "integer", example: 1 },
      parentId: { type: "string", format: "uuid", nullable: true },
      roles: {
        type: "array",
        items: { type: "string", example: "SALON_OWNER" },
      },
      createdAt: { type: "string", format: "date-time" },
      updatedAt: { type: "string", format: "date-time" },
    },
    required: ["id", "name", "path"],
  },

  // 14. Permission Schema
  Permission: {
    type: "object",
    properties: {
      id: { type: "string", format: "uuid" },
      action: { type: "string", example: "booking.create" },
      description: { type: "string", nullable: true, example: "Create customer bookings" },
      createdAt: { type: "string", format: "date-time" },
      updatedAt: { type: "string", format: "date-time" },
    },
    required: ["id", "action"],
  },

  // 15. StaffRole Schema
  StaffRole: {
    type: "object",
    properties: {
      id: { type: "string", format: "uuid" },
      name: { type: "string", example: "Hair Specialist" },
      description: { type: "string", nullable: true, example: "Staff member specializing in haircuts and coloring" },
      salonId: { type: "string", format: "uuid" },
      permissions: {
        type: "array",
        items: {
          type: "object",
          properties: {
            permissionId: { type: "string", format: "uuid" },
            permission: { $ref: "#/components/schemas/Permission" },
          },
        },
      },
      createdAt: { type: "string", format: "date-time" },
      updatedAt: { type: "string", format: "date-time" },
    },
    required: ["id", "name", "salonId"],
  },

  // 16. Dashboard Schema
  Dashboard: {
    type: "object",
    properties: {
      summary: {
        type: "object",
        properties: {
          appointments: { type: "integer", example: 14 },
          revenue: { type: "number", example: 18500.0 },
          customers: { type: "integer", example: 8 },
          services: { type: "integer", example: 22 },
        },
        required: ["appointments", "revenue", "customers", "services"],
      },
      upcoming: {
        type: "array",
        items: { $ref: "#/components/schemas/Booking" },
      },
      attendance: {
        type: "object",
        properties: {
          present: { type: "integer", example: 4 },
          absent: { type: "integer", example: 1 },
          half_day: { type: "integer", example: 0 },
        },
        required: ["present", "absent", "half_day"],
      },
    },
    required: ["summary", "upcoming", "attendance"],
  },

  // 17. Feed Schemas
  FeedMedia: {
    type: "object",
    properties: {
      url: { type: "string", example: "/uploads/feed/media-123.jpg" },
      type: { type: "string", enum: ["IMAGE", "VIDEO"], example: "IMAGE" },
      thumbnailUrl: { type: "string", nullable: true, example: "/uploads/feed/thumb-123.jpg" },
      fileName: { type: "string", example: "media-123.jpg" },
      mimeType: { type: "string", example: "image/jpeg" },
      fileSize: { type: "integer", example: 1048576 },
      width: { type: "integer", example: 1080 },
      height: { type: "integer", example: 1350 },
      durationSeconds: { type: "integer", nullable: true, example: 0 },
      sortOrder: { type: "integer", example: 0 },
    },
    required: ["url", "type"],
  },

  FeedPost: {
    type: "object",
    properties: {
      id: { type: "string", format: "uuid", example: "b3f6789a-12d3-4567-89ab-cdef01234567" },
      authorId: { type: "string", format: "uuid" },
      author: { $ref: "#/components/schemas/User" },
      salonId: { type: "string", format: "uuid" },
      branchId: { type: "string", format: "uuid", nullable: true },
      caption: { type: "string", example: "Fresh bridal transformation today! Book your slot now ✨" },
      visibility: { type: "string", enum: ["PUBLIC", "SALON", "BRANCH", "PRIVATE"], example: "PUBLIC" },
      status: { type: "string", enum: ["DRAFT", "PUBLISHED", "ARCHIVED"], example: "PUBLISHED" },
      media: {
        type: "array",
        items: { $ref: "#/components/schemas/FeedMedia" },
      },
      likeCount: { type: "integer", example: 24 },
      commentCount: { type: "integer", example: 5 },
      viewCount: { type: "integer", example: 150 },
      shareCount: { type: "integer", example: 8 },
      isLiked: { type: "boolean", example: false },
      createdAt: { type: "string", format: "date-time" },
      updatedAt: { type: "string", format: "date-time" },
    },
    required: ["id", "authorId", "salonId", "visibility", "status"],
  },

  CreatePostDto: {
    type: "object",
    properties: {
      salonId: { type: "string", format: "uuid", description: "Salon UUID", example: "00000000-0000-4000-8000-000000000001" },
      branchId: { type: "string", format: "uuid", nullable: true, description: "Branch UUID if applicable" },
      caption: { type: "string", maxLength: 2200, example: "Gorgeous Balayage & Blowout for the weekend! ✨" },
      visibility: { type: "string", enum: ["PUBLIC", "SALON", "BRANCH", "PRIVATE"], default: "PUBLIC", example: "PUBLIC" },
      status: { type: "string", enum: ["DRAFT", "PUBLISHED", "ARCHIVED"], default: "PUBLISHED", example: "PUBLISHED" },
      media: {
        type: "array",
        items: { $ref: "#/components/schemas/FeedMedia" },
      },
    },
    required: ["salonId"],
  },

  FeedStory: {
    type: "object",
    properties: {
      id: { type: "string", format: "uuid" },
      authorId: { type: "string", format: "uuid" },
      author: { $ref: "#/components/schemas/User" },
      salonId: { type: "string", format: "uuid" },
      branchId: { type: "string", format: "uuid", nullable: true },
      caption: { type: "string", nullable: true, example: "Behind the scenes at Luxe Salon!" },
      media: {
        type: "array",
        items: { $ref: "#/components/schemas/FeedMedia" },
      },
      viewCount: { type: "integer", example: 42 },
      expiresAt: { type: "string", format: "date-time" },
      createdAt: { type: "string", format: "date-time" },
    },
    required: ["id", "authorId", "salonId", "media", "expiresAt", "createdAt"],
  },

  CreateStoryDto: {
    type: "object",
    properties: {
      salonId: { type: "string", format: "uuid", example: "00000000-0000-4000-8000-000000000001" },
      branchId: { type: "string", format: "uuid", nullable: true },
      caption: { type: "string", maxLength: 2200, example: "Morning styling session in progress!" },
      media: {
        type: "array",
        description: "Exactly one media item",
        items: { $ref: "#/components/schemas/FeedMedia" },
      },
    },
    required: ["salonId", "media"],
  },

  FeedComment: {
    type: "object",
    properties: {
      id: { type: "string", format: "uuid" },
      postId: { type: "string", format: "uuid" },
      userId: { type: "string", format: "uuid" },
      user: {
        type: "object",
        properties: {
          id: { type: "string", format: "uuid" },
          firstName: { type: "string", example: "Priya" },
          lastName: { type: "string", example: "Sharma" },
          avatar: { type: "string", nullable: true },
        },
      },
      message: { type: "string", example: "Loved this hairstyle! How long does it take?" },
      createdAt: { type: "string", format: "date-time" },
      updatedAt: { type: "string", format: "date-time" },
    },
    required: ["id", "postId", "userId", "message", "createdAt"],
  },

  CreateCommentDto: {
    type: "object",
    properties: {
      message: { type: "string", minLength: 1, maxLength: 500, example: "Stunning haircut! How can I book this?" },
    },
    required: ["message"],
  },

  ReportPostDto: {
    type: "object",
    properties: {
      reason: { type: "string", enum: ["SPAM", "INAPPROPRIATE", "COPYRIGHT", "HARASSMENT", "OTHER"], example: "SPAM" },
      description: { type: "string", maxLength: 2000, example: "Repetitive promotional content" },
    },
    required: ["reason"],
  },

  SharePostDto: {
    type: "object",
    properties: {
      platform: {
        type: "string",
        enum: ["NATIVE", "COPY_LINK", "WHATSAPP", "FACEBOOK", "X", "LINKEDIN", "INSTAGRAM", "OTHER"],
        default: "COPY_LINK",
        example: "WHATSAPP",
      },
    },
  },

  AuthResponse: {
    type: "object",
    properties: {
      success: { type: "boolean", example: true },
      data: {
        type: "object",
        properties: {
          token: { type: "string", example: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..." },
          user: { $ref: "#/components/schemas/User" },
        },
      },
    },
  },

  LoginDto: {
    type: "object",
    properties: {
      email: { type: "string", format: "email", example: "" },
      password: { type: "string", example: "Admin@12345" },
    },
    required: ["email", "password"],
  },

  RegisterDto: {
    type: "object",
    properties: {
      firstName: { type: "string", example: "Ananya" },
      lastName: { type: "string", example: "Patel" },
      email: { type: "string", format: "email", example: "ananya@example.com" },
      password: { type: "string", minLength: 6, example: "Secret@1234" },
      phone: { type: "string", example: "+919876543210" },
      countryCode: { type: "string", default: "+91", example: "+91" },
      role: { type: "string", enum: ["USER", "SALON_OWNER", "STAFF"], default: "USER" },
    },
    required: ["firstName", "email", "password"],
  },

  FinancePaginationResponse: {
    type: "object",
    properties: {
      page: { type: "integer", example: 1 },
      limit: { type: "integer", example: 20 },
      total: { type: "integer", example: 146 },
      totalPages: { type: "integer", example: 8 },
      hasNextPage: { type: "boolean", example: true },
      hasPreviousPage: { type: "boolean", example: false },
    },
    required: ["page", "limit", "total", "totalPages", "hasNextPage", "hasPreviousPage"],
  },
  FinancialDashboardResponse: {
    type: "object",
    properties: {
      success: { type: "boolean", example: true },
      data: {
        type: "object",
        properties: {
          summary: { type: "object", description: "All-time wallet and booking totals; money is serialized as decimal strings.", additionalProperties: true },
          today: { $ref: "#/components/schemas/FinancialPeriodTotals" },
          week: { $ref: "#/components/schemas/FinancialPeriodTotals" },
          month: { $ref: "#/components/schemas/FinancialPeriodTotals" },
          year: { $ref: "#/components/schemas/FinancialPeriodTotals" },
          settlement: {
            type: "object",
            properties: {
              readyToSendToday: { type: "string", example: "125000.00" },
              pendingApproval: { type: "string", example: "35000.00" },
              processing: { type: "string", example: "20000.00" },
              settledToday: { type: "string", example: "80000.00" },
              eligibleVendorCount: { type: "integer", example: 28 },
              eligibleTransactionCount: { type: "integer", example: 146 },
            },
          },
          series: { type: "array", items: { $ref: "#/components/schemas/FinancialTrendPoint" } },
        },
      },
    },
  },
  FinancialPeriodTotals: {
    type: "object",
    properties: {
      bookingAmount: { type: "string", example: "50000.00" },
      commission: { type: "string", example: "15000.00" },
      vendorPayable: { type: "string", example: "35000.00" },
      pending: { type: "string", example: "5000.00" },
      settled: { type: "string", example: "20000.00" },
    },
  },
  FinancialSummaryResponse: {
    type: "object",
    properties: {
      success: { type: "boolean", example: true },
      data: {
        allOf: [
          { $ref: "#/components/schemas/FinancialPeriodTotals" },
          { type: "object", properties: { period: { type: "object", properties: { from: { type: "string", format: "date-time" }, to: { type: "string", format: "date-time" } } }, approved: { type: "string" }, processing: { type: "string" }, failed: { type: "string" } } },
        ],
      },
    },
  },
  FinancialTrendPoint: {
    type: "object",
    properties: {
      period: { type: "string", format: "date-time", example: "2026-10-01T00:00:00.000Z" },
      bookingAmount: { type: "string", example: "50000.00" },
      commission: { type: "string", example: "15000.00" },
      vendorPayable: { type: "string", example: "35000.00" },
      pending: { type: "string", example: "5000.00" },
      approved: { type: "string", example: "10000.00" },
      processing: { type: "string", example: "5000.00" },
      settled: { type: "string", example: "20000.00" },
      failed: { type: "string", example: "0.00" },
    },
  },
  FinancialTrendsResponse: {
    type: "object",
    properties: {
      success: { type: "boolean", example: true },
      data: { type: "object", properties: { period: { type: "object" }, groupBy: { type: "string", enum: ["day", "week", "month", "year"] }, data: { type: "array", items: { $ref: "#/components/schemas/FinancialTrendPoint" } } } },
    },
  },
  FinancialTransactionResponse: {
    type: "object",
    properties: {
      transactionId: { type: "string", format: "uuid" },
      bookingId: { type: "string", format: "uuid" },
      customer: { type: "object", additionalProperties: true },
      vendor: { type: "object", additionalProperties: true },
      salon: { type: "object", additionalProperties: true },
      branch: { type: "object", nullable: true, additionalProperties: true },
      bookingAmount: { type: "string", example: "1000.00" },
      commissionRate: { type: "string", example: "30.00" },
      commissionAmount: { type: "string", example: "300.00" },
      vendorGrossAmount: { type: "string", example: "1000.00" },
      vendorPayableAmount: { type: "string", example: "700.00" },
      transactionType: { type: "string" },
      paymentStatus: { type: "string" },
      approvalStatus: { type: "string" },
      settlementStatus: { type: "string" },
      razorpayReference: { type: "string", nullable: true },
      createdAt: { type: "string", format: "date-time" },
      approvedAt: { type: "string", format: "date-time", nullable: true },
      settledAt: { type: "string", format: "date-time", nullable: true },
    },
    additionalProperties: true,
  },
  FinancialTransactionDetailResponse: {
    type: "object",
    properties: {
      success: { type: "boolean", example: true },
      data: {
        allOf: [
          { $ref: "#/components/schemas/FinancialTransactionResponse" },
          { type: "object", properties: {
            booking: { type: "object", description: "Booking details, selected services, and payment records", additionalProperties: true },
            walletEntries: { type: "array", items: { type: "object", additionalProperties: true } },
            settlements: { type: "array", items: { type: "object", additionalProperties: true } },
            auditLogs: { type: "array", items: { type: "object", additionalProperties: true } },
          } },
        ],
      },
    },
  },
  PaginatedFinancialTransactionResponse: {
    type: "object",
    properties: {
      success: { type: "boolean", example: true },
      data: {
        type: "object",
        properties: {
          data: { type: "array", items: { $ref: "#/components/schemas/FinancialTransactionResponse" } },
          items: { type: "array", items: { $ref: "#/components/schemas/FinancialTransactionResponse" }, description: "Backward-compatible alias of data" },
          pagination: { $ref: "#/components/schemas/FinancePaginationResponse" },
        },
      },
    },
  },
  PendingSettlementResponse: {
    type: "object",
    properties: {
      success: { type: "boolean", example: true },
      data: {
        type: "object",
        properties: {
          totalEligibleAmount: { type: "string", example: "125000.00" },
          todaySettlementAmount: { type: "string", example: "125000.00" },
          pendingApprovalAmount: { type: "string", example: "35000.00" },
          processingAmount: { type: "string", example: "20000.00" },
          failedAmount: { type: "string", example: "0.00" },
          eligibleVendorCount: { type: "integer", example: 28 },
          eligibleTransactionCount: { type: "integer", example: 146 },
          nextSettlementAt: { type: "string", format: "date-time", nullable: true },
          data: { type: "array", items: { $ref: "#/components/schemas/FinancialTransactionResponse" } },
          pagination: { $ref: "#/components/schemas/FinancePaginationResponse" },
        },
      },
    },
  },
  CommissionSettingsResponse: {
    type: "object",
    properties: {
      success: { type: "boolean", example: true },
      data: { type: "object", properties: { commissionType: { type: "string", enum: ["PERCENTAGE", "FIXED"] }, commissionValue: { type: "number", example: 30 }, currency: { type: "string", example: "INR" }, status: { type: "string", enum: ["ACTIVE", "INACTIVE"] }, effectiveFrom: { type: "string", format: "date-time" } } },
    },
  },
  SettlementSettingsResponse: {
    type: "object",
    properties: {
      success: { type: "boolean", example: true },
      data: { type: "object", properties: { settlementMode: { type: "string", enum: ["MANUAL", "AUTOMATIC"] }, intervalValue: { type: "integer", example: 1 }, intervalUnit: { type: "string", enum: ["SECONDS", "MINUTES", "HOURS", "DAYS", "WEEKS", "MONTHS"] }, minimumSettlementAmount: { type: "string", example: "0.00" }, autoSettlementEnabled: { type: "boolean" }, nextSettlementAt: { type: "string", format: "date-time", nullable: true }, sourceAccountNumber: { type: "string", nullable: true, example: "********1234" }, sourceAccountConfigured: { type: "boolean" } } },
    },
  },
  SettlementResponse: {
    type: "object",
    properties: {
      settlementId: { type: "string", format: "uuid" },
      vendor: { type: "object", additionalProperties: true },
      salon: { type: "object", nullable: true, additionalProperties: true },
      branch: { type: "object", nullable: true, additionalProperties: true },
      amount: { type: "string", example: "700.00" },
      status: { type: "string", enum: ["PROCESSING", "PENDING", "QUEUED", "PAID", "FAILED", "REVERSED", "MANUAL_REVIEW"] },
      razorpayReference: { type: "string", nullable: true },
      initiatedAt: { type: "string", format: "date-time" },
      completedAt: { type: "string", format: "date-time", nullable: true },
      failureReason: { type: "string", nullable: true },
    },
    additionalProperties: true,
  },
  PaginatedSettlementResponse: {
    type: "object",
    properties: {
      success: { type: "boolean", example: true },
      data: { type: "object", properties: { data: { type: "array", items: { $ref: "#/components/schemas/SettlementResponse" } }, items: { type: "array", items: { $ref: "#/components/schemas/SettlementResponse" } }, pagination: { $ref: "#/components/schemas/FinancePaginationResponse" } } },
    },
  },
  VendorWalletSummaryResponse: {
    type: "object",
    properties: {
      success: { type: "boolean", example: true },
      data: { type: "object", properties: { wallet: { type: "object", properties: { pendingBalance: { type: "number", default: 0 }, availableBalance: { type: "number", default: 0 }, processingBalance: { type: "number", default: 0 }, paidBalance: { type: "number", default: 0 }, currency: { type: "string", default: "INR" } } }, totals: { type: "object", properties: { totalBookingValue: { type: "number", default: 0 }, totalCommission: { type: "number", default: 0 }, totalVendorPayable: { type: "number", default: 0 }, totalCredited: { type: "number", default: 0 }, totalDebited: { type: "number", default: 0 }, commissionDeducted: { type: "number", default: 0 }, totalSettled: { type: "number", default: 0 } } } } },
    },
  },
  CustomerWalletResponse: {
    type: "object",
    properties: {
      success: { type: "boolean", example: true },
      data: {
        type: "object",
        properties: {
          id: { type: "string", format: "uuid" },
          customerId: { type: "string", format: "uuid" },
          balance: { type: "number", default: 0 },
          availableBalance: { type: "number", default: 0 },
          totalCredit: { type: "number", default: 0 },
          totalDebit: { type: "number", default: 0 },
          pendingAmount: { type: "number", default: 0 },
          cashback: { type: "number", default: 0 },
          currency: { type: "string", default: "INR" },
          transactions: { type: "array", default: [], items: { $ref: "#/components/schemas/WalletTransactionResponse" } },
        },
      },
    },
  },
  WalletTransactionResponse: {
    type: "object",
    properties: {
      id: { type: "string", format: "uuid" },
      walletId: { type: "string", format: "uuid" },
      customerId: { type: "string", format: "uuid" },
      transactionId: { type: "string", format: "uuid" },
      type: { type: "string", enum: ["CREDIT", "DEBIT", "REFUND", "REFERRAL_REWARD", "PROMOTIONAL_REWARD", "BOOKING_ADJUSTMENT"] },
      amount: { type: "number", default: 0 },
      previousBalance: { type: "number", default: 0 },
      updatedBalance: { type: "number", default: 0 },
      paymentMethod: { type: "string", default: "WALLET" },
      referenceType: { type: "string", nullable: true },
      referenceId: { type: "string", nullable: true },
      status: { type: "string", enum: ["PENDING", "COMPLETED", "FAILED", "REVERSED"], default: "COMPLETED" },
      description: { type: "string", nullable: true },
      createdAt: { type: "string", format: "date-time" },
    },
  },
  CustomerGSTInvoiceSnapshot: {
    type: "object",
    nullable: true,
    properties: {
      profileId: { type: "string", format: "uuid" },
      gstin: { type: "string", nullable: true },
      businessName: { type: "string" },
      address: { type: "string" },
      state: { type: "string" },
      stateCode: { type: "string" },
      city: { type: "string" },
      pincode: { type: "string" },
      country: { type: "string" },
      registrationType: { type: "string", enum: ["REGULAR", "COMPOSITION", "UNREGISTERED", "CONSUMER", "OTHER"] },
      verificationStatus: { type: "string", enum: ["PENDING", "VERIFIED", "REJECTED"] },
    },
  },
};
