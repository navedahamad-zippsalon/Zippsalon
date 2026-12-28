const emptyValues = new Set(['all', '__all__'])

export function normalizeFilters<T extends object>(filters: T): Partial<T> {
  return Object.fromEntries(Object.entries(filters).flatMap(([key, rawValue]) => {
    if (rawValue === undefined || rawValue === null) return []
    if (typeof rawValue === 'string') {
      const value = rawValue.trim()
      if (!value || value === '__all__' || (key.toLowerCase().endsWith('id') && emptyValues.has(value.toLowerCase()))) return []
      return [[key, key.toLowerCase().endsWith('id') ? String(value) : value]]
    }
    if (rawValue instanceof Date) {
      if (Number.isNaN(rawValue.getTime())) return []
      const year = rawValue.getFullYear()
      const month = String(rawValue.getMonth() + 1).padStart(2, '0')
      const day = String(rawValue.getDate()).padStart(2, '0')
      return [[key, `${year}-${month}-${day}`]]
    }
    if (Array.isArray(rawValue)) {
      const value = rawValue.filter((item) => item !== undefined && item !== null && item !== '')
      return value.length ? [[key, value]] : []
    }
    if (typeof rawValue === 'object') return []
    return [[key, rawValue]]
  })) as Partial<T>
}