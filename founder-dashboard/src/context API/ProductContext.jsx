// Product API access: the page calls these functions through useProduct().
// The provider shares request functions; the page stores their results and controls the screen.
import { createContext, useContext } from 'react'
import api from '../Api/api'
import { getErrorMessage } from '../utils/apiErrors'

const ProductContext = createContext(null)

// Fetch product metrics, active-user trends, booking channels, and engineering health.
// Return each section as { data, meta, error } so one failed request does not hide successful sections.
async function getProduct(filters = {}, signal) {
  // Start the requests together and collect both successes and failures.
  const results = await Promise.allSettled([
    api.get('/api/v1/founder/product/kpis', { params: { refresh: filters.refresh }, signal }),
    api.get('/api/v1/founder/product/dau-mau', { params: { refresh: filters.refresh }, signal }),
    api.get('/api/v1/founder/product/bookings-split', { params: { refresh: filters.refresh }, signal }),
    api.get('/api/v1/founder/product/engineering-health', { params: { refresh: filters.refresh }, signal }),
  ])
  // A cancelled request no longer belongs to the active page load; let the caller ignore it.
  if (signal?.aborted) return null
  // Match response positions to the section names used by the page.
  const keys = ['kpis', 'engagement', 'bookings', 'health']
  return Object.fromEntries(results.map((result, index) => [keys[index],
    result.status === 'fulfilled'
      ? { data: result.value.data.data, meta: result.value.data.meta, error: '' }
      : { data: null, error: getErrorMessage(result.reason) },
  ]))
}

// Make these API functions available to descendants wrapped in ProductProvider.
export function ProductProvider({ children }) {
  return <ProductContext.Provider value={{ getProduct }}>{children}</ProductContext.Provider>
}

// Read this module's API functions; report a setup error if its provider is missing.
// eslint-disable-next-line react-refresh/only-export-components
export function useProduct() {
  const context = useContext(ProductContext)
  if (!context) throw new Error('useProduct must be used inside ProductProvider')
  return context
}
