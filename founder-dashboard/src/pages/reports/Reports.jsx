import StatusBadge from '../../component/StatusBadge'
import { useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import { useReport } from '../../context API/ReportContext'
import Section from '../../component/Section'
import Table from '../../component/Table'
import { getErrorMessage } from '../../utils/apiErrors'
import { reportDownloadSchema } from '../../validation/formSchemas'

// Display one report's description, editable period, and supported download buttons.
// Keep its validation state local and pass valid download details to the parent page.
function ReportCard({ report, busy, onDownload }) {
  const [period, setPeriod] = useState(report.defaultPeriod || '')
  const [invalid, setInvalid] = useState(false)
  // Validate the period and file format before asking Reports to download the file.
  function handleDownload(format) {
    const result = reportDownloadSchema.safeParse({ period, format })
    setInvalid(!result.success)
    if (!result.success) return toast.error(result.error.issues[0].message)
    onDownload(report.type, result.data.period, result.data.format)
  }
  return <article className="report-card">
    <h3>{report.title}</h3><p>{report.description}</p>
    <label>Report period <span className="required-mark">*</span>
      <input aria-invalid={invalid} aria-required="true" value={period} onChange={(event) => { setPeriod(event.target.value); setInvalid(false) }} />
    </label>
    <div className="report-actions">{report.formats?.filter((format) => ['pdf', 'xlsx'].includes(format)).map((format) => <button type="button" key={format} disabled={busy} onClick={() => handleDownload(format)}>Download {format === 'xlsx' ? 'Excel' : 'PDF'}</button>)}</div>
  </article>
}

// Load the report catalogue and history, and manage one download at a time for the whole page.
function Reports() {
  const { getReport, downloadReport } = useReport()
  const [data, setData] = useState({})
  const [loading, setLoading] = useState(true)
  const [revision, setRevision] = useState(0)
  const [downloading, setDownloading] = useState('')
  // Fetch the catalogue on entry or refresh; ignore results from a cancelled load.
  useEffect(() => {
    const controller = new AbortController()
    // Store the catalogue result and finish loading only if this request is still active.
    async function load() {
      setLoading(true)
      const result = await getReport({ refresh: revision > 0 }, controller.signal)
      if (!controller.signal.aborted) { setData(result); setLoading(false) }
    }
    load()
    return () => controller.abort()
  }, [revision, getReport])

  // Request the file and use a temporary browser link to start the download.
  // Reject JSON responses, sanitize path separators in the filename, and report failures in a toast.
  async function handleDownload(type, period, format) {
    if (downloading) return
    setDownloading(type)
    try {
      const response = await downloadReport(type, period, format)
      if (response.data.type?.includes('json')) throw new Error('The server did not return a report file.')
      // Give the returned Blob a temporary URL that a browser download link can use.
      const url = URL.createObjectURL(response.data)
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = `zippsalon-${type}-${period}.${format}`.replaceAll('/', '-').replaceAll(String.fromCharCode(92), '-')
      document.body.append(anchor)
      anchor.click()
      anchor.remove()
      // Release the temporary file URL after the browser has had time to begin the download.
      setTimeout(() => URL.revokeObjectURL(url), 1000)
      toast.success('Report downloaded.')
    } catch (error) { toast.error(getErrorMessage(error)) }
    finally { setDownloading('') }
  }
  // Rerun catalogue loading with the backend refresh flag.
  function refresh() { setRevision((value) => value + 1) }
  // Unwrap the catalogue payload for report cards and the generation-history table.
  const catalogue = data.catalogue?.data
  return <>
    <div className="founder-page-head"><div><h1 className="founder-page-heading">Reports</h1><p className="founder-page-description">Download business reports and review generation history.</p></div>
      <button type="button" onClick={refresh} disabled={loading}>{loading ? 'Refreshing...' : 'Refresh'}</button>
    </div>
    {downloading && <p role="status">Preparing your download...</p>}
    <Section title="Report catalogue" result={data.catalogue} loading={loading} onRetry={refresh}>
      {catalogue?.catalogue?.length ? <div className="report-grid">{catalogue.catalogue.map((report) => <ReportCard key={report.type} report={report} busy={Boolean(downloading)} onDownload={handleDownload} />)}</div> : <p className="empty-state">No reports available.</p>}
    </Section>
    {catalogue && <Section title="Generation history" result={data.catalogue} loading={loading} onRetry={refresh}>
      <Table label="Report generation history" rowKey="jobId" rows={catalogue.history || []} columns={[
        { key: 'title', label: 'Report', rowHeader: true }, { key: 'period', label: 'Period' }, { key: 'format', label: 'Format' },
        { key: 'status', label: 'Status', render: (row) => <StatusBadge value={row.status} /> }, { key: 'createdAt', label: 'Created', render: (row) => new Date(row.createdAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) },
        { key: 'download', label: 'Download', render: (row) => row.status === 'done' && ['pdf', 'xlsx'].includes(row.format) ? <button type="button" disabled={Boolean(downloading)} onClick={() => handleDownload(row.type, row.period, row.format)}>Download</button> : '\u2014' },
      ]} />
    </Section>}
  </>
}
export default Reports
