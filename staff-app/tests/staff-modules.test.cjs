const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const babel = require("@babel/core");

const root = path.resolve(__dirname, "..");
const clone = (value) => JSON.parse(JSON.stringify(value));
const fail = (status, message) => ({ response: { status, data: { message } } });
const deferred = () => {
  let resolve;
  const promise = new Promise((done) => { resolve = done; });
  return { promise, resolve };
};

function harness(kind) {
  const hooks = [], cache = new Map(), effects = [];
  let cursor = 0, didMount = false, cleanup;
  let signOutCount = 0;
  const React = {
    createElement: (type, props, ...children) => ({ type, props: { ...props, children } }),
    createContext: () => ({ Provider: "Provider" }),
    useState(initial) {
      const index = cursor++;
      if (!(index in hooks)) hooks[index] = typeof initial === "function" ? initial() : initial;
      return [hooks[index], (next) => { hooks[index] = typeof next === "function" ? next(hooks[index]) : next; }];
    },
    useRef(initial) {
      const index = cursor++;
      if (!(index in hooks)) hooks[index] = { current: initial };
      return hooks[index];
    },
    useCallback: (callback) => callback,
    useEffect: (callback) => { if (!didMount) effects.push(callback); },
    useContext: () => null,
  };
  const user = { salonId: "branch-a", roles: ["STAFF"], permissions: [] };
  const auth = { user, signOut: async () => { signOutCount += 1; } };
  const api = { __esModule: true }, errors = {}, calls = [];
  function load(file) {
    file = path.resolve(root, file);
    if (cache.has(file)) return cache.get(file).exports;
    const module = { exports: {} };
    cache.set(file, module);
    const code = babel.transformSync(fs.readFileSync(file, "utf8"), {
      filename: file, configFile: false, babelrc: false,
      plugins: [["@babel/plugin-transform-react-jsx", { runtime: "classic" }], "@babel/plugin-transform-modules-commonjs"],
    }).code;
    function localRequire(name) {
      if (name === "react") return React;
      if (name.endsWith("hooks/useAuth")) return { useAuth: () => auth };
      if (name === "../api/homeApi" || name === "../api/scheduleApi" || name === "../api/earningsApi" || name === "../api/portfolioApi" || name === "../api/profileApi") return api;
      if (name.startsWith(".")) return load(path.resolve(path.dirname(file), name + ".js"));
      throw new Error("Unexpected dependency: " + name);
    }
    vm.runInNewContext(code, { module, exports: module.exports, require: localRequire, React, Date, Intl, AbortController, URL });
    return module.exports;
  }
  const shared = load("src/utils/staffSchedule.js");
  const date = shared.staffDateKey();
  const response = {
    date, staffId: "staff-a", staffName: "Test Staff", branchId: "branch-a", timezone: "Asia/Kolkata",
    shift: { working: true, weeklyOff: false, startTime: "09:00 AM", endTime: "10:00 PM", breakStartTime: "01:00 PM", breakEndTime: "02:00 PM" },
    summary: { totalBookings: 1, totalBookingValue: 500, staffEarnings: 0 },
    availability: { status: "ACTIVE", checkInTime: date + "T03:00:00Z", checkOutTime: null },
    slots: [
      { slotId: "booking_a", bookingId: "a", bookingStatus: "CONFIRMED", status: "BOOKED", startAt: date + "T05:00:00Z", endAt: date + "T06:00:00Z", durationMinutes: 60, customerName: "Customer", serviceName: "Cut", bookingAmount: "500", staffCommission: 0, paymentStatus: "PENDING", isEnabled: true },
      { slotId: "open_future_slot_identifier", bookingId: null, status: "OPEN", startAt: date + "T23:00:00Z", endAt: date + "T23:30:00Z", durationMinutes: 30, isEnabled: true },
    ],
  };
  let live = {
    profile: { branchId: "branch-a", branchName: "Test Salon" },
    shift: response.shift, availability: { status: "ACTIVE" },
    attendance: { checkInTime: response.availability.checkInTime, checkOutTime: null, canCheckOut: false, workingDuration: "1h 0m" },
  };
  let earnings = 0;
  let notifications = [{ id: "n", title: "Update", message: "Notice", isRead: false }];
  let scheduleRead = async (day) => ({ ...clone(response), date: day });
  let dashboardRead = async () => clone(live);
  let notificationsRead = async () => clone(notifications);
  async function write(name, data, callback) {
    calls.push({ name, ...data });
    if (errors[name]) throw errors[name];
    callback();
    return {};
  }
  api.getSchedule = async (day) => {
    if (errors.schedule) throw errors.schedule;
    return scheduleRead(day);
  };
  api.getHomeAppointments = api.getSchedule;
  api.getHomeDashboard = async () => {
    if (errors.dashboard) throw errors.dashboard;
    return dashboardRead();
  };
  api.getHomeProfile = async () => ({ staffId: "staff-a", name: "Test Staff", salon: { name: "Salon" }, rating: 0, totalReviews: 0 });
  api.getHomeEarnings = async () => {
    if (errors.earnings) throw errors.earnings;
    return { periods: { today: { commission: earnings } } };
  };
  api.getHomeNotifications = async () => notificationsRead();
  api.markAllHomeNotificationsRead = async () => {
    if (errors.readAll) throw errors.readAll;
    notifications = notifications.map((item) => ({ ...item, isRead: true }));
    return clone(notifications);
  };
  api.checkInHomeStaff = async () => write("checkIn", {}, () => {
    live.attendance.checkInTime = response.availability.checkInTime;
    live.attendance.checkOutTime = null;
    live.availability.status = "ACTIVE";
  });
  api.checkOutHomeStaff = async () => write("checkOut", {}, () => {
    live.attendance.checkOutTime = new Date().toISOString();
    live.availability.status = "OFFLINE";
  });
  api.updateHomeAvailability = async (status) => write("availability", { status }, () => { live.availability.status = status; });
  async function bookingWrite(id, status) {
    return write("booking", { id, status }, () => {
      response.slots[0].bookingStatus = status;
      response.slots[0].status = status === "DONE" ? "COMPLETED" : "IN_SERVICE";
      live.availability.status = status === "DONE" ? "ACTIVE" : "BUSY";
      if (status === "DONE") earnings = 42;
    });
  }
  api.startScheduleService = (id) => bookingWrite(id, "CHECKED_IN");
  api.completeScheduleService = (id) => bookingWrite(id, "DONE");
  api.updateHomeBookingStatus = bookingWrite;
  api.updateScheduleSlot = async (id, isEnabled) => write("slot", { id, isEnabled }, () => {
    response.slots[1].isEnabled = isEnabled;
    response.slots[1].status = isEnabled ? "OPEN" : "BLOCKED";
  });
  let earningsRead = async () => ({ periods: { today: { commission: 0, revenue: 0, records: 0 } }, transactions: [], rate: null });
  api.getStaffEarnings = async () => {
    if (errors.earnings) throw errors.earnings;
    return earningsRead();
  };
  api.getStaffCommissions = async () => {
    if (errors.commissions) throw errors.commissions;
    return { month: "December 2026", paid: 0, pending: 0 };
  };
  const provider = kind === "profile"
    ? load("src/screens/staff/profile/context/StaffProfileContext.js").StaffProfileProvider
    : kind === "portfolio"
    ? load("src/screens/staff/portfolio/context/StaffPortfolioContext.js").StaffPortfolioProvider
    : kind === "earnings"
    ? load("src/screens/staff/earnings/context/StaffEarningsContext.js").StaffEarningsProvider
    : kind === "home"
    ? load("src/screens/staff/home/context/StaffHomeContext.js").StaffHomeProvider
    : load("src/screens/staff/schedule/context/StaffScheduleContext.js").StaffScheduleProvider;
  let value;
  function render() {
    cursor = 0;
    value = provider({ children: null }).props.value;
    if (!didMount) {
      effects.forEach((effect) => { cleanup = effect(); });
      didMount = true;
    }
    return value;
  }
  render();
  return {
    render, shared, response, live, errors, calls, date, api,
    get value() { return value; }, get signOutCount() { return signOutCount; },
    setScheduleRead: (read) => { scheduleRead = read; },
    setNotificationsRead: (read) => { notificationsRead = read; },
    setDashboardRead: (read) => { dashboardRead = read; },
    setEarningsRead: (read) => { earningsRead = read; },
    load,
    unmount: () => cleanup(),
  };
}

