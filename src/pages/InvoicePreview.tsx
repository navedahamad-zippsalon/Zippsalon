import { useRef } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { ArrowLeft, Download, Printer } from 'lucide-react'
import { toast } from 'sonner'
import { usePermissionContext } from '@/components/PermissionGuard'
import { Button } from '@/components/ui/button'
import { billingService } from '@/services/billing.service'
import { buildBookingInvoiceHtml } from '@/utils/booking-invoice'

export default function InvoicePreview() {
  const { id = '' } = useParams()
  const navigate = useNavigate()
  const frame = useRef<HTMLIFrameElement>(null)
  const { hasPermission, isLoading: permissionsLoading } = usePermissionContext()
  const canPrint = hasPermission('invoices.print') || hasPermission('billing.print')
  const canDownload = hasPermission('invoices.download') || hasPermission('billing.download')
  const query = useQuery({
    queryKey: ['billing-invoice', id],
    queryFn: ({ signal }) => billingService.getInvoice(id, signal),
    enabled: Boolean(id),
    retry: 1,
  })

  const print = () => {
    const printWindow = frame.current?.contentWindow
    if (!printWindow) {
      toast.error('The invoice preview is not ready to print.')
      return
    }
    printWindow.focus()
    printWindow.print()
  }
  const download = async () => {
    if (!query.data) return
    try {
      const blob = await billingService.downloadInvoice(query.data.id)
      const objectUrl = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = objectUrl
      link.download = `${query.data.invoiceNumber || query.data.id}.pdf`
      link.click()
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000)
    } catch (error) {
      const status = (error as { response?: { status?: number } })?.response?.status
      toast.error(status === 403 ? 'You do not have permission to download invoices.' : 'Unable to download this invoice.')
    }
  }

  return (
    <main className="mx-auto max-w-6xl space-y-4 p-4 sm:p-8">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <Button variant="ghost" className="-ml-3" onClick={() => navigate(`/billing/invoices/${encodeURIComponent(id)}`)}>
          <ArrowLeft className="mr-2 h-4 w-4" />Invoice details
        </Button>
        <div className="flex gap-2">
          {!permissionsLoading && canPrint && <Button variant="outline" onClick={print}><Printer className="mr-2 h-4 w-4" />Print invoice</Button>}
          {!permissionsLoading && canDownload && <Button variant="outline" onClick={() => void download()}><Download className="mr-2 h-4 w-4" />Download PDF</Button>}
        </div>
      </header>
      {query.isLoading && <div role="status" className="rounded-lg border p-8 text-center text-muted-foreground">Loading invoice…</div>}
      {query.isError && (
        <div role="alert" className="rounded-lg border border-destructive/40 p-6 text-sm text-destructive">
          Unable to load this invoice. Check your connection and permissions, then try again.
          <Button className="ml-3" size="sm" variant="outline" onClick={() => void query.refetch()}>Retry</Button>
        </div>
      )}
      {query.data && (
        <iframe
          ref={frame}
          title={`Invoice ${query.data.invoiceNumber}`}
          srcDoc={buildBookingInvoiceHtml(query.data)}
          className="h-[75vh] w-full rounded-lg border bg-white shadow-sm"
        />
      )}
      <footer className="text-center text-xs text-muted-foreground">
        <Link to={`/billing/invoices/${encodeURIComponent(id)}`} className="hover:text-primary hover:underline">Return to invoice details</Link>
      </footer>
    </main>
  )
}
