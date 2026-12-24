const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const babel = require("@babel/core");

test("Staff screens expand loading, empty, failure, populated and busy component states", () => {
  const root = path.resolve(__dirname, "..");
  const cache = new Map();
  let home, scheduleState, earningsState, elementCount = 0;
  const React = {
    createElement: (type, props, ...children) => ({ type, props: { ...props, children } }),
    Fragment: "Fragment",
    useState: (value) => [typeof value === "function" ? value() : value, () => {}],
    useEffect: () => {}, useCallback: (callback) => callback,
  };
  const native = { StyleSheet: { create: (value) => value }, Alert: { alert: () => {} } };
  for (const name of ["View", "Text", "Pressable", "Modal", "ScrollView", "Image", "ActivityIndicator", "RefreshControl", "Switch", "TextInput"]) native[name] = name;
  function load(file) {
    file = path.resolve(root, file);
    if (cache.has(file)) return cache.get(file).exports;
    const module = { exports: {} }; cache.set(file, module);
    const code = babel.transformSync(fs.readFileSync(file, "utf8"), {
      filename: file, configFile: false, babelrc: false,
      plugins: [["@babel/plugin-transform-react-jsx", { runtime: "classic" }], "@babel/plugin-transform-modules-commonjs"],
    }).code;
    function localRequire(name) {
      if (name === "react") return React;
      if (name === "react-native") return native;
      if (name === "@react-navigation/native") return { useFocusEffect: () => {} };
      if (name === "react-native-safe-area-context") return { SafeAreaView: "SafeAreaView" };
      if (name === "react-native-svg") return { __esModule: true, default: "Svg", Path: "Path" };
      if (name === "./context/StaffHomeContext") return { StaffHomeProvider: ({ children }) => children, useStaffHome: () => home };
      if (name === "./context/StaffScheduleContext") return { StaffScheduleProvider: ({ children }) => children, useStaffSchedule: () => scheduleState };
      if (name === "./context/StaffEarningsContext") return { StaffEarningsProvider: ({ children }) => children, useStaffEarnings: () => earningsState };
      return load(path.resolve(path.dirname(file), name + ".js"));
    }
    vm.runInNewContext(code, { module, exports: module.exports, require: localRequire, React, Date, Intl });
    return module.exports;
  }
  function expand(node, texts = []) {
    if (node === null || node === undefined || typeof node === "boolean") return texts;
    if (typeof node === "string" || typeof node === "number") { texts.push(String(node)); return texts; }
    if (Array.isArray(node)) { node.forEach((child) => expand(child, texts)); return texts; }
    elementCount++;
    assert.ok(node.type, "A rendered element must have a component type");
    if (typeof node.type === "function") { expand(node.type(node.props), texts); return texts; }
    if (node.type === "Path") assert.ok(node.props.d, "Each SVG must have a known path");
    expand(node.props.children, texts);
    return texts;
  }
  const shared = load("src/utils/staffSchedule.js");
  const today = shared.staffDateKey();
  const daily = shared.normalizeStaffSchedule({
    staffId: "staff", date: today, timezone: "Asia/Kolkata", staffName: "Staff Name",
    summary: { totalBookings: 1, totalBookingValue: 500, staffEarnings: 0 },
    shift: { working: true, startTime: "09:00 AM", endTime: "07:00 PM", breakStartTime: "01:00 PM", breakEndTime: "02:00 PM" },
    availability: { status: "ACTIVE", checkInTime: today + "T03:00:00Z", checkOutTime: null },
    slots: [{ slotId: "booking-a", bookingId: "a", startAt: today + "T05:00:00Z", endAt: today + "T06:00:00Z", bookingStatus: "CHECKED_IN", slotStatus: "IN_SERVICE", customerName: "Customer", serviceName: "Service", durationMinutes: 60, bookingAmount: 500, staffCommission: 0 }],
  });
  const Home = load("src/screens/staff/home/StaffHomeScreen.js").default;
  const Schedule = load("src/screens/staff/schedule/StaffScheduleScreen.js").default;
  const noop = () => {};
  const baseHome = { profile: null, dashboard: null, earnings: null, appointments: null, notifications: null, errors: {}, refreshHome: noop, loadedDate: today };
  for (const state of [
    { ...baseHome, initialLoading: true },
    { ...baseHome, errors: { profile: "Unavailable", appointments: "Unavailable" } },
    { ...baseHome, profile: { name: "Staff Name", designation: null, salon: "Salon", reviewCount: 0, rating: 0 }, appointments: [], notifications: [], dashboard: { availabilityStatus: "ACTIVE", attendance: { clockedInAt: null, clockedOutAt: null }, shift: { working: false } } },
    { ...baseHome, appointments: daily.slots, featuredAppointment: daily.slots[0], currentAppointment: daily.slots[0], busyAction: "booking", updatingBookingId: "a", dashboard: { availabilityStatus: "BUSY", attendance: { clockedInAt: new Date(today + "T03:00:00Z"), clockedOutAt: null, workingDuration: "1h 0m", canCheckOut: false }, shift: { working: true } } },
  ]) {
    home = state;
    expand(Home({ navigation: { navigate: noop } }));
  }
  const baseSchedule = { selectedDate: today, schedule: null, filter: "all", loadSchedule: noop, selectDate: noop, refreshSchedule: noop, setFilter: noop, toggleSlot: noop };
  for (const state of [
    { ...baseSchedule, loading: true },
    { ...baseSchedule, error: "Unavailable" },
    { ...baseSchedule, schedule: { ...daily, slots: [], shift: { working: false } } },
    { ...baseSchedule, schedule: daily },
    { ...baseSchedule, schedule: daily, filter: "completed", busyId: "booking-a" },
  ]) {
    scheduleState = state;
    expand(Schedule({ route: {} }));
  }
  const Details = load("src/screens/staff/schedule/components/ScheduleDetailsModal.js").default;
  const SlotRow = load("src/screens/staff/schedule/components/ScheduleSlotRow.js").default;
  expand(Details({ slot: daily.slots[0], schedule: daily, busy: true }));
  expand(SlotRow({ slot: { ...daily.slots[0], slotStatus: "BLOCKED", isEnabled: false }, disabled: false }));
  expand(SlotRow({ slot: { ...daily.slots[0], slotStatus: "OPEN", isEnabled: true }, busy: true }));
  const Earnings = load("src/screens/staff/earnings/StaffEarningsScreen.js").default;
  const earnings = { rate: "10%", periods: { today: { commission: 0, revenue: 0, records: 0 }, thisMonth: { commission: 50, revenue: 500, records: 1 } }, transactions: [{ id: "tx", customer: "Customer", service: "Cut", commission: 50, amount: 500, payoutStatus: "PENDING" }] };
  for (const state of [
    { loading: true },
    { errors: { earnings: "Unavailable", commissions: "Unavailable" } },
    { earnings: { ...earnings, transactions: [] } },
    { earnings, commissions: { paid: 0, pending: 50, month: "December 2026" } },
    { earnings, commissions: { paid: null, pending: null }, period: "thisMonth" },
  ]) {
    earningsState = { errors: {}, period: "today", refresh: noop, setPeriod: noop, ...state };
    const texts = expand(Earnings());
    assert.ok(!texts.some((text) => /Net payable|Next payout|Salary advance|Product damage/.test(text)));
  }
  const EarningsDetails = load("src/screens/staff/earnings/components/EarningsTransactionModal.js").default;
  const detailText = expand(EarningsDetails({ transaction: { ...earnings.transactions[0], approvalStatus: "APPROVED" }, onClose: noop }));
  assert.ok(detailText.includes("Approved"));
  assert.ok(!detailText.includes("Commission rate"));
  assert.ok(!detailText.includes("Payment method"));
  assert.ok(elementCount > 300);
});

