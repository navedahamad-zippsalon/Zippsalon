import prisma from "../lib/prisma.js";
import { isUuid } from "../lib/helpers.js";

// The lists we allow. The URL uses these names, e.g. GET /api/masters/stages
const validTypes = ["stages", "sources", "cities", "lost-reasons", "plans"];

const masterSelect = {
  id: true,
  type: true,
  label: true,
  sortOrder: true,
  active: true,
};

// GET /api/masters/:type
// Optional: ?includeInactive=true (to see hidden values too)
export const getMasters = async (req, res, next) => {
  try {
    const { type } = req.params;

    if (!validTypes.includes(type)) {
      return res.status(400).json({
        success: false,
        message: `Type must be one of: ${validTypes.join(", ")}`,
      });
    }

    const where = { type };
    if (req.query.includeInactive !== "true") where.active = true;

    const masters = await prisma.master.findMany({
      where,
      select: masterSelect,
      orderBy: [{ sortOrder: "asc" }, { label: "asc" }],
    });

    return res.status(200).json({
      success: true,
      data: masters,
      meta: { total: masters.length },
    });
  } catch (error) {
    return next(error);
  }
};

// POST /api/masters/:type
export const createMaster = async (req, res, next) => {
  try {
    const { type } = req.params;
    const { label, sortOrder } = req.body;

    if (!validTypes.includes(type)) {
      return res.status(400).json({
        success: false,
        message: `Type must be one of: ${validTypes.join(", ")}`,
      });
    }

    if (!label || typeof label !== "string" || !label.trim()) {
      return res.status(400).json({
        success: false,
        message: "Label is required",
      });
    }

    if (sortOrder !== undefined && !Number.isInteger(sortOrder)) {
      return res.status(400).json({
        success: false,
        message: "sortOrder must be a whole number",
      });
    }

    // If no sortOrder is given, put the new value at the end of the list
    let order = sortOrder;
    if (order === undefined) {
      const last = await prisma.master.findFirst({
        where: { type },
        orderBy: { sortOrder: "desc" },
        select: { sortOrder: true },
      });
      order = last ? last.sortOrder + 1 : 1;
    }

    const master = await prisma.master.create({
      data: { type, label: label.trim(), sortOrder: order },
      select: masterSelect,
    });

    return res.status(201).json({
      success: true,
      data: master,
      meta: {},
    });
  } catch (error) {
    // Same label already exists in this list
    if (error.code === "P2002") {
      return res.status(409).json({
        success: false,
        message: "This value already exists in the list",
      });
    }

    return next(error);
  }
};

// PUT /api/masters/:type/:id
export const updateMaster = async (req, res, next) => {
  try {
    const { type, id } = req.params;
    const { label, sortOrder, active } = req.body;

    if (!validTypes.includes(type)) {
      return res.status(400).json({
        success: false,
        message: `Type must be one of: ${validTypes.join(", ")}`,
      });
    }

    if (!isUuid(id)) {
      return res.status(404).json({
        success: false,
        message: "Master value not found",
      });
    }

    const existing = await prisma.master.findFirst({
      where: { id, type },
      select: { id: true },
    });

    if (!existing) {
      return res.status(404).json({
        success: false,
        message: "Master value not found",
      });
    }

    const data = {};

    if (label !== undefined) {
      if (typeof label !== "string" || !label.trim()) {
        return res.status(400).json({
          success: false,
          message: "Label cannot be empty",
        });
      }
      data.label = label.trim();
    }

    if (sortOrder !== undefined) {
      if (!Number.isInteger(sortOrder)) {
        return res.status(400).json({
          success: false,
          message: "sortOrder must be a whole number",
        });
      }
      data.sortOrder = sortOrder;
    }

    if (active !== undefined) {
      if (typeof active !== "boolean") {
        return res.status(400).json({
          success: false,
          message: "active must be true or false",
        });
      }
      data.active = active;
    }

    const master = await prisma.master.update({
      where: { id },
      data,
      select: masterSelect,
    });

    return res.status(200).json({
      success: true,
      data: master,
      meta: {},
    });
  } catch (error) {
    if (error.code === "P2002") {
      return res.status(409).json({
        success: false,
        message: "This value already exists in the list",
      });
    }

    return next(error);
  }
};

// DELETE /api/masters/:type/:id
export const deleteMaster = async (req, res, next) => {
  try {
    const { type, id } = req.params;

    if (!validTypes.includes(type) || !isUuid(id)) {
      return res.status(404).json({
        success: false,
        message: "Master value not found",
      });
    }

    const existing = await prisma.master.findFirst({
      where: { id, type },
      select: { id: true },
    });

    if (!existing) {
      return res.status(404).json({
        success: false,
        message: "Master value not found",
      });
    }

    // TODO (when Leads exist): if any lead uses this value,
    // return 422 "Value is in use" instead of deleting it.

    await prisma.master.delete({ where: { id } });

    return res.status(200).json({
      success: true,
      data: { message: "Master value deleted successfully" },
      meta: {},
    });
  } catch (error) {
    if (error.code === "P2003") {
      return res.status(422).json({
        success: false,
        message: "Cannot delete: this value is used by one or more leads",
      });
    }
    return next(error);
  }
};