test("Profile loads sections independently, preserves access-denial messages and clears failed bank data", async () => {
  const h = harness("profile");
  h.api.getProfile = async () => ({ id: "u", name: "Staff" });
  h.api.getBank = async () => ({ id: "bank" });
  h.api.getAttendance = async () => { throw fail(403, "This module is not enabled for your salon."); };
  await h.value.refresh(); await h.value.load("bank"); await h.value.load("attendance"); h.render();
  assert.equal(h.value.profile.name, "Staff");
  assert.equal(h.value.bank.id, "bank");
  assert.equal(h.value.errors.attendance, "This module is not enabled for your salon.");
  h.api.getBank = async () => { throw fail(500, "Bank unavailable"); };
  await h.value.load("bank"); h.render();
  assert.equal(h.value.bank, undefined);
  assert.equal(h.value.profile.id, "u");
});

test("Profile ignores old reads and protects saved bank details from an earlier response", async () => {
  const h = harness("profile");
  const stale = deferred();
  h.api.getBank = () => stale.promise;
  const pending = h.value.load("bank");
  h.api.saveBank = async () => ({ id: "bank", bankName: "Updated" });
  assert.equal(await h.value.saveBank({}), true);
  stale.resolve({ id: "bank", bankName: "Old" });
  await pending; h.render();
  assert.equal(h.value.bank.bankName, "Updated");
  const first = deferred();
  h.api.getProfile = () => first.promise;
  const read = h.value.refresh();
  h.api.getProfile = async () => ({ id: "u", name: "New" });
  await h.value.refresh(); first.resolve({ id: "u", name: "Old" }); await read; h.render();
  assert.equal(h.value.profile.name, "New");
});

