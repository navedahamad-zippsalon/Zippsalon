import LoadingSection from '../../component/LoadingSection'
import ButtonContent from '../../component/ButtonContent'
import { getApiErrorMessage } from '../../utils/apiErrors'
import { formatDateTime } from '../../utils/formatDate'
import { activitySchema } from '../../validation/formSchemas'
import toast from 'react-hot-toast'

import SearchableSelect from '../../component/SearchableSelect'
import { useEffect, useState } from 'react'
import { useLeads } from '../../context API/LeadContext'
import { useAuth } from '../../context API/AuthContext'
import LoadingSkeleton from '../../component/LoadingSkeleton'

// Displays server-ordered activities and a small form for adding a real activity.
function LeadTimeline({ leadId, onActivitySaved, readOnly = false }) {
  const { loadLeadTimeline, addLeadActivity } = useLeads()
  const { hasPermission } = useAuth()
  const [activities, setActivities] = useState([])
  const [type, setType] = useState('call')
  const [text, setText] = useState('')
  const [isLoading, setIsLoading] = useState(true)
  const [hasLoaded, setHasLoaded] = useState(false)
  const [isSaving, setIsSaving] = useState(false)
  const [error, setError] = useState('')

  const [retryCount, setRetryCount] = useState(0)

  useEffect(() => {
    const controller = new AbortController()

    // Read activities newest first, as returned by the API.
    async function getTimeline() {
      setIsLoading(true)
      setError('')
      try {
        const data = await loadLeadTimeline(leadId, controller.signal)
        if (!controller.signal.aborted) {
          setActivities(data)
          setHasLoaded(true)
        }
      } catch (error) {
        if (!controller.signal.aborted) {
          console.log("[LeadTimeline.jsx.getTimeline] Error", {
            message: error.message,
            serverMessage: error.response?.data?.message,
            status: error.response?.status,
            code: error.code,
            method: error.config?.method,
            path: error.config?.url?.split('?')[0],
          })
          setError(getApiErrorMessage(error, 'Unable to load timeline.'))
          toast.error(getApiErrorMessage(error, 'Unable to load timeline.'), { id: 'LeadTimeline-setError' })
        }
      } finally {
        if (!controller.signal.aborted) setIsLoading(false)
      }
    }

    getTimeline()
    return () => controller.abort()
  }, [leadId, loadLeadTimeline, retryCount])

  // Save required text, then reload server-generated activity dates and authors.
  async function saveActivity(event) {
    event.preventDefault()
    if (readOnly || isLoading || isSaving) return
    const validation = activitySchema.safeParse({ type, text })
    if (!validation.success) {
      toast.error(validation.error.issues[0].message)
      return
    }
    setIsSaving(true)

    try {
      const saved = await addLeadActivity(leadId, validation.data)
      if (saved?.id) setActivities((current) => [saved, ...current])
      else {
        try { setActivities(await loadLeadTimeline(leadId)) }
        catch { setText(''); onActivitySaved(); toast.error('Activity saved. Reload the timeline to see its details.'); return }
      }
      setText('')
      if (saved?.refreshWarning) toast.error(saved.refreshWarning)
      else toast.success('Activity added successfully.')
      onActivitySaved()
    } catch (error) {
      console.log("[LeadTimeline.jsx.saveActivity] Error", {
        message: error.message,
        serverMessage: error.response?.data?.message,
        status: error.response?.status,
        code: error.code,
        method: error.config?.method,
        path: error.config?.url?.split('?')[0],
      })
      toast.error(getApiErrorMessage(error, 'Unable to save activity.'))
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <LoadingSection loading={isLoading && hasLoaded} label="Refreshing timeline">
      <h3>Activity timeline</h3>

      {!readOnly && hasPermission('leads.update') && <form noValidate className="lead-details-form" onSubmit={saveActivity}>
        <label>Activity type
          <SearchableSelect value={type} onChange={(event) => { setType(event.target.value) }}>
            {['call', 'visit', 'demo', 'meeting', 'whatsapp', 'email', 'note', 'other'].map((value) => <option key={value} value={value}>{value}</option>)}
          </SearchableSelect>
        </label>
        <label>Activity details *
          <textarea rows={3} value={text} onChange={(event) => { setText(event.target.value) }} placeholder="What happened during this conversation?" />
        </label>

        <button type="submit" className="lead-form-save" disabled={isLoading || isSaving} aria-busy={Boolean(isSaving)}><ButtonContent loading={isSaving} label="Saving">Add activity</ButtonContent></button>
      </form>}

      {error && hasLoaded && <div className="lead-details-error" role="alert">{error}
        <button type="button" disabled={isLoading || isSaving} onClick={() => setRetryCount((count) => count + 1)}>Retry</button>
      </div>}
      {isLoading && !hasLoaded ? <LoadingSkeleton variant="list" label="Loading timeline" /> : error && !hasLoaded ? (
        <div className="lead-details-error" role="alert">{error}
          <button type="button" className="lead-form-cancel" onClick={() => setRetryCount((count) => count + 1)}>Retry</button>
        </div>
      ) : activities.length === 0 ? <p className="lead-details-muted">No activity recorded yet.</p> : (
        <ol className="lead-details-timeline">
          {activities.map((activity) => <li key={activity.id}>
            <span className="lead-details-activity-type">{activity.type}</span>
            <p className="lead-details-text">{activity.text}</p>
            {activity.sub && <p className="lead-details-muted lead-details-text">{activity.sub}</p>}
            <small>{activity.createdBy?.name || 'Unknown user'} · {formatDateTime(activity.createdAt)}</small>
          </li>)}
        </ol>
      )}
    </LoadingSection>
  )
}

export default LeadTimeline
