import type { RolePermissionTreeNode } from '@/services/rbac.service'

export interface PlanMeta {
  key: string
  name: string
  badge: string
  color: string
  description: string
  features: string[]
}

export const PLAN_METADATA: Record<string, PlanMeta> = {
  free: {
    key: 'free',
    name: 'Free Tier',
    badge: 'Free',
    color: 'bg-zinc-100 text-zinc-800 border-zinc-200 dark:bg-zinc-900 dark:text-zinc-300 dark:border-zinc-800',
    description: 'Basic trial access with limited salon views and no advanced automations.',
    features: ['Single location view', 'View appointments', 'Limited customer notes'],
  },
  basic: {
    key: 'basic',
    name: 'Basic Plan',
    badge: 'Basic',
    color: 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/50 dark:text-blue-300 dark:border-blue-900',
    description: 'Standard single-salon management: bookings, services, customer list & staff attendance.',
    features: ['1 Salon Location', 'Calendar & Bookings', 'Basic Customer CRM', 'Service Catalog', 'Staff Attendance'],
  },
  advance: {
    key: 'advance',
    name: 'Advance Plan',
    badge: 'Advance',
    color: 'bg-purple-50 text-purple-700 border-purple-200 dark:bg-purple-950/50 dark:text-purple-300 dark:border-purple-900',
    description: 'Growing salons & multiple staff: inventory tracking, WhatsApp messaging, commissions & CSV export.',
    features: ['Up to 3 Branches', 'Inventory & Stock Alerts', 'WhatsApp Appointment Alerts', 'Staff Commissions', 'CSV Exports & Analytics'],
  },
  enterprise: {
    key: 'enterprise',
    name: 'Enterprise Plan',
    badge: 'Enterprise',
    color: 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-900',
    description: 'Large salon chains & franchises: multi-branch control, marketing automation, feed, audit logs & custom roles.',
    features: ['Unlimited Branches', 'Full Marketing Automation', 'Razorpay / Payment Gateway', 'Audit Logs & RBAC Matrix', 'Dedicated API Access'],
  },
}

