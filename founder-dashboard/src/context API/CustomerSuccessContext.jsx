// CustomerSuccess API access: the page calls these functions through useCustomerSuccess().
// The provider shares request functions; the page stores their results and controls the screen.
import { createContext, useContext } from 'react'
import api from '../Api/api'
import { getErrorMessage } from '../utils/apiErrors'

const CustomerSuccessContext = createContext(null)

// Fetch customer metrics, satisfaction trends, support tickets, and low-health accounts.
// Return each section as { data, meta, error } so one failed request does not hide successful sections.
async function getCustomerSuccess(filters = {}, signal) {
  // Start the requests together and collect both successes and failures.
  const results = await Promise.allSettled([
    api.get('/api/v1/founder/cs/kpis', { params: { refresh: filters.refresh }, signal }),
    api.get('/api/v1/founder/cs/nps-trend', { params: { refresh: filters.refresh }, signal }),
    api.get('/api/v1/founder/cs/tickets-trend', { params: { refresh: filters.refresh }, signal }),
    api.get('/api/v1/founder/cs/low-health-accounts', { params: { refresh: filters.refresh }, signal }),
  ])
  // A cancelled request no longer belongs to the active page load; let the caller ignore it.
  if (signal?.aborted) return null
  // Match response positions to the section names used by the page.
  const keys = ['kpis', 'nps', 'tickets', 'accounts']
  return Object.fromEntries(results.map((result, index) => [keys[index],
    result.status === 'fulfilled'
      ? { data: result.value.data.data, meta: result.value.data.meta, error: '' }
      : { data: null, error: getErrorMessage(result.reason) },
  ]))
}

// Save the chosen follow-up for one account; the page uses the returned fields to update its row.
async function saveAccountAction(id, action) {
  const response = await api.put(`/api/v1/founder/cs/accounts/${encodeURIComponent(id)}/action`, { action })
  return response.data.data
}

// Make these API functions available to descendants wrapped in CustomerSuccessProvider.
export function CustomerSuccessProvider({ children }) {
  return <CustomerSuccessContext.Provider value={{ getCustomerSuccess, saveAccountAction }}>{children}</CustomerSuccessContext.Provider>
}

// Read this module's API functions; report a setup error if its provider is missing.
// eslint-disable-next-line react-refresh/only-export-components
export function useCustomerSuccess() {
  const context = useContext(CustomerSuccessContext)
  if (!context) throw new Error('useCustomerSuccess must be used inside CustomerSuccessProvider')
  return context
}
