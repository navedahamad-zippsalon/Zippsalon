// Marketplace API access: the page calls these functions through useMarketplace().
// The provider shares request functions; the page stores their results and controls the screen.
import { createContext, useContext } from 'react'
import api from '../Api/api'
import { getErrorMessage } from '../utils/apiErrors'

const MarketplaceContext = createContext(null)

// Fetch marketplace metrics, sales trends, category shares, and vendor records.
// Return each section as { data, meta, error } so one failed request does not hide successful sections.
async function getMarketplace(filters = {}, signal) {
  // Start the requests together and collect both successes and failures.
  const results = await Promise.allSettled([
    api.get('/api/v1/founder/marketplace/kpis', { params: { range: filters.range, refresh: filters.refresh }, signal }),
    api.get('/api/v1/founder/marketplace/gmv-trend', { params: { refresh: filters.refresh }, signal }),
    api.get('/api/v1/founder/marketplace/categories', { params: { range: filters.range, refresh: filters.refresh }, signal }),
    api.get('/api/v1/founder/marketplace/vendors', { params: { range: filters.range, refresh: filters.refresh }, signal }),
  ])
  // A cancelled request no longer belongs to the active page load; let the caller ignore it.
  if (signal?.aborted) return null
  // Match response positions to the section names used by the page.
  const keys = ['kpis', 'gmv', 'categories', 'vendors']
  return Object.fromEntries(results.map((result, index) => [keys[index],
    result.status === 'fulfilled'
      ? { data: result.value.data.data, meta: result.value.data.meta, error: '' }
      : { data: null, error: getErrorMessage(result.reason) },
  ]))
}

// Make these API functions available to descendants wrapped in MarketplaceProvider.
export function MarketplaceProvider({ children }) {
  return <MarketplaceContext.Provider value={{ getMarketplace }}>{children}</MarketplaceContext.Provider>
}

// Read this module's API functions; report a setup error if its provider is missing.
// eslint-disable-next-line react-refresh/only-export-components
export function useMarketplace() {
  const context = useContext(MarketplaceContext)
  if (!context) throw new Error('useMarketplace must be used inside MarketplaceProvider')
  return context
}
