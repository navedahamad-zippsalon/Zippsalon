import Table from '../../component/Table'

const columns = [
  { key: 'rank', label: 'Rank', render: (row) => <span className={`leaderboard-table-rank rank-${row.rank}`}>#{row.rank}</span> },
  { key: 'user', label: 'Executive', render: (row) => <span className="leaderboard-executive"><span className="leaderboard-table-avatar" aria-hidden="true">{row.user.name.charAt(0).toUpperCase()}</span><b>{row.user.name}</b></span> },
  { key: 'deals', label: 'Deals won' },
  { key: 'revenue', label: 'Revenue', render: (row) => Number(row.revenue).toLocaleString('en-IN', { style: 'currency', currency: 'INR' }) },
  { key: 'meetings', label: 'Meetings' },
  { key: 'conversion', label: 'Conversion', render: (row) => <span className="leaderboard-conversion">{row.conversion}%</span> },
  { key: 'avgDaysToClose', label: 'Average days to close' },
]

// Pass incoming rankings to the existing shared table.
function LeaderboardTable({ rankings, loading, refreshing }) {
  return (
    <section className="leaderboard-panel" aria-labelledby="leaderboard-rankings-title">
      <h2 id="leaderboard-rankings-title">Sales rankings</h2>
      <p className="leaderboard-description">Top 10 executives for the selected period.</p>
      <Table columns={columns} rows={rankings} rowKey={(row) => row.user.id} loading={loading} refreshing={refreshing}
        label="Sales rankings" loadingLabel="Loading rankings" emptyMessage="No leaderboard data for this period." minWidth={850} />
    </section>
  )
}

export default LeaderboardTable
