import Loader from '../../component/Loader'
import { getApiErrorMessage } from '../../utils/apiErrors'
import toast from 'react-hot-toast'

import PermissionGate from '../../component/PermissionGate'
import { useEffect, useState } from 'react'
import { useLeads } from '../../context API/LeadContext'
import { useAuth } from '../../context API/AuthContext'
import LoadingSkeleton from '../../component/LoadingSkeleton'

const checklistItems = [
  ['gst', 'GST details'], ['pan', 'PAN verification'], ['agreement', 'Agreement signed'],
  ['payment', 'Payment received'], ['documents', 'Required documents'], ['menu', 'Service menu'],
  ['staff', 'Staff data'], ['brandAssets', 'Brand assets'], ['googleBusinessProfile', 'Google Business Profile'],
]

// Loads the nine checklist flags and saves each change through its own endpoint.
function LeadChecklist({ leadId, readOnly = false }) {
  const { loadLeadChecklist, saveLeadChecklist } = useLeads()
  const { hasPermission } = useAuth()
  const [checklist, setChecklist] = useState(null)
  const [isLoading, setIsLoading] = useState(true)
  const [savingKeys, setSavingKeys] = useState([])
  const [error, setError] = useState('')

  const [retryCount, setRetryCount] = useState(0)

  useEffect(() => {
    const controller = new AbortController()

    // Fetch the current flags and completion totals from the backend.
    async function getChecklist() {
      setIsLoading(true)
      setError('')
      try {
        const data = await loadLeadChecklist(leadId, controller.signal)
        if (!controller.signal.aborted) setChecklist(data)
      } catch (error) {
        if (!controller.signal.aborted) {
          console.log("[LeadChecklist.jsx.getChecklist] Error", {
            message: error.message,
            serverMessage: error.response?.data?.message,
            status: error.response?.status,
            code: error.code,
            method: error.config?.method,
            path: error.config?.url?.split('?')[0],
          })
          setError(getApiErrorMessage(error, 'Unable to load checklist.'))
          toast.error(getApiErrorMessage(error, 'Unable to load checklist.'), { id: 'LeadChecklist-setError' })
        }
      } finally {
        if (!controller.signal.aborted) setIsLoading(false)
      }
    }

    getChecklist()
    return () => controller.abort()
  }, [leadId, loadLeadChecklist, retryCount])

  // Keep the old checkbox value until the save and fresh read both succeed.
  async function toggleItem(key, done) {
    if (readOnly || !hasPermission('leads.update') || savingKeys.includes(key)) return
    setSavingKeys((current) => [...current, key])

    try {
      await saveLeadChecklist(leadId, key, done)
      setChecklist((current) => {
        const next = { ...current, [key]: done }
        next.completed = checklistItems.filter(([item]) => next[item]).length
        return next
      })
      toast.success('Checklist updated successfully.')
    } catch (error) {
      console.log("[LeadChecklist.jsx.toggleItem] Error", {
        message: error.message,
        serverMessage: error.response?.data?.message,
        status: error.response?.status,
        code: error.code,
        method: error.config?.method,
        path: error.config?.url?.split('?')[0],
      })
      toast.error(getApiErrorMessage(error, 'Unable to update checklist. Retry loading to check the saved value.'))
    } finally {
      setSavingKeys((current) => current.filter((id) => id !== key))
    }
  }

  if (isLoading) return <LoadingSkeleton variant="list" label="Loading checklist" />
  if (error) return <div className="lead-details-error" role="alert">{error}
    <button type="button" className="lead-form-cancel" onClick={() => setRetryCount((count) => count + 1)}>Retry</button>
  </div>

  return (
    <>
      <h3>Go-live checklist</h3>
      <p className="lead-details-muted">{checklist.completed} of {checklist.total} complete</p>
      <progress className="lead-details-progress" value={checklist.completed} max={checklist.total || 9} aria-label="Checklist completion" />

      {checklistItems.map(([key, label]) => (
        <label key={key} className="lead-details-check-item">
          <PermissionGate permission="leads.update"><input type="checkbox" checked={Boolean(checklist[key])}
            disabled={readOnly || savingKeys.includes(key) || !hasPermission('leads.update')}
            onChange={(event) => toggleItem(key, event.target.checked)} /></PermissionGate>
          <span>{label}</span>{savingKeys.includes(key) && <Loader label={`Saving ${label}`} />}<small>{checklist[key] ? 'Complete' : 'Pending'}</small>
        </label>
      ))}
    </>
  )
}

export default LeadChecklist
