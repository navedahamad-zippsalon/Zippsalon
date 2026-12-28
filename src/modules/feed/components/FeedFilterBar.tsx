import { useEffect, useState } from "react";
import { Filter, X } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { feedService } from "@/services/feed.service";
import { normalizeRole, useAuthStore } from "@/store/useAuthStore";
import type { FeedPagination, FeedStatusOption } from "@/types/feed";
import SearchableSelect, { type SearchableOptionPage } from "@/components/filters/SearchableSelect";
import {
  type FeedFilterKey,
  type FeedFilters,
  useFeedFiltersStore,
} from "../feed-filters.store";
import { useBranchAccess } from "@/components/PermissionGuard";

type OptionKind =
  "countryId" | "cityId" | "vendorId" | "salonId" | "branchId" | "staffId";

const labels: Record<FeedFilterKey, string> = {
  countryId: "Country",
  cityId: "City",
  vendorId: "Vendor",
  salonId: "Salon",
  branchId: "Branch",
  staffId: "Staff",
  status: "Status",
  search: "Search",
  fromDate: "Start date",
  toDate: "End date",
};

function SearchableFilter({
  kind,
  filters,
  currentLabel,
  onSelect,
  canViewVendors,
}: {
  kind: OptionKind;
  filters: FeedFilters;
  currentLabel?: string;
  onSelect: (key: FeedFilterKey, value: string, label: string) => void;
  canViewVendors: boolean;
}) {
  const { hasAccess: hasBranchAccess } = useBranchAccess()
  const parentScope =
    kind === "cityId"
      ? filters.countryId
      : kind === "vendorId"
        ? filters.cityId
        : kind === "salonId"
          ? [filters.cityId, filters.vendorId]
          : kind === "branchId"
            ? filters.salonId
            : kind === "staffId"
              ? (hasBranchAccess && filters.branchId) || filters.salonId
              : undefined;
  const value = filters[kind] || "";
  const allLabel = (
    {
      countryId: "All Countries",
      cityId: "All Cities",
      vendorId: "All Vendors",
      salonId: "All Salons",
      branchId: "All Branches",
      staffId: "All Staff",
    } as const
  )[kind];
  const disabled =
    (kind === "cityId" && !filters.countryId) ||
    (kind === "branchId" && !filters.salonId) ||
    (kind === "staffId" && !(filters.branchId || filters.salonId)) ||
    (kind === "vendorId" && !canViewVendors);

  const loadOptions = async (search: string, page: number, signal: AbortSignal): Promise<SearchableOptionPage> => {
    if (kind === "countryId") return feedService.getFeedCountries(search, page, signal);
    if (kind === "cityId") return feedService.getFeedCities({ countryId: filters.countryId || "", search }, page, signal);
    if (kind === "vendorId") return feedService.getFeedVendors({ cityId: filters.cityId, search }, page, signal);
    if (kind === "salonId") return feedService.getFeedSalons({ cityId: filters.cityId, vendorId: filters.vendorId, search }, page, signal);
    if (kind === "branchId") return feedService.getFeedBranches({ salonId: filters.salonId || "", search }, page, signal);
    return feedService.getFeedStaff({ branchId: (hasBranchAccess && filters.branchId) || filters.salonId || "", search }, page, signal);
  };

  return (
    <SearchableSelect
      label={labels[kind]}
      value={value}
      valueLabel={currentLabel}
      queryKey={["admin-feed-filter-options", kind, parentScope]}
      loadOptions={loadOptions}
      onChange={(nextValue, option) => onSelect(kind, nextValue, option?.name || "")}
      disabled={disabled}
      allLabel={allLabel}
      emptyLabel={`No ${labels[kind].toLowerCase()} options found.`}
    />
  );
}

