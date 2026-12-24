// Sales API access: the page calls these functions through useSales().
// The provider shares request functions; the page stores their results and controls the screen.
import { createContext, useContext } from 'react'
import api from '../Api/api'
import { getErrorMessage } from '../utils/apiErrors'

const SalesContext = createContext(null)

// Fetch sales metrics, funnel stages, forecast totals, and the executive leaderboard.
// Return each section as { data, meta, error } so one failed request does not hide successful sections.
async function getSales(filters = {}, signal) {
  // Start the requests together and collect both successes and failures.
  const results = await Promise.allSettled([
    api.get('/api/v1/founder/sales/kpis', { params: { period: filters.period, refresh: filters.refresh }, signal }),
    api.get('/api/v1/founder/sales/funnel', { params: { period: filters.period, refresh: filters.refresh }, signal }),
    api.get('/api/v1/founder/sales/forecast-vs-won', { params: { refresh: filters.refresh }, signal }),
    api.get('/api/v1/founder/sales/leaderboard', { params: { period: filters.period, refresh: filters.refresh }, signal }),
  ])
  // A cancelled request no longer belongs to the active page load; let the caller ignore it.
  if (signal?.aborted) return null
  // Match response positions to the section names used by the page.
  const keys = ['kpis', 'funnel', 'forecast', 'leaderboard']
  return Object.fromEntries(results.map((result, index) => [keys[index],
    result.status === 'fulfilled'
      ? { data: result.value.data.data, meta: result.value.data.meta, error: '' }
      : { data: null, error: getErrorMessage(result.reason) },
  ]))
}

// Make these API functions available to descendants wrapped in SalesProvider.
export function SalesProvider({ children }) {
  return <SalesContext.Provider value={{ getSales }}>{children}</SalesContext.Provider>
}

// Read this module's API functions; report a setup error if its provider is missing.
// eslint-disable-next-line react-refresh/only-export-components
export function useSales() {
  const context = useContext(SalesContext)
  if (!context) throw new Error('useSales must be used inside SalesProvider')
  return context
}
