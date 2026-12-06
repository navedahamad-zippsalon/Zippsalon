import { CRM_MODULE_REGISTRY, type CrmModuleKey } from "../subscription/subscription-features";

export type ReportDefinition = {
  type: string;
  path: string;
  label: string;
  moduleKey: CrmModuleKey;
  modulePermission: string;
  reportPermission: string;
  adminOnly?: boolean;
};

export const reportDefinitions: ReportDefinition[] = [
  { type: "dashboard", path: "/dashboard", label: "Dashboard", moduleKey: "dashboard", modulePermission: "dashboard.view", reportPermission: "reports.overview" },
  { type: "staff", path: "/staff", label: "Staff", moduleKey: "staff_management", modulePermission: "staff.view", reportPermission: "reports.staff.view" },
  { type: "attendance", path: "/attendance", label: "Attendance", moduleKey: "staff_management", modulePermission: "attendance.view", reportPermission: "reports.staff.view" },
  { type: "staff-performance", path: "/staff-performance", label: "Staff Performance", moduleKey: "staff_management", modulePermission: "staff.view", reportPermission: "reports.staff.view" },
  { type: "services", path: "/services", label: "Services", moduleKey: "service_management", modulePermission: "services.view", reportPermission: "reports.services.view" },
  { type: "inventory", path: "/inventory", label: "Inventory", moduleKey: "inventory_management", modulePermission: "inventory.view", reportPermission: "reports.view" },
  { type: "inventory-low-stock", path: "/inventory/low-stock", label: "Low Stock", moduleKey: "inventory_management", modulePermission: "inventory.view", reportPermission: "reports.view" },
  { type: "inventory-out-of-stock", path: "/inventory/out-of-stock", label: "Out of Stock", moduleKey: "inventory_management", modulePermission: "inventory.view", reportPermission: "reports.view" },
  { type: "inventory-stock-movement", path: "/inventory/stock-movement", label: "Stock Movement", moduleKey: "inventory_management", modulePermission: "inventory.view", reportPermission: "reports.view" },
  { type: "inventory-consumption", path: "/inventory/consumption", label: "Inventory Consumption", moduleKey: "inventory_management", modulePermission: "inventory.view", reportPermission: "reports.view" },
  { type: "bookings", path: "/bookings", label: "Bookings", moduleKey: "booking_management", modulePermission: "bookings.view", reportPermission: "reports.bookings.view" },
  { type: "customers", path: "/customers", label: "Customers", moduleKey: "customer_management", modulePermission: "customers.view", reportPermission: "reports.customers.view" },
  { type: "customers-summary", path: "/customers/summary", label: "Customer Summary", moduleKey: "customer_management", modulePermission: "customers.view", reportPermission: "reports.customers.view" },
  { type: "customer-retention", path: "/customer-retention", label: "Customer Retention", moduleKey: "customer_management", modulePermission: "customers.view", reportPermission: "reports.customers.view" },
  { type: "billing", path: "/billing", label: "Billing", moduleKey: "billing", modulePermission: "billing.reports.view", reportPermission: "reports.revenue.view" },
  { type: "revenue", path: "/revenue", label: "Revenue", moduleKey: "billing", modulePermission: "billing.reports.view", reportPermission: "reports.revenue.view" },
  { type: "gst", path: "/gst", label: "GST", moduleKey: "billing", modulePermission: "billing.reports.view", reportPermission: "reports.revenue.view" },
  { type: "product-sales", path: "/product-sales", label: "Product Sales", moduleKey: "billing", modulePermission: "billing.reports.view", reportPermission: "reports.revenue.view" },
  { type: "expenses", path: "/expenses", label: "Expenses", moduleKey: "expenses_management", modulePermission: "expenses.reports.view", reportPermission: "expenses.reports.view" },
  { type: "branches", path: "/branches", label: "Branch Performance", moduleKey: "branch_management", modulePermission: "branch.view", reportPermission: "reports.overview" },
  { type: "coupons", path: "/coupons", label: "Coupons & Discounts", moduleKey: "coupons", modulePermission: "coupons.view", reportPermission: "reports.view" },
  { type: "payments", path: "/payments", label: "Payments", moduleKey: "payment_wallet", modulePermission: "payment-wallet.transactions.view", reportPermission: "reports.revenue.view" },
  { type: "subscriptions", path: "/subscriptions", label: "Subscriptions", moduleKey: "invoicing", modulePermission: "subscriptions.view", reportPermission: "reports.view", adminOnly: true },
];

const isAdministrator = (roles: string[]) => roles.some((role) => role === "ADMIN" || role === "SUPER_ADMIN");

export function visibleReportMenuItems(roles: string[], permissions: string[]) {
  const admin = isAdministrator(roles);
  const permissionSet = new Set(permissions);
  const availableModules = new Set(CRM_MODULE_REGISTRY.map((module) => module.key));

  return reportDefinitions
    .filter((report) => availableModules.has(report.moduleKey))
    .filter((report) => {
      if (admin) return true;
      return !report.adminOnly
        && permissionSet.has("reports.view")
        && permissionSet.has(report.reportPermission)
        && permissionSet.has(report.modulePermission);
    })
    .map((report, index) => ({
      id: `reports-${report.type}`,
      label: report.label,
      path: `/reports${report.path}`,
      icon: "FileChartColumn",
      order: index + 1,
      showInSidebar: true,
      audience: report.adminOnly ? "ADMIN" : "ALL",
      menuPermissions: [...new Set([report.reportPermission, report.modulePermission])].map((action) => ({
        permission: { action },
      })),
      children: [],
    }));
}