function FilterFields({
  canViewVendors,
  idSuffix,
}: {
  canViewVendors: boolean;
  idSuffix: string;
}) {
  const { hasAccess: hasBranchAccess, isLoading } = useBranchAccess()
  const filters = useFeedFiltersStore((state) => state.draftFilters);
  const setDraftFilter = useFeedFiltersStore((state) => state.setDraftFilter);
  const removeAppliedFilter = useFeedFiltersStore((state) => state.removeAppliedFilter);
  useEffect(() => {
    if (!isLoading && !hasBranchAccess) removeAppliedFilter("branchId")
  }, [hasBranchAccess, isLoading, removeAppliedFilter])
  const statusesQuery = useQuery<FeedStatusOption[]>({
    queryKey: ["admin-feed-filter-statuses"],
    queryFn: async ({ signal }) =>
      (await feedService.getFeedFilters("", signal)).statuses,
    retry: false,
  });

  return (
    <>
      <div className="space-y-1 md:col-span-2">
        <label
          htmlFor={`feed-filter-search-${idSuffix}`}
          className="text-xs font-medium text-muted-foreground"
        >
          Search
        </label>
        <Input
          id={`feed-filter-search-${idSuffix}`}
          value={filters.search || ""}
          onChange={(event) =>
            setDraftFilter("search", event.target.value, event.target.value)
          }
          placeholder="Search posts or stories..."
        />
      </div>
      <SearchableFilter
        kind="countryId"
        filters={filters}
        currentLabel={useFeedFiltersStore.getState().draftLabels.countryId}
        onSelect={setDraftFilter}
        canViewVendors={canViewVendors}
      />
      <SearchableFilter
        kind="cityId"
        filters={filters}
        currentLabel={useFeedFiltersStore.getState().draftLabels.cityId}
        onSelect={setDraftFilter}
        canViewVendors={canViewVendors}
      />
      {canViewVendors && (
        <SearchableFilter
          kind="vendorId"
          filters={filters}
          currentLabel={useFeedFiltersStore.getState().draftLabels.vendorId}
          onSelect={setDraftFilter}
          canViewVendors={canViewVendors}
        />
      )}
      <SearchableFilter
        kind="salonId"
        filters={filters}
        currentLabel={useFeedFiltersStore.getState().draftLabels.salonId}
        onSelect={setDraftFilter}
        canViewVendors={canViewVendors}
      />
      {hasBranchAccess && <SearchableFilter
        kind="branchId"
        filters={filters}
        currentLabel={useFeedFiltersStore.getState().draftLabels.branchId}
        onSelect={setDraftFilter}
        canViewVendors={canViewVendors}
      />}
      <SearchableFilter
        kind="staffId"
        filters={filters}
        currentLabel={useFeedFiltersStore.getState().draftLabels.staffId}
        onSelect={setDraftFilter}
        canViewVendors={canViewVendors}
      />
      <div className="space-y-1">
        <label
          htmlFor={`feed-filter-status-${idSuffix}`}
          className="text-xs font-medium text-muted-foreground"
        >
          Status
        </label>
        <select
          id={`feed-filter-status-${idSuffix}`}
          value={filters.status || ""}
          onChange={(event) => {
            const selected = statusesQuery.data?.find(
              (item) => item.value === event.target.value,
            );
            setDraftFilter("status", event.target.value, selected?.label || "");
          }}
          className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
          disabled={statusesQuery.isError}
        >
          <option value="">All Status</option>
          {statusesQuery.data?.map((status) => (
            <option key={status.value} value={status.value}>
              {status.label}
            </option>
          ))}
        </select>
        {statusesQuery.isError && (
          <p className="text-xs text-destructive">
            Unable to load status options.
          </p>
        )}
      </div>
      <div className="space-y-1">
        <span className="text-xs font-medium text-muted-foreground">
          Date range
        </span>
        <div className="grid grid-cols-2 gap-2">
          <Input
            aria-label="Start date"
            type="date"
            value={filters.fromDate || ""}
            onChange={(event) =>
              setDraftFilter("fromDate", event.target.value, event.target.value)
            }
          />
          <Input
            aria-label="End date"
            type="date"
            value={filters.toDate || ""}
            onChange={(event) =>
              setDraftFilter("toDate", event.target.value, event.target.value)
            }
          />
        </div>
      </div>
    </>
  );
}

