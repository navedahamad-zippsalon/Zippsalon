import { createContext, useContext } from 'react'
import api from '../Api/api'

const ReportContext = createContext(null)

// Fetch both breakdowns for the selected period.
async function getReports(range, signal) {
  const [cities, reasons] = await Promise.all([
    api.get('/api/reports/city-revenue', { params: { range }, signal }),
    api.get('/api/reports/lost-reasons', { params: { range }, signal }),
  ])

  return { cityRevenue: cities.data.data, lostReasons: reasons.data.data }
}

// Read the report as a file instead of JSON.
async function downloadReport(type, format, range) {
  const response = await api.get(`/api/reports/${type}/download`, {
    params: { format, range },
    responseType: 'blob',
  })
  return response.data
}

// Send only after the user submits the email form.
async function emailReport(values) {
  const response = await api.post('/api/reports/email', values)
  return response.data
}

// Share report requests with the page and its action form.
export function ReportProvider({ children }) {
  return <ReportContext.Provider value={{ getReports, downloadReport, emailReport }}>{children}</ReportContext.Provider>
}

// Read the API functions supplied by ReportProvider.
// eslint-disable-next-line react-refresh/only-export-components
export function useReports() {
  return useContext(ReportContext)
}
