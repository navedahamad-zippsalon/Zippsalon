// Finance API access: the page calls these functions through useFinance().
// The provider shares request functions; the page stores their results and controls the screen.
import { createContext, useContext } from 'react'
import api from '../Api/api'
import { getErrorMessage } from '../utils/apiErrors'

const FinanceContext = createContext(null)

// Fetch financial metrics, profit and loss, cash runway, and monthly summaries.
// Return each section as { data, meta, error } so one failed request does not hide successful sections.
async function getFinance(filters = {}, signal) {
  // Every section receives the same period selection and cache-refresh flag.
  const params = {
    granularity: filters.granularity,
    refresh: filters.refresh,
  }

  // Start the requests together and collect both successes and failures.
  const results = await Promise.allSettled([
    api.get('/api/v1/founder/finance/kpis', { params, signal }),
    api.get('/api/v1/founder/finance/pnl', { params, signal }),
    api.get('/api/v1/founder/finance/runway-projection', { params, signal }),
    api.get('/api/v1/founder/finance/summary', { params, signal }),
  ])
  // A cancelled request no longer belongs to the active page load; let the caller ignore it.
  if (signal?.aborted) return null
  // Match response positions to the section names used by the page.
  const keys = ['kpis', 'pnl', 'runway', 'summary']
  const sections = {}

  for (let index = 0; index < results.length; index++) {
    const result = results[index]
    const sectionName = keys[index]

    if (result.status === 'fulfilled') {
      // Axios wraps the backend response; the backend's data holds this section.
      const responseBody = result.value.data
      sections[sectionName] = {
        data: responseBody.data,
        meta: responseBody.meta,
        error: '',
      }
    } else {
      sections[sectionName] = {
        data: null,
        error: getErrorMessage(result.reason),
      }
    }
  }

  return sections
}

// Make these API functions available to descendants wrapped in FinanceProvider.
export function FinanceProvider({ children }) {
  return <FinanceContext.Provider value={{ getFinance }}>{children}</FinanceContext.Provider>
}

// Read this module's API functions; report a setup error if its provider is missing.
// eslint-disable-next-line react-refresh/only-export-components
export function useFinance() {
  const context = useContext(FinanceContext)
  if (!context) throw new Error('useFinance must be used inside FinanceProvider')
  return context
}
