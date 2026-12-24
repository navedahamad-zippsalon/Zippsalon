import Loader from './Loader'
import toast from 'react-hot-toast'
import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import { useAuth } from '../context API/AuthContext'
import { useSearch } from '../context API/SearchContext'
import './GlobalSearch.css'
import { searchSchema } from '../validation/formSchemas'

const emptyResults = { leads: [], salons: [], executives: [] }
const groups = [
  { key: 'leads', label: 'Leads', permission: 'leads.read' },
  { key: 'salons', label: 'Salons', permission: 'leads.read' },
  { key: 'executives', label: 'Executives', permission: 'users.read' },
]

// Search after a short typing pause and display grouped results below the input.
function GlobalSearch() {
  const { hasPermission } = useAuth()
  const { searchCRM } = useSearch()
  const navigate = useNavigate()
  const searchRef = useRef(null)
  // Filter first so unauthorized categories and their headings never appear.
  const visibleGroups = groups.filter((group) => hasPermission(group.permission))
  const types = visibleGroups.map((group) => group.key).join(',')
  const canSearch = hasPermission('search.use') && visibleGroups.length > 0
  const [searchInput, setSearchInput] = useState('')
  const [results, setResults] = useState(emptyResults)
  const [isOpen, setIsOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [retryCount, setRetryCount] = useState(0)
  const query = searchInput.trim()
  const total = visibleGroups.reduce((count, group) => count + results[group.key].length, 0)

  useEffect(() => {
    if (!canSearch || !isOpen || query.length < 2 || !searchSchema.safeParse(query).success) return
    const controller = new AbortController()

    async function loadResults() {
      setLoading(true)
      setError('')
      try {
        const data = await searchCRM(query, types, controller.signal)
        if (!controller.signal.aborted) setResults(data)
      } catch (error) {
        if (controller.signal.aborted) return
        const message = error.response?.data?.message || error.message || 'Unable to search.'
        console.log('Global search error:', message)
        setError(message)
        toast.error(message, { id: 'GlobalSearch-setError' })
      } finally {
        if (!controller.signal.aborted) setLoading(false)
      }
    }

    const timer = setTimeout(loadResults, 300)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [canSearch, types, isOpen, query, searchInput, searchCRM, retryCount])

  // Close the dropdown when clicking outside; remove the listener when unmounted.
  useEffect(() => {
    function closeOutside(event) {
      if (!searchRef.current?.contains(event.target)) setIsOpen(false)
    }
    document.addEventListener('pointerdown', closeOutside)
    return () => document.removeEventListener('pointerdown', closeOutside)
  }, [])

  // Remove old results immediately so they cannot be clicked for a new query.
  function changeSearch(event) {
    const validation = searchSchema.safeParse(event.target.value)
    setSearchInput(event.target.value)
    setResults(emptyResults)
    setError(validation.success ? '' : validation.error.issues[0].message)
    setLoading(validation.success && validation.data.length >= 2)
    setIsOpen(true)
  }

  // Enter and the Search button can retry the same query.
  function submitSearch(event) {
    event.preventDefault()
    setIsOpen(true)
    const validation = searchSchema.safeParse(query)
    if (!validation.success) {
      setError(validation.error.issues[0].message)
      setLoading(false)
      return
    }
    if (query.length < 2) return
    setLoading(true)
    setError('')
    setRetryCount((count) => count + 1)
  }

  // Clear the input and close its results without changing the current page.
  function clearSearch() {
    setSearchInput('')
    setResults(emptyResults)
    setLoading(false)
    setError('')
    setIsOpen(false)
  }

  // Leads and salons share the lead popup; executive results open the team page.
  function openResult(result, group) {
    if (!hasPermission(group.permission)) return
    clearSearch()
    if (group.key === 'executives') navigate('/dashboard/users')
    else navigate(`/dashboard/leads?leadId=${encodeURIComponent(result.id)}`)
  }

  if (!canSearch) return null

  return (
    <div className="global-search" ref={searchRef}>
      <form className="global-search-form" role="search" onSubmit={submitSearch}>
        <button type="submit" className="global-search-submit" aria-label="Search CRM">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5" /><path d="m16 16 5 5" /></svg>
        </button>
        <input type="search" aria-label="Search leads, salons, and executives" placeholder="Search leads, salons..."
          maxLength={100} value={searchInput} onChange={changeSearch}
          onFocus={() => setIsOpen(true)} onClick={() => setIsOpen(true)}
          onKeyDown={(event) => { if (event.key === 'Escape') setIsOpen(false) }}
          aria-expanded={isOpen} aria-controls="global-search-results" />
        {searchInput && <button type="button" className="global-search-clear" onClick={clearSearch} aria-label="Clear search">Clear</button>}
      </form>
      {isOpen && <div className="global-search-results" id="global-search-results" role="region" aria-label="CRM search results"
        onKeyDown={(event) => { if (event.key === 'Escape') setIsOpen(false) }}>
        {query.length < 2 ? <p className="global-search-message">Type at least 2 characters to search.</p>
          : loading ? <div className="global-search-message"><Loader label="Searching" /></div>
            : error ? <div className="global-search-message global-search-error" role="alert"><p>{error}</p><button type="button" onClick={submitSearch}>Retry</button></div>
              : total === 0 ? <p className="global-search-message">No matching results.</p>
                : visibleGroups.map((group) => results[group.key].length > 0 && <section className="global-search-group" key={group.key} aria-label={group.label}>
                  <h2>{group.label}<span>{results[group.key].length}</span></h2>
                  {results[group.key].map((result) => <button type="button" key={result.id} className="global-search-result"
                    disabled={!hasPermission(group.permission)} onClick={() => openResult(result, group)}
                    title={!hasPermission(group.permission) ? 'You do not have permission to open this page.' : undefined}>
                    <span className={`global-search-avatar search-avatar-${group.key}`} aria-hidden="true">{result.title.charAt(0).toUpperCase()}</span>
                    <span className="global-search-result-text"><strong>{result.title}</strong><small>{result.subtitle}</small>
                      {result.stage && <span className="global-search-stage">{result.stage}</span>}</span>
                  </button>)}
                </section>)}
      </div>}
    </div>
  )
}

export default GlobalSearch
