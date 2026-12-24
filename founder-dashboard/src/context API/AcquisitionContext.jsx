// Acquisition API access: the page calls these functions through useAcquisition().
// The provider shares request functions; the page stores their results and controls the screen.
import { createContext, useContext } from 'react'
import api from '../Api/api'
import { getErrorMessage } from '../utils/apiErrors'

const AcquisitionContext = createContext(null)

// Fetch onboarding metrics, stage counts, time targets, and the filtered salon list.
// Return each section as { data, meta, error } so one failed request does not hide successful sections.
async function getAcquisition(filters = {}, signal) {
  // Start the requests together and collect both successes and failures.
  const results = await Promise.allSettled([
    api.get('/api/v1/founder/acquisition/kpis', { params: { refresh: filters.refresh }, signal }),
    api.get('/api/v1/founder/acquisition/funnel', { params: { refresh: filters.refresh }, signal }),
    api.get('/api/v1/founder/acquisition/onboarding-time', { params: { refresh: filters.refresh }, signal }),
    // The backend filters salons and returns one page of up to 20 records plus pagination metadata.
    api.get('/api/v1/founder/acquisition/salons', { params: { stage: filters.stage || undefined, status: filters.status || undefined, city: filters.city || undefined, page: filters.page, limit: 20, refresh: filters.refresh }, signal }),
  ])
  // A cancelled request no longer belongs to the active page load; let the caller ignore it.
  if (signal?.aborted) return null
  // Match response positions to the section names used by the page.
  const keys = ['kpis', 'funnel', 'onboarding', 'salons']
  return Object.fromEntries(results.map((result, index) => [keys[index],
    result.status === 'fulfilled'
      ? { data: result.value.data.data, meta: result.value.data.meta, error: '' }
      : { data: null, error: getErrorMessage(result.reason) },
  ]))
}

// Save approval for one salon and return the server's updated record to the page.
async function decideAcquisition(id, decision, reason) {
  const response = await api.put(`/api/v1/founder/acquisition/salons/${encodeURIComponent(id)}/qc`, { decision, reason })
  return response.data.data
}

async function getQcSubmission(id, signal) {
  const response = await api.get(`/api/v1/founder/acquisition/qc-submissions/${encodeURIComponent(id)}`, { params: { refresh: true }, signal })
  return response.data.data
}

// Make these API functions available to descendants wrapped in AcquisitionProvider.
export function AcquisitionProvider({ children }) {
  return <AcquisitionContext.Provider value={{ getAcquisition, decideAcquisition, getQcSubmission }}>{children}</AcquisitionContext.Provider>
}

// Read this module's API functions; report a setup error if its provider is missing.
// eslint-disable-next-line react-refresh/only-export-components
export function useAcquisition() {
  const context = useContext(AcquisitionContext)
  if (!context) throw new Error('useAcquisition must be used inside AcquisitionProvider')
  return context
}
