import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertCircle, Check, Copy, Eye, Loader2, MessageCircle, RefreshCw, Share2, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { PaginationControls } from '@/components/ui/pagination-controls'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { usePermissionContext } from '@/components/PermissionGuard'
import { inviteService, type InviteCode, type InviteStatus } from '@/services/invite.service'

const dateLabel = (date: string | null) => {
  if (!date) return '—'
  const timestamp = Date.parse(date)
  return Number.isFinite(timestamp) ? new Date(timestamp).toLocaleString() : '—'
}

const retryInviteQuery = (failureCount: number, error: unknown) => {
  const request = error as { code?: string; response?: { status?: number } }
  const status = request?.response?.status
  return failureCount < 1
    && ![400, 401, 403, 404, 409, 422].includes(status ?? 0)
    && request?.code !== 'ERR_CANCELED'
}

const statusClass: Record<string, string> = {
  ACTIVE: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400',
  USED: 'bg-blue-500/10 text-blue-700 dark:text-blue-400',
  EXPIRED: 'bg-muted text-muted-foreground',
  REVOKED: 'bg-destructive/10 text-destructive',
}

function inviteErrorMessage(error: unknown, operation: 'generate' | 'list' | 'revoke' | 'request' = 'request') {
  const request = error as {
    code?: string
    response?: { status?: number; data?: { code?: string; errorCode?: string; message?: unknown } }
  }
  const response = request?.response
  const status = response?.status
  const errorCode = response?.data?.code ?? response?.data?.errorCode
  const codeMessages: Record<string, string> = {
    INVITE_CODE_EXISTS: 'Invite code already exists. Please generate another.',
    INVITE_ALREADY_EXISTS: 'Invite code already exists. Please generate another.',
    INVITE_EXPIRED: 'Invite code has expired.',
    INVITE_CODE_EXPIRED: 'Invite code has expired.',
    INVITE_ALREADY_USED: 'Invite code has already been used.',
    INVITE_CODE_USED: 'Invite code has already been used.',
  }
  if (errorCode && codeMessages[errorCode]) return codeMessages[errorCode]
  if (status === 401) return 'Your session has expired. Please sign in again.'
  if (status === 403) return "You don't have permission to manage invite codes."
  if (status === 404) return 'The invitation was not found. Refresh the list and try again.'
  if (status === 409) return 'Invite code already exists or its status has changed. Please refresh and try again.'
  if (status && status >= 500) return 'The invite service is temporarily unavailable. Please try again shortly.'
  if (status === 400 || status === 422) return 'The invite request was rejected. Check the invitation and try again.'
  if (status === 408 || request?.code === 'ECONNABORTED' || request?.code === 'ETIMEDOUT') {
    return 'The request timed out. Check your connection and retry.'
  }
  if (!response || request?.code === 'ERR_NETWORK') return 'Network error. Please check your connection.'

  const message = response?.data?.message
  if (typeof message === 'string' && message.trim()
    && !/stack|exception|prisma|sql|internal server error|axioserror|traceback|node_modules|<html|(?:^|\n)\s*at\s.+:\d+:\d+/i.test(message)) return message
  if (error instanceof Error && !/the invite api returned|stack|exception|prisma|sql|axioserror|traceback|node_modules|<html|(?:^|\n)\s*at\s.+:\d+:\d+/i.test(error.message)) return error.message
  if (operation === 'generate') return 'Unable to generate invite code. Please try again.'
  if (operation === 'list') return 'Unable to load invite codes. Please retry.'
  if (operation === 'revoke') return 'Unable to revoke invitation. Please try again.'
  return 'Unable to complete the invitation request. Please try again.'
}

function StatusBadge({ status }: { status: InviteStatus | null }) {
  const label = status ? status.replaceAll('_', ' ') : '—'
  return <Badge className={statusClass[status ?? ''] ?? 'bg-muted text-muted-foreground'}>{label}</Badge>
}

