import { createContext, useCallback, useContext } from 'react'
import api from '../Api/api'

const QualityContext = createContext(null)

// QC requests do not grant access to the normal lead directory or its write helpers.
export function QualityProvider({ children }) {
  const getSubmissions = useCallback(async (filters, signal) => {
    const response = await api.get('/api/qc', { params: filters, signal })
    return response.data
  }, [])

  const getSubmission = useCallback(async (id, signal) => {
    const response = await api.get(`/api/qc/${encodeURIComponent(id)}`, { signal })
    return response.data.data
  }, [])

  async function decideSubmission(id, decision, reason) {
    const response = await api.put(`/api/qc/${encodeURIComponent(id)}/decision`, { decision, reason })
    return response.data.data
  }

  async function changeOnboardingStage(salonId, stage, expectedStage) {
    const response = await api.put(`/api/qc/salons/${encodeURIComponent(salonId)}/stage`, { stage, expectedStage })
    return response.data.data
  }

  return <QualityContext.Provider value={{ getSubmissions, getSubmission, decideSubmission, changeOnboardingStage }}>{children}</QualityContext.Provider>
}

// eslint-disable-next-line react-refresh/only-export-components
export function useQuality() {
  const context = useContext(QualityContext)
  if (!context) throw new Error('useQuality must be used inside QualityProvider')
  return context
}
