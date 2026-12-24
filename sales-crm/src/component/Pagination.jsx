import './Pagination.css'

// Display page totals and ask the parent to load the selected page.
function Pagination({ page, pages, total, loading, onPageChange }) {
  return (
    <div className="shared-pagination">
      <span>{total} records{total > 0 && ` · Page ${page} of ${pages}`}</span>
      <div>
        <button type="button" disabled={loading || page <= 1} onClick={() => onPageChange(page - 1)}>Previous</button>
        <button type="button" disabled={loading || page >= pages} onClick={() => onPageChange(page + 1)}>Next</button>
      </div>
    </div>
  )
}

export default Pagination
