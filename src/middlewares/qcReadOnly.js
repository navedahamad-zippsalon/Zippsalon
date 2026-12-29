import prisma from "../lib/prisma.js";
import { fail } from "../lib/helpers.js";

// Even if lead permissions are later changed, Quality Checker accounts cannot edit leads.
export default async function qcReadOnly(req, res, next) {
  if (["GET", "HEAD", "OPTIONS"].includes(req.method)) return next();
  try {
    const user = await prisma.user.findUnique({ where: { id: req.userId }, select: { role: true } });
    if (user?.role === "QUALITY_CHECKER") return fail(res, 403, "Quality Checkers have read-only access to lead details");
    return next();
  } catch (error) { return next(error); }
}
