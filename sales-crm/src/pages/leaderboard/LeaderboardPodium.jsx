// Use the backend's first three rankings; no targets or trends are invented.
function LeaderboardPodium({ rankings }) {
  return (
    <section className="leaderboard-podium" aria-label="Top three executives">
      {rankings.slice(0, 3).map((row) => (
        <article className={`leaderboard-podium-card podium-position-${row.rank}`} key={row.user.id}>
          <span className="leaderboard-podium-rank">#{row.rank}</span>
          {row.rank === 1 && <span className="leaderboard-winner-label">Top performer</span>}
          <div className="leaderboard-avatar" aria-hidden="true">{row.user.name.charAt(0).toUpperCase()}</div>
          <h2>{row.user.name}</h2>
          <p>{row.rank === 1 ? 'Leading the way' : row.rank === 2 ? 'Runner up' : 'Strong performance'}</p>
          <strong>{Number(row.revenue).toLocaleString('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 })}</strong>
          <small>Revenue closed</small>
          <div className="leaderboard-podium-stats"><span><b>{row.deals}</b> deals won</span><span><b>{row.meetings}</b> meetings</span></div>
        </article>
      ))}
    </section>
  )
}

export default LeaderboardPodium
