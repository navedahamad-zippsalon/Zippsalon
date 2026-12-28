import { useMemo, useState } from 'react'
import { City, Country } from 'country-state-city'
import { Check, ChevronsUpDown, Download, Loader2, Search, X } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import { Badge } from '@/components/ui/badge'
import SearchableSelect from '@/components/filters/SearchableSelect'
import { adminService } from '@/services/admin.service'
import { staffService } from '@/services/staff.service'
import { normalizeRole, useAuthStore } from '@/store/useAuthStore'
import type { SearchableOptionPage } from '@/components/filters/SearchableSelect'
import { useBranchAccess } from '@/components/PermissionGuard'

export type Option = {
  value: string
  label: string
}

export interface AdminFilterPanelProps {
  module?: 'services' | 'customers' | 'staff' | 'bookings' | 'branches' | 'salons'

  filters: Record<string, any>
  onChange: (filters: any) => void
  onClear: () => void
  deferApply?: boolean
  onApplyFilters?: (filters: Record<string, any>, search?: string) => void

  // Search input inside filter panel (optional)
  search?: string
  onSearchChange?: (search: string) => void
  searchPlaceholder?: string

  // Country & City flags (ONLY for Salon/Vendor module)
  showCountry?: boolean
  showCity?: boolean

  // Vendor options (for Admin)
  showVendor?: boolean
  vendorOptions?: Option[]
  isVendorsLoading?: boolean

  // Salon & Branch options
  salonOptions?: Option[]
  isSalonsLoading?: boolean
  branchOptions?: Option[]
  isBranchesLoading?: boolean
  showStaff?: boolean

  // Status & Role options
  statusOptions?: Option[]
  sourceOptions?: Option[]
  roleOptions?: Option[]

  // Date range
  showDateRange?: boolean

  // Total count
  totalCount?: number
  resourceName?: string

  // CSV Export
  exporting?: boolean
  onExport?: () => void
}

const ALL = '__all__'
const OPTION_LIMIT = 20

const pageOptions = (raw: unknown, aliases: string[], page: number): { records: Record<string, unknown>[]; hasMore: boolean } => {
  const root = raw && typeof raw === 'object' ? raw as Record<string, unknown> : {}
  const payload = root.data && typeof root.data === 'object' && !Array.isArray(root.data) ? root.data as Record<string, unknown> : root
  const itemsValue = [payload, root].flatMap((source) => aliases.map((key) => source[key])).find(Array.isArray)
  const records = Array.isArray(itemsValue) ? itemsValue.filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object')) : []
  const pagination = (payload.pagination || payload.meta || root.pagination || root.meta || {}) as Record<string, unknown>
  const current = Number(pagination.page ?? pagination.currentPage ?? page)
  const totalPages = Number(pagination.totalPages ?? pagination.total_pages ?? pagination.pages ?? 0)
  const explicitNext = pagination.hasNextPage ?? pagination.has_next_page ?? pagination.hasNext
  return {
    records,
    hasMore: explicitNext === undefined ? (totalPages ? current < totalPages : records.length >= OPTION_LIMIT) : Boolean(explicitNext),
  }
}

const feedOption = (record: Record<string, unknown>) => {
  const fullName = `${record.firstName ?? ''} ${record.lastName ?? ''}`.trim()
  return {
    id: String(record.id ?? record.value ?? ''),
    name: String(record.name ?? record.label ?? (fullName || record.email || '')),
  }
}

