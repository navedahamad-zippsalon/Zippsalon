import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({
  user: { findFirst: vi.fn(), findUnique: vi.fn(), create: vi.fn(), update: vi.fn() },
  rolePermission: { findMany: vi.fn() },
  permission: { findMany: vi.fn() },
}));

vi.mock("../src/lib/prisma.js", () => ({ default: db }));
vi.mock("bcrypt", () => ({ default: { hash: vi.fn().mockResolvedValue("hashed-password") } }));

import { createUser, updateUser } from "../src/controllers/user.controller.js";
import authRoles, { clearPermissionsCache } from "../src/middlewares/authRole.js";
import { createUserSchema } from "../src/schemas/user.schema.js";

function response() {
  return { status: vi.fn().mockReturnThis(), json: vi.fn().mockReturnThis() };
}

beforeEach(() => {
  vi.clearAllMocks();
  clearPermissionsCache();
  db.user.findFirst.mockResolvedValue(null);
  db.user.create.mockResolvedValue({ id: "checker", role: "QUALITY_CHECKER" });
});

describe("Quality Checker accounts", () => {
  const body = { name: "Quality Checker", email: "qc@example.com", mobile: "9876543210",
    role: "QUALITY_CHECKER", password: "Password123!" };

  it("accepts the new role in backend user validation", () => {
    expect(createUserSchema.safeParse({ body }).success).toBe(true);
  });

  it.each(["FOUNDER", "ADMIN"])("allows %s to create a checker", async (role) => {
    const res = response();
    const next = vi.fn();
    await createUser({ user: { role }, body }, res, next);
    expect(res.status).toHaveBeenCalledWith(201);
    expect(db.user.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ role: "QUALITY_CHECKER" }),
    }));
    expect(next).not.toHaveBeenCalled();
  });

  it("blocks a sales manager from creating or assigning the QC role", async () => {
    const req = { user: { role: "SALES_HEAD" }, body, params: { id: "target" } };
    const res = response();
    await createUser(req, res, vi.fn());
    expect(res.status).toHaveBeenCalledWith(403);
    expect(db.user.create).not.toHaveBeenCalled();

    db.user.findUnique.mockResolvedValue({ id: "target", role: "SALES_EXECUTIVE" });
    await updateUser(req, res, vi.fn());
    expect(res.json).toHaveBeenLastCalledWith(expect.objectContaining({
      message: "Only Founder and Admin can manage a Quality Checker",
    }));
    expect(db.user.update).not.toHaveBeenCalled();
  });

  it("keeps checker permissions separate from lead editing and user management", async () => {
    db.user.findUnique.mockResolvedValue({ id: "checker", role: "QUALITY_CHECKER", isActive: true });
    const keys = ["qc.read", "qc.approve", "qc.decline", "notifications.read"];
    db.rolePermission.findMany.mockResolvedValue(keys.map((permission) => ({ permission })));
    db.permission.findMany.mockResolvedValue(keys.map((key) => ({ key })));

    for (const key of keys) {
      const next = vi.fn();
      await authRoles(key)({ userId: "checker" }, response(), next);
      expect(next).toHaveBeenCalledOnce();
    }
    for (const key of ["leads.update", "users.create", "permissions.manage"]) {
      const res = response();
      const next = vi.fn();
      await authRoles(key)({ userId: "checker" }, res, next);
      expect(res.status).toHaveBeenCalledWith(403);
      expect(next).not.toHaveBeenCalled();
    }
  });
});
