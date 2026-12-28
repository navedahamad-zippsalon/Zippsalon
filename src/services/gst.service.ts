import apiClient from '@/lib/api-client'
import type { GSTConfig, GSTRate } from '@/types/gst'
import { buildBookingInvoicePdf } from '@/utils/booking-invoice'

export const gstService = {
  getSalonGSTConfig: async (salonId: string): Promise<GSTConfig> => {
    const response = await apiClient.get('/gst/config', { params: { salonId } })
    return response.data.data
  },

  saveSalonGSTConfig: async (salonId: string, data: Partial<GSTConfig>): Promise<GSTConfig> => {
    const response = await apiClient.put('/gst/config', data, { params: { salonId } })
    return response.data.data
  },

  toggleSalonGSTConfig: async (salonId: string, isEnabled: boolean): Promise<GSTConfig> => {
    const response = await apiClient.patch('/gst/config/toggle', { salonId, isEnabled })
    return response.data.data
  },

  getGSTRates: async (salonId: string): Promise<GSTRate[]> => {
    const response = await apiClient.get('/gst/rates', { params: { salonId } })
    return response.data.data
  },

  saveGSTRate: async (salonId: string, rate: Pick<GSTRate, 'category' | 'gstRate'> & { id?: string }): Promise<GSTRate> => {
    const response = rate.id
      ? await apiClient.put(`/gst/rates/${rate.id}`, { salonId, category: rate.category, gstRate: rate.gstRate, isActive: true })
      : await apiClient.post('/gst/rates', { salonId, category: rate.category, gstRate: rate.gstRate, isActive: true })
    return response.data.data
  },

  getGSTConfig: async (salonId: string): Promise<GSTConfig> => {
    const response = await apiClient.get(`/gst/config/${salonId}`)
    return response.data.data
  },

  updateGSTConfig: async (salonId: string, data: Partial<GSTConfig>): Promise<GSTConfig> => {
    const response = await apiClient.put(`/gst/config/${salonId}`, data)
    return response.data.data
  },

  getBookingGST: async (bookingId: string) => {
    const response = await apiClient.get(`/gst/booking/${bookingId}`)
    return response.data.data
  },

  getGSTInvoice: async (bookingId: string) => {
    const response = await apiClient.get(`/gst/print/${bookingId}`)
    return response.data.data
  },

  downloadGSTInvoice: async (bookingId: string): Promise<{ blob: Blob; fileName: string }> => {
    const response = await apiClient.get(`/gst/print/${bookingId}`, {
      responseType: 'blob',
    })
    const contentType = String(response.headers['content-type'] || 'application/octet-stream')
    const contentDisposition = response.headers['content-disposition'] || ''
    const fileNameMatch = contentDisposition.match(/filename\*?=(?:UTF-8'')?["']?([^;"']+)/i)
    if (contentType.includes('json')) {
      const raw = await response.data.text()
      const parsed = JSON.parse(raw)
      const invoice = parsed?.data || parsed
      const booking = invoice?.booking ? { ...invoice, ...invoice.booking } : invoice

      return {
        blob: buildBookingInvoicePdf(booking, bookingId),
        fileName: `Zipp-Salon-Invoice-${booking?.invoiceNumber || bookingId}.pdf`,
      }
    }

    const extension = contentType.includes('pdf') ? 'pdf' : contentType.includes('html') ? 'html' : 'bin'
    const fileName = fileNameMatch?.[1] || `Zipp-Salon-Invoice-${bookingId}.${extension}`

    return {
      blob: new Blob([response.data], { type: contentType }),
      fileName,
    }
  },
}