test("Profile locks duplicate saves through refresh and reports confirmed writes separately", async () => {
  const h = harness("profile");
  const refresh = deferred();
  let writes = 0;
  h.api.updateProfile = async () => { writes += 1; return { id: "u" }; };
  h.api.getProfile = () => refresh.promise;
  const first = h.value.savePersonal({ firstName: "New" });
  await Promise.resolve();
  assert.equal(await h.value.savePersonal({ firstName: "New" }), false);
  refresh.resolve({ id: "u", name: "New" });
  assert.equal(await first, true); h.render();
  assert.equal(writes, 1);
  assert.equal(h.value.busy, null);
  h.api.getProfile = async () => { throw fail(500, "Refresh failed"); };
  assert.equal(await h.value.savePersonal({}), true); h.render();
  assert.equal(h.value.errors.profile, "Refresh failed");
  assert.equal(h.value.notice, "Your changes were saved.");
});

test("Profile handles QR, deletion, rejected writes, expired sessions and unmount", async () => {
  const h = harness("profile");
  h.api.getBank = async () => ({ id: "bank", upiId: "staff@bank" });
  await h.value.load("bank");
  h.api.generateQr = async () => ({ qrCode: "data:image/png;base64,abc" });
  assert.equal(await h.value.generateQr(), true); h.render();
  assert.equal(h.value.bank.hasQrCode, true);
  h.api.deleteBank = async () => { throw fail(403, "Denied"); };
  assert.equal(await h.value.removeBank(), false); h.render();
  assert.equal(h.value.bank.id, "bank");
  assert.equal(h.value.actionError, "Denied");
  h.api.deleteBank = async () => null;
  assert.equal(await h.value.removeBank(), true); h.render();
  assert.equal(h.value.bank, null);
  h.api.getAttendance = async () => { throw fail(401, "Expired"); };
  await h.value.load("attendance"); h.render();
  assert.equal(h.signOutCount, 1);
  const last = deferred();
  h.api.getBank = () => last.promise;
  const pending = h.value.load("bank"); h.unmount();
  last.resolve({ id: "stale" }); await pending; h.render();
  assert.equal(h.value.bank, null);
});

