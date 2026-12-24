import { createContext, useContext } from 'react'
import api from '../Api/api'

const SearchContext = createContext(null)

// Search the three categories; the backend handles matching and access to records.
async function searchCRM(query, types, signal) {
  const response = await api.get('/api/search', {
    params: { q: query, types, limit: 5 }, signal,
  })
  const data = response.data.data
  return { leads: data.leads || [], salons: data.salons || [], executives: data.executives || [] }
}

// Keep the request in context and the search display state in GlobalSearch.
export function SearchProvider({ children }) {
  return <SearchContext.Provider value={{ searchCRM }}>{children}</SearchContext.Provider>
}

// Read the API function supplied by SearchProvider.
// eslint-disable-next-line react-refresh/only-export-components
export function useSearch() {
  return useContext(SearchContext)
}
