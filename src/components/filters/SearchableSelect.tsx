import { useEffect, useMemo, useState } from 'react'
import { useInfiniteQuery } from '@tanstack/react-query'
import { Check, ChevronsUpDown, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Command, CommandEmpty, CommandInput, CommandItem, CommandList } from '@/components/ui/command'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { useLanguage } from '@/i18n/useLanguage'

export interface SearchableOption {
  id: string
  name: string
  description?: string
  phone?: string
  email?: string
}

export interface SearchableOptionPage {
  items: SearchableOption[]
  hasMore: boolean
  nextPage?: number
}

export interface SearchableSelectProps {
  label: string
  value?: string | null
  valueLabel?: string
  options?: SearchableOption[]
  queryKey: unknown[]
  loadOptions?: (search: string, page: number, signal: AbortSignal) => Promise<SearchableOptionPage>
  onChange: (value: string, option?: SearchableOption) => void
  disabled?: boolean
  loading?: boolean
  preload?: boolean
  error?: boolean
  allLabel?: string
  allowEmptySelection?: boolean
  placeholder?: string
  emptyLabel?: string
  className?: string
}

export default function SearchableSelect({
  label,
  value,
  valueLabel,
  options = [],
  queryKey,
  loadOptions,
  onChange,
  disabled = false,
  loading = false,
  preload = false,
  error = false,
  allLabel = `All ${label}s`,
  allowEmptySelection = true,
  placeholder = `Search ${label.toLowerCase()}...`,
  emptyLabel = `No ${label.toLowerCase()} found.`,
  className,
}: SearchableSelectProps) {
  const { t } = useLanguage()
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(search.trim()), 350)
    return () => window.clearTimeout(timer)
  }, [search])

  const remoteQuery = useInfiniteQuery({
    queryKey: ['searchable-filter-options', ...queryKey, debouncedSearch],
    enabled: (open || preload) && Boolean(loadOptions) && !disabled,
    initialPageParam: 1,
    queryFn: ({ pageParam, signal }) => loadOptions!(debouncedSearch, pageParam, signal),
    getNextPageParam: (lastPage, allPages) => {
      if (!lastPage.hasMore) return undefined
      const previousIds = new Set(allPages.slice(0, -1).flatMap((page) => page.items.map((item) => item.id)))
      if (lastPage.items.length && !lastPage.items.some((item) => !previousIds.has(item.id))) return undefined
      return lastPage.nextPage ?? undefined
    },
    retry: false,
    staleTime: 30_000,
  })

  const remoteOptions = useMemo(
    () => remoteQuery.data?.pages.flatMap((page) => page.items) || [],
    [remoteQuery.data],
  )
  const localOptions = useMemo(() => {
    const term = search.trim().toLowerCase()
    if (!term || loadOptions) return options
    return options.filter((option) => `${option.name} ${option.id}`.toLowerCase().includes(term))
  }, [loadOptions, options, search])
  const visibleOptions = useMemo(() => {
    if (!loadOptions) return localOptions
    const term = search.trim().toLowerCase()
    return term ? remoteOptions.filter((option) => `${option.name} ${option.id} ${option.phone ?? ''} ${option.email ?? ''} ${option.description ?? ''}`.toLowerCase().includes(term)) : remoteOptions
  }, [loadOptions, localOptions, remoteOptions, search])
  const selected = visibleOptions.find((option) => option.id === value)
  const isBusy = loading || (loadOptions ? remoteQuery.isFetching : false)
  const isLoading = loading || (loadOptions ? remoteQuery.isLoading : false)
  const hasError = error || (loadOptions ? remoteQuery.isError : false)
  const remoteError = remoteQuery.error as {
    response?: { status?: number; data?: { code?: string } }
  } | null
  const remoteErrorCode = remoteError?.response?.data?.code
  const remoteErrorStatus = remoteError?.response?.status
  const remoteErrorMessage = remoteErrorCode === 'SALON_ACCESS_DENIED' || remoteErrorCode === 'SERVICE_SALON_SCOPE_DENIED'
    ? 'You do not have access to this salon.'
    : remoteErrorCode === 'BRANCH_ACCESS_DENIED'
      ? 'You do not have access to this branch.'
      : remoteErrorCode === 'VENDOR_ACCESS_DENIED' || remoteErrorCode === 'SERVICE_VENDOR_SCOPE_DENIED'
        ? 'You do not have access to this Vendor.'
      : remoteErrorStatus === 401
        ? 'Your session has expired. Please sign in again.'
        : remoteErrorStatus === 403
          ? 'You are not authorized to load these options.'
          : remoteErrorStatus === 404
            ? `${label} was not found.`
            : remoteErrorStatus === 409
              ? 'These options changed while you were selecting. Please refresh and try again.'
              : remoteErrorStatus === 429
                ? 'Too many requests. Please wait a moment and try again.'
            : remoteErrorStatus === 400 || remoteErrorStatus === 422
              ? `The selected ${label.toLowerCase()} could not be validated. Please choose again.`
            : remoteErrorStatus && remoteErrorStatus >= 500
              ? `Unable to load ${label.toLowerCase()} options right now.`
              : remoteErrorStatus
                ? `Unable to load ${label.toLowerCase()} options. Please try again.`
                : 'Unable to load options. Check your connection and try again.'

  return (
    <div className={className}>
      <span className="mb-1 block text-xs font-medium text-muted-foreground">{label}</span>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button type="button" variant="outline" role="combobox" aria-label={label} aria-expanded={open} aria-busy={isBusy} disabled={disabled} className="h-9 w-full justify-between px-3 font-normal">
            <span className="truncate">{selected?.name || valueLabel || allLabel}</span>
            {isBusy
              ? <Loader2 className="ml-2 h-4 w-4 shrink-0 animate-spin text-muted-foreground" />
              : <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />}
          </Button>
        </PopoverTrigger>
        <PopoverContent align="start" className="w-[var(--radix-popover-trigger-width)] min-w-56 p-0">
          <Command shouldFilter={false}>
            <CommandInput placeholder={placeholder} value={search} onValueChange={setSearch} />
            <CommandList onScroll={(event) => {
              const element = event.currentTarget
              if (element.scrollHeight - element.scrollTop - element.clientHeight < 32 && remoteQuery.hasNextPage && !remoteQuery.isFetchingNextPage) {
                void remoteQuery.fetchNextPage()
              }
            }}>
              {allowEmptySelection && <CommandItem value={`all-${label}`} onSelect={() => { onChange(''); setOpen(false); setSearch('') }}>
                <Check className={`h-4 w-4 ${!value ? 'opacity-100' : 'opacity-0'}`} />{allLabel}
              </CommandItem>}
              {isLoading && <p className="px-3 py-4 text-sm text-muted-foreground">Loading {label.toLowerCase()}...</p>}
              {hasError && <div className="px-3 py-4 text-sm text-destructive">
                <p>{remoteErrorMessage}</p>
                {loadOptions && <Button type="button" variant="ghost" className="mt-2 h-8 w-full text-xs" onClick={() => void remoteQuery.refetch()}>
                  {t('common.try_again')}
                </Button>}
              </div>}
              {!isLoading && !hasError && !visibleOptions.length && <CommandEmpty>{emptyLabel}</CommandEmpty>}
              {!hasError && visibleOptions.map((option) => (
                <CommandItem key={option.id} value={`${option.name} ${option.id}`} onSelect={() => { onChange(option.id, option); setOpen(false); setSearch('') }}>
                  <Check className={`h-4 w-4 ${value === option.id ? 'opacity-100' : 'opacity-0'}`} />
                  <span>{option.name}{option.description && <span className="ml-2 text-xs text-muted-foreground">{option.description}</span>}</span>
                </CommandItem>
              ))}
              {remoteQuery.isFetchingNextPage && <p className="px-3 py-2 text-center text-xs text-muted-foreground">Loading more...</p>}
              {loadOptions && remoteQuery.hasNextPage && !remoteQuery.isFetchingNextPage && (
                <Button type="button" variant="ghost" className="w-full justify-center text-xs" onClick={() => void remoteQuery.fetchNextPage()}>
                  Load more results
                </Button>
              )}
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
    </div>
  )
}