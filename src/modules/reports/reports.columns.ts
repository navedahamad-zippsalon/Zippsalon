export type ReportColumn = {
  key: string;
  label: string;
  sources: string[];
};

const c = (key: string, label: string, ...sources: string[]): ReportColumn => ({
  key,
  label,
  sources: sources.length ? sources : [key],
});

const commonColumns: ReportColumn[] = [
  c("staffName", "Staff Name", "staffName", "name", "staff.name", "staff.user", "user"),
  c("branchName", "Branch", "branchName", "branch.name", "branch", "salon.name", "salon"),
  c("date", "Date", "date", "attendanceDate", "bookingDate", "invoiceDate", "expenseDate", "createdAt"),
  c("status", "Status", "status", "employmentStatus", "attendanceStatus", "paymentStatus"),
];

export const reportColumns: Record<string, ReportColumn[]> = {
  dashboard: [
    c("metric", "Metric"),
    c("value", "Value"),
  ],
  staff: [
    c("staffName", "Staff Name", "name", "staffName", "user"),
    c("mobile", "Mobile Number", "phone", "mobile", "user.phone"),
    c("email", "Email", "email", "user.email"),
    c("designation", "Designation", "designation", "staffRole.name"),
    c("branchName", "Branch", "branch.name", "branch", "salon.name", "salon"),
    c("joiningDate", "Joining Date", "joiningDate", "staffProfile.joiningDate"),
    c("employmentStatus", "Employment Status", "employmentStatus", "status"),
  ],
  attendance: [
    c("staffName", "Staff Name", "staff.user", "staffName", "name"),
    c("branchName", "Branch", "staff.salon.name", "branch.name", "branchName", "branch"),
    c("attendanceDate", "Attendance Date", "date", "attendanceDate"),
    c("checkIn", "Check-in Time", "checkIn", "checkInTime"),
    c("checkOut", "Check-out Time", "checkOut", "checkOutTime"),
    c("attendanceStatus", "Attendance Status", "status", "attendanceStatus"),
    c("workingHours", "Working Hours", "workingHours", "totalWorkingHours"),
    c("lateArrival", "Late Arrival", "lateArrival", "isLate"),
    c("leaveStatus", "Leave Status", "leaveStatus", "leave.status"),
  ],
  "staff-performance": [
    ...commonColumns.slice(0, 2),
    c("totalBookings", "Total Bookings", "totalBookings", "bookings", "performance.totalBookings", "performance.bookings"),
    c("completedBookings", "Completed Bookings", "completedBookings", "performance.completedBookings"),
    c("revenue", "Revenue Generated", "revenue", "completedRevenue", "performance.monthlyRevenue", "performance.revenue"),
    c("rating", "Average Rating", "rating", "performance.rating"),
    c("reviewCount", "Review Count", "reviewCount", "performance.reviewCount"),
  ],
  services: [
    c("serviceName", "Service Name", "name", "serviceName"),
    c("categoryName", "Category", "categoryName", "category.name", "category"),
    c("price", "Price", "price", "basePrice"),
    c("duration", "Duration", "duration", "durationMinutes"),
    c("totalBookings", "Total Bookings", "totalBookings"),
    c("completedServices", "Completed Services", "completedServiceCount", "completedServices"),
    c("revenue", "Revenue", "revenueGenerated", "revenue"),
  ],
  inventory: [
    c("productName", "Product Name", "productName", "name", "variant.product.name"),
    c("sku", "SKU", "sku", "variant.sku"),
    c("categoryName", "Category", "categoryName", "variant.product.category.name", "category.name", "category"),
    c("unit", "Unit", "unit", "variant.stockUnit"),
    c("currentStock", "Current Stock", "availableQuantity", "availableStock", "quantity"),
    c("minimumStock", "Minimum Stock", "reorderLevel", "minimumStock", "minStock"),
    c("stockStatus", "Stock Status", "stockStatus", "status"),
    c("purchasePrice", "Purchase Price", "vendorProduct.purchasePrice", "purchasePrice"),
    c("sellingPrice", "Selling Price", "vendorProduct.sellingPrice", "sellingPrice", "price"),
    c("stockValuation", "Stock Valuation", "stockValuation", "stockValue", "valuation"),
  ],
  "inventory-low-stock": [
    c("productName", "Product Name", "productName", "name", "variant.product.name"),
    c("sku", "SKU", "sku", "variant.sku"),
    c("categoryName", "Category", "categoryName", "variant.product.category.name", "category.name", "category"),
    c("unit", "Unit", "unit", "variant.stockUnit"),
    c("currentStock", "Current Stock", "availableQuantity", "availableStock", "quantity"),
    c("minimumStock", "Minimum Stock", "reorderLevel", "minimumStock", "minStock"),
    c("stockStatus", "Stock Status", "stockStatus", "status"),
    c("sellingPrice", "Selling Price", "vendorProduct.sellingPrice", "sellingPrice", "price"),
    c("stockValuation", "Stock Valuation", "stockValuation", "stockValue", "valuation"),
  ],
  "inventory-out-of-stock": [
    c("productName", "Product Name", "productName", "name", "variant.product.name"),
    c("sku", "SKU", "sku", "variant.sku"),
    c("categoryName", "Category", "categoryName", "variant.product.category.name", "category.name", "category"),
    c("unit", "Unit", "unit", "variant.stockUnit"),
    c("currentStock", "Current Stock", "availableQuantity", "availableStock", "quantity"),
    c("minimumStock", "Minimum Stock", "reorderLevel", "minimumStock", "minStock"),
    c("stockStatus", "Stock Status", "stockStatus", "status"),
    c("sellingPrice", "Selling Price", "vendorProduct.sellingPrice", "sellingPrice", "price"),
    c("stockValuation", "Stock Valuation", "stockValuation", "stockValue", "valuation"),
  ],
  "inventory-stock-movement": [
    c("productName", "Product Name", "productName"),
    c("sku", "SKU", "sku"),
    c("categoryName", "Category", "category"),
    c("movementType", "Movement Type", "type"),
    c("quantity", "Quantity", "quantity"),
    c("unit", "Unit", "unit"),
    c("date", "Movement Date", "createdAt"),
    c("branchName", "Branch", "branchName"),
    c("note", "Note", "note"),
  ],
  "inventory-consumption": [
    c("productName", "Product Name", "productName"),
    c("sku", "SKU", "sku"),
    c("categoryName", "Category", "category"),
    c("movementType", "Consumption Type", "type"),
    c("quantity", "Quantity", "quantity"),
    c("unit", "Unit", "unit"),
    c("date", "Date", "createdAt"),
    c("serviceName", "Service", "serviceName"),
    c("staffName", "Staff Name", "staffName"),
    c("customerName", "Customer Name", "customerName"),
    c("branchName", "Branch", "branchName"),
  ],
  bookings: [
    c("bookingReference", "Booking Reference", "bookingNumber", "bookingReference", "reference"),
    c("customerName", "Customer Name", "customer", "customerName"),
    c("customerMobile", "Customer Mobile", "customer.phone", "customerMobile", "mobile"),
    c("services", "Services", "services", "serviceNames"),
    c("staffName", "Assigned Staff", "staff.user", "staffName", "staff"),
    c("branchName", "Branch", "branch.name", "branchName", "branch", "salon.name"),
    c("bookingDate", "Booking Date", "bookingDate", "date"),
    c("bookingTime", "Booking Time", "bookingTime", "startTime"),
    c("bookingSource", "Booking Source", "bookingSource", "source"),
    c("bookingStatus", "Booking Status", "status", "bookingStatus"),
  ],
  customers: [
    c("customerName", "Customer Name", "name", "customerName", "customer"),
    c("mobile", "Mobile Number", "mobile", "phone", "customer.phone"),
    c("email", "Email", "email", "customer.email"),
    c("registrationDate", "Registration Date", "registrationDate", "createdAt"),
    c("firstVisit", "First Visit", "firstVisit"),
    c("lastVisit", "Last Visit", "lastVisit"),
    c("totalVisits", "Total Visits", "totalVisits"),
    c("totalBookings", "Total Bookings", "totalBookings"),
    c("lifetimeSpending", "Lifetime Spending", "lifetimeSpending"),
    c("averageBillValue", "Average Bill Value", "averageBillValue"),
  ],
  "customers-summary": [
    c("metric", "Metric"),
    c("value", "Value"),
  ],
  "customer-retention": [
    c("customerName", "Customer Name", "customerName"),
    c("mobile", "Mobile Number", "mobile"),
    c("email", "Email", "email"),
    c("totalVisits", "Total Visits", "totalVisits"),
    c("lifetimeSpending", "Lifetime Spending", "lifetimeSpending"),
    c("firstVisit", "First Visit", "firstVisit"),
    c("lastVisit", "Last Visit", "lastVisit"),
  ],
  billing: [
    c("invoiceNumber", "Invoice Number", "invoiceNumber"),
    c("customerName", "Customer Name", "customerName", "customer.name"),
    c("customerMobile", "Mobile Number", "customerMobile", "customer.phone"),
    c("billingDate", "Billing Date", "invoiceDate", "billingDate", "createdAt"),
    c("services", "Services", "services", "serviceNames"),
    c("products", "Products", "products", "productNames"),
    c("subtotal", "Subtotal", "subtotal"),
    c("discount", "Discount", "discountAmount", "discount"),
    c("gst", "GST", "totalGst", "gst"),
    c("totalAmount", "Total Amount", "totalAmount", "total", "grandTotal"),
    c("paidAmount", "Paid Amount", "paidAmount", "amountPaid"),
    c("pendingAmount", "Pending Amount", "pendingAmount", "amountDue"),
    c("paymentMethod", "Payment Method", "paymentMethod", "payments"),
    c("paymentStatus", "Payment Status", "paymentStatus"),
    c("staffName", "Staff", "staffName"),
    c("branchName", "Branch", "branchName"),
  ],
  revenue: [
    c("metric", "Metric"),
    c("value", "Value"),
  ],
  gst: [
    c("invoiceNumber", "Invoice Number", "invoiceNumber"),
    c("billingDate", "Billing Date", "invoiceDate", "createdAt"),
    c("customerName", "Customer Name", "customerName"),
    c("gst", "GST", "totalGst", "gst"),
    c("totalAmount", "Total Amount", "totalAmount", "total"),
  ],
  "product-sales": [
    c("productName", "Product Name", "productName", "name"),
    c("sku", "SKU", "sku"),
    c("quantitySold", "Quantity Sold", "quantity", "quantitySold"),
    c("unitPrice", "Unit Price", "unitPrice", "price"),
    c("revenue", "Revenue", "revenue", "totalAmount"),
    c("invoiceNumber", "Invoice Number", "invoiceNumber"),
    c("customerName", "Customer Name", "customerName"),
    c("branchName", "Branch", "branchName"),
  ],
  expenses: [
    c("expenseName", "Expense", "name", "description", "title"),
    c("categoryName", "Category", "categoryName", "category.name", "category"),
    c("expenseDate", "Expense Date", "expenseDate", "date"),
    c("paymentMethod", "Payment Method", "paymentMethod"),
    c("amount", "Amount", "amount"),
    c("branchName", "Branch", "branchName", "branch.name", "branch"),
    c("status", "Status", "status"),
  ],
  branches: [
    c("branchName", "Branch", "branchName", "name"),
    c("totalBookings", "Total Bookings", "bookingCount", "bookings"),
    c("totalCustomers", "Total Customers", "customerCount", "customers"),
    c("revenue", "Revenue", "revenue"),
    c("staffCount", "Staff Count", "staffCount"),
  ],
  coupons: [
    c("couponCode", "Coupon Code", "code", "couponCode"),
    c("discountType", "Discount Type", "discountType"),
    c("discountValue", "Discount", "discountValue", "value"),
    c("usageCount", "Usage Count", "usageCount", "usedCount"),
    c("expiryDate", "Expiry Date", "endAt", "endDate", "expiryDate"),
    c("status", "Status", "status"),
  ],
  payments: [
    c("transactionReference", "Transaction Reference", "transactionId", "referenceNumber", "reference", "providerPaymentId"),
    c("invoiceNumber", "Invoice Number", "invoice.invoiceNumber"),
    c("bookingReference", "Booking Reference", "booking.bookingNumber"),
    c("customerName", "Customer Name", "invoice.customerName", "customerName", "booking.customer"),
    c("customerMobile", "Customer Mobile", "invoice.customerMobile", "booking.customer.phone"),
    c("branchName", "Branch", "invoice.branchName", "booking.branch.name"),
    c("paymentMethod", "Payment Method", "method", "paymentMethod"),
    c("amount", "Amount", "amount"),
    c("transactionStatus", "Transaction Status", "status"),
    c("transactionDate", "Transaction Date", "createdAt"),
    c("refundedAmount", "Refunded Amount", "refundedAmount", "refunds"),
  ],
  subscriptions: [
    c("vendorName", "Vendor Name", "vendorName", "vendor"),
    c("vendorEmail", "Vendor Email", "vendorEmail", "vendor.email"),
    c("planName", "Plan", "planName", "plan.name"),
    c("status", "Subscription Status", "status"),
    c("startDate", "Start Date", "startDate", "createdAt"),
    c("endDate", "End Date", "endDate", "expiresAt"),
  ],
};

