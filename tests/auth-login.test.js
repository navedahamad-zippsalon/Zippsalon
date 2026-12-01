const test = require("node:test");
const assert = require("node:assert/strict");
const bcrypt = require("bcrypt");

process.env.NODE_ENV = "test";
process.env.JWT_SECRET ||= "customer-login-test-secret";

const { prisma } = require("../dist/infrastructure/database/prisma");
const { loginUser } = require("../dist/modules/auth/auth.service");
const rbac = require("../dist/modules/rbac/rbac.service");

const password = "Password@123";
const phone = `98${String(Date.now()).slice(-8)}`;
const email = "customer-login@example.test";
const passwordHash = bcrypt.hashSync(password, 4);
const users = [
  {
    id: "customer-login-user",
    firstName: "Login",
    lastName: "Customer",
    email,
    phone,
    countryCode: "+91",
    password: passwordHash,
    isActive: true,
    roles: [{ role: { name: "CUSTOMER" } }],
  },
  {
    id: "inactive-login-user",
    firstName: "Inactive",
    lastName: "Customer",
    email: "inactive-login@example.test",
    phone: `97${String(Date.now()).slice(-8)}`,
    countryCode: "+91",
    password: passwordHash,
    isActive: false,
    roles: [{ role: { name: "CUSTOMER" } }],
  },
];

const originalFindMany = prisma.user.findMany;
const originalStaffFindFirst = prisma.salonStaff.findFirst;
const originalGetEffectivePermissions = rbac.getEffectivePermissions;

test.before(() => {
  prisma.user.findMany = async ({ where }) => {
    if (where.email) return users.filter((user) => user.email.toLowerCase() === where.email.equals.toLowerCase());
    const phoneTail = where.OR.find((clause) => clause.phone?.contains)?.phone.contains;
    return users.filter((user) => user.phone.includes(phoneTail));
  };
  prisma.salonStaff.findFirst = async () => null;
  rbac.getEffectivePermissions = async () => [];
});

test.after(async () => {
  prisma.user.findMany = originalFindMany;
  prisma.salonStaff.findFirst = originalStaffFindFirst;
  rbac.getEffectivePermissions = originalGetEffectivePermissions;
});

test("login supports email and normalized phone and rejects invalid credentials", async () => {
  const emailResult = await loginUser(email.toUpperCase(), password);
  const phoneResult = await loginUser(phone, password);
  assert.equal(emailResult.user.userId, users[0].id);
  assert.equal(phoneResult.user.userId, users[0].id);
  await assert.rejects(() => loginUser(phone, "wrong-password"), (error) => error.status === 401);
});

test("login rejects inactive accounts and ambiguous phone matches", async () => {
  await assert.rejects(() => loginUser(users[1].phone, password), (error) => error.status === 403);
  users.push({
    ...users[0],
    id: "duplicate-phone-user",
    email: "duplicate-phone@example.test",
  });
  await assert.rejects(() => loginUser(phone, password), (error) => error.status === 401);
  users.pop();
});
