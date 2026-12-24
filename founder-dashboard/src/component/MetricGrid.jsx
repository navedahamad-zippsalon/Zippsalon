import MetricCard from './MetricCard'
// Turn the page's KPI list into reusable cards, or show an empty message when no metrics exist.
function MetricGrid({ items = [] }) {
  if (!items.length) return <p className="empty-state">No metrics for this period.</p>
  return <div className="metric-grid">{items.map(({ key, ...item }) => <MetricCard key={key} metricKey={key} {...item} />)}</div>
}
export default MetricGrid
