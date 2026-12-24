import { getApiErrorMessage } from '../../utils/apiErrors.js'

export const proposalStatuses = ['DRAFT', 'SENT', 'VIEWED', 'NEGOTIATION', 'SIGNED']

// Keep the current status and forward choices; signing uses its own form.
export function getProposalStatusOptions(currentStatus) {
  const currentIndex = proposalStatuses.indexOf(currentStatus)
  if (currentIndex === -1) return []
  return proposalStatuses.filter((status, index) =>
    index >= currentIndex && (status !== 'SIGNED' || currentStatus === 'SIGNED'))
}

// Keep currency formatting consistent in the list, form, and details.
export function formatMoney(value) {
  return new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(Number(value || 0))
}

// Log safe diagnostics and read JSON error messages even for a failed PDF request.
export async function proposalErrorMessage(error, fallback) {
  console.log('[Proposals] Error', {
    message: error.message, status: error.response?.status, code: error.code,
    serverMessage: error.response?.data?.message,
    method: error.config?.method, path: error.config?.url?.split('?')[0],
  })
  let data = error.response?.data
  if (data instanceof Blob) {
    try { data = JSON.parse(await data.text()) } catch { data = null }
  }
  return getApiErrorMessage({ ...error, message: error.message, response: { ...error.response, data } }, fallback)
}

// Download bytes returned by the PDF endpoint without navigating away.
export function downloadProposalPdf(blob, id) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `proposal-${id}.pdf`
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
