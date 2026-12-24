const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const babel = require("@babel/core");
const root = path.resolve(__dirname, "..");
function evaluate(relative, dependencies = {}, globals = {}) {
  const module = { exports: {} };
  const code = babel.transformSync(fs.readFileSync(path.join(root, relative), "utf8"), { configFile: false, babelrc: false, plugins: [["@babel/plugin-transform-react-jsx", { runtime: "classic" }], "@babel/plugin-transform-modules-commonjs"] }).code;
  vm.runInNewContext(code, { module, exports: module.exports, require: (name) => dependencies[name], URL, Date, Intl, ...globals });
  return module.exports;
}
const helpers = evaluate("src/screens/staff/profile/utils/profileHelpers.js");

test("Profile validation rejects impossible dates and excludes uneditable personal fields", () => {
  const form = { firstName: " Test ", lastName: "Staff", gender: "OTHER", dob: "2000-02-29", email: "ignored" };
  const payload = helpers.personalPayload(form);
  assert.equal(payload.firstName, "Test"); assert.equal(payload.dob, "2000-02-29"); assert.equal(payload.email, undefined);
  assert.throws(() => helpers.personalPayload({ ...form, dob: "2001-02-29" }), /valid birth/);
  assert.throws(() => helpers.personalPayload({ ...form, dob: "2999-01-01" }), /valid birth/);
  assert.throws(() => helpers.personalPayload({ ...form, firstName: " " }), /first name/);
  assert.equal(helpers.personalPayload({ ...form, dob: "" }).dob, undefined);
  const profile = helpers.normalizeProfile({ id: "u", name: "Staff", stats: { followers: 0, totalViews: 0, totalLikes: 0, totalPosts: 0 } });
  assert.equal(profile.stats.followers, undefined); assert.equal(profile.stats.totalViews, undefined); assert.equal(profile.stats.totalLikes, 0);
});

test("Bank validation preserves the existing masked account and validates replacements", () => {
  const form = { accountHolderName: "Test Staff", bankName: "Test Bank", accountNumber: "", ifscCode: "ABCD0123456", accountType: "SAVINGS", upiId: "Staff@Bank" };
  assert.equal(helpers.bankPayload(form, true).accountNumber, undefined);
  assert.equal(helpers.bankPayload(form, true).upiId, "staff@bank");
  assert.throws(() => helpers.bankPayload(form, false), /8 to 20/);
  assert.throws(() => helpers.bankPayload({ ...form, accountNumber: "********1234" }, true), /8 to 20/);
  assert.throws(() => helpers.bankPayload({ ...form, ifscCode: "bad" }, true), /IFSC/);
  assert.throws(() => helpers.bankPayload({ ...form, upiId: "bad" }, true), /UPI/);
  assert.equal(helpers.bankPayload({ ...form, upiId: "", accountNumber: "1234567890" }, false).upiId, null);
});

test("Profile APIs validate envelopes, allow a missing bank record and accept deletion without data", async () => {
  const calls = [];
  let success = true;
  const client = {};
  const bodies = { "/staff/me/profile": { id: "u", name: "Staff" }, "/users/profile": { id: "u" }, "/staff/me/reviews": { summary: { totalReviews: 0 }, reviews: [] }, "/staff/me/attendance": [], "/staff/me/bank-details": null, "/staff/me/bank-details/qr": { qrCode: "data:image/png;base64,abc" } };
  for (const method of ["get", "put", "patch", "post", "delete"]) client[method] = async (url, body, config) => {
    calls.push({ method, url, body, config });
    return { data: { success, ...(method === "delete" ? {} : { data: bodies[url] }) } };
  };
  const api = evaluate("src/screens/staff/profile/api/profileApi.js", { "../../../../api/client": { __esModule: true, default: client }, "../utils/profileHelpers": helpers });
  const signal = new AbortController().signal;
  await api.getProfile(signal); await api.updateProfile({ firstName: "New" }, signal); await api.getReviews(signal); await api.getAttendance(signal);
  assert.equal(await api.getBank(signal), null);
  bodies["/staff/me/bank-details"] = { id: "b", hasBankDetails: true };
  await api.saveBank({}, signal); await api.generateQr(signal); await api.deleteBank(signal);
  assert.equal(calls[0].body.signal, signal); assert.equal(calls[1].url, "/users/profile"); assert.equal(calls[1].method, "patch"); assert.equal(calls[1].config.signal, signal);
  assert.equal(calls[5].method, "put"); assert.equal(calls[6].url, "/staff/me/bank-details/qr"); assert.equal(calls[7].method, "delete");
  bodies["/staff/me/reviews"] = {};
  await assert.rejects(api.getReviews(), /incomplete/);
  success = false; await assert.rejects(api.getProfile(), /could not confirm/);
});

