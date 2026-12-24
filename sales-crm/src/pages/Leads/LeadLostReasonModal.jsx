import ButtonContent from '../../component/ButtonContent'
import Modal from '../../component/Modal'
import { lostReasonSchema } from '../../validation/formSchemas'
import toast from 'react-hot-toast'

import SearchableSelect from '../../component/SearchableSelect'
import { useEffect, useRef, useState } from 'react'
import { useLeads } from '../../context API/LeadContext'
import LoadingSkeleton from '../../component/LoadingSkeleton'

/**
 * Receives the lead, saving/error state, and close/save callbacks from Leads.
 * Loads reason options and collects the reason required for a move to Lost.
 * Returns the Lost Reason dialog to Leads; onSave sends the selected reasonId back.
 */
function LeadLostReasonModal({ lead, isSaving, onClose, onSave }) {
  const dialogRef = useRef(null)
  const { loadLostReasons } = useLeads()
  const [reasons, setReasons] = useState([])
  const [reasonId, setReasonId] = useState('')
  const [isLoading, setIsLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [retryCount, setRetryCount] = useState(0)

  useEffect( /* No inputs. Runs when the reason loader or retryCount changes; starts getReasons(). Takes no arguments and returns request cancellation to React for cleanup. */ () => {
    const controller = new AbortController()

    /**
     * No inputs; uses the effect request controller.
     * Waits for loadLostReasons() into data, then stores the list in reasons.
     * Returns no data; the form reads reasons and the loading/error state.
     */
    async function getReasons() {
      try {
        const data = await loadLostReasons(controller.signal)
        if (!controller.signal.aborted) setReasons(data)
      } catch (error) {
        if (!controller.signal.aborted) {
          console.log("[LeadLostReasonModal.jsx.getReasons] Error", {
            message: error.message,
            serverMessage: error.response?.data?.message,
            status: error.response?.status,
            code: error.code,
            method: error.config?.method,
            path: error.config?.url?.split('?')[0],
          })
          setLoadError(error.response?.data?.message || 'Unable to load lost reasons.')
          toast.error(error.response?.data?.message || 'Unable to load lost reasons.', { id: 'LeadLostReasonModal-setLoadError' })
        }
      } finally {
        if (!controller.signal.aborted) setIsLoading(false)
      }
    }
    getReasons()
    return /* Takes no arguments; cancels the old request when React cleans up the effect. Returns nothing. */ () => controller.abort()
  }, [loadLostReasons, retryCount])

  async function handleSubmit(event) {
    event.preventDefault()
    if (isSaving) return
    const validation = lostReasonSchema.safeParse({ reasonId })
    if (!validation.success) {
      toast.error(validation.error.issues[0].message)
      return
    }
    const saved = await onSave(validation.data.reasonId)
    if (saved && dialogRef.current) onClose()
  }

  return (
    <Modal title="Move to Lost" description={`${lead.salon}: select a lost reason.`}
      size="small" padded={false} className="lead-form-dialog" dialogRef={dialogRef} onClose={onClose}>
      <form noValidate onSubmit={handleSubmit}>
        {isLoading ? <LoadingSkeleton variant="form" label="Loading lost reasons" /> : (
          <div className="lead-form-fields">
            {loadError ? <div role="alert"><p>{loadError}</p><button type="button" className="lead-form-cancel" onClick={ /* Receives no arguments; updates loadError, isLoading, retryCount. Returns no data to onClick. */ () => {
              setLoadError(''); setIsLoading(true); setRetryCount( /* Receives count, the previous state; returns the next counter value to setRetryCount(). */ (count) => count + 1)
            }}>Retry</button></div> : reasons.length === 0 ? <p>No active lost reasons. Add one in Master Data first.</p> : (
              <label className="lead-form-label">Lost reason *
                <SearchableSelect className="lead-form-input" value={reasonId} onChange={ /* Receives event; updates reasonId. Returns no data to onChange. */ (event) => setReasonId(event.target.value)} >
                  <option value="">Select a reason</option>
                  {reasons.map( /* Receives reason; returns one option element to map() to build the displayed list. */ (reason) => <option key={reason.id} value={reason.id}>{reason.label}</option>)}
                </SearchableSelect>
              </label>
            )}
          </div>
        )}

        <div className="lead-form-footer">
          <button type="button" className="lead-form-cancel" onClick={onClose}>Cancel</button>
          <button type="submit" className="lead-form-save" disabled={isLoading || isSaving || reasons.length === 0 || Boolean(loadError)} aria-busy={Boolean(isSaving)}>
            <ButtonContent loading={isSaving} label="Updating stage">Move to Lost</ButtonContent>
          </button>
        </div>
      </form>
    </Modal>
  )
}

export default LeadLostReasonModal
