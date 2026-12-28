import apiClient from '@/lib/api-client'
import { compactFilters, type AdminListFilters } from '@/types/admin-filters'

export type ExportModule = 'services' | 'customers' | 'staff' | 'bookings' | 'branches' | 'salons'

export interface ExportAdminDataOptions {
  module: ExportModule
  filters: AdminListFilters
  fallbackFilename?: string
}

/**
 * Standard RFC-4180 CSV parser
 */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = []
  let currentRow: string[] = []
  let currentCell = ''
  let insideQuotes = false
  let i = 0

  // Strip leading UTF-8 BOM if present
  if (text.charCodeAt(0) === 0xfeff) {
    text = text.slice(1)
  }

  while (i < text.length) {
    const char = text[i]

    if (insideQuotes) {
      if (char === '"') {
        if (i + 1 < text.length && text[i + 1] === '"') {
          currentCell += '"'
          i += 2
          continue
        } else {
          insideQuotes = false
          i++
          continue
        }
      } else {
        currentCell += char
        i++
        continue
      }
    } else {
      if (char === '"') {
        insideQuotes = true
        i++
        continue
      } else if (char === ',') {
        currentRow.push(currentCell)
        currentCell = ''
        i++
        continue
      } else if (char === '\r') {
        if (i + 1 < text.length && text[i + 1] === '\n') {
          i++
        }
        currentRow.push(currentCell)
        rows.push(currentRow)
        currentRow = []
        currentCell = ''
        i++
        continue
      } else if (char === '\n') {
        currentRow.push(currentCell)
        rows.push(currentRow)
        currentRow = []
        currentCell = ''
        i++
        continue
      } else {
        currentCell += char
        i++
        continue
      }
    }
  }

  if (currentCell.length > 0 || currentRow.length > 0) {
    currentRow.push(currentCell)
    rows.push(currentRow)
  }

  return rows.filter(row => row.length > 0 && row.some(cell => cell.trim().length > 0))
}

/**
 * Standard RFC-4180 CSV serializer with UTF-8 BOM
 */
export function serializeCsv(headers: string[], rows: (string | number | boolean | null | undefined)[][]): string {
  const formatCell = (val: unknown): string => {
    if (val === null || val === undefined) return ''
    const str = String(val)
    if (str.includes('"') || str.includes(',') || str.includes('\n') || str.includes('\r')) {
      return `"${str.replace(/"/g, '""')}"`
    }
    return str
  }

  const headerLine = headers.map(formatCell).join(',')
  const bodyLines = rows.map(r => r.map(formatCell).join(','))
  return `\uFEFF${[headerLine, ...bodyLines].join('\r\n')}\r\n`
}

/**
 * Checks if a column header is a prohibited technical/foreign-key ID
 */
export function isProhibitedIdHeader(header: string): boolean {
  const normalized = header.trim().toLowerCase().replace(/[\s_-]+/g, '')
  const prohibitedExact = [
    'id',
    '_id',
    'userid',
    'customerid',
    'staffid',
    'salonid',
    'branchid',
    'parentid',
    'bookingid',
    'serviceid',
    'vendorid',
    'createdbyid',
    'updatedbyid',
    'ownerid',
    'categoryid',
    'roleid',
  ]
  if (prohibitedExact.includes(normalized)) return true
  if (normalized.endsWith('id') && ['user', 'salon', 'branch', 'parent', 'customer', 'staff', 'booking', 'service', 'vendor', 'role'].some(prefix => normalized.startsWith(prefix))) {
    return true
  }
  return false
}

/**
 * Clean & sanitize backend CSV text by stripping ID columns and standardizing headers
 */
