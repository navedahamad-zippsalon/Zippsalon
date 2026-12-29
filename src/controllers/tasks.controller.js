import prisma from "../lib/prisma.js";
import { notifyUsers } from "../lib/notify.js";
import { isUuid, fail } from "../lib/helpers.js";
import { syncLeadFromTaskOutcome } from "../lib/taskEscalation.js";
import { buildTaskScope } from "../lib/dataIsolation.js";
import { validateTaskAssignment } from "../lib/hierarchy.js";

const TASK_STATUSES = ["TODO", "IN_PROGRESS", "DONE"];
const PRIORITIES = ["HIGH", "MEDIUM", "LOW"];
const DUE_FILTERS = ["overdue", "today", "week", "none"];
const SORT_FIELDS = [
    "createdAt",
    "dueDate",
    "priority",
    "status",
    "title",
    "completedAt",
];

// Matches the Task model in prisma/schema.prisma
const taskSelect = {
    id: true,
    title: true,
    leadId: true,
    assigneeId: true,
    priority: true,
    dueDate: true,
    status: true,
    createdAt: true,
    completedAt: true,
    lead: { select: { id: true, salon: true, owner: true } },
    assignee: { select: { id: true, name: true } },
};

// Accepts "YYYY-MM-DD" (stored as midnight UTC) or a full ISO date-time
const toDate = (value) => {
    if (value instanceof Date && !Number.isNaN(value.getTime())) return value;
    if (typeof value !== "string") return null;
    const date = new Date(
        /^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T00:00:00.000Z` : value,
    );
    return Number.isNaN(date.getTime()) ? null : date;
};

const startOfTodayUtc = () => {
    const now = new Date();
    return new Date(
        Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()),
    );
};

const addDays = (date, days) => new Date(date.getTime() + days * 86400000);

// ?due=overdue|today|week|none
const dueWhere = (due) => {
    const today = startOfTodayUtc();
    if (due === "overdue")
        return { dueDate: { lt: today }, status: { not: "DONE" } };
    if (due === "today") return { dueDate: { gte: today, lt: addDays(today, 1) } };
    if (due === "week") return { dueDate: { gte: today, lt: addDays(today, 7) } };
    return { dueDate: null };
};

// Scopes task visibility by role and assigned territory
const taskScope = (user) => buildTaskScope(user);

const findVisibleTask = (id, user) =>
    prisma.task.findFirst({
        where: { id, ...taskScope(user) },
        select: taskSelect,
    });

// Checks the Add/Edit Task form fields from req.body.
// Create (isCreate = true) needs title; Edit only checks what is sent.
// Returns { data } when OK, or { error, status } with a message.
const readTaskBody = async (body, isCreate, user) => {
    const data = {};

    if (isCreate || body.title !== undefined) {
        const title = typeof body.title === "string" ? body.title.trim() : "";
        if (!title) return { error: "title is required" };
        if (title.length > 200)
            return { error: "title must be 200 characters or less" };
        data.title = title;
    }

    if (body.priority !== undefined) {
        if (!PRIORITIES.includes(body.priority)) {
            return { error: `priority must be one of: ${PRIORITIES.join(", ")}` };
        }
        data.priority = body.priority;
    }

    if (body.dueDate !== undefined) {
        if (body.dueDate === null || body.dueDate === "") {
            data.dueDate = null;
        } else {
            const dueDate = toDate(body.dueDate);
            if (!dueDate)
                return { error: "dueDate must be a date like YYYY-MM-DD" };
            data.dueDate = dueDate;
        }
    }

    if (body.leadId !== undefined) {
        if (body.leadId !== null) {
            if (!isUuid(body.leadId)) return { error: "leadId must be a valid id" };
            const lead = await prisma.lead.findUnique({
                where: { id: body.leadId },
                select: { execId: true },
            });
            if (!lead) return { error: "Lead not found", status: 404 };
        }
        data.leadId = body.leadId;
    }

    if (body.assigneeId !== undefined) {
        if (body.assigneeId !== null) {
            if (!isUuid(body.assigneeId))
                return { error: "assigneeId must be a valid user id" };
            const assignee = await prisma.user.findFirst({
                where: { id: body.assigneeId, isActive: true },
                select: { id: true, role: true },
            });
            if (!assignee) return { error: "assigneeId must be an active user" };

            const check = validateTaskAssignment({
                currentUser: user,
                targetAssignee: assignee,
            });
            if (!check.allowed) {
                return { error: check.message, status: check.status || 403 };
            }
        }
        data.assigneeId = body.assigneeId;
    }

    return { data };
};

// Builds the where filter for tasks (status, assignee, leadId, due, q, and role scope)
const buildTaskFilters = (req) => {
    const { status, assignee, leadId, due, q } = req.query;
    const filters = [taskScope(req.user)];

    if (status !== undefined) {
        if (!TASK_STATUSES.includes(status)) {
            return {
                error: `status must be one of: ${TASK_STATUSES.join(", ")}`,
            };
        }
        filters.push({ status });
    }

    if (assignee !== undefined) {
        const assigneeId = assignee === "me" ? req.user.id : assignee;
        if (!isUuid(assigneeId)) {
            return { error: "assignee must be a valid user id or 'me'" };
        }
        filters.push({ assigneeId });
    }

    if (leadId !== undefined) {
        if (!isUuid(leadId)) return { error: "leadId must be a valid id" };
        filters.push({ leadId });
    }

    if (due !== undefined) {
        if (!DUE_FILTERS.includes(due)) {
            return { error: `due must be one of: ${DUE_FILTERS.join(", ")}` };
        }
        filters.push(dueWhere(due));
    }

    const searchText = String(q || "").trim();
    if (searchText) {
        filters.push({
            OR: [
                { title: { contains: searchText, mode: "insensitive" } },
                { lead: { salon: { contains: searchText, mode: "insensitive" } } },
                { lead: { owner: { contains: searchText, mode: "insensitive" } } },
                { lead: { mobile: { contains: searchText } } },
                { assignee: { name: { contains: searchText, mode: "insensitive" } } },
            ],
        });
    }

    return { where: { AND: filters } };
};

// GET /api/tasks/board or /api/tasks/kanban (or GET /api/tasks?view=board)
// Returns the board: one array per column (TODO, IN_PROGRESS, DONE)
export const getTaskBoard = async (req, res, next) => {
    try {
        const { where, error } = buildTaskFilters(req);
        if (error) return fail(res, 400, error);

        const tasks = await prisma.task.findMany({
            where,
            select: taskSelect,
            orderBy: [
                { dueDate: { sort: "asc", nulls: "last" } },
                { priority: "asc" }, // HIGH first (enum order)
                { createdAt: "desc" },
                { id: "asc" },
            ],
        });

        const board = { TODO: [], IN_PROGRESS: [], DONE: [] };
        for (const task of tasks) {
            if (board[task.status]) {
                board[task.status].push(task);
            }
        }

        return res.status(200).json({
            success: true,
            data: board,
            counts: {
                TODO: board.TODO.length,
                IN_PROGRESS: board.IN_PROGRESS.length,
                DONE: board.DONE.length,
            },
            total: tasks.length,
        });
    } catch (error) {
        return next(error);
    }
};

// GET /api/tasks?status=&assignee=<userId|me>&leadId=&due=overdue|today|week|none&q=&page=1&limit=10&sort=dueDate:asc
// Returns paginated list of tasks, or Kanban board if view=board / board=true
export const getTasks = async (req, res, next) => {
    try {
        if (req.query.view === "board" || req.query.board === "true") {
            return getTaskBoard(req, res, next);
        }

        const { where, error } = buildTaskFilters(req);
        if (error) return fail(res, 400, error);

        const [sortField = "dueDate", sortDirection = "asc"] = String(
            req.query.sort || "dueDate:asc",
        ).split(":");

        if (
            !SORT_FIELDS.includes(sortField) ||
            !["asc", "desc"].includes(sortDirection)
        ) {
            return fail(res, 400, "Invalid sort parameter");
        }

        const orderBy =
            sortField === "dueDate"
                ? [
                      { dueDate: { sort: sortDirection, nulls: "last" } },
                      { priority: "asc" },
                      { createdAt: "desc" },
                      { id: "asc" },
                  ]
                : [{ [sortField]: sortDirection }, { id: "asc" }];

        const isAll = req.query.all === "true" || req.query.limit === "all";
        const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
        const limit = Math.min(
            100,
            Math.max(1, Number.parseInt(req.query.limit, 10) || 10),
        );

        const [tasks, total] = await Promise.all([
            prisma.task.findMany({
                where,
                select: taskSelect,
                orderBy,
                ...(isAll ? {} : { skip: (page - 1) * limit, take: limit }),
            }),
            prisma.task.count({ where }),
        ]);

        return res.status(200).json({
            success: true,
            data: tasks,
            meta: isAll
                ? { page: 1, limit: total, total, totalPages: 1 }
                : { page, limit, total, totalPages: Math.ceil(total / limit) },
        });
    } catch (error) {
        return next(error);
    }
};

// GET /api/tasks/:id
export const getTaskById = async (req, res, next) => {
    try {
        const { id } = req.params;
        if (!isUuid(id)) return fail(res, 404, "Task not found");

        const task = await findVisibleTask(id, req.user);
        if (!task) return fail(res, 404, "Task not found");

        res.status(200).json({ success: true, data: task });
    } catch (error) {
        return next(error);
    }
};

// POST /api/tasks  body: { title, priority?, dueDate?, leadId?, assigneeId? }
export const createTask = async (req, res, next) => {
    try {
        const { data, error, status } = await readTaskBody(
            req.body,
            true,
            req.user,
        );
        if (error) return fail(res, status || 400, error);

        const task = await prisma.task.create({
            data: {
                ...data,
                // defaults to the creator; send assigneeId: null for no assignee
                assigneeId:
                    data.assigneeId === undefined ? req.user.id : data.assigneeId,
            },
            select: taskSelect,
        });

        if (task.assigneeId) {
            await notifyUsers(
                [task.assigneeId],
                {
                    type: "task_assigned",
                    title: "A task was assigned to you",
                    subtitle: task.title,
                    entityType: "task",
                    entityId: task.id,
                },
                req.user.id,
            );
        }

        res.status(201).json({ success: true, data: task });
    } catch (error) {
        return next(error);
    }
};

// PUT /api/tasks/:id  body: any of { title, priority, dueDate, leadId, assigneeId }
export const updateTask = async (req, res, next) => {
    try {
        const { id } = req.params;

        const existing = isUuid(id)
            ? await findVisibleTask(id, req.user)
            : null;

        if (!existing) return fail(res, 404, "Task not found");

        const { data, error, status } = await readTaskBody(
            req.body,
            false,
            req.user,
        );
        if (error) return fail(res, status || 400, error);
        if (!Object.keys(data).length) return fail(res, 400, "Nothing to update");

        const task = await prisma.task.update({
            where: { id },
            data,
            select: taskSelect,
        });

        if (task.assigneeId && task.assigneeId !== existing.assigneeId) {
            await notifyUsers(
                [task.assigneeId],
                {
                    type: "task_assigned",
                    title: "A task was assigned to you",
                    subtitle: task.title,
                    entityType: "task",
                    entityId: task.id,
                },
                req.user.id,
            );
        }

        if (task.leadId && data.status && data.status !== existing.status) {
            await syncLeadFromTaskOutcome({
                leadId: task.leadId,
                completedTaskTitle: data.status === "DONE" ? task.title : null,
                actorId: req.user.id,
            });
        }

        res.status(200).json({ success: true, data: task });
    } catch (error) {
        return next(error);
    }
};

// PUT /api/tasks/:id/status  body: { status }  (drag between board columns)
export const updateTaskStatus = async (req, res, next) => {
    try {
        const { id } = req.params;
        const { status } = req.body;

        if (!TASK_STATUSES.includes(status)) {
            return fail(
                res,
                400,
                `status must be one of: ${TASK_STATUSES.join(", ")}`,
            );
        }

        const existing = isUuid(id) ? await findVisibleTask(id, req.user) : null;
        if (!existing) return fail(res, 404, "Task not found");
        if (existing.status === status) {
            return res.status(200).json({ success: true, data: existing });
        }

        const task = await prisma.task.update({
            where: { id },
            data: {
                status,
                completedAt: status === "DONE" ? new Date() : null,
            },
            select: taskSelect,
        });

        if (task.leadId && (status === "DONE" || existing.status === "DONE")) {
            await syncLeadFromTaskOutcome({
                leadId: task.leadId,
                completedTaskTitle: status === "DONE" ? task.title : null,
                actorId: req.user.id,
            });
        }

        res.status(200).json({ success: true, data: task });
    } catch (error) {
        return next(error);
    }
};

// DELETE /api/tasks/:id
export const deleteTask = async (req, res, next) => {
    try {
        const { id } = req.params;
        if (!isUuid(id) || !(await findVisibleTask(id, req.user))) {
            return fail(res, 404, "Task not found");
        }

        await prisma.task.delete({ where: { id } });

        res.status(200).json({ success: true, message: "Task deleted" });
    } catch (error) {
        return next(error);
    }
};
