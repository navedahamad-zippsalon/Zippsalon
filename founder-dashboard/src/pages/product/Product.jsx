import { useEffect, useState } from 'react'
import Section from '../../component/Section'
import MetricGrid from '../../component/MetricGrid'
import TrendChart from '../../component/TrendChart'
import { formatValue } from '../../utils/formatters'
import { getErrorMessage } from '../../utils/apiErrors'
import { useProduct } from '../../context API/ProductContext'

// Display product metrics, active-user trends, booking channels, and engineering health.
// This page owns filters and screen state; useProduct supplies the API functions.
function Product() {
  const { getProduct } = useProduct()
  const [filters] = useState({})
  const [data, setData] = useState({})
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [revision, setRevision] = useState(0)
  

  // Load on entry and whenever the filters or refresh counter change.
  // Cancel the previous load during cleanup so an older response cannot replace newer results.
  useEffect(() => {
    const controller = new AbortController()
    // Show loading feedback, request the sections, and update state only while this load is active.
    async function load() {
      setLoading(true)
      setError('')
      try {
        const result = await getProduct({ ...filters, refresh: revision > 0 }, controller.signal)
        if (!controller.signal.aborted) setData(result)
      } catch (failure) {
        if (!controller.signal.aborted) setError(getErrorMessage(failure))
      } finally {
        if (!controller.signal.aborted) setLoading(false)
      }
    }
    load()
    return () => controller.abort()
  }, [filters, revision, getProduct])

  // Incrementing this counter reruns the effect and requests a backend cache refresh.
  function refresh() { setRevision((value) => value + 1) }
  

  // Render the controls, overview, and detailed sections from the latest state.
  // Each Section handles its own API error and retry; shared charts and tables display its data.
  return (
    <>
      <div className="founder-page-head">
        <div><h1 className="founder-page-heading">Product & Tech</h1>
          <p className="founder-page-description">User engagement, booking channels, and engineering health.</p></div>
        <div className="founder-filters">
          
          <button type="button" onClick={refresh} disabled={loading}>{loading ? 'Refreshing...' : 'Refresh'}</button>
        </div>
      </div>
      {error && <p role="alert" className="section-error">{error}</p>}
      
      <Section title="Product overview" result={data.kpis} loading={loading} onRetry={refresh}><MetricGrid items={data.kpis?.data} /></Section>
      <div className="founder-section-grid">
        <Section title="Daily and monthly active users" result={data.engagement} loading={loading} onRetry={refresh}><TrendChart title="Daily and monthly active users" data={data.engagement?.data} /></Section>
        <Section title="Bookings by channel" result={data.bookings} loading={loading} onRetry={refresh}><TrendChart type="bar" stacked title="Bookings by channel" data={data.bookings?.data} /></Section>
      </div>
      <Section title="Engineering health" result={data.health} loading={loading} onRetry={refresh}>
        <div className="health-grid">{[
          ['apiHealthPct', 'API health', 'percent'], ['uptimePct', 'Uptime', 'percent'],
          ['sprintProgressPct', 'Sprint completion', 'percent'], ['crashRatePct', 'Crash rate', 'percent'],
          ['release', 'Release'], ['criticalBugsOpen', 'Critical bugs'], ['appRating', 'App rating'], ['downloadsMtd', 'Downloads this month'],
        ].map(([key, label, unit]) => <div key={key}><span>{label}</span><strong>{key === 'release' ? data.health?.data?.[key] || '\u2014' : formatValue(data.health?.data?.[key], unit)}</strong></div>)}</div>
      </Section>
    </>
  )
}
export default Product
