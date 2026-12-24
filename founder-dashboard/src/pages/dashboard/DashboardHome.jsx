import DataChart from '../../component/DataChart'
import DashboardCalendar from './DashboardCalendar'
import { useEffect, useRef, useState } from 'react'
import { useDashboard } from '../../context API/DashboardContext'
import Section from '../../component/Section'
import Select from '../../component/Select'
import MetricGrid from '../../component/MetricGrid'
import TrendChart from '../../component/TrendChart'
import { getErrorMessage } from '../../utils/apiErrors'
import { formatValue } from '../../utils/formatters'
import { normalizeDashboardKpis } from '../../utils/dashboardData'

// Group known KPI keys into business topics. Unlisted keys appear under Other metrics.
const metricGroups = [
  { title: 'Daily performance', keys: ['revenue_today', 'bookings_today', 'gmv_today', 'new_salons_today', 'new_customers_today', 'renewals_today'] },
  { title: 'Growth & runway', keys: ['mrr', 'arr', 'burn_rate', 'cash_in_bank', 'cash_runway_months', 'outstanding_payments'] },
  { title: 'Platform health', keys: ['active_salons', 'inactive_salons', 'pending_go_live', 'trial_users', 'conversion_rate', 'customer_retention'] },
]
const groupedMetricKeys = new Set(metricGroups.flatMap((group) => group.keys))

