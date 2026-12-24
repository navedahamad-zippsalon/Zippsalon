import { FiEdit2 } from 'react-icons/fi'
import LeadStageSelect from './LeadStageSelect'

/**
 * Receives lead, edit/stage/drag callbacks, and dragging/disabled flags from LeadKanbanColumn.
 * Displays one lead and connects its Edit, stage selection, and drag actions.
 * Returns one card to column.leads.map() in LeadKanbanColumn.
 */
function LeadKanbanCard({ lead, onOpen, onEdit, onStageChange, stageDisabled, canDrag, editDisabled, isDragging, onDragStart, onDragEnd }) {
  return (
    <article className={`lead-kanban-card${isDragging ? ' lead-kanban-card-dragging' : ''}`}
      draggable={canDrag} onDragStart={/* Receives event; calls onDragStart(). Returns no data to onDragStart. */ (event) => {
        if (!canDrag || event.target.closest('button, select, input')) {
          event.preventDefault()
          return
        }
        onDragStart(event, lead)
      }} onDragEnd={onDragEnd}>
      <div className="lead-kanban-card-heading">
        <h3><button type="button" className="lead-name-button" onClick={() => onOpen(lead.id)}>
          {lead.salon || 'Unnamed salon'}
        </button></h3>

        <span className="lead-kanban-card-priority">
          {lead.priority || 'Not set'}
        </span>
      </div>
      {onStageChange && <div className="lead-kanban-stage-control">
        <LeadStageSelect lead={lead} disabled={stageDisabled} onStageChange={onStageChange} />
      </div>}

      <p className="lead-kanban-card-owner">
        {lead.owner || 'No contact added'}
      </p>

      <p className="lead-kanban-card-mobile">
        {lead.mobile || 'No mobile added'}
      </p>

      <div className="lead-kanban-card-footer">
        <span>Assigned to</span>
        <b>{lead.exec?.name || 'Unassigned'}</b>
      </div>
      {onEdit && (
        <button type="button" className="lead-edit-button ui-action-edit" disabled={editDisabled} onClick={ /* Receives no arguments; calls onEdit(). Returns no data to onClick. */ () => onEdit(lead.id)} aria-label={`Edit ${lead.salon}`}><FiEdit2 className="action-icon" aria-hidden="true" />
          Edit
        </button>
      )}
    </article>
  )
}

export default LeadKanbanCard
