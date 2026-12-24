import { z } from 'zod'

// All ordinary text uses this rule. Reject markup instead of silently removing it.
// This is input validation, not an HTML sanitizer or a replacement for backend checks.
function isPlainText(value) {
  return !/[<>\p{Cc}]/u.test(value.replace(/[\t\n\r]/g, '')) &&
    !/\b(?:java\s*script|vb\s*script|data)\s*:/i.test(value)
}

function textRule(maximum) {
  return z.string().trim().max(maximum, `Use no more than ${maximum} characters.`)
    .refine(isPlainText, 'Use plain text without HTML tags, script URLs, or control characters.')
}

const requiredText = (maximum, message) => textRule(maximum).min(1, message)
const personName = textRule(20).min(2, 'Name must contain at least 2 characters.')
  .regex(/^[\p{L}][\p{L}\p{M}]*(?:[ '\u2019.-]+[\p{L}][\p{L}\p{M}]*)*\.?$/u,
    'Names can contain letters, spaces, apostrophes, periods, and hyphens.')
const email = textRule(254).regex(z.regexes.html5Email, 'Enter a valid email address.')
  .regex(/^[^\s@]+@[^\s@]+\.[^\s@]+$/, 'Enter a valid email address.')
const optionalEmail = z.union([z.literal(''), email])
const id = z.string().max(128, 'Invalid selection.').regex(/^[a-zA-Z0-9_-]*$/, 'Invalid selection.')
const requiredId = (message) => id.min(1, message)
// Check the original password without trimming or silently changing its characters.
const password = z.string()
  .max(128, 'Password cannot exceed 128 characters.')
  .refine(isPlainText, 'Passwords cannot contain HTML tags, script URLs, or control characters.')
const newPassword = password.min(8, 'Password must contain at least 8 characters.')
const roles = z.enum(['FOUNDER', 'ADMIN', 'SALES_HEAD', 'REGIONAL_SALES_MANAGER',
  'SALES_EXECUTIVE', 'INSIDE_SALES_EXECUTIVE', 'BUSINESS_DEVELOPMENT_EXECUTIVE',
  'PARTNER_MANAGER', 'CUSTOMER_SUCCESS', 'QUALITY_CHECKER'], { error: 'Select a valid role.' })
const priority = z.enum(['HIGH', 'MEDIUM', 'LOW'])
const date = z.iso.date({ error: 'Enter a valid date.' }).refine(
  (val) => new Date(val) >= new Date(new Date().toISOString().split('T')[0]),
  { error: 'Back dates are not allowed.' }
)
const optionalDate = z.union([z.literal(''), date])

// Keep valid saved international numbers; new or changed numbers need ten digits.
function mobileSchema(originalMobile, required = false) {
  return textRule(20).refine((value) =>
    (!required && !value) ||
    (value === originalMobile && /^\+?[0-9]{10,15}$/.test(value)) || /^[0-9]{10}$/.test(value),
  'Enter a 10-digit mobile number.').transform((value) => value.trim())
}

// Number inputs supply strings; convert them only after checking their contents.
function moneySchema(minimum, message, allowBlank = true) {
  return z.union([z.string().regex(/^(?:\d+(?:\.\d{1,2})?)?$/, 'Enter an amount with at most 2 decimal places.'), z.number()]).refine((value) =>
    (allowBlank && value === '') || (String(value).trim() !== '' && Number.isFinite(Number(value)) && Number(value) >= minimum),
  message).transform(Number).refine((value) => value <= 999999999.99, 'Amount cannot exceed 999,999,999.99.').refine((value) =>
    Math.abs(value * 100 - Math.round(value * 100)) < 0.000001,
  'Use amounts in steps of 0.01.')
}

export const loginSchema = z.object({
  email, password: password.min(1, 'Password is required.'),
})

export const forgotPasswordSchema = z.object({ email })
export const resetPasswordSchema = z.object({
  token: z.string().min(1, 'This reset link is missing its token.').max(2048, 'Invalid reset token.')
    .regex(/^[a-zA-Z0-9._-]+$/, 'Invalid reset token.'),
  password: newPassword, confirmPassword: newPassword,
}).refine((value) => value.password === value.confirmPassword,
  { path: ['confirmPassword'], message: 'Passwords do not match.' })

export const searchSchema = textRule(100)

export const csvFileSchema = z.object({
  name: z.string().regex(/\.csv$/i, 'Please choose a .csv file.'),
  size: z.number().positive('The CSV file is empty.').max(5 * 1024 * 1024, 'Choose a CSV file no larger than 5 MB.'),
})
// Check imported text too, so the upload cannot bypass the no-markup rule.
export const csvTextSchema = textRule(5 * 1024 * 1024).min(1, 'The CSV file is empty.')

export function leadSchema(originalMobile) {
  return z.object({
    salon: requiredText(100, 'Salon name is required.'), owner: personName,
    mobile: mobileSchema(originalMobile, true), email: optionalEmail,
    address: textRule(500), state: textRule(80), cityId: id.optional(), sourceId: id.optional(), priority,
    expectedRevenue: moneySchema(0, 'Expected revenue must be zero or greater.'),
    nextFollowup: z.union([z.literal(''), z.iso.datetime({ local: true, error: 'Enter a valid next follow-up date and time.' })]),
    painPoints: textRule(2000), requirements: textRule(2000), execId: id.optional(),
  })
}

export function profileSchema(originalMobile) {
  return z.object({ name: personName, email, mobile: mobileSchema(originalMobile) })
}

export function userSchema(isEditing, originalMobile) {
  return profileSchema(originalMobile).extend({
    role: roles, region: textRule(80).optional(),
    password: isEditing ? z.union([z.literal(''), newPassword]) : newPassword,
  })
}

export const taskSchema = z.object({
  title: requiredText(120, 'Task title is required.'), priority, dueDate: optionalDate,
  leadId: id, assigneeId: id,
})

export const meetingSchema = z.object({
  leadId: requiredId('Choose a salon.'), date, time: z.iso.time({ error: 'Enter a valid meeting time.' }),
  type: z.enum(['OFFLINE_VISIT', 'GOOGLE_MEET', 'ZOOM']), linkOrLocation: textRule(500), notes: textRule(2000), execId: id,
}).refine((value) => {
  if (!value.linkOrLocation || value.type === 'OFFLINE_VISIT') return true
  try {
    const url = new URL(value.linkOrLocation)
    return ['https:', 'http:'].includes(url.protocol) && Boolean(url.hostname)
  } catch { return false }
}, { path: ['linkOrLocation'], message: 'Enter a complete http:// or https:// meeting link.' })

export const proposalSchema = z.object({
  leadId: requiredId('Choose a salon.'), planId: id,
  amount: moneySchema(0.01, 'Enter an amount greater than zero.', false),
  discount: moneySchema(0, 'Discount must be zero or greater.'), validTill: optionalDate, terms: textRule(5000),
}).refine((value) => value.discount <= value.amount, { path: ['discount'], message: 'Discount cannot be more than the amount.' })

export function masterSchema(isEditing) {
  return z.object({
    label: requiredText(100, 'Please enter a name.'),
    sortOrder: z.string().trim().refine((value) => !isEditing || value !== '', 'Please enter the sort order for this value.')
      .refine((value) => value === '' || (/^\d+$/.test(value) && Number(value) <= 999999), 'Sort order must be a whole number from 0 to 999999.')
      .transform((value) => value === '' ? undefined : Number(value)),
  })
}

export const noteSchema = z.object({ text: requiredText(5000, 'Enter a note.') })
export const activitySchema = z.object({ type: z.enum(['call', 'visit', 'demo', 'meeting', 'whatsapp', 'email', 'note', 'other']), text: requiredText(2000, 'Enter activity details.') })
export const lostReasonSchema = z.object({ reasonId: requiredId('Select a lost reason.') })

export const reportOptionsSchema = z.object({
  type: z.enum(['daily', 'weekly', 'executive-performance', 'lost-reason']),
  format: z.enum(['pdf', 'xlsx']), range: z.enum(['today', '7d', 'mtd', 'qtd']),
})

export const reportEmailSchema = z.object({
  recipients: z.string().max(5100, 'Use at most 10 email addresses.').transform((value) => value.split(',').map((address) => address.trim()))
    .pipe(z.array(email).min(1).max(10, 'Use at most 10 email addresses.')),
})

export const signatureFileSchema = z.object({
  type: z.literal('image/png', { error: 'Choose a PNG signature smaller than 2 MB.' }),
  size: z.number().nonnegative().lt(2 * 1024 * 1024, 'Choose a PNG signature smaller than 2 MB.'),
})

export const signProposalSchema = z.object({
  signerName: personName,
  signature: z.string().min(1, 'Draw or upload a signature.').max(2800000, 'The signature is too large.').refine((value) => {
    if (!value.startsWith('data:image/png;base64,')) return false
    try { return atob(value.slice('data:image/png;base64,'.length)).length < 2 * 1024 * 1024 } catch { return false }
  }, 'The signature must be a PNG smaller than 2 MB.'),
})
