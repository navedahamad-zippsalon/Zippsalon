import { createContext, useContext } from 'react'
import api from '../Api/api'

const LeaderboardContext = createContext(null)

// Fetch rankings for the selected period; the backend calculates the ranks.
async function getLeaderboard(period, signal, region = 'all') {
  const response = await api.get('/api/leaderboard', {
    params: { period, limit: 10, region }, signal,
  })
  return { rankings: response.data.data, myRank: response.data.meta?.myRank, region: response.data.meta?.region || region }
}

// Share requests with the leaderboard page and its components.
export function LeaderboardProvider({ children }) {
  return <LeaderboardContext.Provider value={{ getLeaderboard }}>{children}</LeaderboardContext.Provider>
}

// Read the API functions supplied by LeaderboardProvider.
// eslint-disable-next-line react-refresh/only-export-components
export function useLeaderboard() {
  return useContext(LeaderboardContext)
}
