import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({
  calendarEvent: {
    findMany: vi.fn(), findFirst: vi.fn(), create: vi.fn(), update: vi.fn(), delete: vi.fn(),
  },
}));
vi.mock("../src/lib/prisma.js", () => ({ default: db }));
import { getCalendarEvents, createCalendarEvent, updateCalendarEvent, deleteCalendarEvent } from "../src/services/founder-calendar.service.js";
import { cacheMiddleware, clearCache } from "../src/middlewares/cache.middleware.js";

const owner = "11111111-1111-4111-8111-111111111111";
const id = "22222222-2222-4222-8222-222222222222";
const input = {
  title: "Review", start: "2026-11-30T23:30:00+05:30", end: "2026-12-01T00:30:00+05:30",
  type: "meeting", attendees: ["A", "B"], location: "Office", notes: "Agenda",
};
const event = { id, userId: owner, ...input, startAt: new Date(input.start), endAt: new Date(input.end) };

beforeEach(() => {
  vi.resetAllMocks();
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-11-30T10:00:00Z"));
  clearCache();
  db.calendarEvent.findMany.mockResolvedValue([]);
  db.calendarEvent.findFirst.mockResolvedValue(event);
  db.calendarEvent.create.mockImplementation(async ({ data }) => ({ id, ...data }));
  db.calendarEvent.update.mockImplementation(async ({ data }) => ({ ...event, ...data }));
});
afterEach(() => vi.useRealTimers());

describe("Calendar month queries", () => {
  it("defaults to the current IST month and scopes events to the logged-in user", async () => {
    await getCalendarEvents(owner);
    const query = db.calendarEvent.findMany.mock.calls[0][0];
    expect(query.where).toEqual({
      userId: owner,
      startAt: { lte: new Date("2026-11-30T18:29:59.999Z") },
      endAt: { gt: new Date("2026-10-31T18:30:00Z") },
    });
  });
  it("uses overlap rather than only matching an event's starting month", async () => {
    await getCalendarEvents(owner, { start: "2026-12-01T00:00:00+05:30", end: "2026-12-31T23:59:59.999+05:30" });
    const where = db.calendarEvent.findMany.mock.calls[0][0].where;
    expect(where.endAt.gt).toEqual(new Date("2026-11-30T18:30:00Z"));
    expect(event.startAt <= where.startAt.lte && event.endAt > where.endAt.gt).toBe(true);
    const endsAtMonthStart = { startAt: new Date("2026-11-30"), endAt: where.endAt.gt };
    expect(endsAtMonthStart.endAt > where.endAt.gt).toBe(false);
  });
  it("rejects invalid dates, missing timezones and reversed windows before querying", async () => {
    await expect(getCalendarEvents(owner, { start: "bad" })).rejects.toMatchObject({ status: 400 });
    await expect(getCalendarEvents(owner, { start: "2026-11-01T00:00:00" })).rejects.toMatchObject({ status: 400 });
    await expect(getCalendarEvents(owner, { start: input.end, end: input.start })).rejects.toMatchObject({ status: 400 });
    expect(db.calendarEvent.findMany).not.toHaveBeenCalled();
  });
});

describe("Calendar writes", () => {
  it("persists attendees, location and notes and returns form-compatible dates", async () => {
    const result = await createCalendarEvent(owner, input);
    expect(db.calendarEvent.create.mock.calls[0][0].data).toMatchObject({
      userId: owner, attendees: ["A", "B"], location: "Office", notes: "Agenda",
    });
    expect(result.start).toEqual(new Date(input.start));
    expect(result.end).toEqual(new Date(input.end));
  });
  it("rejects invalid intervals, blank titles and invalid attendees", async () => {
    await expect(createCalendarEvent(owner, { ...input, end: input.start })).rejects.toMatchObject({ status: 400 });
    await expect(createCalendarEvent(owner, { ...input, title: " " })).rejects.toMatchObject({ status: 400 });
    await expect(createCalendarEvent(owner, { ...input, attendees: "A,B" })).rejects.toMatchObject({ status: 400 });
    expect(db.calendarEvent.create).not.toHaveBeenCalled();
  });
  it("validates partial date edits against the saved other date", async () => {
    await expect(updateCalendarEvent(owner, id, { end: "2026-11-01T00:00:00Z" })).rejects.toMatchObject({ status: 400 });
    expect(db.calendarEvent.update).not.toHaveBeenCalled();
  });
  it("allows clearing details and retains fields omitted by a partial edit", async () => {
    await updateCalendarEvent(owner, id, { attendees: [], location: "", notes: "", allDay: false });
    const query = db.calendarEvent.update.mock.calls[0][0];
    expect(query.where).toEqual({ id, userId: owner });
    expect(query.data).toMatchObject({ attendees: [], location: "", notes: "", allDay: false, startAt: event.startAt });
    expect(query.data).not.toHaveProperty("title");
  });
  it("cannot edit another user's event and includes ownership in deletion", async () => {
    db.calendarEvent.findFirst.mockResolvedValue(null);
    await expect(updateCalendarEvent(owner, id, { title: "Other" })).rejects.toMatchObject({ status: 404 });
    expect(db.calendarEvent.update).not.toHaveBeenCalled();
    await deleteCalendarEvent(owner, id);
    expect(db.calendarEvent.delete).toHaveBeenCalledWith({ where: { id, userId: owner } });
  });
  it("preserves legacy subtitle text as notes for old events", async () => {
    db.calendarEvent.findMany.mockResolvedValue([{ ...event, notes: null, sub: "Legacy detail", attendees: undefined }]);
    expect((await getCalendarEvents(owner))[0]).toMatchObject({ notes: "Legacy detail", attendees: [] });
  });
});

describe("Calendar caching", () => {
  for (const path of ["/calendar", "/dashboard/calendar", "/dashboard/calendar/"]) {
    it(`bypasses cache and sends no-store for ${path}`, () => {
      const next = vi.fn();
      const res = { setHeader: vi.fn() };
      cacheMiddleware()({ method: "GET", path }, res, next);
      expect(next).toHaveBeenCalledOnce();
      expect(res.setHeader).toHaveBeenCalledWith("Cache-Control", "no-store");
      expect(res).not.toHaveProperty("json");
    });
  }
});
