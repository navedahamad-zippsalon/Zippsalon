import { useEffect, useState, useMemo } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { leadsService } from '@/services/leads.service'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { toast } from 'sonner'
import { UserPlus, Search, Phone, Mail, ChevronLeft, ChevronRight, ArrowUpDown, Info, ShieldCheck, UserCheck, XCircle } from 'lucide-react'
import { format } from 'date-fns'
import {
  flexRender,
  getCoreRowModel,
  useReactTable,
  type SortingState,
} from '@tanstack/react-table'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
    Tooltip,
    TooltipContent,
    TooltipProvider,
    TooltipTrigger,
  } from "@/components/ui/tooltip"

export default function LeadsList() {
  const queryClient = useQueryClient()
  const [page, setPage] = useState(1)
  const [search, setSearch] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [sorting, setSorting] = useState<SortingState>([{ id: 'createdAt', desc: true }])

  // Debounce search
  useEffect(() => {
    const handler = setTimeout(() => {
      setDebouncedSearch(search)
      setPage(1)
    }, 500)
    return () => clearTimeout(handler)
  }, [search])

  const currentSort = sorting[0]

  const { data, isLoading } = useQuery({
    queryKey: ['leads', page, debouncedSearch, currentSort?.id, currentSort?.desc],
    queryFn: () => leadsService.getAllLeads({
      page,
      limit: 10,
      search: debouncedSearch,
      sortBy: currentSort?.id || 'createdAt',
      sortOrder: currentSort?.desc ? 'desc' : 'asc'
    })
  })

  const updateStatusMutation = useMutation({
    mutationFn: ({ id, status }: { id: string, status: string }) => leadsService.updateLeadStatus(id, status),
    onSuccess: () => {
      toast.success('Lead status updated')
      queryClient.invalidateQueries({ queryKey: ['leads'] })
    },
    onError: (err: any) => {
      toast.error(err.response?.data?.message || 'Failed to update status')
    }
  })

  const getStatusIcon = (status: string) => {
    switch (status) {
      case 'NEW': return <Info className="h-3 w-3" />;
      case 'CONTACTED': return <Phone className="h-3 w-3" />;
      case 'QUALIFIED': return <ShieldCheck className="h-3 w-3" />;
      case 'CONVERTED': return <UserCheck className="h-3 w-3" />;
      case 'REJECTED': return <XCircle className="h-3 w-3" />;
      default: return null;
    }
  }

  const columns = useMemo(() => [
    {
      accessorKey: 'createdAt',
      header: ({ column }: any) => (
        <Button variant="ghost" onClick={() => column.toggleSorting(column.getIsSorted() === "asc")} className="-ml-4 hover:bg-transparent">
          Date <ArrowUpDown className="ml-2 h-4 w-4" />
        </Button>
      ),
      cell: ({ row }: any) => (
        <div className="flex flex-col">
            <span className="text-sm font-medium">{format(new Date(row.original.createdAt), 'MMM dd, yyyy')}</span>
            <span className="text-xs text-muted-foreground">{format(new Date(row.original.createdAt), 'HH:mm')}</span>
        </div>
      )
    },
    {
      accessorKey: 'name',
      header: ({ column }: any) => (
        <Button variant="ghost" onClick={() => column.toggleSorting(column.getIsSorted() === "asc")} className="-ml-4 hover:bg-transparent">
          Lead Name <ArrowUpDown className="ml-2 h-4 w-4" />
        </Button>
      ),
      cell: ({ row }: any) => (
        <div>
          <p className="font-semibold text-foreground">{row.original.name}</p>
          <div className="flex items-center gap-3 mt-1">
            <span className="text-xs text-muted-foreground flex items-center gap-1"><Mail className="h-3 w-3" /> {row.original.email}</span>
            <span className="text-xs text-muted-foreground flex items-center gap-1">
              <Phone className="h-3 w-3" /> {row.original.countryCode} {row.original.phone}
            </span>
          </div>
        </div>
      )
    },
    {
      accessorKey: 'message',
      header: 'Message',
      cell: ({ row }: any) => (
        <div className="max-w-[200px] truncate text-sm text-muted-foreground" title={row.original.message}>
          {row.original.message || '-'}
        </div>
      )
    },
    {
      id: 'metadata',
      header: 'Source Info',
      cell: ({ row }: any) => {
        const meta = row.original.metadata || {};
        return (
          <TooltipProvider>
            <Tooltip>
              <TooltipTrigger asChild>
                <div className="flex gap-1 cursor-help">
                    {meta.source && <span className="px-1.5 py-0.5 rounded bg-blue-100 text-blue-700 text-[10px] font-bold uppercase">{meta.source}</span>}
                    {meta.campaign && meta.campaign !== 'none' && <span className="px-1.5 py-0.5 rounded bg-purple-100 text-purple-700 text-[10px] font-bold uppercase">{meta.campaign}</span>}
                    {!meta.source && !meta.campaign && <span className="text-xs text-muted-foreground italic">No metadata</span>}
                </div>
              </TooltipTrigger>
              <TooltipContent className="max-w-xs">
                <div className="space-y-1 py-1">
                    {Object.entries(meta).map(([key, val]) => (
                        <div key={key} className="text-[10px] flex justify-between gap-4">
                            <span className="font-bold text-muted-foreground uppercase">{key}:</span>
                            <span className="truncate">{String(val)}</span>
                        </div>
                    ))}
                </div>
              </TooltipContent>
            </Tooltip>
          </TooltipProvider>
        )
      }
    },
    {
      accessorKey: 'status',
      header: 'Status',
      cell: ({ row }: any) => (
        <Select 
          defaultValue={row.original.status} 
          onValueChange={(val) => updateStatusMutation.mutate({ id: row.original.id, status: val })}
        >
          <SelectTrigger className={`w-[130px] h-8 text-xs font-bold rounded-full ${
            row.original.status === 'NEW' ? 'bg-blue-50 text-blue-600 border-blue-200' :
            row.original.status === 'CONTACTED' ? 'bg-orange-50 text-orange-600 border-orange-200' :
            row.original.status === 'QUALIFIED' ? 'bg-green-50 text-green-600 border-green-200' :
            row.original.status === 'CONVERTED' ? 'bg-primary/10 text-primary border-primary/20' :
            'bg-slate-50 text-slate-600 border-slate-200'
          }`}>
            <div className="flex items-center gap-2">
                {getStatusIcon(row.original.status)}
                <SelectValue />
            </div>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="NEW">New</SelectItem>
            <SelectItem value="CONTACTED">Contacted</SelectItem>
            <SelectItem value="QUALIFIED">Qualified</SelectItem>
            <SelectItem value="CONVERTED">Converted</SelectItem>
            <SelectItem value="REJECTED">Rejected</SelectItem>
          </SelectContent>
        </Select>
      )
    }
  ], [])

  const table = useReactTable({
    data: data?.leads || [],
    columns,
    getCoreRowModel: getCoreRowModel(),
    onSortingChange: setSorting,
    state: {
      sorting,
    },
    manualSorting: true,
  })

  return (
    <div className="p-8 max-w-7xl mx-auto animate-in fade-in duration-500">
      <div className="flex items-center justify-between mb-8">
        <div>
          <h1 className="text-3xl font-bold text-foreground flex items-center gap-3">
            <UserPlus className="h-8 w-8 text-primary" />
            Leads Management
          </h1>
          <p className="text-muted-foreground mt-2">Track and manage potential salon vendors and inquiries</p>
        </div>
      </div>

      <div className="bg-card border border-border rounded-xl shadow-sm overflow-hidden flex flex-col">
        <div className="p-4 border-b border-border bg-muted/20 flex gap-4">
          <div className="relative flex-1 max-w-md">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Search by name, email or phone..."
              className="pl-9"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        </div>

        <div className="flex-1 overflow-auto">
          <Table>
            <TableHeader className="bg-muted/50">
              {table.getHeaderGroups().map((headerGroup) => (
                <TableRow key={headerGroup.id}>
                  {headerGroup.headers.map((header) => (
                    <TableHead key={header.id} className="py-3">
                      {header.isPlaceholder ? null : flexRender(header.column.columnDef.header, header.getContext())}
                    </TableHead>
                  ))}
                </TableRow>
              ))}
            </TableHeader>
            <TableBody>
              {isLoading ? (
                <TableRow>
                  <TableCell colSpan={columns.length} className="h-32 text-center text-muted-foreground">
                    <div className="flex items-center justify-center gap-2">
                      <div className="w-4 h-4 border-2 border-primary border-t-transparent rounded-full animate-spin" />
                      Loading leads...
                    </div>
                  </TableCell>
                </TableRow>
              ) : table.getRowModel().rows?.length ? (
                table.getRowModel().rows.map((row) => (
                  <TableRow key={row.id} className="hover:bg-muted/50 transition-colors">
                    {row.getVisibleCells().map((cell) => (
                      <TableCell key={cell.id} className="py-4">
                        {flexRender(cell.column.columnDef.cell, cell.getContext())}
                      </TableCell>
                    ))}
                  </TableRow>
                ))
              ) : (
                <TableRow>
                  <TableCell colSpan={columns.length} className="h-32 text-center text-muted-foreground">
                    No leads found.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>

        {data && data.totalPages > 1 && (
          <div className="p-4 border-t border-border bg-muted/10 flex items-center justify-between">
            <p className="text-sm text-muted-foreground">
              Showing {(page - 1) * data.limit + 1} to {Math.min(page * data.limit, data.total)} of {data.total} entries
            </p>
            <div className="flex items-center gap-2">
              <Button variant="outline" size="sm" disabled={page === 1} onClick={() => setPage(p => p - 1)}>
                <ChevronLeft className="h-4 w-4 mr-1" /> Prev
              </Button>
              <div className="text-sm font-medium px-2">Page {page} of {data.totalPages}</div>
              <Button variant="outline" size="sm" disabled={page === data.totalPages} onClick={() => setPage(p => p + 1)}>
                Next <ChevronRight className="h-4 w-4 ml-1" />
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
