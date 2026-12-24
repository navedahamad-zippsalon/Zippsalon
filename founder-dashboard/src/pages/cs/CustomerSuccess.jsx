import { useEffect, useState } from 'react'
import Section from '../../component/Section'
import Select from '../../component/Select'
import MetricGrid from '../../component/MetricGrid'
import Table from '../../component/Table'
import TrendChart from '../../component/TrendChart'
import { getErrorMessage } from '../../utils/apiErrors'
import { useCustomerSuccess } from '../../context API/CustomerSuccessContext'
import toast from 'react-hot-toast'

// Display customer metrics, satisfaction trends, support tickets, and low-health accounts.
// This page owns filters and screen state; useCustomerSuccess supplies the API functions.
function CustomerSuccess() {
  const { getCustomerSuccess, saveAccountAction } = useCustomerSuccess()
  const [filters] = useState({})
  const [data, setData] = useState({})
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [revision, setRevision] = useState(0)
  const [saving, setSaving] = useState('')

  // Load on entry and whenever the filters or refresh counter change.
  // Cancel the previous load during cleanup so an older response cannot replace newer results.
  useEffect(() => {
    const controller = new AbortController()
    // Show loading feedback, request the sections, and update state only while this load is active.
    async function load() {
      setLoading(true)
      setError('')
      try {
        const result = await getCustomerSuccess({ ...filters, refresh: revision > 0 }, controller.signal)
        if (!controller.signal.aborted) setData(result)
      } catch (failure) {
        if (!controller.signal.aborted) setError(getErrorMessage(failure))
      } finally {
        if (!controller.signal.aborted) setLoading(false)
      }
    }
    load()
    return () => controller.abort()
  }, [filters, revision, getCustomerSuccess])

  // Incrementing this counter reruns the effect and requests a backend cache refresh.
  function refresh() { setRevision((value) => value + 1) }
  
  // Save a changed follow-up selection and replace only that account's returned fields.
  // Keep the previous row if the request fails, and show the server error in a toast.
  async function handleAction(row, action) {
    if (saving || action === row.action) return
    setSaving(row.salonId)
    try {
      const updated = await saveAccountAction(row.salonId, action)
      setData((current) => ({ ...current, accounts: { ...current.accounts, data: current.accounts.data.map((item) => item.salonId === row.salonId ? { ...item, ...updated } : item) } }))
      toast.success('Follow-up saved.')
    } catch (failure) { toast.error(getErrorMessage(failure)) }
    finally { setSaving('') }
  }

  // Render the controls, overview, and detailed sections from the latest state.
  // Each Section handles its own API error and retry; shared charts and tables display its data.
  return (
    <>
      <div className="founder-page-head">
        <div><h1 className="founder-page-heading">Customer Success</h1>
          <p className="founder-page-description">Customer satisfaction, support performance, and account health.</p></div>
        <div className="founder-filters">
          
          <button type="button" onClick={refresh} disabled={loading}>{loading ? 'Refreshing...' : 'Refresh'}</button>
        </div>
      </div>
      {error && <p role="alert" className="section-error">{error}</p>}
      
      <Section title="Customer success overview" result={data.kpis} loading={loading} onRetry={refresh}><MetricGrid items={data.kpis?.data} /></Section>
      <div className="founder-section-grid">
        <Section title="Satisfaction trend" result={data.nps} loading={loading} onRetry={refresh}><TrendChart title="Satisfaction trend" data={data.nps?.data} /></Section>
        <Section title="Tickets and SLA breaches" result={data.tickets} loading={loading} onRetry={refresh}><TrendChart type="bar" title="Tickets and SLA breaches" data={data.tickets?.data} /></Section>
      </div>
      <Section title="Low health accounts" result={data.accounts} loading={loading} onRetry={refresh}>
        <Table label="Low health accounts" rowKey="salonId" rows={data.accounts?.data || []} refreshing={loading && Boolean(data.accounts)} columns={[
          { key: 'name', label: 'Salon', rowHeader: true }, { key: 'city', label: 'City' }, { key: 'healthScore', align: 'right', label: 'Health score' },
          { key: 'nps', align: 'right', label: 'Latest survey (0–10)' }, { key: 'renewalInDays', align: 'right', label: 'Renewal in days' },
          { key: 'action', label: 'Follow-up', render: (row) => <Select aria-label={`Follow-up for ${row.name}`} value={row.action || ''} disabled={saving === row.salonId || loading} onChange={(value) => handleAction(row, value)}>
            {!['Needs outreach', 'Call scheduled', 'Training assigned'].includes(row.action) && <option value={row.action || ''}>{row.action || 'Choose action'}</option>}
            <option value="Needs outreach">Needs outreach</option><option value="Call scheduled">Call scheduled</option><option value="Training assigned">Training assigned</option>
          </Select> },
        ]} />
      </Section>
    </>
  )
}
export default CustomerSuccess