// Master permission tree with plan hierarchy tagging
export const MASTER_PERMISSION_TREE: RolePermissionTreeNode[] = [
  {
    id: 'mod-dashboard',
    action: 'dashboard',
    label: 'Dashboard & Analytics',
    description: 'Key performance indicators, daily sales, booking metrics and analytics',
    children: [
      { id: 'perm-dashboard-view', action: 'dashboard.view', label: 'View Dashboard Overview', description: 'Access main salon dashboard cards and statistics' },
      { id: 'perm-dashboard-metrics', action: 'dashboard.metrics', label: 'View Revenue & Sales Metrics', description: 'See daily, weekly, and monthly revenue performance' },
      { id: 'perm-dashboard-export', action: 'dashboard.export', label: 'Export Analytics Reports', description: 'Download CSV summary of KPIs' },
      { id: 'perm-dashboard-realtime', action: 'dashboard.realtime', label: 'Realtime Activity Stream', description: 'Monitor live bookings, walk-ins, and staff check-ins' },
    ],
  },
  {
    id: 'mod-salons',
    action: 'salons',
    label: 'Salons & Branch Network',
    description: 'Salon profile, branch locations, operating hours and store facilities',
    children: [
      { id: 'perm-salons-view', action: 'salons.view', label: 'View Salon Profile', description: 'View salon details, address, timings and contact info' },
      { id: 'perm-salons-edit', action: 'salons.edit', label: 'Edit Salon Details', description: 'Update profile, salon logo, banners and operating hours' },
      { id: 'perm-branch-view', action: 'branch.view', label: 'View Branches', description: 'List all operational branches under the head office' },
      { id: 'perm-branch-create', action: 'branch.create', label: 'Create New Branch', description: 'Add a new subsidiary branch to the salon chain' },
      { id: 'perm-branch-edit', action: 'branch.edit', label: 'Edit Branch Info', description: 'Update branch contact, staff assignments and address' },
      { id: 'perm-branch-delete', action: 'branch.delete', label: 'Archive / Delete Branch', description: 'Deactivate or permanently remove a branch' },
    ],
  },
  {
    id: 'mod-services',
    action: 'services',
    label: 'Services & Pricing Catalog',
    description: 'Salon services, pricing tiers, duration, categories and service packages',
    children: [
      { id: 'perm-services-view', action: 'services.view', label: 'View Services Catalog', description: 'Browse all services, pricing, and duration' },
      { id: 'perm-services-create', action: 'services.create', label: 'Add New Service', description: 'Create services with custom prices, duration and gender target' },
      { id: 'perm-services-edit', action: 'services.edit', label: 'Edit Services', description: 'Update pricing, buffer time, and branch availability' },
      { id: 'perm-services-delete', action: 'services.delete', label: 'Delete Services', description: 'Remove discontinued services from catalog' },
      { id: 'perm-services-export', action: 'services.export', label: 'Export Services CSV', description: 'Download complete service catalog as CSV' },
      { id: 'perm-categories-manage', action: 'categories.manage', label: 'Manage Service Categories', description: 'Create, reorder, and edit service categories' },
    ],
  },
  {
    id: 'mod-staff',
    action: 'staff',
    label: 'Staff & Team Management',
    description: 'Stylists, technicians, working schedules, commissions and attendance',
    children: [
      { id: 'perm-staff-view', action: 'staff.view', label: 'View Staff Directory', description: 'List all stylists, receptionists, and staff profiles' },
      { id: 'perm-staff-create', action: 'staff.create', label: 'Add New Staff Member', description: 'Onboard stylists and assign branch locations' },
      { id: 'perm-staff-edit', action: 'staff.edit', label: 'Edit Staff Profile', description: 'Update bio, assigned services, and contact info' },
      { id: 'perm-staff-delete', action: 'staff.delete', label: 'Deactivate Staff', description: 'Remove staff or mark as inactive' },
      { id: 'perm-staff-attendance', action: 'attendance.view', label: 'Track Staff Attendance', description: 'View and mark daily check-in / check-out times' },
      { id: 'perm-staff-commissions', action: 'staff.commissions', label: 'Manage Commissions & Tips', description: 'Calculate and review stylist service commissions' },
      { id: 'perm-staff-export', action: 'staff.export', label: 'Export Staff CSV', description: 'Download staff roster and work history' },
    ],
  },
  {
    id: 'mod-customers',
    action: 'customers',
    label: 'Customer Relationship (CRM)',
    description: 'Customer directory, booking records, spending history and preferences',
    children: [
      { id: 'perm-customers-view', action: 'customers.view', label: 'View Customer Profiles', description: 'Browse customer list, contact details, and visit count' },
      { id: 'perm-customers-create', action: 'customers.create', label: 'Create Customer Record', description: 'Add walk-in clients and new member profiles' },
      { id: 'perm-customers-edit', action: 'customers.edit', label: 'Edit Customer Notes', description: 'Update hair/skin preferences, allergies, and contact info' },
      { id: 'perm-customers-delete', action: 'customers.delete', label: 'Delete Customer Profile', description: 'Remove customer record upon request' },
      { id: 'perm-customers-history', action: 'customers.history', label: 'View Spending & History', description: 'Access past bookings, services taken, and invoices' },
      { id: 'perm-customers-export', action: 'customers.export', label: 'Export Customers CSV', description: 'Export client directory with filters applied' },
    ],
  },
  {
    id: 'mod-bookings',
    action: 'bookings',
    label: 'Bookings & Appointment Calendar',
    description: 'Calendar view, walk-in management, rescheduling, cancellations and status updates',
    children: [
      { id: 'perm-bookings-view', action: 'bookings.view', label: 'View Booking Calendar', description: 'View daily, weekly, and monthly appointment schedules' },
      { id: 'perm-bookings-create', action: 'bookings.create', label: 'Create New Appointment', description: 'Book walk-ins, phone reservations, and online slots' },
      { id: 'perm-bookings-edit', action: 'bookings.edit', label: 'Reschedule / Modify Booking', description: 'Change slot time, stylist assignment, or add-on services' },
      { id: 'perm-bookings-cancel', action: 'bookings.cancel', label: 'Cancel Booking', description: 'Cancel appointment with reason and handle refund flag' },
      { id: 'perm-bookings-status', action: 'bookings.status', label: 'Update Appointment Status', description: 'Mark as Confirmed, In-Service, Completed, or No-Show' },
      { id: 'perm-bookings-export', action: 'bookings.export', label: 'Export Bookings CSV', description: 'Download filtered booking records' },
    ],
  },
  {
    id: 'mod-inventory',
    action: 'inventory',
    label: 'Inventory & Product Stock',
    description: 'Retail products, consumables, salon stock levels, alerts and purchase orders',
    children: [
      { id: 'perm-inventory-view', action: 'inventory.view', label: 'View Product Stock', description: 'Browse products, current inventory count, and retail prices' },
      { id: 'perm-inventory-create', action: 'inventory.create', label: 'Add New Products', description: 'Register new haircare, skincare, and styling items' },
      { id: 'perm-inventory-edit', action: 'inventory.edit', label: 'Adjust Stock & Pricing', description: 'Perform stock adjustments, price changes, and batch entry' },
      { id: 'perm-inventory-alerts', action: 'inventory.alerts', label: 'Low Stock Alerts', description: 'Receive automatic notifications when inventory runs low' },
      { id: 'perm-inventory-orders', action: 'inventory.orders', label: 'Purchase Orders & Suppliers', description: 'Generate vendor purchase orders and track deliveries' },
      { id: 'perm-inventory-reports', action: 'inventory.reports', label: 'Inventory Consumption Reports', description: 'Audit product consumption vs service revenue' },
    ],
  },
  {
    id: 'mod-coupons',
    action: 'coupons',
    label: 'Coupons & Promotions',
    description: 'Coupon campaigns, assignments, status, and usage',
    children: [
      { id: 'perm-coupons-view', action: 'coupons.view', label: 'View Coupons', description: 'Browse coupon campaigns and usage' },
      { id: 'perm-coupons-create', action: 'coupons.create', label: 'Create Coupons', description: 'Create coupon campaigns' },
      { id: 'perm-coupons-update', action: 'coupons.update', label: 'Edit Coupons', description: 'Update coupon campaigns and assignments' },
      { id: 'perm-coupons-delete', action: 'coupons.delete', label: 'Archive Coupons', description: 'Archive coupon campaigns' },
      { id: 'perm-coupons-status', action: 'coupons.status', label: 'Change Coupon Status', description: 'Activate or deactivate coupons' },
      { id: 'perm-coupons-manage', action: 'coupons.manage', label: 'Manage Coupons', description: 'Manage vendor-owned coupons' },
    ],
  },
  {
    id: 'mod-whatsapp',
    action: 'whatsapp',
    label: 'WhatsApp Automation & Marketing',
    description: 'Automated booking confirmations, reminder messages, broadcast campaigns and templates',
    children: [
      { id: 'perm-whatsapp-view', action: 'whatsapp.view', label: 'View WhatsApp Hub', description: 'Check connection status, QR link, and message logs' },
      { id: 'perm-whatsapp-messages', action: 'whatsapp.messages', label: 'Send Booking Confirmations', description: 'Dispatch automated WhatsApp messages to customers' },
      { id: 'perm-whatsapp-templates', action: 'whatsapp.templates', label: 'Manage Templates', description: 'Design approved message templates and greetings' },
      { id: 'perm-whatsapp-campaigns', action: 'whatsapp.campaigns', label: 'Promotional Broadcast Campaigns', description: 'Send festival, weekend, and promotional blasts' },
      { id: 'perm-whatsapp-automation', action: 'whatsapp.automation', label: 'Smart Reminders & Feedback', description: 'Automate 2-hour reminders and post-service review requests' },
    ],
  },
  {
    id: 'mod-feed',
    action: 'feed',
    label: 'Social Feed & Stories',
    description: 'Salon social feed, hairstyle showcase, before-after stories and client engagement',
    children: [
      { id: 'perm-feed-view', action: 'feed.view', label: 'View Feed & Community Posts', description: 'Browse posts, trends, and stories in the community' },
      { id: 'perm-feed-create', action: 'feed.create', label: 'Post Photos & Stories', description: 'Publish work transformations, promotions, and stylist tips' },
      { id: 'perm-feed-media-upload', action: 'feed.media.upload', label: 'Upload HD Media', description: 'Upload high-resolution video reels and photo galleries' },
      { id: 'perm-feed-manage', action: 'feed.manage', label: 'Moderate Comments & Posts', description: 'Approve, hide, or pin client feedback and showcase posts' },
    ],
  },
  {
    id: 'mod-access-control',
    action: 'access-control',
    label: 'Access Control & Security (RBAC)',
    description: 'Role permissions, menu accessibility, sub-account roles and administrative audit logs',
    children: [
      { id: 'perm-ac-view', action: 'access-control.view', label: 'View Roles & Menus', description: 'Inspect permission matrices and user assignments' },
      { id: 'perm-ac-create', action: 'access-control.create', label: 'Create Custom Roles', description: 'Build customized staff/manager roles with granular rules' },
      { id: 'perm-ac-edit', action: 'access-control.edit', label: 'Modify Permissions Matrix', description: 'Toggle permissions for pages, menus and CRUD actions' },
      { id: 'perm-ac-assign', action: 'access-control.assign', label: 'Assign Roles to Users', description: 'Assign vendor or staff roles to active user accounts' },
    ],
  },
]

