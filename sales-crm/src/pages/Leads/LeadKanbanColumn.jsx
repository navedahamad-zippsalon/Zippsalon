import LeadKanbanCard from './LeadKanbanCard'

/**
 * Receives column data, edit/stage/drag callbacks, and dragging/disabled flags from LeadKanban.
 * Displays one stage, its count, its cards, and its drop-target highlight.
 * Returns one column to columns.map() in LeadKanban.
 */
function LeadKanbanColumn({ column, onOpen, onEdit, onStageChange, stageDisabled, canDrag, editDisabled,
  draggedLeadId, isDropTarget, onDragStart, onDragEnd, onDragOver, onDragLeave, onDrop }) {
  return (
    <section
      className={`lead-kanban-column${isDropTarget ? ' lead-kanban-drop-target' : ''}`}
      aria-label={column.stage.label}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
    >
      <header className="lead-kanban-column-heading">
        <h2>{column.stage.label}</h2>

        <span className="lead-kanban-column-count">
          {column.count}
        </span>
      </header>

      <div className="lead-kanban-column-cards">
        {column.leads.length === 0 ? (
          <p className="lead-kanban-column-empty">
            No leads in this stage
          </p>
        ) : (
          column.leads.map(/* Receives lead; returns one LeadKanbanCard element to map() to build the displayed list. */ (lead) => (
            <LeadKanbanCard
              key={lead.id}
              lead={lead}
              onEdit={onEdit}
              editDisabled={editDisabled?.(lead)}
              onOpen={onOpen}
              onStageChange={onStageChange}
              stageDisabled={typeof stageDisabled === 'function' ? stageDisabled(lead) : stageDisabled}
              canDrag={canDrag && !(typeof stageDisabled === 'function' ? stageDisabled(lead) : stageDisabled)}
              isDragging={draggedLeadId === lead.id}
              onDragStart={onDragStart}
              onDragEnd={onDragEnd}
            />
          ))
        )}
      </div>
    </section>
  )
}

export default LeadKanbanColumn
