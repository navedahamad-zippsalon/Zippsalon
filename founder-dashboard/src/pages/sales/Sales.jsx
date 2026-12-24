import DataChart from '../../component/DataChart'
import { useEffect, useState } from 'react'
import Section from '../../component/Section'
import Select from '../../component/Select'
import MetricGrid from '../../component/MetricGrid'
import Table from '../../component/Table'
import TrendChart from '../../component/TrendChart'
import { formatValue } from '../../utils/formatters'
import { getErrorMessage } from '../../utils/apiErrors'
import { useSales } from '../../context API/SalesContext'

// Display sales metrics, funnel stages, forecast totals, and the executive leaderboard.
// This page owns filters and screen state; useSales supplies the API functions.
function Sales() {
  const { getSales } = useSales()
  const [filters, setFilters] = useState({ period: 'quarter' })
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
        const result = await getSales({ ...filters, refresh: revision > 0 }, controller.signal)
        if (!controller.signal.aborted) setData(result)
      } catch (failure) {
        if (!controller.signal.aborted) setError(getErrorMessage(failure))
      } finally {
        if (!controller.signal.aborted) setLoading(false)
      }
    }
    load()
    return () => controller.abort()
  }, [filters, revision, getSales])

  // Incrementing this counter reruns the effect and requests a backend cache refresh.
  function refresh() { setRevision((value) => value + 1) }
  

  // Render the controls, overview, and detailed sections from the latest state.
  // Each Section handles its own API error and retry; shared charts and tables display its data.
  return (
    <>
      <div className="founder-page-head">
        <div><h1 className="founder-page-heading">Sales</h1>
          <p className="founder-page-description">Pipeline conversion, revenue forecast, and executive performance.</p></div>
        <div className="founder-filters">
          <Select aria-label="Sales period" value={filters.period} onChange={(value) => setFilters({ period: value })}>
            <option value="month">This month</option><option value="quarter">This quarter</option>
            <option value="last-quarter">Last quarter</option><option value="ytd">Year to date</option>
          </Select>
          <button type="button" onClick={refresh} disabled={loading}>{loading ? 'Refreshing...' : 'Refresh'}</button>
        </div>
      </div>
      {error && <p role="alert" className="section-error">{error}</p>}
      
      <Section title="Sales overview" result={data.kpis} loading={loading} onRetry={refresh}><MetricGrid items={data.kpis?.data} /></Section>
      <div className="founder-section-grid">
        <Section title="Sales funnel" result={data.funnel} loading={loading} onRetry={refresh}>
          <DataChart title="Sales funnel" horizontal categoryLabel="Stage" series={[{ key: 'count', align: 'right', label: 'Leads' }]} rowKey="key" rows={data.funnel?.data?.stages || []} columns={[
            { key: 'label', label: 'Stage' }, { key: 'count', align: 'right', label: 'Leads' },
            { key: 'pctOfTop', align: 'right', label: 'Conversion', render: (row) => formatValue(row.pctOfTop, 'percent') },
          ]} />
        </Section>
        <Section title="Forecast versus closed-won — last 6 months" result={data.forecast} loading={loading} onRetry={refresh}>
          <TrendChart title="Forecast versus closed-won — last 6 months" data={data.forecast?.data} unit="INR" />
        </Section>
      </div>
      <Section title="Executive leaderboard" result={data.leaderboard} loading={loading} onRetry={refresh}>
        <Table label="Executive leaderboard" rowKey="userId" rows={data.leaderboard?.data || []} columns={[
          { key: 'rank', align: 'right', label: 'Rank' }, { key: 'name', label: 'Executive', rowHeader: true },
          { key: 'region', label: 'Region' }, { key: 'dealsWon', align: 'right', label: 'Deals won' },
          { key: 'revenue', align: 'right', label: 'Revenue', render: (row) => formatValue(row.revenue, 'INR') },
          { key: 'quotaAttainmentPct', align: 'right', label: 'Quota attainment', render: (row) => <><span>{formatValue(row.quotaAttainmentPct, 'percent')}</span><progress max="100" value={Math.min(100, Math.max(0, row.quotaAttainmentPct))} /></> },
        ]} />
      </Section>
    </>
  )
}
export default Sales
