import LeadKanbanColumn from './LeadKanbanColumn'
import { useState } from 'react'

/**
 * Receives columns, edit/stage callbacks, and whether stage actions are disabled.
 * Displays stage columns and keeps track of the card being dragged and highlighted column.
 * Returns the board to Leads and passes drag helpers to LeadKanbanColumn.
 */
function LeadKanban({ columns, onOpen, onEdit, onStageChange, stageDisabled, editDisabled }) {
  const [draggedLead, setDraggedLead] = useState(null)
  const [hoveredStageId, setHoveredStageId] = useState(null)
  const canDrag = Boolean(onStageChange) && (typeof stageDisabled === 'function' || !stageDisabled)

  /**
   * Receives the browser drag event and the lead being dragged.
   * Adds the lead id to the drag event and stores the lead in draggedLead.
   * Returns nothing; card dragging and column highlighting use the updated state.
   */
  function startDrag(event, lead) {
    if (typeof stageDisabled === 'function' && stageDisabled(lead)) { event.preventDefault(); return }
    event.dataTransfer.setData('text/plain', lead.id)
    event.dataTransfer.effectAllowed = 'move'
    setDraggedLead(lead)
  }

  /**
   * No inputs.
   * Clears draggedLead and hoveredStageId after a drop or cancelled drag.
   * Returns nothing; the board removes its dragging and highlight styles.
   */
  function endDrag() {
    setDraggedLead(null)
    setHoveredStageId(null)
  }

  /**
   * Receives the browser drag event and the column stage.
   * Allows a drop into a different stage and sets hoveredStageId to highlight that column.
   * Returns nothing; LeadKanbanColumn uses the updated highlight state.
   */
  function dragOver(event, stage) {
    if (!canDrag || !draggedLead || draggedLead.stage?.id === stage.id) return
    event.preventDefault() // Allows this column to receive the card.
    event.dataTransfer.dropEffect = 'move'
    setHoveredStageId(stage.id)
  }

  /**
   * Receives the browser drop event and the target stage.
   * Passes draggedLead and stage to onStageChange(), then clears the drag state.
   * Returns nothing; Leads.requestStageChange() handles the requested stage change.
   */
  function dropCard(event, stage) {
    event.preventDefault()
    if (canDrag && draggedLead && draggedLead.stage?.id !== stage.id) {
      onStageChange(draggedLead, stage)
    }
    endDrag()
  }

  return (
    <div
      className="lead-kanban-board"
      role="region"
      aria-label="Lead pipeline by stage"
      tabIndex={0}
    >
      {columns.map(/* Receives column; returns one LeadKanbanColumn element to map() to build the displayed list. */ (column) => (
        <LeadKanbanColumn
          key={column.stage.id}
          column={column}
          onEdit={onEdit}
          editDisabled={editDisabled}
          onOpen={onOpen}
          onStageChange={onStageChange}
          stageDisabled={stageDisabled}
          canDrag={canDrag}
          draggedLeadId={draggedLead?.id}
          isDropTarget={hoveredStageId === column.stage.id}
          onDragStart={startDrag}
          onDragEnd={endDrag}
          onDragOver={ /* Receives event; calls dragOver(). Returns no data to onDragOver. */ (event) => dragOver(event, column.stage)}
          onDragLeave={ /* Receives event; updates hoveredStageId. Returns no data to onDragLeave. */ (event) => {
            if (!event.currentTarget.contains(event.relatedTarget)) setHoveredStageId(null)
          }}
          onDrop={ /* Receives event; calls dropCard(). Returns no data to onDrop. */ (event) => dropCard(event, column.stage)}
        />
      ))}
    </div>
  )
}

export default LeadKanban
