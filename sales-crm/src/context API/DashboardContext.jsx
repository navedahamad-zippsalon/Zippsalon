import { createContext, useContext } from 'react'
import api from '../Api/api'

const DashboardContext = createContext(null)

// Fetch the five dashboard sections and return their incoming data.
async function getDashboard(range, signal) {
  // One failed section should not hide the other successful sections.
  const results = await Promise.allSettled([
    api.get('/api/dashboard/kpis', { params: { range }, signal }),
    api.get('/api/dashboard/funnel', { params: { range }, signal }),
    api.get('/api/dashboard/revenue-vs-target', { params: { months: 6 }, signal }),
    api.get('/api/dashboard/lead-sources', { params: { range }, signal }),
    api.get('/api/dashboard/insights', { signal }),
  ])
  const [kpis, funnel, revenue, sources, insights] = results.map((result) =>
    result.status === 'fulfilled' ? result.value : null
  )
  const sectionNames = ['KPI cards', 'Conversion funnel', 'Revenue versus target', 'Lead sources', 'Sales insights']
  const failedSections = sectionNames.filter((name, index) => results[index].status === 'rejected')

  return {
    pipelineCards: kpis ? kpis.data.data.pipeline : null,
    revenueCards: kpis ? kpis.data.data.revenue : null,
    funnel: funnel ? funnel.data.data : null,
    revenue: revenue ? revenue.data.data : null,
    sources: sources ? sources.data.data : null,
    insights: insights ? insights.data.data : null,
    failedSections,
  }
}

// Share API functions; the page owns loading, errors, filters, and displayed data.
export function DashboardProvider({ children }) {
  return <DashboardContext.Provider value={{ getDashboard }}>{children}</DashboardContext.Provider>
}

// Read the dashboard functions inside DashboardProvider.
// eslint-disable-next-line react-refresh/only-export-components
export function useDashboard() {
  const context = useContext(DashboardContext)
  if (!context) throw new Error('useDashboard must be used inside DashboardProvider')
  return context
}
