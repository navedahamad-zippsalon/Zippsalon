import Loader from './Loader'
import LoadingSkeleton from './LoadingSkeleton'
import './Table.css'

// columns defines the headings; rows contains the records to display.
// A column can provide render(row) for custom text, dropdowns, or buttons.
function Table({
  columns,
  rows,
  loading = false,
  refreshing = false,
  error = '',
  onRetry,
  emptyMessage = 'No records found.',
  loadingLabel = 'Loading records',
  label = 'Records',
  rowKey = 'id',
  minWidth = 600,
}) {
  // Use custom content when provided; otherwise read the matching record field.
  function renderCell(row, column) {
    if (column.render) return column.render(row)
    return row[column.key] ?? '—'
  }

  return (
    <div className="relative min-w-0 max-w-full">
      {refreshing && !loading && <Loader variant="section" label="Refreshing records" />}
      <div className="data-table-scroll">
      <table className="data-table" style={{ minWidth }} aria-label={label} aria-busy={loading || refreshing}>
        <thead>
          <tr>
            {columns.map((column) => (
              <th key={column.key} scope="col">{column.label}</th>
            ))}
          </tr>
        </thead>

        <tbody>
          {loading && (
            <tr>
              <td colSpan={columns.length}>
                <LoadingSkeleton variant="table" label={loadingLabel} />
              </td>
            </tr>
          )}

          {!loading && error && (
            <tr>
              <td colSpan={columns.length} className="data-table-message">
                <p role="alert">{error}</p>
                {onRetry && <button type="button" className="data-table-retry" onClick={onRetry}>Retry</button>}
              </td>
            </tr>
          )}

          {!loading && !error && rows.length === 0 && (
            <tr>
              <td colSpan={columns.length} className="data-table-message">{emptyMessage}</td>
            </tr>
          )}

          {!loading && rows.map((row) => (
            <tr key={typeof rowKey === 'function' ? rowKey(row) : row[rowKey]}>
              {columns.map((column) => column.rowHeader ? (
                <th key={column.key} scope="row" className={column.className}>{renderCell(row, column)}</th>
              ) : (
                <td key={column.key} className={column.className}>{renderCell(row, column)}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      </div>
    </div>
  )
}

export default Table
