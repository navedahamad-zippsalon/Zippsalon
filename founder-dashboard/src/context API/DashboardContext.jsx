// Dashboard API access for the overview, charts, range changes, and calendar actions.
// DashboardHome and DashboardCalendar keep their own loading state and displayed data.
import { createContext, useContext } from 'react'
import api from '../Api/api'
import { getErrorMessage } from '../utils/apiErrors'

const DashboardContext = createContext(null)

const calendarPath = '/api/v1/founder/dashboard/calendar'

// Fetch events within the supplied date window; pass the cancellation signal through to Axios.
async function getCalendarEvents(params, signal) {
  // Always request fresh events, including when talking to an older cached backend.
  const response = await api.get(calendarPath, { params: { ...params, refresh: true }, signal })
  return response.data.data
}

// Update an existing event when an ID is supplied, or create a new event otherwise.
// Return the saved event from the response body; encode IDs so they remain one URL segment.
async function saveCalendarEvent(id, event) {
  const response = id
    ? await api.put(`${calendarPath}/${encodeURIComponent(id)}`, event)
    : await api.post(calendarPath, event)
  return response.data.data
}

// Delete the selected event. A rejected request is handled by DashboardCalendar.
async function deleteCalendarEvent(id) {
  await api.delete(`${calendarPath}/${encodeURIComponent(id)}`)
}

// Load the summary and all six chart sections together for initial load or a full refresh.
// Keep section-specific errors alongside successful data so the page can show partial results.
async function getDashboard(filters = {}, signal) {
  const [[summary], charts] = await Promise.all([
    Promise.allSettled([
      api.get('/api/v1/founder/dashboard/summary', { params: { range: filters.range, refresh: filters.refresh }, signal }),
    ]),
    getDashboardCharts(filters, signal),
  ])
  if (signal?.aborted) return null
  return {
    ...charts,
    summary: summary.status === 'fulfilled'
      ? { data: summary.value.data.data, meta: summary.value.data.meta, error: '' }
      : { data: null, error: getErrorMessage(summary.reason) },
  }
}

// Fetch the six independent chart datasets concurrently.
// Each result is named for its dashboard section and includes either data or a readable error.
async function getDashboardCharts(filters = {}, signal) {
  const results = await Promise.allSettled([
    api.get('/api/v1/founder/dashboard/revenue-vs-target', { params: { refresh: filters.refresh }, signal }),
    api.get('/api/v1/founder/dashboard/mrr-trend', { params: { refresh: filters.refresh }, signal }),
    api.get('/api/v1/founder/dashboard/growth-trend', { params: { refresh: filters.refresh }, signal }),
    api.get('/api/v1/founder/dashboard/revenue-mix', { params: { range: filters.range, refresh: filters.refresh }, signal }),
    api.get('/api/v1/founder/dashboard/funnel', { params: { range: filters.range, refresh: filters.refresh }, signal }),
    api.get('/api/v1/founder/dashboard/renewal-forecast', { params: { refresh: filters.refresh }, signal }),
  ])
  if (signal?.aborted) return null
  const keys = ['revenue', 'mrr', 'growth', 'mix', 'funnel', 'renewals']
  return Object.fromEntries(results.map((result, index) => [keys[index],
    result.status === 'fulfilled'
      ? { data: result.value.data.data, meta: result.value.data.meta, error: '' }
      : { data: null, error: getErrorMessage(result.reason) },
  ]))
}

// Reload only the KPIs, revenue mix, and funnel when the selected date range changes.
// The page merges these results into the existing dashboard and keeps the other charts.
async function getDashboardRange(filters, signal) {
  const results = await Promise.allSettled([
    api.get('/api/v1/founder/dashboard/kpis', { params: filters, signal }),
    api.get('/api/v1/founder/dashboard/revenue-mix', { params: filters, signal }),
    api.get('/api/v1/founder/dashboard/funnel', { params: filters, signal }),
  ])
  if (signal?.aborted) return null
  const keys = ['kpis', 'mix', 'funnel']
  return Object.fromEntries(results.map((result, index) => [keys[index],
    result.status === 'fulfilled'
      ? { data: result.value.data.data, meta: result.value.data.meta, error: '' }
      : { data: null, error: getErrorMessage(result.reason) },
  ]))
}

// Share the request functions with both dashboard components; this provider does not store their results.
export function DashboardProvider({ children }) {
  return <DashboardContext.Provider value={{ getDashboard, getDashboardCharts, getDashboardRange, getCalendarEvents, saveCalendarEvent, deleteCalendarEvent }}>{children}</DashboardContext.Provider>
}

// Give dashboard components access to these functions and catch a missing provider early.
// eslint-disable-next-line react-refresh/only-export-components
export function useDashboard() {
  const context = useContext(DashboardContext)
  if (!context) throw new Error('useDashboard must be used inside DashboardProvider')
  return context
}
