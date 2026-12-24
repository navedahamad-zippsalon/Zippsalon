// These helpers only return display text. Never use them to build API payloads.
function dateText(date) {
  const day = String(date.getDate()).padStart(2, '0')
  const month = String(date.getMonth() + 1).padStart(2, '0')
  return `${day}-${month}-${date.getFullYear()}`
}

// Calendar dates (meeting date, due date, expiry) keep the saved day.
export function formatDate(value, fallback = '—') {
  if (!value) return fallback
  const savedDay = String(value).slice(0, 10)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(savedDay)) return fallback
  const date = new Date(`${savedDay}T00:00:00`)
  if (Number.isNaN(date.getTime())) return fallback
  // Reject impossible dates such as 30 February instead of showing another day.
  if (date.getDate() !== Number(savedDay.slice(8, 10))) return fallback
  return dateText(date)
}

// Timestamps (follow-ups, notes, notifications) keep the user's local time.
export function formatDateTime(value, fallback = '—') {
  if (!value) return fallback
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return formatDate(value, fallback)
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return fallback
  const time = date.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true })
  return `${dateText(date)}, ${time}`
}
