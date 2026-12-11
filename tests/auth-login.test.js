const test = require("node:test");
const assert = require("node:assert/strict");
const bcrypt = require("bcrypt");

process.env.NODE_ENV = "test";
process.env.JWT_SECRET ||= "customer-login-test-secret";

const { prisma } = require("../dist/infrastructure/database/prisma");
const authService = require("../dist/modules/auth/auth.service");
const { loginUser, checkLoginIdAvailability } = authService;
const { login } = require("../dist/modules/auth/auth.controller");
const { registerSchema, loginSchema } = require("../dist/modules/auth/auth.validation");
const { createTranslator } = require("../dist/modules/i18n/i18n.translations");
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
    loginId: "login.owner",
    phone,
    countryCode: "+91",
    password: passwordHash,
    isActive: true,
    roles: [{ role: { name: "CUSTOMER" } }],
  },
  {
    id: "staff-login-user",
    firstName: "Staff",
    lastName: "Partner",
    email: "staff-login@example.test",
    loginId: "staff.member",
    phone: `96${String(Date.now()).slice(-8)}`,
    countryCode: "+91",
    password: passwordHash,
    isActive: true,
    roles: [{ role: { name: "STAFF" } }],
  },
  {
    id: "owner-login-user",
    firstName: "Salon",
    lastName: "Owner",
    email: "owner-login@example.test",
    loginId: "salon.owner",
    phone: `95${String(Date.now()).slice(-8)}`,
    countryCode: "+91",
    password: passwordHash,
    isActive: true,
    roles: [{ role: { name: "VENDOR" } }],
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
const originalUserFindFirst = prisma.user.findFirst;
const originalStaffFindFirst = prisma.salonStaff.findFirst;
const originalGetEffectivePermissions = rbac.getEffectivePermissions;

test.before(() => {
  prisma.user.findMany = async ({ where }) => {
    if (where.email) return users.filter((user) => user.email.toLowerCase() === where.email.equals.toLowerCase());
    if (where.loginId) return users.filter((user) => user.loginId?.toLowerCase() === where.loginId.equals.toLowerCase());
    const phoneTail = where.OR.find((clause) => clause.phone?.contains)?.phone.contains;
    return users.filter((user) => user.phone.includes(phoneTail));
  };
  prisma.user.findFirst = async ({ where }) => {
    const user = users.find((candidate) =>
      candidate.loginId?.toLowerCase() === where.loginId.equals.toLowerCase()
      && (!where.id?.not || candidate.id !== where.id.not),
    );
    return user ? { id: user.id } : null;
  };
  prisma.salonStaff.findFirst = async () => null;
  rbac.getEffectivePermissions = async () => [];
});

test.after(async () => {
  prisma.user.findMany = originalFindMany;
  prisma.user.findFirst = originalUserFindFirst;
  prisma.salonStaff.findFirst = originalStaffFindFirst;
  rbac.getEffectivePermissions = originalGetEffectivePermissions;
});

test("login supports email and normalized phone and rejects invalid credentials", async () => {
  const emailResult = await loginUser(email.toUpperCase(), password);
  const phoneResult = await loginUser(phone, password);
  const loginIdResult = await loginUser("LOGIN.OWNER", password);
  assert.equal(emailResult.user.userId, users[0].id);
  assert.equal(phoneResult.user.userId, users[0].id);
  assert.equal(loginIdResult.user.userId, users[0].id);
  assert.equal(loginIdResult.user.loginId, users[0].loginId);
  const staffResult = await loginUser("STAFF.MEMBER", password, "STAFF");
  assert.equal(staffResult.user.userId, "staff-login-user");
  await assert.rejects(() => loginUser(phone, "wrong-password"), (error) => error.status === 401);
});

test("login enforces the requested Partner App account type", async () => {
  await assert.rejects(
    () => loginUser("salon.owner", password, "STAFF"),
    (error) => error.status === 403
      && error.code === "ACCOUNT_TYPE_MISMATCH"
      && error.message === "This is a Salon Owner account — switch to the Owner tab",
  );
  await assert.rejects(
    () => loginUser("staff.member", password, "OWNER"),
    (error) => error.status === 403
      && error.code === "ACCOUNT_TYPE_MISMATCH"
      && error.message === "This is a Staff account — switch to the Staff tab",
  );
});

test("login endpoint returns the Partner App mismatch response", async () => {
  const originalLoginUser = authService.loginUser;
  let responseStatus;
  let responseBody;
  authService.loginUser = async () => {
    throw {
      status: 403,
      code: "ACCOUNT_TYPE_MISMATCH",
      message: "This is a Staff account — switch to the Staff tab",
    };
  };
  try {
    await login(
      { body: { identifier: "staff.member", password, appRole: "OWNER" } },
      {
        status(status) {
          responseStatus = status;
          return this;
        },
        json(body) {
          responseBody = body;
          return this;
        },
      },
      (error) => { throw error; },
    );
  } finally {
    authService.loginUser = originalLoginUser;
  }
  assert.equal(responseStatus, 403);
  assert.equal(responseBody.code, "ACCOUNT_TYPE_MISMATCH");
  assert.equal(responseBody.message, "This is a Staff account — switch to the Staff tab");
});

test("account type mismatch message key is translated in supported languages", () => {
  for (const language of ["en", "hi", "hi-Latn"]) {
    assert.notEqual(createTranslator(language)("auth.account_type_mismatch"), "auth.account_type_mismatch");
  }
});

test("login ID validation normalizes lowercase and enforces the allowed format", () => {
  const registration = registerSchema.parse({
    firstName: "Partner",
    email: "partner@example.test",
    loginId: " Partner.ID ",
    password,
    phone,
    countryCode: "+91",
  });
  assert.equal(registration.loginId, "partner.id");
  assert.throws(() => registerSchema.parse({
    firstName: "Partner",
    email: "partner@example.test",
    loginId: "bad-id",
    password,
    phone,
    countryCode: "+91",
  }));
  assert.equal(loginSchema.parse({ identifier: "login.id", password, appRole: "OWNER" }).appRole, "OWNER");
  assert.throws(() => loginSchema.parse({ identifier: "login.id", password, appRole: "VENDOR" }));
});

test("login ID availability excludes the current user and suggests a valid alternative", async () => {
  const sameAccount = await checkLoginIdAvailability("LOGIN.OWNER", users[0].id);
  assert.deepEqual(sameAccount, { available: true, suggestion: null });
  const taken = await checkLoginIdAvailability("LOGIN.OWNER");
  assert.equal(taken.available, false);
  assert.match(taken.suggestion, /^[a-z0-9._]{3,30}$/);
  assert.notEqual(taken.suggestion, "login.owner");
});

test("login rejects inactive accounts and ambiguous phone matches", async () => {
  const inactiveUser = users.find((user) => user.id === "inactive-login-user");
  await assert.rejects(() => loginUser(inactiveUser.phone, password), (error) => error.status === 403);
  users.push({
    ...users[0],
    id: "duplicate-phone-user",
    email: "duplicate-phone@example.test",
  });
  await assert.rejects(() => loginUser(phone, password), (error) => error.status === 401);
  users.pop();
});
