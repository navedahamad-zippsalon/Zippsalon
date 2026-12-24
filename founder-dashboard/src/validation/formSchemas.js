// Shared Zod rules validate and clean form values before pages send them to the backend.
import { z } from 'zod'

// Require title, type, and valid start/end dates, with the end strictly after the start.
// Trim text fields and convert comma-separated attendee names into a clean array.
export const calendarEventSchema = z.object({
  title: z.string().trim().min(1, 'Please enter an event title.'),
  start: z.string().min(1, 'Please select a start time.').refine((value) => Number.isFinite(Date.parse(value)), 'Please select a valid start time.'),
  end: z.string().min(1, 'Please select an end time.').refine((value) => Number.isFinite(Date.parse(value)), 'Please select a valid end time.'),
  type: z.string().trim().min(1, 'Please enter an event type.'),
  attendees: z.string().transform((value) => value.split(',').map((name) => name.trim()).filter(Boolean)),
  location: z.string().trim(),
  notes: z.string().trim(),
}).refine((value) => Date.parse(value.end) > Date.parse(value.start), {
  message: 'End time must be after the start time.', path: ['end'],
})

// Require a valid email and a nonempty password; trim email without altering the password.
export const loginSchema = z.object({
  email: z.string().trim().min(1, 'Please enter your email address.').email('Please enter a valid email address.'),
  password: z.string().min(1, 'Please enter your password.'),
})
// Accept a year, month, quarter, or current as the report period, and restrict downloads to PDF or Excel.
export const reportDownloadSchema = z.object({
  period: z.string().trim().min(1, 'Please enter the report period.').regex(/^(\d{4}(-(0[1-9]|1[0-2]|Q[1-4]))?|current)$/, 'Use YYYY, YYYY-MM, YYYY-Q1 to Q4, or current.'),
  format: z.enum(['pdf', 'xlsx']),
})
