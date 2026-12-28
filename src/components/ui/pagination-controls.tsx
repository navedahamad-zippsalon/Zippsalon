import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from 'lucide-react'
import { Button } from '@/components/ui/button'

interface PaginationControlsProps {
  page: number
  pages: number
  setPage: (page: number) => void
  isFetching?: boolean
  pageWindow?: number
  trailingWindow?: boolean
  showFirstLast?: boolean
  ariaLabel?: string
}

export function PaginationControls({
  page,
  pages,
  setPage,
  isFetching = false,
  pageWindow = 3,
  trailingWindow = false,
  showFirstLast = false,
  ariaLabel = 'Pagination',
}: PaginationControlsProps) {
  const lastPage = Math.max(1, pages)
  const currentPage = Math.min(Math.max(page, 1), lastPage)
  const visibleCount = Math.min(Math.max(1, pageWindow), lastPage)
  const windowOffset = trailingWindow ? visibleCount - 1 : Math.floor(visibleCount / 2)
  const startPage = Math.max(1, Math.min(currentPage - windowOffset, lastPage - visibleCount + 1))
  const visiblePages = Array.from(
    { length: visibleCount },
    (_, index) => startPage + index,
  )
  const buttonClass = 'h-9 px-3'
  const changePage = (nextPage: number) => {
    if (isFetching || nextPage < 1 || nextPage > lastPage || nextPage === currentPage) return
    setPage(nextPage)
  }

  return (
    <nav
      aria-label={ariaLabel}
      aria-busy={isFetching}
      className="flex flex-wrap items-center justify-end gap-2"
    >
      {showFirstLast && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className={buttonClass}
          aria-label="First page"
          disabled={isFetching || currentPage <= 1}
          onClick={() => changePage(1)}
        >
          <ChevronsLeft className="h-4 w-4 sm:mr-1" />
          <span className="hidden sm:inline">First</span>
        </Button>
      )}
      <Button
        type="button"
        variant="outline"
        size="sm"
        className={buttonClass}
        aria-label="Previous page"
        disabled={isFetching || currentPage <= 1}
        onClick={() => changePage(currentPage - 1)}
      >
        <ChevronLeft className="mr-1 h-4 w-4" />
        <span className="hidden sm:inline">Previous</span>
      </Button>
      {visiblePages.map((number) => (
        <Button
          type="button"
          key={number}
          variant={currentPage === number ? 'default' : 'outline'}
          size="sm"
          aria-label={`Page ${number}`}
          aria-current={currentPage === number ? 'page' : undefined}
          disabled={isFetching}
          className={`h-9 w-9 p-0 ${currentPage === number ? 'shadow-md shadow-primary/20' : ''}`}
          onClick={() => changePage(number)}
        >
          {number}
        </Button>
      ))}
      <Button
        type="button"
        variant="outline"
        size="sm"
        className={buttonClass}
        aria-label="Next page"
        disabled={isFetching || currentPage >= lastPage}
        onClick={() => changePage(currentPage + 1)}
      >
        <span className="hidden sm:inline">Next</span>
        <ChevronRight className="ml-1 h-4 w-4" />
      </Button>
      {showFirstLast && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className={buttonClass}
          aria-label="Last page"
          disabled={isFetching || currentPage >= lastPage}
          onClick={() => changePage(lastPage)}
        >
          <ChevronsRight className="h-4 w-4 sm:mr-1" />
          <span className="hidden sm:inline">Last</span>
        </Button>
      )}
    </nav>
  )
}
