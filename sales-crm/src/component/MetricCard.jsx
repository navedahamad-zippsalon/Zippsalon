import './MetricCard.css'

// Display one API metric with a small icon and consistent number formatting.
function MetricCard({ label, value, format = 'number', tone = 'blue', note }) {
  const number = Number(value)
  const display = format === 'currency'
    ? number.toLocaleString('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 })
    : `${number.toLocaleString('en-IN', { maximumFractionDigits: 1 })}${format === 'percent' ? '%' : ''}`

  return (
    <article className={`metric-card metric-${tone}`}>
      <div className="metric-card-top">
        <span className="metric-card-icon" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            {format === 'currency' ? <><rect x="3" y="5" width="18" height="14" rx="3" /><path d="M3 9h18m-6 5h3" /></>
              : format === 'percent' ? <><path d="m5 19 14-14" /><circle cx="7" cy="7" r="2" /><circle cx="17" cy="17" r="2" /></>
                : <><path d="M5 19v-5m7 5V5m7 14v-9M3 21h18" /></>}
          </svg>
        </span>
        <span className="metric-card-category">{format === 'currency' ? 'Revenue' : format === 'percent' ? 'Performance' : 'Overview'}</span>
      </div>
      <strong className="metric-card-value">{display}</strong>
      <h3>{label}</h3>
      {note && <p className="metric-card-note">{note}</p>}
    </article>
  )
}

export default MetricCard
