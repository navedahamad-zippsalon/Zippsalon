import { formatValue } from '../utils/formatters'
import { FiArrowUpRight, FiArrowDownRight, FiMinus } from 'react-icons/fi'
import { LuIndianRupee, LuCalendarDays, LuStore, LuUsers, LuRefreshCw, LuWallet, LuChartColumnIncreasing, LuHeartPulse, LuTarget, LuShoppingBag, LuCircleAlert } from 'react-icons/lu'

// Icon colours identify the metric; growth badge colours describe its outcome.
const metricStyles = [
  { pattern: /burn|outstanding|inactive|lost|crash|bug|escalat/, icon: LuCircleAlert, tone: 'red' },
  { pattern: /renewal/, icon: LuRefreshCw, tone: 'orange' },
  { pattern: /retention|health|uptime|nps|rating/, icon: LuHeartPulse, tone: 'green' },
  { pattern: /runway/, icon: LuWallet, tone: 'orange' },
  { pattern: /cash|profit/, icon: LuWallet, tone: 'green' },
  { pattern: /conversion|quota|target/, icon: LuTarget, tone: 'purple' },
  { pattern: /gmv|arr/, icon: LuChartColumnIncreasing, tone: 'purple' },
  { pattern: /booking|demo/, icon: LuCalendarDays, tone: 'orange' },
  { pattern: /pending|waiting/, icon: LuStore, tone: 'orange' },
  { pattern: /salon/, icon: LuStore, tone: 'green' },
  { pattern: /customer|user|lead|trial/, icon: LuUsers, tone: 'blue' },
  { pattern: /order|sold|vendor|product/, icon: LuShoppingBag, tone: 'purple' },
]
const growthIcons = { up: FiArrowUpRight, down: FiArrowDownRight, flat: FiMinus }

// Display one KPI with a formatted value, descriptive label, and matching icon.
// Show its percentage-change badge only when the API supplies a valid numeric change.
function MetricCard({ metricKey = '', label, value, unit, delta }) {
  const appearance = metricStyles.find(({ pattern }) => pattern.test(metricKey))
  const Icon = appearance?.icon || (unit === 'INR' ? LuIndianRupee : LuChartColumnIncreasing)
  // Prefer the API's direction and good/bad/neutral assessment.
  // When absent, infer them from the percentage sign; icon colour is chosen separately by metric key.
  const direction = ['up', 'down', 'flat'].includes(delta?.direction)
    ? delta.direction : Number(delta?.pct) > 0 ? 'up' : Number(delta?.pct) < 0 ? 'down' : 'flat'
  const sentiment = ['good', 'bad', 'neutral'].includes(delta?.sentiment)
    ? delta.sentiment : direction === 'up' ? 'good' : direction === 'down' ? 'bad' : 'neutral'
  const GrowthIcon = growthIcons[direction]
  const showDelta = delta?.pct !== null && delta?.pct !== undefined && delta.pct !== '' && Number.isFinite(Number(delta.pct))

  return (
    <article className="metric-card">
      <div className="metric-card-top">
        <span className={`metric-icon metric-icon-${appearance?.tone || 'blue'}`} aria-hidden="true"><Icon /></span>
        {showDelta && <span className={`metric-delta metric-${sentiment}`} aria-label={`${direction}, ${formatValue(delta.pct, 'percent')}, ${sentiment === 'good' ? 'improvement' : sentiment === 'bad' ? 'decline' : 'neutral change'}`}>
          <GrowthIcon aria-hidden="true" />{formatValue(delta.pct, 'percent')}
        </span>}
      </div>
      <strong>{formatValue(value, unit)}</strong>
      <h3>{label}</h3>
    </article>
  )
}
export default MetricCard
