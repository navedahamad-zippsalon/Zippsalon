import SearchableSelect from '../../component/SearchableSelect'
import { useLeads } from '../../context API/LeadContext'

/**
 * Receives lead, disabled, and onStageChange; reads stages from useLeads().
 * Displays stage options and passes the selected stage record back to the page.
 * Returns a dropdown to LeadTable or LeadKanbanCard; it stays disabled while stages load.
 */
function LeadStageSelect({ lead, disabled, onStageChange }) {
  const { stages, stagesLoading, stagesError, isLeadActionSaving } = useLeads()
  if (stagesLoading) {
    return <SearchableSelect className="lead-stage-select" loading disabled aria-label={`Loading stages for ${lead.salon}`}><option>{lead.stage?.label || 'Select stage'}</option></SearchableSelect>
  }

  const currentStageId = lead.stage?.id || ''
  const currentStageIsActive = stages.some(/* Receives stage; returns true or false to some() to check whether a matching item exists for currentStageIsActive. */ (stage) => stage.id === currentStageId)

  return (
    <SearchableSelect className="lead-stage-select" loading={Boolean(isLeadActionSaving?.(lead.id, 'stage'))} value={currentStageId} disabled={disabled || Boolean(stagesError) || stages.length === 0}
      aria-label={`Change stage for ${lead.salon}`}
      onChange={ /* Receives event; calls onStageChange(). Returns no data to onChange. */ (event) => {
        const stage = stages.find( /* Receives item; returns true or false to find() to choose the first matching item for stage. */ (item) => item.id === event.target.value)
        if (stage) onStageChange(lead, stage)
      }}>
      {!currentStageIsActive && <option value={currentStageId}>{lead.stage?.label || 'Select stage'}</option>}
      {stages.map( /* Receives stage; returns one option element to map() to build the displayed list. */ (stage) => <option key={stage.id} value={stage.id}>{stage.label}</option>)}
    </SearchableSelect>
  )
}

export default LeadStageSelect
