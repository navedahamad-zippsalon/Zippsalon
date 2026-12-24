// Convert a metric into Indian number formatting, with currency or unit labels when requested.
// Missing or nonnumeric values display a dash; INR amounts use lakh/crore abbreviations for large totals.
export function formatValue(value, unit = 'count') {
  if (value === null || value === undefined || value === '' || !Number.isFinite(Number(value))) return '\u2014'
  const number = Number(value)
  if (unit === 'INR') {
    const absolute = Math.abs(number)
    if (absolute >= 1e7) return `\u20b9${(number / 1e7).toFixed(2)}Cr`
    if (absolute >= 1e5) return `\u20b9${(number / 1e5).toFixed(2)}L`
    return number.toLocaleString('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 })
  }
  const suffix = { percent: '%', days: ' days', months: ' months' }[unit] || ''
  return number.toLocaleString('en-IN', { maximumFractionDigits: 2 }) + suffix
}
