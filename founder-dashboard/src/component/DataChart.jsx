import {
  Bar, BarChart, CartesianGrid, Legend, Line, LineChart,
  Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts'
import Table from './Table'
import { formatValue } from '../utils/formatters'
import { chartNumber } from '../utils/chartData'
import './DataChart.css'

const colors = ['#6366f1', '#10b981', '#f59e0b', '#ec4899', '#0ea5e9', '#8b5cf6']

// Turn page-supplied rows and series definitions into a bar, line, pie, or doughnut chart.
// A series key selects the numeric field; categoryKey selects the label shown on the chart.
// Keep the original rows available in an expandable figures table; API loading belongs to the page.
function DataChart({
  title, rows = [], series = [], unit = 'count', type = 'bar',
  horizontal = false, stacked = false, categoryKey = 'label',
  categoryLabel = 'Period', rowKey = categoryKey, columns,
}) {
  // Copy rows into chart-ready data, preserving missing numbers as gaps and assigning pie colours.
  const chartRows = rows.map((row, index) => ({
    ...row,
    ...Object.fromEntries(series.map((item) => [item.key, chartNumber(row[item.key])])),
    ...((type === 'pie' || type === 'doughnut') ? { fill: colors[index % colors.length] } : {}),
  }))
  const hasValues = chartRows.some((row) => series.some((item) => row[item.key] !== null))
  // Pie slices require positive values; zero and negative values remain available in View figures.
  const pieRows = chartRows.filter((row) => row[series[0]?.key] > 0)
  const isPie = type === 'pie' || type === 'doughnut'
  // Format chart values with the requested unit, such as INR, percent, or a plain count.
  const format = (value) => formatValue(value, unit)
  const height = horizontal ? Math.max(260, rows.length * 48 + 70) : 280
  const Chart = type === 'line' ? LineChart : BarChart
  // Use the page's custom table columns when provided; otherwise build them from the chart series.
  const tableColumns = columns || [
    { key: categoryKey, label: categoryLabel, rowHeader: true },
    ...series.map((item) => ({ key: item.key, label: item.label, align: 'right', render: (row) => format(row[item.key]) })),
  ]

  // Choose an empty state or the requested chart, then offer the source figures below it.
  // Horizontal bars swap the category and number axes; stacked bars share a total stack.
  return <div className="data-chart">
    {!rows.length || !series.length || !hasValues
      ? <p className="empty-state">No chart data for this period.</p>
      : isPie && !pieRows.length
        ? <p className="empty-state">No positive values to display in this chart. View the figures below.</p>
        : <div className="data-chart-canvas" role="group" aria-label={title}>
          <ResponsiveContainer width="100%" height={height} minWidth={0}>
            {isPie ? <PieChart accessibilityLayer>
              <Pie data={pieRows} dataKey={series[0].key} nameKey={categoryKey}
                innerRadius={type === 'doughnut' ? '48%' : 0} outerRadius="75%"
                paddingAngle={2} stroke="#fff" isAnimationActive={false} />
              <Tooltip formatter={format} contentStyle={tooltipStyle} />
              <Legend iconType="circle" iconSize={8} />
            </PieChart> : <Chart data={chartRows} layout={horizontal ? 'vertical' : 'horizontal'}
              margin={{ top: 12, right: 12, bottom: 8, left: 0 }} accessibilityLayer>
              <CartesianGrid stroke="#e2e8f0" strokeDasharray="3 3" horizontal={!horizontal} vertical={horizontal} />
              <XAxis type={horizontal ? 'number' : 'category'} dataKey={horizontal ? undefined : categoryKey}
                tickFormatter={horizontal ? format : undefined} tick={axisTick} axisLine={false}
                tickLine={false} minTickGap={22} />
              <YAxis type={horizontal ? 'category' : 'number'} dataKey={horizontal ? categoryKey : undefined}
                tickFormatter={horizontal ? (value) => String(value).length > 19 ? `${String(value).slice(0, 18)}…` : String(value) : format} width={horizontal ? 112 : 76}
                tick={axisTick} axisLine={false} tickLine={false} interval={horizontal ? 0 : undefined} />
              <Tooltip formatter={format} contentStyle={tooltipStyle} cursor={{ stroke: '#cbd5e1', fill: '#6366f108' }} />
              <Legend iconType="circle" iconSize={8} />
              {series.map((item, index) => type === 'line'
                ? <Line key={item.key} dataKey={item.key} name={item.label} stroke={colors[index % colors.length]}
                  strokeWidth={2.5} dot={rows.length === 1 ? { r: 4 } : false} activeDot={{ r: 5 }} connectNulls={false} isAnimationActive={false} />
                : <Bar key={item.key} dataKey={item.key} name={item.label} fill={colors[index % colors.length]}
                  stackId={stacked ? 'total' : undefined} maxBarSize={32}
                  radius={stacked ? 0 : horizontal ? [0, 5, 5, 0] : [5, 5, 0, 0]} isAnimationActive={false} />)}
            </Chart>}
          </ResponsiveContainer>
        </div>}
    {rows.length > 0 && <details className="chart-figures">
      <summary>View figures</summary>
      <Table label={`${title} figures`} rows={rows} columns={tableColumns} rowKey={rowKey} />
    </details>}
  </div>
}

// Reuse consistent axis text and tooltip styling across chart types.
const axisTick = { fill: '#64748b', fontSize: 11 }
const tooltipStyle = { borderRadius: 12, border: '1px solid #e2e8f0', fontSize: 12 }

export default DataChart
