import { createContext, useContext } from 'react'
import api from '../Api/api'

const MeetingContext = createContext(null)
export function MeetingProvider({ children }) {
  const value = { getMeetings }
  return (
    <MeetingContext.Provider value={value}>
      {children}
    </MeetingContext.Provider>
  )
}

async function getMeetings(filters, signal) {
  const response = await api.get('/api/meetings', { params: filters, signal })
  const body = response.data
  if (!Array.isArray(body?.data)) throw new Error('The meetings response does not contain a list.')

  return {
    records: body.data,
    total: Number(body.meta?.total ?? body.total) || 0,
    pages: Math.max(1, Number(body.meta?.totalPages ?? body.pages) || 1),
  }
}

// Keep this context hook beside its provider.
// eslint-disable-next-line react-refresh/only-export-components
export function useMeetings() {
  const context = useContext(MeetingContext)

  if (context === null) {
    console.log('[useMeetings] MeetingProvider is missing')
    throw new Error('useMeetings must be used inside a MeetingProvider')
  }

  return context
}
