// Convert flat arrays, keyed records, or nested groups of KPIs into one list for DashboardHome.
// Preserve each metric's fields, recover a missing metric key from its object key, and skip unusable entries.
export function normalizeDashboardKpis(payload) {
  if (Array.isArray(payload)) return payload.flatMap((item) => normalizeDashboardKpis(item))
  if (!payload || typeof payload !== 'object') return []

  if ('value' in payload && typeof payload.key === 'string') return [payload]

  return Object.entries(payload).flatMap(([key, item]) => {
    if (item && typeof item === 'object' && !Array.isArray(item) && 'value' in item) {
      return [{ ...item, key: item.key || key }]
    }
    return normalizeDashboardKpis(item)
  })
}