// Build the main dashboard from API results: KPIs, charts, insights, alerts, and calendar.
// State changes trigger React to redraw the affected sections.
function DashboardHome() {
  const { getDashboard, getDashboardRange } = useDashboard()
  const [range, setRange] = useState('today')
  const [data, setData] = useState({})
  const [loading, setLoading] = useState(true)
  const [revision, setRevision] = useState(0)
  // Remember the last completed range without triggering a render when this reference changes.
  const selection = useRef({ loaded: false, range: 'today' })

  // Load when the page opens, the range changes, or Refresh is clicked.
  // Abort the previous load on cleanup and check the signal before writing its results into state.
  useEffect(() => {
    const controller = new AbortController()
    // Choose a full dashboard load or a smaller range-only request, then update the displayed results.
    async function load() {
      setLoading(true)
      try {
        // After the first load, a range change only affects KPIs, revenue mix, and the sales funnel.
        const rangeOnly = selection.current.loaded && selection.current.range !== range
        if (rangeOnly) {
          const result = await getDashboardRange({ range, refresh: revision > 0 }, controller.signal)
          if (controller.signal.aborted) return
          // Preserve unrelated sections and keep the previous KPIs if their replacement request failed.
          setData((current) => ({ ...current, mix: result.mix, funnel: result.funnel,
            summary: { ...current.summary, error: result.kpis.error, meta: result.kpis.meta,
              data: { ...current.summary?.data, kpis: result.kpis.error ? current.summary?.data?.kpis : result.kpis.data } },
          }))
        } else {
          const summary = await getDashboard({ range, refresh: revision > 0 }, controller.signal)
          if (controller.signal.aborted) return
          setData((current) => ({ ...current, ...summary }))
        }
        selection.current = { loaded: true, range }
      } catch (error) {
        if (!controller.signal.aborted) setData({ summary: { data: null, error: getErrorMessage(error) } })
      } finally {
        if (!controller.signal.aborted) setLoading(false)
      }
    }
    load()
    return () => controller.abort()
  }, [range, revision, getDashboard, getDashboardRange])

  // Rerun loading with the same range and request fresh backend data.
  function refresh() {
    setRevision((value) => value + 1)
  }
  const summary = data.summary?.data
  // Flatten either grouped or list-shaped KPI data before filtering it into display groups.
  const metrics = normalizeDashboardKpis(summary?.kpis)
  const otherMetrics = metrics.filter((item) => !groupedMetricKeys.has(item.key))

  // Show grouped metrics first, then trends and insights, followed by the calendar and pipeline.
  // Section receives each request result so its loading and retry feedback stays with that content.
  return (
    <div className="dashboard-home">
      <div className="founder-page-head">
        <div><h1 className="founder-page-heading">Dashboard</h1><p className="founder-page-description">Revenue, growth, platform health, and business performance.</p></div>
        <div className="founder-filters">
          <Select aria-label="Dashboard date range" value={range} disabled={loading} onChange={(value) => setRange(value)}>
            <option value="today">Today</option><option value="7d">Last 7 days</option><option value="30d">Last 30 days</option><option value="qtd">Quarter to date</option>
          </Select>
          <button type="button" onClick={refresh} disabled={loading}>{loading ? 'Refreshing...' : 'Refresh'}</button>
        </div>
      </div>
      <div className="dashboard-overview">
      <Section title="Business overview" result={data.summary} loading={loading} onRetry={refresh}>
        {metricGroups.map((group) => {
          const items = metrics.filter((item) => group.keys.includes(item.key))
          return items.length > 0 && <section className="dashboard-metric-group" key={group.title} aria-label={group.title}>
            <h3 className="dashboard-group-title">{group.title === 'Daily performance' && range !== 'today' ? 'Period performance' : group.title}</h3>
            <MetricGrid items={items} />
          </section>
        })}
        {otherMetrics.length > 0 && <section className="dashboard-metric-group" aria-label="Other metrics"><h3 className="dashboard-group-title">Other metrics</h3><MetricGrid items={otherMetrics} /></section>}
        {metrics.length === 0 && <p className="empty-state">No metrics for this period.</p>}
        {data.summary?.meta?.asOf && <p className="data-updated">Updated {new Date(data.summary.meta.asOf).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST</p>}
      </Section>
      </div>
      <div className="dashboard-performance-layout">
        <div className="dashboard-chart-column">
          <Section title="Revenue versus target" result={data.revenue} loading={loading} onRetry={refresh}>
            <TrendChart type="bar" title="Revenue versus target" data={data.revenue?.data} unit="INR" />
          </Section>
          <div className="dashboard-trend-pair">
            {[['mrr', 'Monthly recurring revenue', 'INR'], ['growth', 'Salon and customer growth', 'count']].map(([key, title, unit]) => <Section key={key} title={title} result={data[key]} loading={loading} onRetry={refresh}><TrendChart title={title} data={data[key]?.data} unit={unit} /></Section>)}
          </div>
          <Section title="Revenue mix" result={data.mix} loading={loading} onRetry={refresh}>
            <DataChart title="Revenue mix" type="doughnut" unit="INR" series={[{ key: 'amount', align: 'right', label: 'Revenue' }]} rowKey="key" rows={data.mix?.data?.items || []} columns={[
              { key: 'label', label: 'Source' }, { key: 'amount', align: 'right', label: 'Revenue', render: (row) => formatValue(row.amount, 'INR') },
              { key: 'pct', align: 'right', label: 'Share', render: (row) => formatValue(row.pct, 'percent') },
            ]} />
          </Section>
        </div>
        <aside className="dashboard-insights-column" aria-label="Business insights and operational alerts">
        <Section title="Business insights" result={data.summary} loading={loading} onRetry={refresh}>
          {summary?.insights?.length ? summary.insights.map((item) => <article className="insight-item" key={item.id}><h3>{item.title}</h3><p>{item.detail}</p></article>) : <p className="empty-state">No business insights available.</p>}
        </Section>
        <Section title="Operational alerts" result={data.summary} loading={loading} onRetry={refresh}>
          {summary?.alerts?.length ? summary.alerts.map((item) => <article className="insight-item" key={item.id}><span className="alert-severity">{item.severity}</span><h3>{item.title}</h3><p>{item.subtitle}</p></article>) : <p className="empty-state">No open operational alerts.</p>}
        </Section>
        </aside>
      </div>
      <DashboardCalendar />
      <section className="dashboard-pipeline" aria-labelledby="dashboard-pipeline-title">
        <h2 id="dashboard-pipeline-title" className="dashboard-group-title">Sales pipeline & renewal forecast</h2>
        <div className="dashboard-pipeline-grid">
          <Section title="Sales funnel" result={data.funnel} loading={loading} onRetry={refresh}>
            <DataChart title="Quarterly sales funnel" horizontal categoryLabel="Stage" series={[{ key: 'count', align: 'right', label: 'Leads' }]} rowKey="key" rows={data.funnel?.data?.stages || []} columns={[
              { key: 'label', label: 'Stage' }, { key: 'count', align: 'right', label: 'Leads' }, { key: 'pctOfTop', align: 'right', label: 'Conversion', render: (row) => formatValue(row.pctOfTop, 'percent') },
            ]} />
          </Section>
          <Section title="Renewal forecast" result={data.renewals} loading={loading} onRetry={refresh}>
            <DataChart title="Renewal forecast" categoryKey="bucket" categoryLabel="Due within" series={[{ key: 'count', align: 'right', label: 'Renewals' }]} rowKey="bucket" rows={data.renewals?.data || []} columns={[
              { key: 'bucket', label: 'Due within' }, { key: 'count', align: 'right', label: 'Renewals' }, { key: 'value', align: 'right', label: 'Value', render: (row) => formatValue(row.value, 'INR') },
            ]} />
          </Section>
        </div>
      </section>
    </div>
  )
}
export default DashboardHome
