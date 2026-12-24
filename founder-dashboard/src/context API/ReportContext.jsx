// Report API access: the page calls these functions through useReport().
// The provider shares request functions; the page stores their results and controls the screen.
import { createContext, useContext } from 'react'
import api from '../Api/api'
import { getErrorMessage } from '../utils/apiErrors'

const ReportContext = createContext(null)

// Fetch the report catalogue and generation history.
// Return each section as { data, meta, error } so one failed request does not hide successful sections.
async function getReport(filters = {}, signal) {
  // Start the requests together and collect both successes and failures.
  const results = await Promise.allSettled([
    api.get('/api/v1/founder/reports', { params: { refresh: filters.refresh }, signal }),
  ])
  // A cancelled request no longer belongs to the active page load; let the caller ignore it.
  if (signal?.aborted) return null
  // Match response positions to the section names used by the page.
  const keys = ['catalogue']
  return Object.fromEntries(results.map((result, index) => [keys[index],
    result.status === 'fulfilled'
      ? { data: result.value.data.data, meta: result.value.data.meta, error: '' }
      : { data: null, error: getErrorMessage(result.reason) },
  ]))
}

// Request a PDF or Excel file as a Blob (binary file data).
// Return the full Axios response so Reports can inspect the file type and start a browser download.
async function downloadReport(type, period, format) {
  return api.get(`/api/v1/founder/reports/${encodeURIComponent(type)}/download`, { params: { period, format }, responseType: 'blob' })
}

// Make these API functions available to descendants wrapped in ReportProvider.
export function ReportProvider({ children }) {
  return <ReportContext.Provider value={{ getReport, downloadReport }}>{children}</ReportContext.Provider>
}

// Read this module's API functions; report a setup error if its provider is missing.
// eslint-disable-next-line react-refresh/only-export-components
export function useReport() {
  const context = useContext(ReportContext)
  if (!context) throw new Error('useReport must be used inside ReportProvider')
  return context
}