test("Profile views render supplied information, empty records, bank forms and access failures", () => {
  const cache = new Map();
  const noop = () => {};
  let state = { loading: {}, errors: {}, load: noop, refresh: noop, clearFeedback: noop };
  const React = {
    createElement: (type, props, ...children) => ({ type, props: { ...props, children } }), Fragment: "Fragment",
    useState: (value) => [typeof value === "function" ? value() : value, noop], useEffect: noop, useCallback: (callback) => callback, useMemo: (callback) => callback(),
  };
  const native = { StyleSheet: { create: (value) => value }, Platform: { OS: "android" }, Alert: { alert: noop } };
  for (const name of ["View", "Text", "Pressable", "Image", "TextInput", "Modal", "ScrollView", "KeyboardAvoidingView", "ActivityIndicator", "RefreshControl"]) native[name] = name;
  function load(relative) {
    if (cache.has(relative)) return cache.get(relative);
    const dependencies = new Proxy({}, { get(_target, name) {
      if (name === "react") return React;
      if (name === "react-native") return native;
      if (name === "@react-navigation/native") return { useFocusEffect: noop };
      if (name === "react-native-safe-area-context") return { SafeAreaView: "SafeAreaView" };
      if (name.endsWith("context/StaffProfileContext")) return { StaffProfileProvider: ({ children }) => children, useStaffProfile: () => state };
      return load(path.join(path.dirname(relative), name + ".js"));
    } });
    const result = evaluate(relative, dependencies, { React, process: { env: { EXPO_PUBLIC_API_URL: "https://example.com/api/v1" } } });
    cache.set(relative, result); return result;
  }
  function expand(node, texts = []) {
    if (node == null || node === false) return texts;
    if (Array.isArray(node)) { node.forEach((child) => expand(child, texts)); return texts; }
    if (typeof node !== "object") { texts.push(String(node)); return texts; }
    if (typeof node.type === "function") return expand(node.type(node.props), texts);
    expand(node.props?.children, texts); return texts;
  }
  const prefix = "src/screens/staff/profile/";
  const Screen = load(prefix + "StaffProfileScreen.js").default;
  const profile = helpers.normalizeProfile({ id: "u", name: "Test Staff", firstName: "Test", lastName: "Staff", designation: "Stylist", totalReviews: 0, rating: 0, stats: { followers: 123, totalPosts: 0 }, specializations: [] });
  assert.ok(expand(Screen({})).includes("Profile"));
  state = { ...state, profile };
  const texts = expand(Screen({}));
  assert.ok(texts.includes("Test Staff")); assert.ok(texts.includes("No reviews yet")); assert.ok(texts.includes("0"));
  assert.ok(!texts.includes("Followers")); assert.ok(!texts.includes("Leaderboard")); assert.ok(texts.includes("Log out"));
  const Bank = load(prefix + "components/ProfileBankDetailsModal.js").default;
  state = { ...state, bank: null };
  assert.ok(expand(Bank({})).includes("No bank details saved."));
  state = { ...state, bank: { id: "b", bankName: "Test Bank", accountNumber: "********1234", upiId: "staff@bank" } };
  assert.ok(expand(Bank({})).includes("********1234")); assert.ok(expand(Bank({})).includes("Generate UPI QR"));
  const Attendance = load(prefix + "components/ProfileAttendanceModal.js").default;
  state = { ...state, errors: { attendance: "This module is not enabled for your salon." } };
  assert.ok(expand(Attendance({})).includes("This module is not enabled for your salon."));
  state = { ...state, errors: {}, attendance: [], reviews: { summary: { totalReviews: 0, ratingDistribution: {} }, reviews: [] } };
  assert.ok(expand(Attendance({})).includes("No attendance records for this selection."));
  state = { ...state, attendance: [{ id: "a", date: "2026-12-10", status: "PRESENT", checkInTime: "2026-12-10T04:00:00Z", checkOutTime: "2026-12-10T12:00:00Z", totalWorkingMinutes: 480 }] };
  const attendanceTexts = expand(Attendance({}));
  assert.ok(attendanceTexts.includes("Check-in")); assert.ok(attendanceTexts.includes("480"));
  const Reviews = load(prefix + "components/ProfileReviewsModal.js").default;
  assert.ok(expand(Reviews({})).includes("No reviews yet"));
  const Edit = load(prefix + "components/ProfileEditModal.js").default;
  assert.ok(expand(Edit({ profile })).includes("Save details"));
  const Form = load(prefix + "components/ProfileBankForm.js").default;
  assert.ok(expand(Form({ bank: state.bank })).includes("New account number (optional)"));
});
