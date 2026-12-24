import { FiEdit2 } from 'react-icons/fi'
import { formatDateTime } from '../../utils/formatDate'
import Table from '../../component/Table'
import LeadStageSelect from './LeadStageSelect'
import LeadAssigneeSelect from './LeadAssigneeSelect'
import { qcStatusLabel } from '../../utils/qc'

// Define lead-specific cells; the shared Table renders all headings and rows.
function LeadTable({ leads, onOpen, onEdit, onStageChange, stageDisabled, onAssign, editDisabled = () => false }) {
  const priorityClasses = {
    HIGH: 'leads-priority-high',
    MEDIUM: 'leads-priority-medium',
    LOW: 'leads-priority-low',
  }

  const columns = [
    { key: 'salon', label: 'Salon', render: (lead) => (
      <div className="leads-salon-cell">
        <span className="leads-salon-avatar" aria-hidden="true">
          {lead.salon?.charAt(0).toUpperCase() || '?'}
        </span>
        <button type="button" className="lead-name-button" onClick={() => onOpen(lead.id)}>
          {lead.salon || 'Unnamed salon'}
        </button>
      </div>
    ) },
    { key: 'owner', label: 'Owner', render: (lead) => (
      <div className="leads-contact-cell">
        <b>{lead.owner || 'No contact added'}</b>
        {lead.email && <small>{lead.email}</small>}
      </div>
    ) },
    { key: 'location', label: 'Location', className: 'leads-location',
      render: (lead) => [lead.city?.label, lead.state].filter(Boolean).join(', ') || 'No location added' },
    { key: 'mobile', label: 'Mobile', className: 'leads-mobile', render: (lead) => lead.mobile || '—' },
    { key: 'stage', label: 'Stage', render: (lead) => onStageChange ? (
      <LeadStageSelect lead={lead} onStageChange={onStageChange}
        disabled={typeof stageDisabled === 'function' ? stageDisabled(lead) : stageDisabled} />
    ) : (
      <span className="leads-badge leads-stage-badge">
        <span className="leads-badge-dot" aria-hidden="true" />
        {lead.stage?.label || 'No stage'}
      </span>
    ) },
    { key: 'priority', label: 'Priority', render: (lead) => (
      <span className={`leads-badge ${priorityClasses[lead.priority] || 'leads-priority-default'}`}>
        <span className="leads-badge-dot" aria-hidden="true" />
        {lead.priority?.toLowerCase() || 'Not set'}
      </span>
    ) },
    { key: 'assignee', label: 'Assigned to', render: (lead) => onAssign ? (
      <LeadAssigneeSelect lead={lead} onAssign={onAssign}
        disabled={typeof stageDisabled === 'function' ? stageDisabled(lead) : stageDisabled} />
    ) : (
      <div className="leads-assignee-cell">
        <span className="leads-assignee-avatar" aria-hidden="true">
          {lead.exec?.name?.charAt(0).toUpperCase() || '—'}
        </span>
        <span>{lead.exec?.name || 'Unassigned'}</span>
      </div>
    ) },
    { key: 'source', label: 'Source', render: (lead) => lead.source?.label || '—' },
    { key: 'qc', label: 'Quality', render: (lead) => <span title={lead.qcSubmissions?.[0]?.reason || ''}>{qcStatusLabel(lead.qcSubmissions?.[0]?.status)}</span> },
    { key: 'score', label: 'Lead score', className: 'leads-number', render: (lead) => lead.score ?? '—' },
    { key: 'expectedRevenue', label: 'Estimated value', className: 'leads-number', render: (lead) =>
      lead.expectedRevenue == null ? '—' : Number(lead.expectedRevenue).toLocaleString('en-IN', {
        style: 'currency', currency: 'INR', maximumFractionDigits: 2,
      }) },
    { key: 'nextFollowup', label: 'Next follow-up', className: 'leads-follow-up', render: (lead) =>
      lead.nextFollowup ? (
        <time dateTime={lead.nextFollowup}>
          {formatDateTime(lead.nextFollowup)}
        </time>
      ) : 'Not scheduled' },
  ]

  if (onEdit) {
    columns.push({ key: 'actions', label: 'Actions', render: (lead) => (
      <button type="button" className="lead-edit-button ui-action-edit" disabled={editDisabled(lead)} onClick={() => onEdit(lead.id)} aria-label={`Edit ${lead.salon}`}>
        <FiEdit2 className="action-icon" aria-hidden="true" />Edit
      </button>
    ) })
  }

  return <Table columns={columns} rows={leads} label="Lead directory" minWidth={880} />
}

export default LeadTable