function TableSkeleton() {
  return <div role="status" aria-label="Loading invite codes" className="space-y-2 rounded-xl border p-4">
    {Array.from({ length: 5 }, (_, row) => <div key={row} className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
      {Array.from({ length: 6 }, (_, cell) => <div key={cell} className="h-5 animate-pulse rounded bg-muted" />)}
    </div>)}
  </div>
}

export default function InviteCodeManagement() {
  const { hasPermission, isLoading: permissionsLoading } = usePermissionContext()
  const queryClient = useQueryClient()
  const [page, setPage] = useState(1)
  const [status, setStatus] = useState('')
  const [generatedInvite, setGeneratedInvite] = useState<InviteCode | null>(null)
  const [selectedInvite, setSelectedInvite] = useState<InviteCode | null>(null)
  const [inviteToRevoke, setInviteToRevoke] = useState<InviteCode | null>(null)
  const canView = hasPermission('invites.view')
  const canCreate = hasPermission('invites.create')
  const canRevoke = hasPermission('invites.revoke')

  const invitesQuery = useQuery({
    queryKey: ['invites', 'list', page, status],
    queryFn: ({ signal }) => inviteService.list({ page, limit: 10, ...(status ? { status } : {}) }, signal),
    enabled: canView && !permissionsLoading,
    staleTime: 15_000,
    retry: retryInviteQuery,
  })

  const generateMutation = useMutation({
    mutationFn: inviteService.generate,
    onSuccess: async (invite) => {
      setGeneratedInvite(invite)
      await queryClient.invalidateQueries({ queryKey: ['invites', 'list'] })
      toast.success('Invite code generated successfully.')
    },
    onError: (error) => toast.error(inviteErrorMessage(error, 'generate')),
  })

  const revokeMutation = useMutation({
    mutationFn: (id: string) => inviteService.revoke(id),
    onSuccess: async () => {
      setInviteToRevoke(null)
      await queryClient.invalidateQueries({ queryKey: ['invites', 'list'] })
      toast.success('Invitation revoked successfully.')
    },
    onError: (error) => toast.error(inviteErrorMessage(error, 'revoke')),
  })

  const copyCode = async (code: string) => {
    try {
      if (!navigator.clipboard?.writeText) throw new Error('Clipboard access is unavailable.')
      await navigator.clipboard.writeText(code)
      toast.success('Invite code copied.')
    } catch {
      toast.error('Unable to copy the invite code. Please select and copy it manually.')
    }
  }

  const shareWhatsApp = (code: string) => {
    const message = `Use this ZippSalon invite code: ${code}`
    const opened = window.open(`https://wa.me/?text=${encodeURIComponent(message)}`, '_blank', 'noopener,noreferrer')
    if (!opened) toast.error('Unable to open WhatsApp. Copy the invite code to share it.')
  }

  const shareInvite = async (code: string) => {
    if (!navigator.share) {
      shareWhatsApp(code)
      return
    }
    try {
      await navigator.share({ title: 'ZippSalon invitation', text: `Use this ZippSalon invite code: ${code}` })
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') return
      shareWhatsApp(code)
    }
  }

  const rows = invitesQuery.data?.items ?? []
  const pagination = invitesQuery.data?.pagination
  const revoke = () => {
    if (!inviteToRevoke?.id || revokeMutation.isPending) return
    revokeMutation.mutate(inviteToRevoke.id)
  }

  return <div className="space-y-5">
    <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <h2 className="text-xl font-semibold tracking-tight">Invite Codes</h2>
        <p className="mt-1 text-sm text-muted-foreground">Generate backend-issued codes and manage their invitation status.</p>
      </div>
      {canCreate && <Button disabled={generateMutation.isPending} onClick={() => {
        setGeneratedInvite(null)
        generateMutation.mutate()
      }}>
        {generateMutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Check className="mr-2 h-4 w-4" />}
        {generateMutation.isPending ? 'Generating…' : 'Generate Invite Code'}
      </Button>}
    </header>

    {generatedInvite && <section aria-label="Generated invite code" className="rounded-xl border border-primary/25 bg-primary/5 p-5 sm:p-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2"><h3 className="text-base font-semibold">Invite code ready</h3><StatusBadge status={generatedInvite.status} /></div>
          <p className="font-mono text-2xl font-bold tracking-wider sm:text-3xl">{generatedInvite.code}</p>
          <dl className="grid gap-3 text-sm sm:grid-cols-2">
            <div><dt className="text-muted-foreground">Created</dt><dd className="mt-0.5 font-medium">{dateLabel(generatedInvite.createdAt)}</dd></div>
            <div><dt className="text-muted-foreground">Expires</dt><dd className="mt-0.5 font-medium">{generatedInvite.expiresAt ? dateLabel(generatedInvite.expiresAt) : 'No expiry configured'}</dd></div>
          </dl>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => void copyCode(generatedInvite.code)}><Copy className="mr-2 h-4 w-4" />Copy Invite Code</Button>
          <Button variant="outline" onClick={() => void shareInvite(generatedInvite.code)}><Share2 className="mr-2 h-4 w-4" />Share Invitation</Button>
          <Button variant="outline" onClick={() => shareWhatsApp(generatedInvite.code)}><MessageCircle className="mr-2 h-4 w-4" />WhatsApp</Button>
        </div>
      </div>
    </section>}

    {canView && <section className="space-y-3">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div><h3 className="text-lg font-semibold">Invitations</h3><p className="text-sm text-muted-foreground">Codes and their current status from the invite service.</p></div>
        <div className="flex items-center gap-2">
          <select aria-label="Filter invite codes by status" value={status} onChange={(event) => {
            setStatus(event.target.value)
            setPage(1)
          }} className="h-10 rounded-md border border-input bg-background px-3 text-sm">
            <option value="">All statuses</option>
            {(['ACTIVE', 'USED', 'EXPIRED', 'REVOKED'] as const).map((value) => <option key={value} value={value}>{value}</option>)}
          </select>
          <Button type="button" variant="outline" disabled={invitesQuery.isFetching} onClick={() => void invitesQuery.refetch()}>
            <RefreshCw className={`mr-2 h-4 w-4 ${invitesQuery.isFetching ? 'animate-spin' : ''}`} />Refresh
          </Button>
        </div>
      </div>

      {invitesQuery.isError
        ? <div role="alert" className="flex flex-col items-center gap-3 rounded-xl border border-destructive/30 p-8 text-center">
          <AlertCircle className="h-6 w-6 text-destructive" />
          <p className="text-sm text-destructive">{inviteErrorMessage(invitesQuery.error, 'list')}</p>
          <Button variant="outline" onClick={() => void invitesQuery.refetch()}>Retry</Button>
        </div>
        : invitesQuery.isLoading
          ? <TableSkeleton />
          : <div className="overflow-x-auto rounded-xl border bg-card">
            <Table>
              <TableHeader><TableRow>
                <TableHead>Invite Code</TableHead><TableHead>Status</TableHead><TableHead>Created Date</TableHead>
                <TableHead>Expiry Date</TableHead><TableHead>Used Date</TableHead><TableHead className="text-right">Actions</TableHead>
              </TableRow></TableHeader>
              <TableBody>
                {rows.length === 0
                  ? <TableRow><TableCell colSpan={6} className="h-28 text-center text-muted-foreground">No invite codes found. Generate a code to get started.</TableCell></TableRow>
                  : rows.map((invite) => <TableRow key={invite.id ?? invite.code}>
                    <TableCell className="font-mono font-semibold">{invite.code}</TableCell>
                    <TableCell><StatusBadge status={invite.status} /></TableCell>
                    <TableCell>{dateLabel(invite.createdAt)}</TableCell>
                    <TableCell>{invite.expiresAt ? dateLabel(invite.expiresAt) : '—'}</TableCell>
                    <TableCell>{dateLabel(invite.usedAt)}</TableCell>
                    <TableCell><div className="flex justify-end gap-1">
                      <Button type="button" size="icon" variant="ghost" title="Copy invite code" aria-label={`Copy invite code ${invite.code}`} onClick={() => void copyCode(invite.code)}><Copy className="h-4 w-4" /></Button>
                      <Button type="button" size="icon" variant="ghost" title="View invite code" aria-label={`View invite code ${invite.code}`} onClick={() => setSelectedInvite(invite)}><Eye className="h-4 w-4" /></Button>
                      {canRevoke && invite.id && invite.status === 'ACTIVE' && <Button type="button" size="icon" variant="ghost" title="Revoke invite code" aria-label={`Revoke invite code ${invite.code}`} disabled={revokeMutation.isPending} onClick={() => setInviteToRevoke(invite)}><Trash2 className="h-4 w-4 text-destructive" /></Button>}
                    </div></TableCell>
                  </TableRow>)}
              </TableBody>
            </Table>
          </div>}
      {pagination && pagination.pages > 1 && <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-muted-foreground">
        <span>{pagination.total.toLocaleString()} invitations</span>
        <PaginationControls page={page} pages={pagination.pages} setPage={setPage} isFetching={invitesQuery.isFetching} />
      </div>}
    </section>}

    {!canCreate && !canView && <p role="alert" className="rounded-lg border border-destructive/30 p-4 text-sm text-destructive">You do not have permission to view or generate invite codes.</p>}

    <Dialog open={Boolean(selectedInvite)} onOpenChange={(open) => !open && setSelectedInvite(null)}>
      <DialogContent className="max-w-md">
        <DialogHeader><DialogTitle>Invite Code Details</DialogTitle><DialogDescription>Invitation status and dates returned by the backend.</DialogDescription></DialogHeader>
        {selectedInvite && <div className="space-y-4">
          <div className="rounded-lg bg-muted/50 p-4 text-center"><p className="font-mono text-2xl font-bold tracking-wider">{selectedInvite.code}</p><div className="mt-2"><StatusBadge status={selectedInvite.status} /></div></div>
          <dl className="grid gap-3 text-sm sm:grid-cols-2">
            <div><dt className="text-muted-foreground">Created</dt><dd className="mt-0.5 font-medium">{dateLabel(selectedInvite.createdAt)}</dd></div>
            <div><dt className="text-muted-foreground">Expires</dt><dd className="mt-0.5 font-medium">{selectedInvite.expiresAt ? dateLabel(selectedInvite.expiresAt) : 'No expiry configured'}</dd></div>
            <div className="sm:col-span-2"><dt className="text-muted-foreground">Used</dt><dd className="mt-0.5 font-medium">{dateLabel(selectedInvite.usedAt)}</dd></div>
          </dl>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => void copyCode(selectedInvite.code)}><Copy className="mr-2 h-4 w-4" />Copy Invite Code</Button>
            <Button variant="outline" onClick={() => void shareInvite(selectedInvite.code)}><Share2 className="mr-2 h-4 w-4" />Share Invitation</Button>
          </div>
        </div>}
      </DialogContent>
    </Dialog>

    <AlertDialog open={Boolean(inviteToRevoke)} onOpenChange={(open) => !open && !revokeMutation.isPending && setInviteToRevoke(null)}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Revoke this invite code?</AlertDialogTitle>
          <AlertDialogDescription>This code will no longer be usable. This action cannot be undone.{inviteToRevoke ? ` Code: ${inviteToRevoke.code}.` : ''}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={revokeMutation.isPending}>Cancel</AlertDialogCancel>
          <AlertDialogAction disabled={revokeMutation.isPending} onClick={(event) => {
            event.preventDefault()
            revoke()
          }}>{revokeMutation.isPending ? 'Revoking…' : 'Revoke Invite Code'}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  </div>
}
