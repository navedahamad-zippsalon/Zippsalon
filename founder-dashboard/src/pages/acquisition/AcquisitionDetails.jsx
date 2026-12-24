import { useEffect, useState } from 'react'
import { useAcquisition } from '../../context API/AcquisitionContext'
import { getErrorMessage } from '../../utils/apiErrors'

// Open submitted details from the existing acquisition row, without a second queue/table.
function AcquisitionDetails({ id, onClose }) {
  const { getQcSubmission } = useAcquisition()
  const [detail, setDetail] = useState(null)
  const [error, setError] = useState('')
  const [retry, setRetry] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    async function load() {
      setDetail(null)
      setError('')
      try {
        const result = await getQcSubmission(id, controller.signal)
        if (!controller.signal.aborted) setDetail(result)
      } catch (failure) { if (!controller.signal.aborted) setError(getErrorMessage(failure)) }
    }
    load()
    return () => controller.abort()
  }, [id, retry, getQcSubmission])
  const lead = detail?.snapshot
  return <section className="mt-5 rounded-lg border p-4" aria-label="Submitted salon details">
    <button type="button" onClick={onClose}>Close details</button>
    {error ? <p role="alert">{error} <button type="button" onClick={() => setRetry((value) => value + 1)}>Retry</button></p> : !lead ? <p role="status">Loading details...</p> : <>
      <h3>{lead.salon}</h3><p>Read-only details sent to QC.</p>
      <dl className="grid gap-3 sm:grid-cols-2">{[
        ['Owner', lead.owner], ['Mobile', lead.mobile], ['Email', lead.email], ['Address', lead.address], ['City', lead.city?.label], ['State', lead.state],
        ['Sales stage', lead.stage?.label], ['Salesperson', lead.exec?.name], ['GST', lead.gst], ['PAN', lead.pan],
        ['Requirements', lead.requirements], ['Pain points', lead.painPoints], ['Estimated value', lead.expectedRevenue],
        ['Source', lead.source?.label], ['Priority', lead.priority], ['Salon type', lead.salonType], ['Staff', lead.staff], ['Branches', lead.branches],
        ['Current software', lead.currentSoftware], ['Monthly revenue', lead.monthlyRevenue], ['Competitor', lead.competitor], ['Risk level', lead.riskLevel],
      ].map(([label, value]) => <div key={label}><dt>{label}</dt><dd className="whitespace-pre-wrap break-words">{value ?? 'Not provided'}</dd></div>)}</dl>
      <h4>Checklist</h4><ul>{Object.entries(lead.checklist || {}).filter(([, value]) => typeof value === 'boolean').map(([key, value]) => <li key={key}>{key}: {value ? 'Complete' : 'Pending'}</li>)}</ul>
      <h4>Timeline</h4><ul>{(lead.timeline || []).map((item) => <li key={item.id}>{item.text}{item.sub && ` — ${item.sub}`}</li>)}</ul>
      <h4>Notes</h4><ul>{(lead.notes || []).map((item) => <li key={item.id}>{item.author?.name} · {item.text}</li>)}</ul>
      <h4>Proposals</h4><ul>{(lead.proposals || []).map((item) => <li key={item.id}>{item.plan?.label || 'Proposal'} · {item.status} · Amount ₹{item.amount} · Discount ₹{item.discount} · {item.terms}</li>)}</ul>
      <h4>Attachments</h4><ul>{(lead.attachments || []).map((file) => <li key={file.id}>{file.url ? <a href={file.url} target="_blank" rel="noreferrer">{file.name}</a> : `${file.name} — download unavailable`}</li>)}</ul>
    </>}
  </section>
}
export default AcquisitionDetails