test("Portfolio refresh ignores stale responses and pagination merges without duplicates", async () => {
  const h = harness("portfolio");
  const stale = deferred();
  h.api.getPosts = () => stale.promise;
  const first = h.value.refresh();
  h.api.getPosts = async (page) => ({ posts: page === 1 ? [{ id: "a", caption: "New" }] : [{ id: "a", caption: "Updated" }, { id: "b" }], pagination: { page, totalPages: 2 } });
  await h.value.refresh(); h.render();
  stale.resolve({ posts: [{ id: "stale" }], pagination: { page: 1, totalPages: 1 } });
  await first; h.render();
  assert.equal(h.value.posts[0].id, "a");
  await h.value.loadMore(); h.render();
  assert.equal(h.value.posts.length, 2);
  assert.equal(h.value.posts[0].caption, "Updated");
  const last = deferred();
  h.api.getPosts = () => last.promise;
  const pending = h.value.refresh();
  h.unmount();
  last.resolve({ posts: [], pagination: { page: 1, totalPages: 0 } });
  await pending; h.render();
  assert.equal(h.value.posts.length, 2);
});

test("Portfolio prevents duplicate writes and reuses uploaded media after a failed publish", async () => {
  const h = harness("portfolio");
  let uploads = 0, creates = 0;
  const upload = deferred();
  h.api.uploadPhotos = async () => { uploads += 1; return upload.promise; };
  h.api.createPost = async () => { creates += 1; throw fail(403, "Publishing unavailable"); };
  h.api.getPosts = async () => ({ posts: [], pagination: { page: 1, totalPages: 0 } });
  const uploaded = { current: null };
  const first = h.value.publish("Caption", [{}], uploaded);
  assert.equal(await h.value.publish("Caption", [{}], uploaded), false);
  upload.resolve(["media-a"]);
  assert.equal(await first, false); h.render();
  assert.equal(h.value.actionError, "Publishing unavailable");
  h.api.createPost = async (_caption, ids) => { creates += 1; assert.equal(ids[0], "media-a"); return { id: "new", media: [] }; };
  assert.equal(await h.value.publish("Caption", [{}], uploaded), true); h.render();
  assert.equal(uploads, 1);
  assert.equal(creates, 2);
  assert.equal(h.value.busy, null);
});

test("Portfolio retains confirmed deletion when refresh fails and handles expired sessions", async () => {
  const h = harness("portfolio");
  h.api.getPosts = async () => ({ posts: [{ id: "a" }], pagination: { page: 1, totalPages: 1 } });
  await h.value.refresh(); h.render();
  h.api.deletePost = async () => ({});
  h.api.getPosts = async () => { throw fail(500, "Offline"); };
  assert.equal(await h.value.remove("a"), true); h.render();
  assert.equal(h.value.posts.length, 0);
  assert.equal(h.value.error, "Offline");
  h.api.getPosts = async () => { throw fail(401, "Expired"); };
  await h.value.refresh(); h.render();
  assert.equal(h.signOutCount, 1);
  assert.equal(h.value.loading, false);
});

test("Portfolio keeps writes locked until the post-write refresh completes", async () => {
  const h = harness("portfolio");
  const refresh = deferred();
  let writes = 0;
  h.api.deletePost = async () => { writes += 1; return {}; };
  h.api.getPosts = () => refresh.promise;
  const first = h.value.remove("a");
  await Promise.resolve();
  assert.equal(await h.value.remove("a"), false);
  refresh.resolve({ posts: [], pagination: { page: 1, totalPages: 0 } });
  assert.equal(await first, true);
  assert.equal(writes, 1);
});

