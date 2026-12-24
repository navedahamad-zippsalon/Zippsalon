import { formatDateTime } from '../../utils/formatDate'

// Supporting records captured with the submission. QC can read but cannot change them.
function LeadDocuments({ lead }) {
  return <>
    <h3>Proposals</h3>
    {(lead.proposals || []).length === 0 && <p className="lead-details-muted">No proposals at submission.</p>}
    {(lead.proposals || []).map((proposal) => <div key={proposal.id} className="lead-details-form">
      <b>{proposal.plan?.label || 'Proposal'} · {proposal.status}</b>
      <p>Amount: ₹{Number(proposal.amount || 0).toLocaleString('en-IN')} · Discount: ₹{Number(proposal.discount || 0).toLocaleString('en-IN')}</p>
      <p className="lead-details-text">{proposal.terms || 'No terms recorded.'}</p>
      {proposal.signedAt && <p>Signed by {proposal.signerName || 'Customer'} · {formatDateTime(proposal.signedAt)}</p>}
    </div>)}
    <h3>Attachments</h3>
    {(lead.attachments || []).length === 0 && <p className="lead-details-muted">No attachments at submission.</p>}
    <ul>{(lead.attachments || []).map((file) => <li key={file.id}>
      {file.url ? <a href={file.url} target="_blank" rel="noreferrer">{file.name}</a> : <span>{file.name} — download unavailable</span>}
    </li>)}</ul>
  </>
}
export default LeadDocuments
