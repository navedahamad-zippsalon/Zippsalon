import { FiEdit2 } from 'react-icons/fi'
import { formatDateTime } from '../../utils/formatDate'
import LeadStageSelect from './LeadStageSelect'

// Displays the selected lead and reuses the existing edit and stage actions.
function LeadOverview({ lead, onEdit, onStageChange, stageDisabled, editDisabled }) {
  const fields = [
    ['Owner', lead.owner], ['Mobile', lead.mobile], ['Email', lead.email],
    ['City', lead.city?.label], ['State', lead.state], ['Address', lead.address],
    ['Source', lead.source?.label], ['Priority', lead.priority],
    ['Salon type', lead.salonType], ['Staff', lead.staff], ['Branches', lead.branches],
    ['Current software', lead.currentSoftware],
    ['Monthly revenue', lead.monthlyRevenue == null ? null : `₹${Number(lead.monthlyRevenue).toLocaleString('en-IN')}`],
    ['Probability', lead.probability == null ? null : `${lead.probability}%`],
    ['Risk level', lead.riskLevel], ['Competitor', lead.competitor],
    ['GST', lead.gst], ['PAN', lead.pan],
    ['Last follow-up', formatDateTime(lead.lastFollowup, 'Not provided')],
    ['Next follow-up', formatDateTime(lead.nextFollowup, 'Not provided')],
  ]

  return (
    <>
      <div className="lead-details-actions">
        {onStageChange && <label className="lead-details-stage">Current stage
          <LeadStageSelect lead={lead} disabled={stageDisabled} onStageChange={onStageChange} />
        </label>}
        {onEdit && <button type="button" className="lead-form-save ui-action-edit" disabled={editDisabled}
          onClick={() => onEdit(lead.id)}><FiEdit2 className="action-icon" aria-hidden="true" />Edit lead</button>}
      </div>
      <h3>Contact and salon information</h3>
      <dl className="lead-details-grid">
        {fields.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value ?? 'Not provided'}</dd></div>)}
      </dl>
      <h3>Requirements</h3>
      <p className="lead-details-text">{lead.requirements || 'No requirements captured yet.'}</p>
      <h3>Pain points</h3>
      <p className="lead-details-text">{lead.painPoints || 'No pain points captured yet.'}</p>
    </>
  )
}

export default LeadOverview
