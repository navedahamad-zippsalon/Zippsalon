import { z } from "zod";
import prisma from "../lib/prisma.js";
import { getMonthKey, getMonthRange } from "../lib/date-helpers.js";

// A timezone is required so a server in another country saves the same moment.
const timestamp = z.string().datetime({ offset: true });
const eventFields = z.object({
  title: z.string().trim().min(1, "Please enter an event title."),
  start: timestamp,
  end: timestamp,
  type: z.string().trim().min(1).optional(),
  attendees: z.array(z.string().trim().min(1)).optional(),
  location: z.string().trim().nullable().optional(),
  notes: z.string().trim().nullable().optional(),
  // Preserve fields used by existing API callers and older saved events.
  sub: z.string().trim().nullable().optional(),
  color: z.string().trim().nullable().optional(),
  allDay: z.boolean().optional(),
});

function validate(schema, input) {
  const result = schema.safeParse(input);
  if (!result.success) {
    const error = new Error(result.error.issues[0].message);
    error.status = 400;
    throw error;
  }
  return result.data;
}

function validateOrder(start, end) {
  if (end <= start) {
    const error = new Error("End time must be after the start time.");
    error.status = 400;
    throw error;
  }
}

// Keep database date names and expose the start/end names used by the form.
function calendarResponse(event) {
  return {
    ...event,
    start: event.startAt,
    end: event.endAt,
    attendees: event.attendees ?? [],
    location: event.location ?? "",
    notes: event.notes ?? event.sub ?? "",
  };
}

export async function getCalendarEvents(userId, query = {}) {
  const currentMonth = getMonthKey();
  const defaultWindow = getMonthRange(currentMonth);
  let start = defaultWindow.start;
  let end = defaultWindow.end;

  if (query.start !== undefined) start = new Date(validate(timestamp, query.start));
  if (query.end !== undefined) end = new Date(validate(timestamp, query.end));
  validateOrder(start, end);

  // An event overlaps the requested window when it begins before the window
  // ends and finishes after the window starts. Ending exactly at its start is excluded.
  const events = await prisma.calendarEvent.findMany({
    where: {
      userId,
      startAt: { lte: end },
      endAt: { gt: start },
    },
    orderBy: [{ startAt: "asc" }, { id: "asc" }],
  });
  return events.map(calendarResponse);
}

export async function createCalendarEvent(userId, body) {
  const input = validate(eventFields, body);
  const startAt = new Date(input.start);
  const endAt = new Date(input.end);
  validateOrder(startAt, endAt);

  const event = await prisma.calendarEvent.create({
    data: {
      userId,
      title: input.title,
      startAt,
      endAt,
      type: input.type ?? "review",
      attendees: input.attendees ?? [],
      location: input.location ?? null,
      notes: input.notes ?? null,
      sub: input.sub ?? null,
      color: input.color ?? "#4f46e5",
      allDay: input.allDay ?? false,
    },
  });
  return calendarResponse(event);
}

export async function updateCalendarEvent(userId, id, body) {
  validate(z.string().uuid(), id);
  const input = validate(eventFields.partial(), body);
  const existing = await prisma.calendarEvent.findFirst({ where: { id, userId } });
  if (!existing) {
    throw Object.assign(new Error("Event not found"), { status: 404 });
  }

  // Partial edits retain the other saved date, then validate the complete interval.
  let startAt = existing.startAt;
  let endAt = existing.endAt;
  if (input.start !== undefined) startAt = new Date(input.start);
  if (input.end !== undefined) endAt = new Date(input.end);
  validateOrder(startAt, endAt);

  const data = { startAt, endAt };
  const editableFields = ["title", "type", "attendees", "location", "notes", "sub", "color", "allDay"];
  for (const field of editableFields) {
    // Undefined means unchanged; an empty string or array explicitly clears a field.
    if (input[field] !== undefined) data[field] = input[field];
  }

  const event = await prisma.calendarEvent.update({ where: { id, userId }, data });
  return calendarResponse(event);
}

export async function deleteCalendarEvent(userId, id) {
  validate(z.string().uuid(), id);
  // Ownership stays in the delete query, so another user's event cannot be deleted.
  await prisma.calendarEvent.delete({ where: { id, userId } });
  return { deleted: true, id };
}