// Preset default permissions checked for each plan tier
export const DEFAULT_PLAN_PERMISSIONS: Record<string, string[]> = {
  free: [
    'dashboard.view',
    'salons.view',
    'services.view',
    'staff.view',
    'customers.view',
    'bookings.view',
  ],
  basic: [
    'dashboard.view',
    'dashboard.metrics',
    'salons.view',
    'salons.edit',
    'branch.view',
    'services.view',
    'services.create',
    'services.edit',
    'categories.manage',
    'staff.view',
    'staff.create',
    'staff.edit',
    'attendance.view',
    'customers.view',
    'customers.create',
    'customers.edit',
    'bookings.view',
    'bookings.create',
    'bookings.edit',
    'bookings.status',
  ],
  advance: [
    // All Basic permissions
    'dashboard.view',
    'dashboard.metrics',
    'dashboard.export',
    'salons.view',
    'salons.edit',
    'branch.view',
    'branch.create',
    'branch.edit',
    'services.view',
    'services.create',
    'services.edit',
    'services.delete',
    'services.export',
    'categories.manage',
    'staff.view',
    'staff.create',
    'staff.edit',
    'staff.delete',
    'attendance.view',
    'staff.commissions',
    'staff.export',
    'customers.view',
    'customers.create',
    'customers.edit',
    'customers.history',
    'customers.export',
    'bookings.view',
    'bookings.create',
    'bookings.edit',
    'bookings.cancel',
    'bookings.status',
    'bookings.export',
    // Advance exclusive
    'inventory.view',
    'inventory.create',
    'inventory.edit',
    'inventory.alerts',
    'whatsapp.view',
    'whatsapp.messages',
    'whatsapp.templates',
    'feed.view',
    'feed.create',
    'feed.media.upload',
    'coupons.view',
    'coupons.create',
    'coupons.update',
    'coupons.status',
    'coupons.manage',
  ],
  enterprise: [
    // Enterprise includes every single permission in the tree
    'dashboard.view',
    'dashboard.metrics',
    'dashboard.export',
    'dashboard.realtime',
    'salons.view',
    'salons.edit',
    'branch.view',
    'branch.create',
    'branch.edit',
    'branch.delete',
    'services.view',
    'services.create',
    'services.edit',
    'services.delete',
    'services.export',
    'categories.manage',
    'staff.view',
    'staff.create',
    'staff.edit',
    'staff.delete',
    'attendance.view',
    'staff.commissions',
    'staff.export',
    'customers.view',
    'customers.create',
    'customers.edit',
    'customers.delete',
    'customers.history',
    'customers.export',
    'bookings.view',
    'bookings.create',
    'bookings.edit',
    'bookings.cancel',
    'bookings.status',
    'bookings.export',
    'inventory.view',
    'inventory.create',
    'inventory.edit',
    'inventory.alerts',
    'inventory.orders',
    'inventory.reports',
    'whatsapp.view',
    'whatsapp.messages',
    'whatsapp.templates',
    'whatsapp.campaigns',
    'whatsapp.automation',
    'feed.view',
    'feed.create',
    'feed.media.upload',
    'feed.manage',
    'coupons.view',
    'coupons.create',
    'coupons.update',
    'coupons.delete',
    'coupons.status',
    'coupons.manage',
    'access-control.view',
    'access-control.create',
    'access-control.edit',
    'access-control.assign',
  ],
}