test("API modules use the new self-service routes, branch scope and slot payloads", async () => {
  const root = path.resolve(__dirname, "..");
  const calls = [];
  const transport = {};
  for (const method of ["get", "post", "put", "patch"]) {
    transport[method] = async (url, body, config) => {
      calls.push({ method, url, body, config });
      return { data: { success: true, data: url.endsWith("read-all") ? [] : {} } };
    };
  }
  function loadApi(relative) {
    const module = { exports: {} };
    const code = babel.transformSync(fs.readFileSync(path.join(root, relative), "utf8"), {
      configFile: false, babelrc: false, plugins: ["@babel/plugin-transform-modules-commonjs"],
    }).code;
    vm.runInNewContext(code, { module, exports: module.exports, require: () => ({ __esModule: true, default: transport }) });
    return module.exports;
  }
  const home = loadApi("src/screens/staff/home/api/homeApi.js");
  const schedule = loadApi("src/screens/staff/schedule/api/scheduleApi.js");
  await home.checkInHomeStaff("branch");
  await home.checkOutHomeStaff("branch");
  await home.updateHomeAvailability("INACTIVE", "branch");
  await home.updateHomeBookingStatus("booking", "CHECKED_IN");
  await home.updateHomeBookingStatus("booking", "DONE");
  await home.getHomeAppointments("2026-12-10", undefined, "branch");
  await schedule.getSchedule("2026-12-11", "branch");
  await schedule.updateScheduleSlot("open_slot", false);
  await schedule.startScheduleService("booking");
  await schedule.completeScheduleService("booking", "Notes");
  assert.equal(calls[0].url, "/staff/attendance/check-in");
  assert.equal(calls[0].body.branchId, "branch");
  assert.equal(calls[1].url, "/staff/attendance/check-out");
  assert.equal(calls[2].method, "put");
  assert.equal(calls[2].body.status, "INACTIVE");
  assert.equal(calls[2].config.params.branchId, "branch");
  assert.equal(calls[3].url, "/staff/bookings/booking/start-service");
  assert.equal(calls[4].url, "/staff/bookings/booking/complete-service");
  assert.equal(calls[5].url, "/staff/schedule");
  assert.equal(calls[5].body.params.date, "2026-12-10");
  assert.equal(calls[6].body.params.date, "2026-12-11");
  assert.equal(calls[7].method, "patch");
  assert.equal(calls[7].url, "/staff/availability/slots/open_slot");
  assert.equal(calls[7].body.isEnabled, false);
  assert.equal(calls[9].body.notes, "Notes");
});

