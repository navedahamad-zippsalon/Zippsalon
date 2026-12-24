import './Pagination.css'

// Show record/page totals and notify the parent when Previous or Next is clicked.
// The parent either slices local rows or fetches a server page; disable navigation while loading or at a boundary.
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
