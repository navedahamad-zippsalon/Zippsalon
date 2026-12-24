import LoadingSection from '../../component/LoadingSection'
import ButtonContent from '../../component/ButtonContent'
import toast from 'react-hot-toast'
import SearchableSelect from '../../component/SearchableSelect'
import { useEffect, useState, useRef } from 'react'
import { useAuth } from '../../context API/AuthContext'
import { useDashboard } from '../../context API/DashboardContext'
import LoadingSkeleton from '../../component/LoadingSkeleton'
import MetricCard from '../../component/MetricCard'
import Table from '../../component/Table'
import './DashboardHome.css'

// Format API numbers for display without changing the original data.
function formatValue(value, format) {
  const number = Number(value)
  if (format === 'currency') {
    return number.toLocaleString('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 })
  }
  return `${number.toLocaleString('en-IN', { maximumFractionDigits: 1 })}${format === 'percent' ? '%' : ''}`
}

// The same shared table displays the monthly revenue rows.
const revenueColumns = [
  { key: 'month', label: 'Month', rowHeader: true },
  { key: 'revenue', label: 'Revenue', render: (row) => formatValue((row.closed ?? row.revenue), 'currency') },
  { key: 'target', label: 'Target', render: (row) => formatValue(row.target, 'currency') },
  { key: 'achieved', label: 'Achieved', render: (row) => Number(row.target) > 0
    ? formatValue(row.attainmentPercent ?? (Number(row.closed ?? row.revenue) / Number(row.target) * 100), 'percent') : '\u2014' },
]

// A simple wrapper keeps section headings and spacing consistent.
function DashboardSection({ title, description, failed = false, children }) {
  return (
    <section className="dashboard-home-panel" aria-label={title}>
      <h2>{title}</h2>
      {description && <p className="dashboard-home-muted">{description}</p>}
      {failed ? <p role="alert">Unable to load this section. Use Refresh to retry.</p> : children}
    </section>
  )
}

// Load dashboard data when the page opens, the period changes, or Refresh is clicked.
function DashboardHome() {
  const { user, hasPermission, permissionsLoading, permissionsError, reloadPermissions } = useAuth()
  const { getDashboard } = useDashboard()
  const canRead = hasPermission('dashboard.read')
  const [range, setRange] = useState('mtd')
  const [pipelineCards, setPipelineCards] = useState([])
  const [revenueCards, setRevenueCards] = useState([])
  const [funnel, setFunnel] = useState([])
  const [revenue, setRevenue] = useState([])
  const [sources, setSources] = useState([])
  const [insights, setInsights] = useState([])
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [hasLoaded, setHasLoaded] = useState(false)
  const [loadedRange, setLoadedRange] = useState(null)
  const [failedSections, setFailedSections] = useState([])
  const [refreshCount, setRefreshCount] = useState(0)
  const manualRefresh = useRef(false)

  useEffect(() => {
    if (!canRead || permissionsLoading) return
    const showRefreshToast = manualRefresh.current
    manualRefresh.current = false
    const controller = new AbortController()

    async function loadDashboard() {
      setLoading(true)
      setError('')
      try {
        const data = await getDashboard(range, controller.signal)
        if (controller.signal.aborted) return
        // Failed sections show an error, never figures from an earlier response.
        setPipelineCards(data.pipelineCards ?? [])
        setRevenueCards(data.revenueCards ?? [])
        setFunnel(data.funnel ?? [])
        setRevenue(data.revenue ?? [])
        setSources(data.sources ?? [])
        setInsights(data.insights ?? [])
        setFailedSections(data.failedSections)
        setLoadedRange(range)
        setHasLoaded(true)
        if (showRefreshToast && data.failedSections.length === 0) toast.success('Dashboard updated successfully.')
        if (data.failedSections.length > 0) {
          const message = `Unable to refresh: ${data.failedSections.join(', ')}. Failed sections are hidden. Use Refresh to retry.`
          setError(message)
          toast.error(message, { id: 'DashboardHome-setError' })
        }
      } catch (error) {
        if (controller.signal.aborted) return
        const message = error.response?.data?.message || error.message || 'Unable to load dashboard.'
        console.log('Dashboard error:', message)
        setHasLoaded(false)
        setError(message)
        toast.error(message, { id: 'DashboardHome-setError' })
      } finally {
        if (!controller.signal.aborted) setLoading(false)
      }
    }

    loadDashboard()
    return () => controller.abort()
  }, [canRead, permissionsLoading, range, refreshCount, getDashboard])

  // Updating this counter runs the loading effect again.
  function refreshDashboard() {
    manualRefresh.current = true
    setRefreshCount((count) => count + 1)
  }

  if (permissionsLoading) return <div className="dashboard-home"><LoadingSkeleton label="Checking dashboard access" /></div>
  if (permissionsError) return <div className="dashboard-home dashboard-home-error" role="alert">
    <p>{permissionsError}</p><button type="button" onClick={reloadPermissions}>Retry permissions</button>
  </div>
  if (!canRead) return <p className="dashboard-home">You do not have permission to view the dashboard.</p>

  const targetLabel = ['FOUNDER', 'ADMIN', 'SALES_HEAD'].includes(user?.role)
    ? 'Corporate Target' : user?.role === 'REGIONAL_SALES_MANAGER' ? 'Territory Quota' : 'My Monthly Target'
  const largestStage = Math.max(1, ...funnel.map((row) => Number(row.count) || 0))
  const totalSources = sources.reduce((total, row) => total + Number(row.count), 0)
  const largestRevenue = Math.max(1, ...revenue.map((row) => Math.max(Number((row.closed ?? row.revenue)), Number(row.target))))
  const tones = ['blue', 'purple', 'orange', 'green']
  // Hide the old period immediately, including before the new effect starts.
  const hasCurrentData = hasLoaded && loadedRange === range

  return (
    <main className="dashboard-home">
      <header className="dashboard-home-header">
        <div><span className="analytics-eyebrow">WORKSPACE OVERVIEW</span><h1>Sales command center</h1><p>Your sales performance and pipeline at a glance.</p></div>
        <div className="dashboard-home-controls">
          <label htmlFor="dashboard-range">Period</label>
          <SearchableSelect id="dashboard-range" value={range} onChange={(event) => setRange(event.target.value)}>
            <option value="today">Today</option><option value="7d">Last 7 days</option>
            <option value="mtd">This month</option><option value="qtd">This quarter</option>
          </SearchableSelect>
          <button type="button" onClick={refreshDashboard} disabled={loading} aria-busy={Boolean(loading)}><ButtonContent loading={loading && hasCurrentData} label="Refreshing dashboard">Refresh</ButtonContent></button>
        </div>
      </header>

      <LoadingSection loading={loading && hasCurrentData} label="Refreshing dashboard">
      {loading && !hasCurrentData && <LoadingSkeleton label="Loading dashboard" />}
      {!loading && error && <p className="dashboard-home-error" role="alert">{error}</p>}

      {hasCurrentData && <>
      <DashboardSection title="Pipeline overview" failed={failedSections.includes('KPI cards')}>
        <div className="dashboard-home-kpis">
          {pipelineCards.map((card, index) => <MetricCard key={card.key} label={card.label} value={card.value} format={card.format} tone={tones[index % tones.length]} />)}
        </div>
      </DashboardSection>

      <DashboardSection title="Revenue overview" failed={failedSections.includes('KPI cards')}>
        <div className="dashboard-home-kpis">
          {revenueCards.map((card, index) => <MetricCard key={card.key} label={card.label} value={card.value} format={card.format} tone={tones[(index + 1) % tones.length]} />)}
        </div>
      </DashboardSection>

      <div className="dashboard-home-grid">
        <DashboardSection title="Conversion funnel" failed={failedSections.includes('Conversion funnel')} description="Track how leads progress through your sales pipeline.">
          {funnel.map((row) => <div className="dashboard-home-bar-row" key={row.stage}>
            <div className="dashboard-home-bar-label"><span>{row.stage}</span><b>{formatValue(row.count)} leads</b></div>
            <div className="dashboard-home-track" aria-hidden="true"><span style={{ width: `${row.count / largestStage * 100}%` }} /></div>
            <small>{formatValue(row.percentOfTotal ?? row.conversionRate, 'percent')} of created leads</small>
          </div>)}
        </DashboardSection>

        <DashboardSection title="Lead sources" failed={failedSections.includes('Lead sources')}>
          {sources.map((row) => {
            const percentage = totalSources > 0 ? Number(row.count) / totalSources * 100 : 0
            return <div className="dashboard-home-bar-row" key={row.source}>
              <div className="dashboard-home-bar-label"><span>{row.source}</span><b>{formatValue(row.count)} · {formatValue(percentage, 'percent')}</b></div>
              <div className="dashboard-home-track dashboard-home-source-track" aria-hidden="true"><span style={{ width: `${percentage}%` }} /></div>
            </div>
          })}
        </DashboardSection>

        <DashboardSection title="Revenue versus target" failed={failedSections.includes('Revenue versus target')} description="Monthly performance · Last 6 months">
          <div className="dashboard-chart-legend"><span><i />Revenue</span><span><i />{targetLabel}</span></div>
          <div className="dashboard-revenue-chart" aria-label="Monthly revenue and target chart">
            {revenue.map((row) => <div className="dashboard-revenue-month" key={row.month}>
              <div className="dashboard-revenue-bars">
                <span className="dashboard-revenue-bar" style={{ height: `${Number((row.closed ?? row.revenue)) / largestRevenue * 100}%` }} title={`Revenue: ${formatValue((row.closed ?? row.revenue), 'currency')}`} />
                <span className="dashboard-target-bar" style={{ height: `${Number(row.target) / largestRevenue * 100}%` }} title={`Target: ${formatValue(row.target, 'currency')}`} />
              </div><span>{row.month}</span>
            </div>)}
          </div>
          <Table columns={revenueColumns.map((column) => column.key === 'target' ? { ...column, label: targetLabel } : column)} rows={revenue} rowKey="month" minWidth={420}
            label="Monthly revenue compared with sales targets" emptyMessage="No revenue data for this period." />
        </DashboardSection>

        <DashboardSection title="Sales insights" failed={failedSections.includes('Sales insights')} description="Current alerts and opportunities across your workspace.">
          <div className="dashboard-home-insights">{insights.map((insight, index) => <article className="dashboard-home-insight" key={`${insight.type}-${index}`}>
            <span className={`dashboard-home-severity ${insight.severity === 'success' ? 'is-success' : ''}`}>{insight.severity || 'Info'}</span>
            <h3>{insight.title}</h3><p>{insight.detail}</p>
          </article>)}</div>
        </DashboardSection>
      </div>
      </>}
      </LoadingSection>
    </main>
  )
}

export default DashboardHome