export function AdminFilterPanel({
  module,
  filters,
  onChange,
  onClear,
  deferApply = false,
  onApplyFilters,
  search,
  onSearchChange,
  searchPlaceholder,
  showCountry = false,
  showCity = false,
  showVendor = false,
  vendorOptions,
  isVendorsLoading,
  salonOptions,
  isSalonsLoading,
  branchOptions,
  isBranchesLoading,
  showStaff = false,
  statusOptions,
  sourceOptions,
  roleOptions,
  showDateRange,
  totalCount,
  resourceName,
  exporting,
  onExport,
}: AdminFilterPanelProps) {
  void module
  const user = useAuthStore((state) => state.user)
  const { hasAccess: canUseBranches } = useBranchAccess()
  const isAdmin = user?.roles.some((role) => ['ADMIN', 'SUPER_ADMIN'].includes(normalizeRole(role))) ?? false
  const [draftFilters, setDraftFilters] = useState(filters)
  const [draftSearch, setDraftSearch] = useState(search || '')
  const currentFilters = deferApply ? draftFilters : filters
  const currentSearch = deferApply ? draftSearch : search || ''
  const update = (next: Record<string, any>) => deferApply ? setDraftFilters(next) : onChange(next)
  // Countries list for Salon module
  const countries = useMemo(() => {
    if (!showCountry) return []
    return Country.getAllCountries()
  }, [showCountry])

  const selectedCountry = useMemo(() => {
    if (!showCountry || !currentFilters.country) return undefined
    return countries.find(
      c =>
        c.isoCode === currentFilters.country ||
        c.name.toLowerCase() === String(currentFilters.country).toLowerCase()
    )
  }, [showCountry, countries, currentFilters.country])

  // Cities list for selected country
  const cities = useMemo(() => {
    if (!showCity || !selectedCountry) return []
    return City.getCitiesOfCountry(selectedCountry.isoCode) || []
  }, [showCity, selectedCountry])

  const selectedCity = useMemo(() => {
    if (!showCity || !currentFilters.city) return undefined
    return cities.find(
      c => c.name.toLowerCase() === String(currentFilters.city).toLowerCase()
    )
  }, [showCity, cities, currentFilters.city])

  // Handle generic filter change
  const setFilter = (key: string, value: any) => {
    const next = {
      ...currentFilters,
      [key]: value === ALL || value === '' || value === undefined ? undefined : value,
      page: 1,
    }
    if (key === 'vendorId') {
      next.salonId = undefined
      next.branchId = undefined
      next.staffId = undefined
    }
    if (key === 'salonId') {
      next.branchId = undefined
      next.staffId = undefined
    }
    if (key === 'branchId') next.staffId = undefined
    update(next)
  }

  // Handle vendor selection (cascading: resets salon and branch)
  const handleVendorChange = (vendorId: string) => {
    const nextValue = vendorId === ALL ? undefined : vendorId
    update({
      ...currentFilters,
      vendorId: nextValue,
      salonId: undefined,
      branchId: undefined,
      staffId: undefined,
      page: 1,
    })
  }

  // Handle salon selection (with dependent branch clearing)
  const handleSalonChange = (salonId: string) => {
    const nextValue = salonId === ALL ? undefined : salonId
    const next: Record<string, any> = {
      ...currentFilters,
      salonId: nextValue,
      page: 1,
    }

    // If branch was selected, check if it's still valid under new salon
    if (currentFilters.branchId && nextValue) {
      const branchStillValid = branchOptions?.some(b => b.value === currentFilters.branchId)
      if (!branchStillValid) {
        next.branchId = undefined
        next.staffId = undefined
      }
    } else if (!nextValue) {
      // If salon cleared, also clear branch if it was scoped to that salon
      next.branchId = undefined
      next.staffId = undefined
    }

    update(next)
  }

  // Handle country selection
  const handleCountryChange = (isoCode: string) => {
    update({
      ...currentFilters,
      country: isoCode === ALL ? undefined : isoCode,
      city: undefined,
      vendorId: undefined,
      salonId: undefined,
      branchId: undefined,
      page: 1,
    })
  }

  // Handle city selection
  const handleCityChange = (cityName: string) => {
    update({
      ...currentFilters,
      city: cityName === ALL ? undefined : cityName,
      vendorId: undefined,
      salonId: undefined,
      branchId: undefined,
      page: 1,
    })
  }

  // Active filters list (exclude technical and pagination fields)
  const activeFilters = useMemo(() => {
    const ignoredKeys = ['page', 'limit', 'sortBy', 'sortOrder', 'filter', 'parentId']
    return Object.entries(currentFilters).filter(([key, value]) => !ignoredKeys.includes(key) && value)
  }, [currentFilters])

  // Build human-readable chip labels
  const getFilterLabel = (key: string, value: any): string => {
    if (key === 'country') {
      const country = countries.find(c => c.isoCode === String(value) || c.name === String(value))
      return country?.name || String(value)
    }
    if (key === 'city') {
      return String(value)
    }
    if (key === 'vendorId') {
      const vendor = vendorOptions?.find(v => v.value === String(value))
      return `Vendor: ${vendor?.label || 'Vendor'}`
    }
    if (key === 'salonId') {
      const salon = salonOptions?.find(s => s.value === String(value))
      return `Salon: ${salon?.label || 'Salon'}`
    }
    if (key === 'branchId') {
      const branch = branchOptions?.find(b => b.value === String(value))
      return `Branch: ${branch?.label || 'Branch'}`
    }
    if (key === 'status') {
      const status = statusOptions?.find(s => s.value === String(value))
      return status?.label || String(value)
    }
    if (key === 'source') {
      const source = sourceOptions?.find(option => option.value === String(value))
      return `Source: ${source?.label || String(value)}`
    }
    if (key === 'role') {
      const role = roleOptions?.find(r => r.value === String(value))
      return role?.label || String(value)
    }
    if (key === 'dateFrom') {
      return `From: ${String(value).slice(0, 10)}`
    }
    if (key === 'dateTo') {
      return `To: ${String(value).slice(0, 10)}`
    }
    return `${key}: ${String(value)}`
  }

  const removeFilter = (key: string) => {
    const next = { ...currentFilters, [key]: undefined, page: 1 }
    if (key === 'vendorId') {
      next.salonId = undefined
      next.branchId = undefined
      next.staffId = undefined
    }
    if (key === 'salonId') {
      next.branchId = undefined
      next.staffId = undefined
    }
    if (key === 'branchId') next.staffId = undefined
    if (key === 'country') {
      next.city = undefined
      next.vendorId = undefined
      next.salonId = undefined
      next.branchId = undefined
      next.staffId = undefined
    }
    if (key === 'city') {
      next.vendorId = undefined
      next.salonId = undefined
      next.branchId = undefined
      next.staffId = undefined
    }
    update(next)
  }

  const loadVendors = async (search: string, page: number, signal: AbortSignal): Promise<SearchableOptionPage> => {
    const response = await adminService.searchUsers({ search, page, limit: OPTION_LIMIT, role: 'VENDOR' }, signal)
    const result = pageOptions(response, ['users', 'items', 'results', 'rows', 'data'], page)
    const vendorRecords = result.records.filter((record) => {
      const roles = [record.roles, record.role].flatMap((value) => Array.isArray(value) ? value : value ? [value] : [])
      return roles.some((role) => {
        const name = typeof role === 'object' && role ? (role as Record<string, unknown>).name ?? (role as Record<string, unknown>).role : role
        return ['VENDOR', 'SALON_OWNER'].includes(normalizeRole(name))
      }) || Boolean(record.vendorId || record.isVendor)
    })
    return { items: vendorRecords.map(feedOption).filter((item) => item.id && item.name), hasMore: result.hasMore, nextPage: result.hasMore ? page + 1 : undefined }
  }

  const loadSalons = async (search: string, page: number, signal: AbortSignal): Promise<SearchableOptionPage> => {
    const response = await adminService.getAllSalons({
      search,
      page,
      limit: OPTION_LIMIT,
      filter: 'only_head_offices',
      country: currentFilters.country,
      city: currentFilters.city,
      vendorId: currentFilters.vendorId,
    }, signal)
    const result = pageOptions(response, ['salons', 'items', 'results', 'rows', 'data'], page)
    return { items: result.records.map(feedOption).filter((item) => item.id && item.name), hasMore: result.hasMore, nextPage: result.hasMore ? page + 1 : undefined }
  }

  const loadBranches = async (search: string, page: number, signal: AbortSignal): Promise<SearchableOptionPage> => {
    const response = await adminService.getAllSalons({
      search,
      page,
      limit: OPTION_LIMIT,
      filter: 'only_branches',
      parentId: currentFilters.salonId,
      vendorId: currentFilters.vendorId,
    }, signal)
    const result = pageOptions(response, ['salons', 'branches', 'items', 'results', 'rows', 'data'], page)
    return { items: result.records.map(feedOption).filter((item) => item.id && item.name), hasMore: result.hasMore, nextPage: result.hasMore ? page + 1 : undefined }
  }

  const loadStaff = async (search: string, page: number, signal: AbortSignal): Promise<SearchableOptionPage> => {
    const response = await staffService.getStaffPage(
      (canUseBranches && currentFilters.branchId) || currentFilters.salonId,
      { ...(canUseBranches && currentFilters.branchId ? { branchId: currentFilters.branchId } : {}), search, page, limit: 10 },
      signal,
    )
    return {
      items: response.items.map((item) => ({ id: String(item.id), name: `${item.user.firstName || ''} ${item.user.lastName || ''}`.trim() || 'Staff' })),
      hasMore: response.pagination.hasNextPage,
      nextPage: response.pagination.hasNextPage ? response.pagination.page + 1 : undefined,
    }
  }

  const applyDraft = () => {
    if (!deferApply) return
    if (onApplyFilters) onApplyFilters(draftFilters, draftSearch)
    else {
      onChange(draftFilters)
      onSearchChange?.(draftSearch)
    }
  }

  const clearDraft = () => {
    setDraftFilters({})
    setDraftSearch('')
    onClear()
  }

  return (
    <div className="space-y-4">
      {/* TOP ROW: Search & Count (if provided) */}
      {(onSearchChange !== undefined || totalCount !== undefined) && (
        <div className="flex flex-wrap items-center justify-between gap-4">
          {onSearchChange !== undefined && (
            <div className="relative flex-1 min-w-[240px] max-w-md">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder={searchPlaceholder || 'Search...'}
                className="pl-9 bg-background h-9"
                value={currentSearch}
                onChange={e => deferApply ? setDraftSearch(e.target.value) : onSearchChange?.(e.target.value)}
              />
              {currentSearch && (
                <button
                  type="button"
                  onClick={() => deferApply ? setDraftSearch('') : onSearchChange?.('')}
                  className="absolute right-2.5 top-2.5 text-muted-foreground hover:text-foreground"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
          )}

          {totalCount !== undefined && (
            <div className="text-sm font-medium text-muted-foreground">
              <span className="font-bold text-foreground">{totalCount}</span> {resourceName || 'records'} found
            </div>
          )}
        </div>
      )}

      {/* FILTER CONTROLS GRID */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-5">
        {/* =========================================
            COUNTRY FILTER (Salon/Vendor module only)
        ========================================== */}
        {showCountry && (
          <Popover>
            <PopoverTrigger asChild>
              <Button variant="outline" role="combobox" className="w-full justify-between font-normal h-9 bg-background">
                <span className="truncate">{selectedCountry?.name || 'All Countries'}</span>
                <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-[280px] p-0" align="start">
              <Command>
                <CommandInput placeholder="Search country..." />
                <CommandList>
                  <CommandEmpty>No country found.</CommandEmpty>
                  <CommandGroup>
                    <CommandItem value={ALL} onSelect={() => handleCountryChange(ALL)}>
                      <Check className={`mr-2 h-4 w-4 ${!currentFilters.country ? 'opacity-100' : 'opacity-0'}`} />
                      All Countries
                    </CommandItem>
                    {countries.map(country => (
                      <CommandItem
                        key={country.isoCode}
                        value={`${country.name} ${country.isoCode}`}
                        onSelect={() => handleCountryChange(country.isoCode)}
                      >
                        <Check
                          className={`mr-2 h-4 w-4 ${
                            selectedCountry?.isoCode === country.isoCode ? 'opacity-100' : 'opacity-0'
                          }`}
                        />
                        <span>{country.name}</span>
                        <span className="ml-auto text-xs text-muted-foreground">{country.isoCode}</span>
                      </CommandItem>
                    ))}
                  </CommandGroup>
                </CommandList>
              </Command>
            </PopoverContent>
          </Popover>
        )}

        {/* =========================================
            CITY FILTER (Salon/Vendor module only)
        ========================================== */}
        {showCity && (
          <Popover>
            <PopoverTrigger asChild>
              <Button
                variant="outline"
                role="combobox"
                disabled={!selectedCountry}
                className="w-full justify-between font-normal h-9 bg-background"
              >
                <span className="truncate">{selectedCity?.name || 'All Cities'}</span>
                <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-[280px] p-0" align="start">
              <Command>
                <CommandInput placeholder="Search city..." />
                <CommandList>
                  <CommandEmpty>No city found.</CommandEmpty>
                  <CommandGroup>
                    <CommandItem value={ALL} onSelect={() => handleCityChange(ALL)}>
                      <Check className={`mr-2 h-4 w-4 ${!currentFilters.city ? 'opacity-100' : 'opacity-0'}`} />
                      All Cities
                    </CommandItem>
                    {cities.map((city, index) => (
                      <CommandItem
                        key={`${city.countryCode}-${city.name}-${index}`}
                        value={`${city.name} ${city.stateCode || ''}`}
                        onSelect={() => handleCityChange(city.name)}
                      >
                        <Check
                          className={`mr-2 h-4 w-4 ${
                            selectedCity?.name === city.name ? 'opacity-100' : 'opacity-0'
                          }`}
                        />
                        <span>{city.name}</span>
                      </CommandItem>
                    ))}
                  </CommandGroup>
                </CommandList>
              </Command>
            </PopoverContent>
          </Popover>
        )}

        {/* =========================================
            VENDOR FILTER (Admin only)
        ========================================== */}
        {(showVendor || (vendorOptions && vendorOptions.length > 0)) && vendorOptions && (
          <SearchableSelect
            label="Vendor"
            value={currentFilters.vendorId}
            options={vendorOptions.map(option => ({ id: option.value, name: option.label }))}
            queryKey={['admin-filter-vendors']}
            loadOptions={isAdmin ? loadVendors : undefined}
            loading={isVendorsLoading}
            onChange={handleVendorChange}
            allLabel="All Vendors"
          />
        )}

        {/* =========================================
            SALON FILTER (Head Office)
        ========================================== */}
        {salonOptions && (
          <SearchableSelect
            label="Salon"
            value={currentFilters.salonId}
            options={salonOptions.map(option => ({ id: option.value, name: option.label }))}
            queryKey={['admin-filter-salons', currentFilters.country, currentFilters.city, currentFilters.vendorId]}
            loadOptions={isAdmin ? loadSalons : undefined}
            loading={isSalonsLoading}
            onChange={handleSalonChange}
            allLabel="All Salons"
          />
        )}

        {/* =========================================
            BRANCH FILTER (Dependent on Salon)
        ========================================== */}
        {canUseBranches && branchOptions && (
          <SearchableSelect
            label="Branch"
            value={currentFilters.branchId}
            options={branchOptions.map(option => ({ id: option.value, name: option.label }))}
            queryKey={['admin-filter-branches', currentFilters.salonId, currentFilters.vendorId]}
            loadOptions={isAdmin ? loadBranches : undefined}
            loading={isBranchesLoading}
            disabled={!currentFilters.salonId && !currentFilters.vendorId}
            onChange={val => setFilter('branchId', val)}
            allLabel="All Branches"
          />
        )}

        {showStaff && (
          <SearchableSelect
            label="Staff"
            value={currentFilters.staffId}
            queryKey={['admin-filter-staff', currentFilters.branchId, currentFilters.salonId]}
            loadOptions={loadStaff}
            disabled={!currentFilters.branchId && !currentFilters.salonId}
            onChange={val => setFilter('staffId', val)}
            allLabel="All Staff"
          />
        )}

        {/* =========================================
            STATUS FILTER
        ========================================== */}
        {statusOptions && (
          <SearchableSelect
            label="Status"
            value={currentFilters.status}
            options={statusOptions.map(option => ({ id: option.value, name: option.label }))}
            queryKey={['admin-filter-statuses', module]}
            onChange={val => setFilter('status', val)}
            allLabel="All Status"
          />
        )}

        {sourceOptions && (
          <SearchableSelect
            label="Booking Source"
            value={currentFilters.source}
            options={sourceOptions.map(option => ({ id: option.value, name: option.label }))}
            queryKey={['admin-filter-booking-sources', module]}
            onChange={value => setFilter('source', value)}
            allLabel="All Sources"
          />
        )}

        {/* =========================================
            ROLE FILTER (Staff module)
        ========================================== */}
        {roleOptions && (
          <SearchableSelect
            label="Role"
            value={currentFilters.role}
            options={roleOptions.map(option => ({ id: option.value, name: option.label }))}
            queryKey={['admin-filter-roles', module]}
            onChange={val => setFilter('role', val)}
            allLabel="All Roles"
          />
        )}

        {/* =========================================
            DATE RANGE (If enabled)
        ========================================== */}
        {showDateRange && (
          <>
            <Input
              type="date"
              aria-label="Date from"
              className="bg-background h-9"
              value={currentFilters.dateFrom || ''}
              onChange={e => setFilter('dateFrom', e.target.value)}
            />
            <Input
              type="date"
              aria-label="Date to"
              className="bg-background h-9"
              value={currentFilters.dateTo || ''}
              onChange={e => setFilter('dateTo', e.target.value)}
            />
          </>
        )}
      </div>

      {/* ACTIVE FILTER CHIPS & ACTION BUTTONS */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <div className="flex flex-wrap items-center gap-2">
          {activeFilters.length > 0 && (
            <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mr-1">
              Active:
            </span>
          )}

          {activeFilters.map(([key, value]) => (
            <Badge
              key={key}
              variant="secondary"
              className="px-2.5 py-1 text-xs flex items-center gap-1.5 font-medium bg-primary/10 text-primary border-primary/20 hover:bg-primary/15 transition-colors"
            >
              <span>{getFilterLabel(key, value)}</span>
              <button
                type="button"
                onClick={() => removeFilter(key)}
                className="hover:bg-primary/20 rounded-full p-0.5 focus:outline-none"
                aria-label={`Remove filter ${key}`}
              >
                <X className="h-3 w-3" />
              </button>
            </Badge>
          ))}

          {deferApply && (
            <Button type="button" size="sm" onClick={applyDraft} className="h-8">
              Apply Filters
            </Button>
          )}

          {(activeFilters.length > 0 || deferApply) && (
            <Button
              variant="ghost"
              size="sm"
              onClick={clearDraft}
              className="h-7 text-xs text-muted-foreground hover:text-destructive hover:bg-destructive/10"
            >
              Clear Filters
            </Button>
          )}
        </div>

        {/* EXPORT CSV BUTTON */}
        {onExport && (
          <Button
            variant="outline"
            size="sm"
            className="ml-auto h-9 font-medium shadow-sm hover:bg-primary hover:text-white transition-colors"
            disabled={exporting}
            onClick={onExport}
          >
            {exporting ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin text-primary" />
                <span>Exporting...</span>
              </>
            ) : (
              <>
                <Download className="mr-2 h-4 w-4" />
                <span>Export CSV</span>
              </>
            )}
          </Button>
        )}
      </div>
    </div>
  )
}
