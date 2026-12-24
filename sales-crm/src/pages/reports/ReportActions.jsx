import ButtonContent from '../../component/ButtonContent'
import { reportEmailSchema, reportOptionsSchema } from '../../validation/formSchemas'
import toast from 'react-hot-toast'

import SearchableSelect from '../../component/SearchableSelect'
import { getRoleRank } from '../../utils/hierarchy'
import { getApiErrorMessage } from '../../utils/apiErrors'
import { useState } from 'react'
import { useAuth } from '../../context API/AuthContext'
import { useReports } from '../../context API/ReportContext'

// Downloads return blobs, so their error messages may also arrive as a blob.
async function getReportError(error) {
  let data = error.response?.data
  if (data instanceof Blob) {
    try {
      data = JSON.parse(await data.text())
    } catch {
      data = null
    }
  }
  const message = getApiErrorMessage({ ...error, message: error.message, response: { ...error.response, data } }, 'Unable to complete the report request.')
  console.log('Reports error:', message)
  return message
}

// Keep action fields and progress here; the parent supplies the selected period.
function ReportActions({ range }) {
  const { user, hasPermission } = useAuth()
  const { downloadReport, emailReport } = useReports()
  const canDownload = hasPermission('reports.download')
  const canUseExecutiveReport = getRoleRank(user) >= 60
  const canEmail = hasPermission('reports.email')
  const [type, setType] = useState('weekly')
  const [format, setFormat] = useState('pdf')
  const [recipients, setRecipients] = useState('')
  const [downloading, setDownloading] = useState(false)
  const [sending, setSending] = useState(false)

  // Request the file, click a temporary download link, then clean up its URL.
  async function handleDownload() {
    if (downloading || !canDownload) return
    if (type === 'executive-performance' && !canUseExecutiveReport) {
      toast.error('Executive performance reports are restricted to management.')
      return
    }
    const validation = reportOptionsSchema.safeParse({ type, format, range })
    if (!validation.success) {
      toast.error(validation.error.issues[0].message)
      return
    }
    setDownloading(true)

    try {
      const file = await downloadReport(type, format, range)
      const url = URL.createObjectURL(file)
      const link = document.createElement('a')
      link.href = url
      link.download = `zippsalon-${type}-${range}.${format}`
      document.body.appendChild(link)
      link.click()
      link.remove()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
      toast.success('Report download started.')
    } catch (error) {
      toast.error(await getReportError(error))
    } finally {
      setDownloading(false)
    }
  }

  // Split comma-separated recipients, check the addresses, and send the request.
  async function handleEmail(event) {
    event.preventDefault()
    if (sending || !canEmail) return
    if (type === 'executive-performance' && !canUseExecutiveReport) {
      toast.error('Executive performance reports are restricted to management.')
      return
    }

    const optionsValidation = reportOptionsSchema.safeParse({ type, format, range })
    if (!optionsValidation.success) {
      toast.error(optionsValidation.error.issues[0].message)
      return
    }

    const validation = reportEmailSchema.safeParse({ recipients })
    if (!validation.success) {
      toast.error(validation.error.issues[0].message)
      return
    }

    setSending(true)
    try {
      await emailReport({ type, range, format, recipients: validation.data.recipients })
      toast.success('Report email request completed successfully.')
    } catch (error) {
      toast.error(await getReportError(error))
    } finally {
      setSending(false)
    }
  }

  if (!canDownload && !canEmail) return null

  return (
    <section className="reports-panel reports-actions" aria-labelledby="report-actions-title">
      <h2 id="report-actions-title">Download or email a report</h2>
      <p className="reports-description">Uses the period selected above.</p>
      <form noValidate onSubmit={handleEmail}>
        <fieldset>
          <legend className="sr-only">Report options</legend>
          <div className="reports-fields">
            <label htmlFor="report-type">Report type
              <SearchableSelect id="report-type" value={type} onChange={(event) => setType(event.target.value)}>
                <option value="daily">Daily performance</option>
                <option value="weekly">Weekly pipeline</option>
                {canUseExecutiveReport && <option value="executive-performance">Executive performance</option>}
                <option value="lost-reason">Lost reasons</option>
              </SearchableSelect>
            </label>
            <label htmlFor="report-format">Format
              <SearchableSelect id="report-format" value={format} onChange={(event) => setFormat(event.target.value)}>
                <option value="pdf">PDF</option><option value="xlsx">Excel</option>
              </SearchableSelect>
            </label>
          </div>
          {canDownload && <button type="button" onClick={handleDownload} disabled={downloading} aria-busy={Boolean(downloading)}>
            <ButtonContent loading={downloading} label="Downloading">Download report</ButtonContent>
          </button>}
          {canEmail && <div className="reports-email">
            <label htmlFor="report-recipients">Recipient emails *</label>
            <input id="report-recipients" type="email" multiple value={recipients}
              onChange={(event) => setRecipients(event.target.value)}
              placeholder="manager@example.com, team@example.com" />
            <p className="reports-description">Separate multiple email addresses with commas.</p>
            <button type="submit" disabled={sending} aria-busy={Boolean(sending)}><ButtonContent loading={sending} label="Sending">Send email</ButtonContent></button>
          </div>}
        </fieldset>
      </form>

    </section>
  )
}

export default ReportActions
