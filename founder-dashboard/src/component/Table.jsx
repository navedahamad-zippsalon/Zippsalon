import { useState } from 'react'
import LoadingSkeleton from './LoadingSkeleton'
import Pagination from './Pagination'
import './Table.css'

// Display supplied records using column definitions for headings, alignment, and cell content.
// A column's render(row) can supply formatted text or controls; rowKey identifies each record.
// Support loading, errors, empty results, and either local or parent-controlled pagination.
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
  pageSize = 10,
  pagination = true,
}) {
  const [page, setPage] = useState(1)
  // A pagination object means the parent supplies one server page and handles page changes.
  // Otherwise, divide the supplied rows locally; pagination=false displays them all.
  const serverPagination = typeof pagination === 'object' && pagination !== null
    ? pagination : null
  const rowsPerPage = Math.max(1, Math.floor(Number(pageSize)) || 10)
  const pages = Math.max(1, Math.ceil(rows.length / rowsPerPage))
  // Clamp the displayed page when the row count shrinks so the table stays within available pages.
  const currentPage = Math.min(page, pages)
  const visibleRows = pagination && !serverPagination
    ? rows.slice((currentPage - 1) * rowsPerPage, currentPage * rowsPerPage)
    : rows

  // Use custom content when provided; otherwise read the matching record field.
  function renderCell(row, column) {
    if (column.render) return column.render(row)
    return row[column.key] ?? '—'
  }

  // Render headings and row cells inside a horizontally scrollable region.
  // Use row-header cells when requested, and route paging clicks to the server callback or local state.
  return (
    <>
    <div className="data-table-scroll" role="region" aria-label={`${label}, scroll horizontally to see all columns`} tabIndex={0}>
      {refreshing && <p role="status">Refreshing records...</p>}
      <table className="data-table" aria-label={label} aria-busy={loading || refreshing}>
        <thead>
          <tr>
            {columns.map((column) => (
              <th key={column.key} scope="col" className={`${column.className || ''} ${column.align === 'right' ? 'data-table-number' : ''}`}>{column.label}</th>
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

          {!loading && visibleRows.map((row) => (
            <tr key={typeof rowKey === 'function' ? rowKey(row) : row[rowKey]}>
              {columns.map((column) => column.rowHeader ? (
                <th key={column.key} scope="row" className={`${column.className || ''} ${column.align === 'right' ? 'data-table-number' : ''}`}>{renderCell(row, column)}</th>
              ) : (
                <td key={column.key} className={`${column.className || ''} ${column.align === 'right' ? 'data-table-number' : ''}`}>{renderCell(row, column)}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
    {pagination && !loading && !error && (
      <Pagination
        page={serverPagination ? serverPagination.page : currentPage}
        pages={serverPagination ? serverPagination.pages : pages}
        total={serverPagination ? serverPagination.total : rows.length}
        loading={refreshing || Boolean(serverPagination?.loading)}
        onPageChange={serverPagination ? serverPagination.onPageChange : setPage}
      />
    )}
    </>
  )
}

export default Table
