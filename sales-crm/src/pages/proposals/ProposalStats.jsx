import LoadingSection from '../../component/LoadingSection'
import toast from 'react-hot-toast'
import { useEffect, useState } from 'react'
import { useProposals } from '../../context API/ProposalContext'
import LoadingSkeleton from '../../component/LoadingSkeleton'
import { proposalErrorMessage } from './proposalHelpers'

// Render scalar summary values supplied by the backend, including grouped counts.
function ProposalStats({ refreshCount, range }) {
  const { getProposalStats } = useProposals()
  const [stats, setStats] = useState({})
  const [loading, setLoading] = useState(true)
  const [hasLoaded, setHasLoaded] = useState(false)
  const [error, setError] = useState('')
  const [retry, setRetry] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    async function loadStats() {
      setLoading(true)
      setError('')
      try {
        const data = await getProposalStats(range, controller.signal)
        if (!controller.signal.aborted) {
          setStats(data || {})
          setHasLoaded(true)
        }
      } catch (error) {
        if (!controller.signal.aborted) {
          const text = await proposalErrorMessage(error, 'Unable to load proposal summary.')
          if (!controller.signal.aborted) { setError(text)
                                          toast.error(text, { id: 'ProposalStats-setError' }) }
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false)
      }
    }
    loadStats()
    return () => controller.abort()
  }, [getProposalStats, range, refreshCount, retry])

  const cards = []
  for (const [key, value] of Object.entries(stats)) {
    if (typeof value === 'number' || (typeof value === 'string' && value.trim() && Number.isFinite(Number(value)))) {
      cards.push({ key, label: key, value })
    }
    else if (value && typeof value === 'object' && !Array.isArray(value)) {
      for (const [name, count] of Object.entries(value)) {
        if (typeof count === 'number') cards.push({ key: `${key} ${name}`, label: name, value: count })
      }
    }
  }

  return (
    <section className="proposal-summary-section" aria-label="Proposal summary">

      <LoadingSection loading={loading && hasLoaded} label="Refreshing proposal summary">
      {loading && !hasLoaded && <LoadingSkeleton variant="cards" label="Loading proposal summary" />}
      {!loading && error && <div className="proposal-error" role="alert">{error} <button type="button" className="proposal-button" onClick={() => setRetry((count) => count + 1)}>Retry summary</button></div>}
      {hasLoaded && <div className="proposal-summary">
        {cards.map((card) => <div className="proposal-summary-card" key={card.key}>
          <span>{card.label.replace(/([a-z])([A-Z])/g, '$1 $2').replaceAll('_', ' ').toLowerCase()}</span>
          <strong>{card.value}</strong>
        </div>)}
        {cards.length === 0 && <p>No proposal summary available.</p>}
      </div>}
      </LoadingSection>
    </section>
  )
}

export default ProposalStats
