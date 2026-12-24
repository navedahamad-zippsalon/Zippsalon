// Convert a valid date into an IST wall-clock string for datetime-local inputs.
// Adding 330 minutes before UTC formatting produces YYYY-MM-DDTHH:mm without a timezone suffix.
export function indiaDateTime(value = new Date()) {
  if (!value) return ''
  const date = new Date(value)
  if (!Number.isFinite(date.getTime())) return ''
  return new Date(date.getTime() + 330 * 60000).toISOString().slice(0, 16)
}

// Copy an API event into the calendar's expected shape.
// Accept supported aliases for start/end and provide an empty attendee list when it is not an array.
export function normalizeCalendarEvent(event) {
  return {
    ...event,
    start: event.start ?? event.startAt ?? event.startTime ?? event.startDate ?? event.start_time ?? event.startsAt ?? '',
    end: event.end ?? event.endAt ?? event.endTime ?? event.endDate ?? event.end_time ?? event.endsAt ?? '',
    attendees: Array.isArray(event.attendees) ? event.attendees : [],
    location: event.location ?? '',
    notes: event.notes ?? event.sub ?? '',
  }
}

// Format a valid event date with Indian locale and Asia/Kolkata as the default timezone.
// The caller supplies display options such as month, day, or time; invalid values get readable fallback text.
export function formatCalendarDate(value, options) {
  if (!value || !Number.isFinite(new Date(value).getTime())) return 'Time not provided'
  return new Date(value).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', ...options })
}

// Turn YYYY-MM into the full IST month window used by the events request.
// The end is the final millisecond before the next month, returned as a UTC ISO timestamp.
export function monthWindow(month) {
  const [year, number] = month.split('-').map(Number)
  const next = new Date(Date.UTC(year, number, 1)).toISOString().slice(0, 7)
  return { start: `${month}-01T00:00:00+05:30`, end: new Date(Date.parse(`${next}-01T00:00:00+05:30`) - 1).toISOString() }
}

// Include events crossing a month boundary, but exclude events ending exactly
// when the selected month begins. This matches the backend's overlap rule.
export function eventOverlapsMonth(event, month) {
  const window = monthWindow(month)
  const start = Date.parse(event.start)
  const end = Date.parse(event.end)
  return start <= Date.parse(window.end) && end > Date.parse(window.start)
}

// Show the saved server record immediately. An edit moving outside the selected
// month removes that event from this view; the following GET reconciles the list.
export function mergeCalendarEvent(events, savedEvent, month) {
  const saved = normalizeCalendarEvent(savedEvent)
  const remainingEvents = events.filter((event) => event.id !== saved.id)
  if (eventOverlapsMonth(saved, month)) remainingEvents.push(saved)
  return remainingEvents
}

// Select events that overlap an IST calendar day, including events spanning midnight.
// Return them in start-time order; events ending exactly at the day's start are excluded.
export function eventsOnDate(events, date) {
  const start = Date.parse(`${date}T00:00:00+05:30`)
  const end = start + 86400000
  return events.filter((event) => Date.parse(event.start) < end && Date.parse(event.end) > start)
    .sort((a, b) => Date.parse(a.start) - Date.parse(b.start))
}