test("Earnings API reads authenticated-client endpoints and validates server responses", async () => {
  const root = path.resolve(__dirname, "..");
  function evaluate(relative, dependencies = {}) {
    const module = { exports: {} };
    const code = babel.transformSync(fs.readFileSync(path.join(root, relative), "utf8"), {
      configFile: false, babelrc: false, plugins: ["@babel/plugin-transform-modules-commonjs"],
    }).code;
    vm.runInNewContext(code, { module, exports: module.exports, require: (name) => dependencies[name], Date, Intl });
    return module.exports;
  }
  const helpers = evaluate("src/screens/staff/earnings/utils/earningsHelpers.js");
  const calls = [];
  let success = true;
  const client = { get: async (url, config) => {
    calls.push({ url, config });
    const data = url.endsWith("/earnings")
      ? { periods: { today: { commission: 25, grossAmount: 250, services: 1 } }, recentEarnings: [] }
      : { summary: { paidCommission: 0, pendingCommission: 25 } };
    return { data: { success, data } };
  } };
  const api = evaluate("src/screens/staff/earnings/api/earningsApi.js", {
    "../../../../api/client": { __esModule: true, default: client },
    "../utils/earningsHelpers": helpers,
  });
  const controller = new AbortController();
  assert.equal((await api.getStaffEarnings(controller.signal)).periods.today.commission, 25);
  assert.equal((await api.getStaffCommissions(controller.signal)).pending, 25);
  assert.equal(calls[0].url, "/staff/me/earnings");
  assert.equal(calls[1].url, "/staff/me/commissions");
  assert.equal(calls[0].config.signal, controller.signal);
  success = false;
  await assert.rejects(api.getStaffEarnings(), /could not confirm/);
});
