const inrFormatter = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

export function formatWalletAmount(value: unknown): string {
  if (value === null || value === undefined) return inrFormatter.format(0)

  const amount = typeof value === 'number'
    ? value
    : typeof value === 'string' && value.trim()
      ? Number(value)
      : Number.NaN

  if (!Number.isFinite(amount)) {
    console.error('Invalid wallet amount received from the API.', value)
    return inrFormatter.format(0)
  }

  return inrFormatter.format(amount)
}
