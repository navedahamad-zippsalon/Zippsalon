import ButtonContent from '../../component/ButtonContent'
import toast from 'react-hot-toast'
import SearchableSelect from '../../component/SearchableSelect'
import { useEffect, useState, useRef } from 'react'
import { useAuth } from '../../context API/AuthContext'
import { useLeaderboard } from '../../context API/LeaderboardContext'
import LoadingSkeleton from '../../component/LoadingSkeleton'
import LeaderboardTable from './LeaderboardTable'
import LeaderboardPodium from './LeaderboardPodium'
import './Leaderboard.css'

// Load rankings when the page opens, the period changes, or Refresh is clicked.
function Leaderboard() {
  const { user, hasPermission, permissionsLoading, permissionsError, reloadPermissions } = useAuth()
  const { getLeaderboard } = useLeaderboard()
  const canRead = hasPermission('leaderboard.read')
  const [period, setPeriod] = useState('mtd')
  const [region, setRegion] = useState(user?.role === 'REGIONAL_SALES_MANAGER' ? user.region || 'all' : 'all')
  const [regionInput, setRegionInput] = useState(region === 'all' ? '' : region)
  const [activeRegion, setActiveRegion] = useState(region)
  const [rankings, setRankings] = useState([])
  const [myRank, setMyRank] = useState(null)
  const [loading, setLoading] = useState(true)
  const [hasLoaded, setHasLoaded] = useState(false)
  const [error, setError] = useState('')
  const [refreshCount, setRefreshCount] = useState(0)
  const manualRefresh = useRef(false)

  useEffect(() => {
    if (!canRead || permissionsLoading) return
    const showRefreshToast = manualRefresh.current
    manualRefresh.current = false
    const controller = new AbortController()

    async function loadLeaderboard() {
      setLoading(true)
      setError('')
      try {
        const data = await getLeaderboard(period, controller.signal, region)
        if (controller.signal.aborted) return
        setRankings(data.rankings)
        setActiveRegion(data.region)
        setMyRank(data.myRank)
        setHasLoaded(true)
        if (showRefreshToast) toast.success('Rankings updated successfully.')
      } catch (error) {
        if (controller.signal.aborted) return
        const message = error.response?.data?.message || error.message || 'Unable to load leaderboard.'
        console.log('Leaderboard error:', message)
        setError(message)
        toast.error(message, { id: 'Leaderboard-setError' })
      } finally {
        if (!controller.signal.aborted) setLoading(false)
      }
    }

    loadLeaderboard()
    return () => controller.abort()
  }, [canRead, permissionsLoading, period, region, refreshCount, getLeaderboard])

  // Changing the counter reloads the currently selected period.
  function refreshLeaderboard() {
    manualRefresh.current = true
    setRefreshCount((count) => count + 1)
  }

  if (permissionsLoading) return <div className="leaderboard-page"><LoadingSkeleton label="Checking leaderboard access" /></div>
  if (permissionsError) return <div className="leaderboard-page leaderboard-error" role="alert">
    <p>{permissionsError}</p><button type="button" onClick={reloadPermissions}>Retry permissions</button>
  </div>
  if (!canRead) return <p className="leaderboard-page">You do not have permission to view the leaderboard.</p>

  return (
    <main className="leaderboard-page">
      <header className="leaderboard-header">
        <div><h1>Sales leaderboard</h1><p>See how your team is performing.</p></div>
        <div className="leaderboard-controls">
          <form className="leaderboard-controls" onSubmit={(event) => { event.preventDefault(); setRegion(regionInput.trim() || 'all') }}>
            <label htmlFor="leaderboard-region">Region</label>
            <input id="leaderboard-region" value={regionInput} maxLength={80} placeholder="All regions" onChange={(event) => setRegionInput(event.target.value)} />
            <button type="submit" disabled={loading}>Apply region</button>
            <button type="button" disabled={loading} onClick={() => { setRegionInput(''); setRegion('all') }}>National</button>
          </form>
          <label htmlFor="leaderboard-period">Period</label>
          <SearchableSelect id="leaderboard-period" value={period} onChange={(event) => setPeriod(event.target.value)}>
            <option value="today">Today</option><option value="7d">Last 7 days</option>
            <option value="mtd">This month</option><option value="qtd">This quarter</option>
          </SearchableSelect>
          <button type="button" onClick={refreshLeaderboard} disabled={loading} aria-busy={Boolean(loading)}><ButtonContent loading={loading && hasLoaded} label="Refreshing rankings">Refresh</ButtonContent></button>
        </div>
      </header>

      {error && <div className="leaderboard-error" role="alert">
        <p>{error}</p><button type="button" onClick={refreshLeaderboard}>Retry</button>
      </div>}
      <>
        <p>Region: {activeRegion === 'all' ? 'National' : activeRegion}</p>
        {hasLoaded && <LeaderboardPodium rankings={rankings} />}
        {hasLoaded && <div className="leaderboard-personal-rank" role="status">
          {myRank == null ? 'You are not ranked for this period.' : `Your rank: #${myRank}`}
        </div>}
        <LeaderboardTable rankings={rankings} loading={loading && !hasLoaded} refreshing={loading && hasLoaded} />
      </>
    </main>
  )
}

export default Leaderboard
