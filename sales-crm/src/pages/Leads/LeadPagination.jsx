

/**
 * Receives page, totalPages, total, isLoading, and onPageChange from Leads.
 * Displays totals and sends the requested Previous/Next page to onPageChange.
 * Returns the pagination footer to Leads.
 */
function LeadPagination({ page, totalPages, total, isLoading, onPageChange }) {
  return (
    <div className="leads-pagination">
      <span className="leads-pagination-summary">
        <b>{total}</b> leads
        {total > 0 && <span className="leads-pagination-page">Page {page} of {totalPages}</span>}
      </span>

      <div className="leads-pagination-actions">
        <button
          type="button"
          className="leads-page-button"
          disabled={isLoading || page <= 1}
          onClick={/* Receives no arguments; calls onPageChange(). Returns no data to onClick. */ () => onPageChange(page - 1)}
        >
          <span aria-hidden="true">&larr;</span>
          Previous
        </button>

        <button
          type="button"
          className="leads-page-button"
          disabled={isLoading || page >= totalPages}
          onClick={ /* Receives no arguments; calls onPageChange(). Returns no data to onClick. */ () => onPageChange(page + 1)}
        >
          Next
          <span aria-hidden="true">&rarr;</span>
        </button>
      </div>
    </div>
  )
}

export default LeadPagination
