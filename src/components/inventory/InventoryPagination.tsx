import { PaginationControls } from '@/components/ui/pagination-controls'

interface InventoryPaginationProps {
  page: number
  pages: number
  total: number
  limit: number
  isFetching?: boolean
  setPage: (page: number) => void
  setLimit: (limit: number) => void
}

export function InventoryPagination({
  page,
  pages,
  total,
  limit,
  isFetching = false,
  setPage,
  setLimit,
}: InventoryPaginationProps) {
  const lastPage = Math.max(pages, 1)
  const currentPage = Math.min(Math.max(page, 1), lastPage)
  const start = total ? (currentPage - 1) * limit + 1 : 0
  const end = Math.min(currentPage * limit, total)
  if (total === 0) return null

  return (
    <div
      className="flex flex-col gap-3 border-t pt-4 text-sm sm:flex-row sm:items-center sm:justify-between"
    >
      <span className="text-muted-foreground" aria-live="polite">
        Showing {start}–{end} of {total}
        {isFetching && <span className="ml-2">Loading page…</span>}
      </span>
      <div className="flex flex-wrap items-center gap-2">
        <label className="flex items-center gap-2 text-muted-foreground">
          Rows
          <select
            aria-label="Rows per page"
            className="h-8 rounded-md border bg-background px-2 text-foreground"
            value={limit}
            disabled={isFetching}
            onChange={(event) => setLimit(Number(event.target.value))}
          >
            {[10, 20, 50, 100].map((size) => <option key={size} value={size}>{size}</option>)}
          </select>
        </label>
        <PaginationControls
          page={currentPage}
          pages={lastPage}
          setPage={setPage}
          isFetching={isFetching}
          pageWindow={5}
          showFirstLast
          ariaLabel="Inventory pagination"
        />
      </div>
    </div>
  )
}