test("Portfolio hides deleted records, resolves media paths and validates photo limits", () => {
  const h = harness("portfolio");
  const helpers = h.load("src/screens/staff/portfolio/utils/portfolioHelpers.js");
  const result = helpers.normalizePortfolio({ posts: [{ id: "a", status: "PUBLISHED", likesCount: 0 }, { id: "b", status: "ARCHIVED" }, { id: "c", status: "DELETED" }], pagination: { page: 1, totalPages: 1 } });
  assert.equal(result.posts.length, 2);
  assert.equal(result.posts[0].likesCount, 0);
  assert.equal(helpers.mediaUrl("/public/a.jpg", "https://example.com/api/v1"), "https://example.com/public/a.jpg");
  assert.equal(helpers.mediaUrl("javascript:bad", "https://example.com"), null);
  assert.throws(() => helpers.normalizePortfolio({ posts: [] }), /incomplete/);
  assert.throws(() => helpers.validatePhotos([]), /Select between/);
  assert.throws(() => helpers.validatePhotos([{ mimeType: "image/heic" }]), /JPG/);
  assert.throws(() => helpers.validatePhotos([{ mimeType: "image/jpeg", fileSize: 11 * 1024 * 1024 }]), /10 MB/);
  assert.equal(helpers.validatePhotos([{ mimeType: "image/jpeg", fileName: "original.heic" }]).length, 1);
});

test("Earnings keeps successful sections, clears failed balances, and handles expired sessions", async () => {
  const h = harness("earnings");
  await h.value.refresh(); h.render();
  assert.equal(h.value.earnings.periods.today.commission, 0);
  assert.equal(h.value.commissions.paid, 0);
  h.value.setPeriod("thisMonth"); h.render();
  h.errors.commissions = fail(500, "Payout unavailable");
  await h.value.refresh(); h.render();
  assert.equal(h.value.period, "thisMonth");
  assert.ok(h.value.earnings);
  assert.equal(h.value.commissions, null);
  assert.equal(h.value.errors.commissions, "Payout unavailable");
  delete h.errors.commissions;
  h.errors.earnings = fail(401, "Expired");
  await h.value.refresh(); h.render();
  assert.equal(h.value.earnings, null);
  assert.equal(h.value.commissions.pending, 0);
  assert.equal(h.signOutCount, 1);
  assert.equal(h.value.loading, false);
});

test("Earnings ignores superseded requests and responses after unmount", async () => {
  const h = harness("earnings");
  const stale = deferred();
  h.setEarningsRead(() => stale.promise);
  const first = h.value.refresh();
  h.setEarningsRead(async () => ({ periods: { today: { commission: 80 } }, transactions: [] }));
  await h.value.refresh();
  stale.resolve({ periods: { today: { commission: 999 } }, transactions: [] });
  await first; h.render();
  assert.equal(h.value.earnings.periods.today.commission, 80);
  const last = deferred();
  h.setEarningsRead(() => last.promise);
  const pending = h.value.refresh();
  h.unmount();
  last.resolve({ periods: { today: { commission: 999 } } });
  await pending; h.render();
  assert.equal(h.value.earnings.periods.today.commission, 80);
});

test("Earnings adapters preserve real zeroes, omit unsupported values, and reject incomplete contracts", () => {
  const h = harness("earnings");
  const helpers = h.load("src/screens/staff/earnings/utils/earningsHelpers.js");
  const data = helpers.normalizeEarnings({
    periods: { today: { commission: "0", grossAmount: null, services: 0 } },
    commissionRate: null, commissionRateNumber: 0,
    recentEarnings: [{ id: "tx", commissionAmount: "-20", grossAmount: "200", discount: 0, paymentStatus: "COMPLETED" }],
  });
  assert.equal(data.periods.today.commission, 0);
  assert.equal(data.periods.today.revenue, null);
  assert.equal(data.periods.today.records, 0);
  assert.equal(data.rate, null);
  assert.equal(data.transactions[0].commission, -20);
  assert.equal(data.transactions[0].discount, undefined);
  assert.equal(data.transactions[0].paymentStatus, undefined);
  assert.equal(helpers.normalizeCommissions({ summary: { paidCommission: 0 } }).pending, null);
  assert.equal(helpers.earningsDate("invalid"), null);
  assert.throws(() => helpers.normalizeEarnings({}), /incomplete/);
  assert.throws(() => helpers.normalizeCommissions({}), /incomplete/);
});

