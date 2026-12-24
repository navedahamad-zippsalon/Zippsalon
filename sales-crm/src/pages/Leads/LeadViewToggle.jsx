

/**
 * Receives the selected view and onViewChange from Leads.
 * Displays List/Kanban buttons and sends the clicked view back to the parent.
 * Returns the view switch to Leads.
 */
function LeadViewToggle({ view, onViewChange }) {
  return (
    <div className="leads-view-toggle" role="group" aria-label="Lead view">
      <button
        type="button"
        className="leads-view-button"
        aria-pressed={view === 'kanban'}
        onClick={/* Receives no arguments; calls onViewChange(). Returns no data to onClick. */ () => onViewChange('kanban')}
      >
        Kanban
      </button>
      <button
        type="button"
        className="leads-view-button"
        aria-pressed={view === 'list'}
        onClick={ /* Receives no arguments; calls onViewChange(). Returns no data to onClick. */ () => onViewChange('list')}
      >
        List
      </button>
    </div>
  )
}

export default LeadViewToggle