export function getPlanPermissionTree(planId?: string): RolePermissionTreeNode[] {
  const plan = (planId || 'basic').toLowerCase()
  if (plan === 'enterprise') {
    return MASTER_PERMISSION_TREE
  }

  // Filter or return full tree with appropriate plan nodes
  return MASTER_PERMISSION_TREE
}

export function getPlanDefaultChecked(planId?: string): string[] {
  const plan = (planId || 'basic').toLowerCase()
  return DEFAULT_PLAN_PERMISSIONS[plan] || DEFAULT_PLAN_PERMISSIONS.basic
}

export interface ExistingRoleInfo {
  id: string
  name: string
  label: string
  type: 'system' | 'custom'
  description: string
  approxPermissions: number
  badgeColor: string
}

export const KNOWN_EXISTING_ROLES: ExistingRoleInfo[] = [
  {
    id: 'ADMIN',
    name: 'ADMIN',
    label: 'Administrator',
    type: 'system',
    description: 'Full unrestricted platform access, access control matrix, vendor approvals & global configuration.',
    approxPermissions: 71,
    badgeColor: 'bg-rose-500/10 text-rose-600 border-rose-200 dark:border-rose-900',
  },
  {
    id: 'VENDOR',
    name: 'VENDOR',
    label: 'Salon Owner (Vendor)',
    type: 'system',
    description: 'Head office and branch operations, catalog, staff assignments, marketing and appointment oversight.',
    approxPermissions: 110,
    badgeColor: 'bg-blue-500/10 text-blue-600 border-blue-200 dark:border-blue-900',
  },
  {
    id: 'STAFF',
    name: 'STAFF',
    label: 'Salon Stylist / Staff',
    type: 'system',
    description: 'Assigned customer bookings, personal calendar, services delivery and daily attendance check-in.',
    approxPermissions: 31,
    badgeColor: 'bg-emerald-500/10 text-emerald-600 border-emerald-200 dark:border-emerald-900',
  },
  {
    id: 'CUSTOMER',
    name: 'CUSTOMER',
    label: 'Customer / Client',
    type: 'system',
    description: 'Booking appointments, personal profile, viewing salon catalog and receiving WhatsApp alerts.',
    approxPermissions: 0,
    badgeColor: 'bg-zinc-500/10 text-zinc-600 border-zinc-200 dark:border-zinc-800',
  },
]

