// Accept finite numbers and numeric strings; return null for blank, invalid, or unsupported values.
// Preserve real zeroes and negative values so charts do not confuse missing data with zero.
export function chartNumber(value) {
  if (value === null || value === undefined || typeof value === 'boolean') return null
  if (typeof value !== 'number' && typeof value !== 'string') return null
  if (typeof value === 'string' && value.trim() === '') return null
  const number = Number(value)
  return Number.isFinite(number) ? number : null
}

// Combine each period label with the same-position value from every API series.
// Return chart rows in period order, preserve missing values as null, and leave the original response unchanged.
export function trendRows(data) {
  if (!Array.isArray(data?.labels) || !Array.isArray(data?.series)) return []
  return data.labels.map((label, index) => ({
    ...Object.fromEntries(data.series.map((series) => [series.key, chartNumber(series.data?.[index])])),
    label,
  }))
}
