import Table from '../../component/Table'

// Reuse the same table layout for city revenue and lost reasons.
function ReportBreakdown({ title, columns, rows, rowKey, valueKey, loading, refreshing }) {
  const highest = Math.max(1, ...rows.map((row) => Number(row[valueKey])))
  return (
    <section className="reports-panel" aria-label={title}>
      <h2>{title}</h2>
      {!loading && rows.length > 0 && <div className="reports-chart" aria-hidden="true">
        {rows.slice(0, 6).map((row) => <div className="reports-chart-column" key={row[rowKey]}>
          <span>{valueKey === 'revenue' ? Number(row[valueKey]).toLocaleString('en-IN', { maximumFractionDigits: 0 }) : row[valueKey]}</span>
          <div className="reports-chart-track"><i style={{ height: `${Number(row[valueKey]) / highest * 100}%` }} /></div>
          <small title={row[rowKey]}>{row[rowKey]}</small>
        </div>)}
      </div>}
      <Table columns={columns} rows={rows} rowKey={rowKey} loading={loading} refreshing={refreshing}
        label={title} loadingLabel={`Loading ${title}`} emptyMessage="No data for this period." minWidth={360} />
    </section>
  )
}

export default ReportBreakdown
