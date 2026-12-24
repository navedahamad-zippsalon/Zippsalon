// Map known backend statuses to shared badge colours; unknown statuses use the neutral style.
const tones = {
  done: 'success', paid: 'success', settled: 'success', on_track: 'success', filed: 'success',
  delayed: 'danger', failed: 'danger', overdue: 'danger', unpaid: 'warning',
  pending: 'warning', processing: 'warning', queued: 'warning',
}

// Normalize spaces and case to choose a colour, then display the status with readable spaces.
// Show a dash when the value is missing.
function StatusBadge({ value }) {
  if (!value) return <span>—</span>
  const key = String(value).toLowerCase().replaceAll(' ', '_')
  return <span className={`status-badge status-badge-${tones[key] || 'neutral'}`}>
    {String(value).replaceAll('_', ' ')}
  </span>
}

export default StatusBadge