test("Home uses server attendance, availability, assigned-staff actions, and recorded earnings", async () => {
  const h = harness("home");
  await h.value.loadHomeData(); h.render();
  assert.ok(h.value.dashboard.attendance.clockedInAt);
  assert.equal(h.value.dashboard.availabilityStatus, "ACTIVE");
  assert.equal(h.value.earnings.earnedToday, 0);
  await h.value.changeAvailability("INACTIVE"); h.render();
  assert.equal(h.value.dashboard.availabilityStatus, "INACTIVE");
  const start = h.value.startService("a");
  await h.value.startService("a");
  await start; h.render();
  assert.equal(h.calls.filter((call) => call.name === "booking").length, 1);
  assert.equal(h.value.currentAppointment.status, "IN_PROGRESS");
  assert.equal(h.value.dashboard.availabilityStatus, "BUSY");
  await h.value.completeService("a"); h.render();
  assert.equal(h.value.servicesToday, 1);
  assert.equal(h.value.earnings.earnedToday, 42);
  assert.equal(h.value.featuredAppointment, undefined);
  await h.value.markNotificationsRead(); h.render();
  assert.equal(h.value.hasUnreadNotifications, false);
  await h.value.checkOut(); h.render();
  assert.equal(h.value.dashboard.availabilityStatus, "OFFLINE");
  assert.ok(h.value.dashboard.attendance.clockedOutAt);
});

test("Home preserves failures and does not fake successful state", async () => {
  const h = harness("home");
  await h.value.loadHomeData(); h.render();
  h.errors.availability = fail(409, "Service in progress");
  await h.value.changeAvailability("INACTIVE"); h.render();
  assert.equal(h.value.dashboard.availabilityStatus, "ACTIVE");
  assert.equal(h.value.actionMessage, "Service in progress");
  h.errors.earnings = fail(500, "Earnings unavailable");
  await h.value.refreshHome(); h.render();
  assert.equal(h.value.earnings.earnedToday, 0);
  assert.equal(h.value.errors.earnings, "Earnings unavailable");
  h.errors.schedule = fail(500, "Reload failed");
  await h.value.startService("a"); h.render();
  assert.match(h.value.actionMessage, /saved|updated/i);
});

test("Home notification writes cannot be overwritten by an older fetch", async () => {
  const h = harness("home");
  await h.value.loadHomeData(); h.render();
  const stale = deferred();
  h.setNotificationsRead(() => stale.promise);
  const refresh = h.value.refreshHome();
  await h.value.markNotificationsRead();
  stale.resolve([{ id: "n", isRead: false }]);
  await refresh; h.render();
  assert.equal(h.value.hasUnreadNotifications, false);
});

test("Schedule saves slot switches and assigned service actions", async () => {
  const h = harness("schedule");
  await h.value.loadSchedule(h.date); h.render();
  assert.equal(h.value.schedule.slots[0].duration, 60);
  assert.equal(h.value.schedule.slots[0].amount, 500);
  await h.value.toggleSlot("open_future_slot_identifier"); h.render();
  assert.equal(h.value.schedule.slots[1].slotStatus, "BLOCKED");
  await h.value.toggleSlot("open_future_slot_identifier"); h.render();
  assert.equal(h.value.schedule.slots[1].isEnabled, true);
  await h.value.startService("booking_a"); h.render();
  assert.equal(h.value.schedule.slots[0].status, "IN_PROGRESS");
  await h.value.completeService("booking_a", "Finished"); h.render();
  assert.equal(h.value.schedule.slots[0].status, "COMPLETED");
});