export function sanitizeCsvText(csvText: string, module?: ExportModule): string {
  const parsed = parseCsv(csvText)
  if (parsed.length === 0) throw new Error('The export contains no records.')

  const rawHeaders = parsed[0].map(h => h.trim())
  const rawRows = parsed.slice(1)

  // Identify indices of non-prohibited columns
  const allowedIndices: number[] = []
  rawHeaders.forEach((header, index) => {
    if (!isProhibitedIdHeader(header)) {
      allowedIndices.push(index)
    }
  })

  // Map header names to user-friendly titles
  const cleanHeaders = allowedIndices.map(idx => {
    const orig = rawHeaders[idx]
    const lower = orig.toLowerCase()

    if (module === 'services') {
      if (lower === 'name') return 'Service Name'
      if (lower === 'salon') return 'Salon Name'
      if (lower === 'branch') return 'Branch Name'
      if (lower === 'price' || lower === 'baseprice') return 'Price'
      if (lower === 'duration' || lower === 'baseduration') return 'Duration'
    } else if (module === 'customers') {
      if (lower === 'name' || lower === 'firstname' || lower === 'customer') return 'Customer Name'
      if (lower === 'salon') return 'Salon Name'
      if (lower === 'branch') return 'Branch Name'
      if (lower === 'createdat' || lower === 'created') return 'Created Date'
    } else if (module === 'staff') {
      if (lower === 'name' || lower === 'firstname' || lower === 'staff') return 'Staff Name'
      if (lower === 'salon') return 'Salon Name'
      if (lower === 'branch') return 'Branch Name'
      if (lower === 'createdat') return 'Created Date'
    } else if (module === 'bookings') {
      if (lower === 'customer') return 'Customer Name'
      if (lower === 'staff') return 'Staff Name'
      if (lower === 'service') return 'Service Name'
      if (lower === 'salon') return 'Salon Name'
      if (lower === 'branch') return 'Branch Name'
      if (lower === 'finalamount') return 'Amount'
      if (lower === 'totalpaid') return 'Paid'
      if (lower === 'bookingdate') return 'Booking Date'
    } else if (module === 'branches') {
      if (lower === 'name') return 'Branch Name'
      if (lower === 'parent' || lower === 'salon') return 'Salon Name'
      if (lower === 'createdat') return 'Created Date'
    } else if (module === 'salons') {
      if (lower === 'name') return 'Salon Name'
      if (lower === 'createdat') return 'Created Date'
    }

    if (lower === 'createdat') return 'Created Date'
    return orig
  })

  // Clean data rows
  const cleanRows = rawRows.map(row => allowedIndices.map(idx => (idx < row.length ? row[idx] : '')))

  return serializeCsv(cleanHeaders, cleanRows)
}

/**
 * Download helper taking a CSV string
 */
export function downloadCsvString(csvString: string, filename: string): void {
  const blob = new Blob([csvString], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  URL.revokeObjectURL(url)
}

/**
 * Primary export utility used across Admin modules
 */
export async function exportAdminData({ module, filters, fallbackFilename }: ExportAdminDataOptions): Promise<string> {
  const sanitizedParams = compactFilters(filters)

  let endpoint = ''
  let defaultFilename = `${module}_export.csv`

  switch (module) {
    case 'services':
      endpoint = '/admin/services/export'
      defaultFilename = 'services_filtered.csv'
      break
    case 'customers':
      endpoint = '/admin/customers/export'
      defaultFilename = 'customers_filtered.csv'
      break
    case 'bookings':
      endpoint = '/admin/bookings/export'
      defaultFilename = 'bookings_filtered.csv'
      break
    case 'staff':
      endpoint = '/staff/admin/export'
      defaultFilename = 'staff_filtered.csv'
      break
    case 'branches':
      endpoint = '/admin/salons/export'
      defaultFilename = 'branches_filtered.csv'
      sanitizedParams.filter = 'only_branches'
      if (filters.salonId && !sanitizedParams.parentId) {
        sanitizedParams.parentId = filters.salonId
      }
      break
    case 'salons':
      endpoint = '/admin/salons/export'
      defaultFilename = 'salons_filtered.csv'
      sanitizedParams.filter = 'only_head_offices'
      break
  }

  const response = await apiClient.get(endpoint, {
    params: sanitizedParams,
    responseType: 'text',
  })

  const rawText = typeof response.data === 'string' ? response.data : String(response.data || '')
  if (!rawText.trim()) {
    throw new Error('The export contains no records.')
  }

  const cleanCsv = sanitizeCsvText(rawText, module)

  const disposition = response.headers['content-disposition'] ? String(response.headers['content-disposition']) : undefined
  const filename = decodeURIComponent(
    disposition?.match(/filename\*?=(?:UTF-8'')?[\"']?([^;\"']+)/i)?.[1] || fallbackFilename || defaultFilename
  )

  downloadCsvString(cleanCsv, filename)
  return filename
}

/**
 * Backward compatibility wrapper
 */
export const downloadFilteredCsv = async (
  endpoint: string,
  filters: AdminListFilters,
  fallbackFilename: string
): Promise<string> => {
  const response = await apiClient.get(endpoint, {
    params: compactFilters(filters),
    responseType: 'text',
  })

  const rawText = typeof response.data === 'string' ? response.data : String(response.data || '')
  if (!rawText.trim()) throw new Error('The export contains no records.')

  const cleanCsv = sanitizeCsvText(rawText)

  const disposition = response.headers['content-disposition'] ? String(response.headers['content-disposition']) : undefined
  const filename = decodeURIComponent(
    disposition?.match(/filename\*?=(?:UTF-8'')?[\"']?([^;\"']+)/i)?.[1] || fallbackFilename
  )

  downloadCsvString(cleanCsv, filename)
  return filename
}
