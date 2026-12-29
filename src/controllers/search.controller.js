import prisma from "../lib/prisma.js";
import { fail } from "../lib/helpers.js";
import { buildLeadScope } from "../lib/dataIsolation.js";

// ---------------------------------------------------------------
// SETTINGS
// ---------------------------------------------------------------

const SEARCH_TYPES = ["leads", "salons", "executives", "invoices", "tickets"];

const MIN_QUERY_LENGTH = 2;
const MAX_QUERY_LENGTH = 100;
const DEFAULT_LIMIT = 5; // results per type
const MAX_LIMIT = 10;

// Roles that count as "executives" in the search box
const EXECUTIVE_ROLES = [
  "SALES_EXECUTIVE",
  "INSIDE_SALES_EXECUTIVE",
  "BUSINESS_DEVELOPMENT_EXECUTIVE",
  "SALES_HEAD",
  "FOUNDER",
];

// Only active leads are searchable
const ACTIVE_LEADS = { status: "ACTIVE" };

// Scoped to the authenticated user's territorial & ownership permissions
const scopeWhere = (user) => buildLeadScope(user);

const contains = (field, text) => ({
  [field]: { contains: text, mode: "insensitive" },
});

// ---------------------------------------------------------------
// READING THE QUERY STRING
// ---------------------------------------------------------------

const readTypes = (query) => {
  const raw = query["types[]"] ?? query.types;
  if (raw === undefined || raw === "") return { types: SEARCH_TYPES };

  const requested = [raw]
    .flat()
    .flatMap((value) => String(value).split(","))
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean)
    .map((value) => (value.endsWith("s") ? value : `${value}s`));

  const invalid = requested.filter((value) => !SEARCH_TYPES.includes(value));
  if (invalid.length > 0 || requested.length === 0) {
    return { error: `types must be any of: ${SEARCH_TYPES.join(", ")}` };
  }

  return { types: [...new Set(requested)] };
};

// ---------------------------------------------------------------
// SEARCH ENTITIES
// Every result has the same shape: { type, id, title, subtitle, link, ...extra }
// ---------------------------------------------------------------

const leadSelect = {
  id: true,
  salon: true,
  owner: true,
  mobile: true,
  city: { select: { label: true } },
  stage: { select: { label: true } },
  exec: { select: { id: true, name: true } },
};

// "leads"
const searchLeads = async (q, user, limit) => {
  const mobileText = q.replace(/[\s-]/g, "");
  const looksLikeMobile = /^\+?[0-9]{3,}$/.test(mobileText);
  const leadScope = scopeWhere(user);

  const andConditions = [
    {
      OR: [
        contains("owner", q),
        contains("email", q),
        { mobile: { contains: looksLikeMobile ? mobileText : q } },
      ],
    },
    { NOT: contains("salon", q) },
  ];

  if (leadScope && Object.keys(leadScope).length > 0) {
    andConditions.unshift(leadScope);
  }

  const rows = await prisma.lead.findMany({
    where: {
      ...ACTIVE_LEADS,
      AND: andConditions,
    },
    select: leadSelect,
    orderBy: [{ updatedAt: "desc" }, { id: "asc" }],
    take: limit,
  });

  return rows.map((lead) => ({
    type: "lead",
    id: lead.id,
    title: lead.owner,
    subtitle: [lead.salon, lead.mobile].filter(Boolean).join(" · "),
    link: `/leads/${lead.id}`,
    stage: lead.stage?.label ?? null,
    city: lead.city?.label ?? null,
    exec: lead.exec,
  }));
};

// "salons" -> Searches Salon model with fallback to Lead
const searchSalons = async (q, user, limit) => {
  const salons = await prisma.salon.findMany({
    where: {
      OR: [
        contains("name", q),
        contains("city", q),
        contains("owner", q),
      ],
    },
    take: limit,
  });

  if (salons.length > 0) {
    return salons.map((s) => ({
      type: "salon",
      id: s.id,
      title: s.name,
      subtitle: [s.city, s.owner].filter(Boolean).join(" · "),
      link: `/acquisition/salons/${s.id}`,
    }));
  }

  const leadScope = scopeWhere(user);
  const andConditions = [
    { OR: [contains("salon", q), contains("address", q)] },
  ];

  if (leadScope && Object.keys(leadScope).length > 0) {
    andConditions.unshift(leadScope);
  }

  const rows = await prisma.lead.findMany({
    where: {
      ...ACTIVE_LEADS,
      AND: andConditions,
    },
    select: leadSelect,
    orderBy: [{ updatedAt: "desc" }, { id: "asc" }],
    take: limit,
  });

  return rows.map((lead) => ({
    type: "salon",
    id: lead.id,
    title: lead.salon,
    subtitle: [lead.city?.label, lead.owner].filter(Boolean).join(" · "),
    link: `/leads/${lead.id}`,
    stage: lead.stage?.label ?? null,
    city: lead.city?.label ?? null,
    exec: lead.exec,
  }));
};

