import ButtonContent from '../../component/ButtonContent'
import toast from 'react-hot-toast'
import SearchableSelect from '../../component/SearchableSelect'
import { useEffect, useState, useRef } from 'react'
import { useAuth } from '../../context API/AuthContext'
import { useReports } from '../../context API/ReportContext'
import LoadingSkeleton from '../../component/LoadingSkeleton'
import MetricCard from '../../component/MetricCard'
import ReportBreakdown from './ReportBreakdown'
import ReportActions from './ReportActions'
import './Reports.css'

const cityColumns = [
  { key: 'city', label: 'City' },
  { key: 'revenue', label: 'Revenue', render: (row) => Number(row.revenue).toLocaleString('en-IN', { style: 'currency', currency: 'INR' }) },
]
const reasonColumns = [
  { key: 'reason', label: 'Lost reason' },
  { key: 'count', label: 'Lost deals' },
]

// Load the breakdowns and pass incoming records to the reusable table component.
function Reports() {
  const { hasPermission, permissionsLoading, permissionsError, reloadPermissions } = useAuth()
  const { getReports } = useReports()
  const canRead = hasPermission('reports.read')
  const [range, setRange] = useState('mtd')
  const [cityRevenue, setCityRevenue] = useState([])
  const [lostReasons, setLostReasons] = useState([])
  const [loading, setLoading] = useState(true)
  const [hasLoaded, setHasLoaded] = useState(false)
  const [error, setError] = useState('')
  const [refreshCount, setRefreshCount] = useState(0)
  const manualRefresh = useRef(false)

  useEffect(() => {
    if (!canRead || permissionsLoading) return
    const showRefreshToast = manualRefresh.current
    manualRefresh.current = false
    const controller = new AbortController()

    async function loadReports() {
      setLoading(true)
      setError('')
      try {
        const data = await getReports(range, controller.signal)
        if (controller.signal.aborted) return
        setCityRevenue(data.cityRevenue)
        setLostReasons(data.lostReasons)
        setHasLoaded(true)
        if (showRefreshToast) toast.success('Reports updated successfully.')
      } catch (error) {
        if (controller.signal.aborted) return
        const message = error.response?.data?.message || error.message || 'Unable to load reports.'
        console.log('Reports error:', message)
        setError(message)
        toast.error(message, { id: 'Reports-setError' })
      } finally {
        if (!controller.signal.aborted) setLoading(false)
      }
    }

    loadReports()
    return () => controller.abort()
  }, [canRead, permissionsLoading, range, refreshCount, getReports])

  // A new counter value reloads the currently selected period.
  function refreshReports() {
    manualRefresh.current = true
    setRefreshCount((count) => count + 1)
  }

  if (permissionsLoading) return <div className="reports-page"><LoadingSkeleton label="Checking report access" /></div>
  if (permissionsError) return <div className="reports-page reports-error" role="alert">
    <p>{permissionsError}</p><button type="button" onClick={reloadPermissions}>Retry permissions</button>
  </div>
  if (!canRead) return <p className="reports-page">You do not have permission to view reports.</p>

  const totalRevenue = cityRevenue.reduce((total, row) => total + Number(row.revenue), 0)
  const totalLost = lostReasons.reduce((total, row) => total + Number(row.count), 0)

  return (
    <main className="reports-page">
      <header className="reports-header">
        <div><span className="reports-eyebrow">SALES INTELLIGENCE</span><h1>Reports &amp; analytics</h1><p className="reports-description">Review sales results and share reports with your team.</p></div>
        <div className="reports-controls">
          <label htmlFor="reports-range">Period</label>
          <SearchableSelect id="reports-range" value={range} onChange={(event) => setRange(event.target.value)}>
            <option value="today">Today</option><option value="7d">Last 7 days</option>
            <option value="mtd">This month</option><option value="qtd">This quarter</option>
          </SearchableSelect>
          <button type="button" onClick={refreshReports} disabled={loading} aria-busy={Boolean(loading)}><ButtonContent loading={loading && hasLoaded} label="Refreshing reports">Refresh</ButtonContent></button>
        </div>
      </header>
      {hasLoaded && <div className="reports-summary">
        <MetricCard label="Revenue by city" value={totalRevenue} format="currency" tone="purple" note="Total across the cities below" />
        <MetricCard label="Cities represented" value={cityRevenue.length} tone="blue" note="Cities in this report" />
        <MetricCard label="Lost opportunities" value={totalLost} tone="orange" note="Total across the reasons below" />
        <MetricCard label="Lost reason categories" value={lostReasons.length} tone="green" note="Reasons in this report" />
      </div>}
      {error && <div className="reports-error" role="alert"><p>{error}</p>
        <button type="button" onClick={refreshReports}>Retry</button>
      </div>}
      <div className="reports-grid">
        <ReportBreakdown title="City revenue" columns={cityColumns} rows={cityRevenue} rowKey="city" valueKey="revenue" loading={loading && !hasLoaded} refreshing={loading && hasLoaded} />
        <ReportBreakdown title="Lost reasons" columns={reasonColumns} rows={lostReasons} rowKey="reason" valueKey="count" loading={loading && !hasLoaded} refreshing={loading && hasLoaded} />
      </div>
      <ReportActions range={range} />
    </main>
  )
}

export default Reports