const idKey = /(?:^id$|Id$|_id$|^(?:createdBy|updatedBy|deletedBy)$)/;

export function sanitizeReportValue(value: unknown): unknown {
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) return value.map(sanitizeReportValue);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .filter(([key]) => !idKey.test(key))
        .map(([key, child]) => [key, sanitizeReportValue(child)]),
    );
  }
  return value;
}

function getPath(source: Record<string, unknown>, path: string): unknown {
  return path.split(".").reduce<unknown>((current, key) => {
    if (!current || typeof current !== "object") return undefined;
    return (current as Record<string, unknown>)[key];
  }, source);
}

function displayValue(value: unknown): unknown {
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) return value.map(displayValue).filter((item) => item !== undefined && item !== null).join(", ");
  if (value && typeof value === "object") {
    const object = value as Record<string, unknown>;
    if (object.name || object.firstName || object.title) {
      return [object.name ?? object.title ?? object.firstName, object.lastName]
        .filter(Boolean)
        .join(" ");
    }
    if (object.status) return object.status;
    if (object.amount !== undefined) return object.amount;
    return undefined;
  }
  return value;
}

function resolveColumnValue(row: Record<string, unknown>, column: ReportColumn): unknown {
  for (const source of column.sources) {
    const value = displayValue(getPath(row, source));
    if (value !== undefined && value !== null) return value;
  }
  if (column.key === "staffName" || column.key === "customerName") {
    const prefix = column.key === "staffName" ? "staff" : "customer";
    const first = getPath(row, `${prefix}.firstName`) ?? getPath(row, "firstName");
    const last = getPath(row, `${prefix}.lastName`) ?? getPath(row, "lastName");
    return [first, last].filter(Boolean).join(" ") || undefined;
  }
  return undefined;
}

export function projectReportRow(type: string, input: Record<string, unknown>): Record<string, unknown> {
  const columns = reportColumns[type] ?? [];
  return Object.fromEntries(columns.map((column) => [column.key, resolveColumnValue(input, column) ?? null]));
}

export function reportColumnDefinitions(type: string) {
  return reportColumns[type] ?? [];
}
