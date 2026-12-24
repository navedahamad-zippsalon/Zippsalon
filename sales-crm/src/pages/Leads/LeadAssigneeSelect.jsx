import { useAuth } from '../../context API/AuthContext'
import { getLeadAssignmentError, getLeadMutationError } from '../../utils/hierarchy'
import SearchableSelect from '../../component/SearchableSelect'
import { useLeads } from '../../context API/LeadContext'

// Share the same active-user options between the table and create/edit popup.
function LeadAssigneeSelect({ lead, onAssign, disabled, className = 'lead-stage-select', assignmentLead = lead }) {
  const { user: currentUser } = useAuth()
  const { assignees, assigneesLoading, assigneesError, isLeadActionSaving } = useLeads()
  const eligibleAssignees = assignees.filter((candidate) => !getLeadAssignmentError(currentUser, assignmentLead, candidate))
  const currentId = lead.execId ?? lead.exec?.id ?? ''
  const currentIsActive = eligibleAssignees.some((user) => user.id === currentId)

  return (
    <SearchableSelect loading={assigneesLoading || Boolean(isLeadActionSaving?.(lead.id, 'assign'))} className={className} value={currentId}
      aria-label={`Assigned to for ${lead.salon || 'lead'}`}
      disabled={disabled || Boolean(getLeadMutationError(currentUser, assignmentLead)) || assigneesLoading || Boolean(assigneesError) || eligibleAssignees.length === 0}
      onChange={(event) => {
        const user = eligibleAssignees.find((item) => item.id === event.target.value)
        if (user) onAssign(lead, user)
      }}>
      {!currentIsActive && <option value={currentId} disabled>{lead.exec?.name || 'Select assignee'}</option>}
      {eligibleAssignees.map((user) => <option key={user.id} value={user.id}>{user.name}</option>)}
    </SearchableSelect>
  )
}

export default LeadAssigneeSelect