// "executives"
const searchExecutives = async (q, permissions, limit) => {
  const matchers = [contains("name", q)];
  if (permissions.includes("*") || permissions.includes("users.read")) {
    matchers.push(contains("email", q), contains("mobile", q));
  }

  const rows = await prisma.user.findMany({
    where: {
      isActive: true,
      role: { in: EXECUTIVE_ROLES },
      OR: matchers,
    },
    select: { id: true, name: true, role: true },
    orderBy: [{ name: "asc" }, { id: "asc" }],
    take: limit,
  });

  return rows.map((user) => ({
    type: "executive",
    id: user.id,
    title: user.name,
    subtitle: user.role.replace(/_/g, " ").toLowerCase(),
    link: `/settings/team/${user.id}`,
    role: user.role,
  }));
};

// "invoices"
const searchInvoices = async (q, limit) => {
  const rows = await prisma.invoice.findMany({
    where: {
      OR: [
        contains("number", q),
        { salon: contains("name", q) },
      ],
    },
    include: { salon: { select: { name: true } } },
    take: limit,
  });

  return rows.map((inv) => ({
    type: "invoice",
    id: inv.id,
    title: inv.number,
    subtitle: `₹${inv.amount} · ${inv.salon.name} · ${inv.status}`,
    link: `/finance/invoices/${inv.id}`,
  }));
};

// "tickets"
const searchTickets = async (q, limit) => {
  const rows = await prisma.ticket.findMany({
    where: {
      OR: [
        contains("title", q),
        { salon: contains("name", q) },
      ],
    },
    include: { salon: { select: { name: true } } },
    take: limit,
  });

  return rows.map((t) => ({
    type: "ticket",
    id: t.id,
    title: t.title,
    subtitle: `${t.salon.name} · ${t.priority} · ${t.status}`,
    link: `/cs/tickets/${t.id}`,
  }));
};

// ---------------------------------------------------------------
// GET /api/search & /api/v1/search
// ---------------------------------------------------------------
export const globalSearch = async (req, res, next) => {
  try {
    const q = String(req.query.q ?? "").trim();

    if (q.length < MIN_QUERY_LENGTH) {
      return fail(res, 400, `q must be at least ${MIN_QUERY_LENGTH} characters`);
    }
    if (q.length > MAX_QUERY_LENGTH) {
      return fail(res, 400, `q must be at most ${MAX_QUERY_LENGTH} characters`);
    }

    const { types, error } = readTypes(req.query);
    if (error) return fail(res, 400, error);

    const limit = Math.min(
      MAX_LIMIT,
      Math.max(1, Number.parseInt(req.query.limit, 10) || DEFAULT_LIMIT),
    );

    const { user, permissions = ["*"] } = req;
    const canReadLeads =
      permissions.includes("*") || permissions.includes("leads.read");

    const jobs = {};
    if (types.includes("leads") && canReadLeads) {
      jobs.leads = searchLeads(q, user, limit);
    }
    if (types.includes("salons")) {
      jobs.salons = searchSalons(q, user, limit);
    }
    if (types.includes("executives")) {
      jobs.executives = searchExecutives(q, permissions, limit);
    }
    if (types.includes("invoices")) {
      jobs.invoices = searchInvoices(q, limit);
    }
    if (types.includes("tickets")) {
      jobs.tickets = searchTickets(q, limit);
    }

    const keys = Object.keys(jobs);
    const results = await Promise.all(Object.values(jobs));
    const data = Object.fromEntries(keys.map((key, i) => [key, results[i]]));

    return res.status(200).json({
      success: true,
      data,
      meta: {
        q,
        types: keys,
        limit,
        total: results.reduce((sum, list) => sum + list.length, 0),
      },
    });
  } catch (error) {
    return next(error);
  }
};