export default function FeedFilterBar({ story = false }: { story?: boolean }) {
  const user = useAuthStore((state) => state.user);
  const permissions = useAuthStore((state) => state.permissions);
  const roles = user?.roles.map(normalizeRole) || [];
  const canViewVendors =
    roles.some((role) =>
      ["ADMIN", "SUPER_ADMIN", "SUPERADMIN"].includes(role),
    ) ||
    [...permissions, ...(user?.permissions || [])].some((permission) =>
      ["feed.vendor.view", "admin.feed.view", "vendor.view"].includes(
        permission.toLowerCase(),
      ),
    );
  const applied = useFeedFiltersStore((state) => state.appliedFilters);
  const appliedLabels = useFeedFiltersStore((state) => state.appliedLabels);
  const applyFilters = useFeedFiltersStore((state) => state.applyFilters);
  const clearFilters = useFeedFiltersStore((state) => state.clearFilters);
  const removeFilter = useFeedFiltersStore(
    (state) => state.removeAppliedFilter,
  );
  const [mobileOpen, setMobileOpen] = useState(false);
  const selectedKeys = (Object.keys(applied) as FeedFilterKey[]).filter((key) =>
    Boolean(applied[key]),
  );
  const mobileFields = (
    <div className="grid gap-3 sm:grid-cols-2">
      <FilterFields canViewVendors={canViewVendors} idSuffix="mobile" />
    </div>
  );
  const desktopFields = (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-5">
      <FilterFields canViewVendors={canViewVendors} idSuffix="desktop" />
    </div>
  );
  const actions = (
    <div className="flex flex-wrap gap-2">
      <Button
        type="button"
        onClick={() => {
          applyFilters();
          setMobileOpen(false);
        }}
      >
        Apply Filters
      </Button>
      <Button
        type="button"
        variant="outline"
        onClick={() => {
          clearFilters();
          setMobileOpen(false);
        }}
      >
        Clear Filters
      </Button>
    </div>
  );

  return (
    <section
      aria-label={`${story ? "Stories" : "Posts"} filters`}
      className="space-y-3 rounded-md border bg-card p-3 sm:p-4"
    >
      <div className="flex items-center justify-between md:hidden">
        <span className="text-sm font-semibold">Filters</span>
        <Dialog open={mobileOpen} onOpenChange={setMobileOpen}>
          <DialogTrigger asChild>
            <Button type="button" variant="outline" size="sm">
              <Filter className="mr-2 h-4 w-4" />
              Filter
            </Button>
          </DialogTrigger>
          <DialogContent className="max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>Feed filters</DialogTitle>
            </DialogHeader>
            {mobileFields}
            {actions}
          </DialogContent>
        </Dialog>
      </div>
      <div className="hidden md:block">{desktopFields}</div>
      <div className="hidden md:flex">{actions}</div>
      {selectedKeys.length > 0 && (
        <div className="space-y-2 border-t pt-3">
          <p className="text-xs font-medium text-muted-foreground">
            Active filters
          </p>
          <div className="flex flex-wrap gap-2">
            {selectedKeys.map((key) => (
              <span
                key={key}
                className="inline-flex max-w-full items-center gap-1 rounded border bg-muted px-2 py-1 text-xs"
              >
                <span className="truncate">
                  {labels[key]}: {appliedLabels[key] || applied[key]}
                </span>
                <button
                  type="button"
                  aria-label={`Remove ${labels[key]} filter`}
                  onClick={() => removeFilter(key)}
                  className="rounded p-0.5 hover:bg-background"
                >
                  <X className="h-3 w-3" />
                </button>
              </span>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}

export function FeedPaginationControls({
  pagination,
  onPageChange,
}: {
  pagination: FeedPagination;
  onPageChange: (page: number) => void;
}) {
  if (pagination.totalPages <= 1) return null;
  const first = Math.max(
    1,
    Math.min(pagination.page - 1, pagination.totalPages - 4),
  );
  const pages = Array.from(
    { length: Math.min(5, pagination.totalPages) },
    (_, index) => first + index,
  );
  return (
    <nav
      aria-label="Feed pagination"
      className="flex flex-wrap items-center justify-center gap-1 border-t pt-4"
    >
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={!pagination.hasPreviousPage}
        onClick={() => onPageChange(pagination.page - 1)}
      >
        Previous
      </Button>
      {pages.map((page) => (
        <Button
          key={page}
          type="button"
          variant={page === pagination.page ? "default" : "outline"}
          size="sm"
          aria-current={page === pagination.page ? "page" : undefined}
          onClick={() => onPageChange(page)}
        >
          {page}
        </Button>
      ))}
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={!pagination.hasNextPage}
        onClick={() => onPageChange(pagination.page + 1)}
      >
        Next
      </Button>
    </nav>
  );
}
