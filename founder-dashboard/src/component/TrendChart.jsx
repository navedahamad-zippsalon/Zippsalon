import DataChart from './DataChart'
import { trendRows } from '../utils/chartData'

// Adapt API labels and parallel series arrays into the row records DataChart expects.
// Pass through the requested chart type, unit, and stacking; DataChart handles presentation.
function TrendChart({ data, unit = 'count', title, type = 'line', stacked = false }) {
  return <DataChart title={title} rows={trendRows(data)} series={data?.series || []}
    unit={unit} type={type} stacked={stacked} />
}
export default TrendChart