test("Schedule cancels stale dates, including A to B to A", async () => {
  const h = harness("schedule");
  const dates = h.load("src/screens/staff/schedule/utils/dateHelpers.js");
  const a = deferred(), b = deferred(), secondA = deferred();
  let aCalls = 0;
  h.setScheduleRead((date) => date === h.date ? (++aCalls === 1 ? a.promise : secondA.promise) : b.promise);
  const first = h.value.loadSchedule(h.date);
  const nextDay = dates.addDays(h.date, 1);
  h.value.selectDate(nextDay); h.render();
  const second = h.value.loadSchedule(nextDay);
  h.value.selectDate(h.date); h.render();
  const third = h.value.loadSchedule(h.date);
  secondA.resolve({ ...clone(h.response), staffName: "Newest" });
  await third; h.render();
  a.resolve({ ...clone(h.response), staffName: "Old A" });
  b.resolve({ ...clone(h.response), date: nextDay, staffName: "Old B" });
  await Promise.all([first, second]); h.render();
  assert.equal(h.value.selectedDate, h.date);
  assert.equal(h.value.schedule.staffName, "Newest");
});

test("Schedule guards past slots and fails writes without changing server state", async () => {
  const h = harness("schedule");
  h.response.slots[1].startAt = "2000-01-01T01:00:00Z";
  h.response.slots[1].endAt = "2000-01-01T01:30:00Z";
  await h.value.loadSchedule(h.date); h.render();
  await h.value.toggleSlot("open_future_slot_identifier");
  assert.equal(h.calls.length, 0);
  h.errors.booking = fail(403, "Not your assigned booking");
  await h.value.startService("booking_a"); h.render();
  assert.equal(h.value.schedule.slots.find((slot) => slot.bookingId === "a").backendStatus, "CONFIRMED");
  assert.equal(h.value.actionMessage, "Not your assigned booking");
});

test("Schedule reports confirmed writes separately from refresh failures", async () => {
  const h = harness("schedule");
  await h.value.loadSchedule(h.date); h.render();
  h.errors.schedule = fail(500, "Refresh unavailable");
  await h.value.startService("booking_a"); h.render();
  assert.equal(h.value.schedule, null);
  assert.match(h.value.actionMessage, /saved/);
});

test("Schedule handles empty results, invalid responses, 401, and unmounts", async () => {
  const h = harness("schedule");
  h.response.slots = [];
  await h.value.loadSchedule(h.date); h.render();
  assert.equal(h.value.schedule.slots.length, 0);
  h.errors.schedule = fail(401, "Expired");
  await h.value.refreshSchedule(); h.render();
  assert.equal(h.signOutCount, 1);
  const pending = harness("schedule");
  const waiting = deferred();
  pending.setScheduleRead(() => waiting.promise);
  const request = pending.value.loadSchedule(pending.date);
  pending.unmount(); waiting.resolve(pending.response);
  assert.equal(await request, false);
  assert.throws(() => h.shared.normalizeStaffSchedule({ slots: [] }));
});

test("Date math and timeline filtering preserve source availability", () => {
  const h = harness("schedule");
  const dates = h.load("src/screens/staff/schedule/utils/dateHelpers.js");
  const timeline = h.load("src/screens/staff/schedule/utils/timelineHelpers.js");
  assert.equal(dates.addDays("2026-12-31", 1), "2027-01-01");
  assert.equal(dates.addDays("2028-02-28", 1), "2028-02-29");
  assert.equal(dates.isDateKey("2026-02-30"), false);
  assert.equal(dates.weekDates("2026-12-10").join(","), "2026-12-07,2026-12-08,2026-12-09,2026-12-10,2026-12-11,2026-12-12,2026-12-13");
  assert.equal(h.shared.staffDateKey(new Date("2026-12-09T20:00:00Z")), "2026-12-10");
  const schedule = h.shared.normalizeStaffSchedule(h.response);
  const before = JSON.stringify(schedule.slots);
  const filtered = timeline.scheduleTimelineRows(schedule, "completed", new Date());
  assert.equal(filtered.length, 0);
  assert.equal(JSON.stringify(schedule.slots), before);
});
