import LoadingSection from '../../component/LoadingSection'
import ButtonContent from '../../component/ButtonContent'
import Modal from '../../component/Modal'
import { useAuth } from '../../context API/AuthContext'
import { getLeadMutationError } from '../../utils/hierarchy'
import { getApiErrorMessage } from '../../utils/apiErrors'
import toast from 'react-hot-toast'

import { useEffect, useRef, useState } from 'react'
import { useLeads } from '../../context API/LeadContext'
import LoadingSkeleton from '../../component/LoadingSkeleton'
import LeadOverview from './LeadOverview'
import LeadChecklist from './LeadChecklist'
import LeadTimeline from './LeadTimeline'
import LeadNotes from './LeadNotes'
import LeadDocuments from './LeadDocuments'
import { canSendToQc, qcStatusLabel } from '../../utils/qc'

// Opens one lead in a centered popup; each tab loads only when selected.
function LeadDetails({ leadId, onClose, onEdit, onStageChange, stageDisabled,
  refreshCount, readOnly = false, onSendToQc, sendingQc = false }) {
  const { user, hasPermission } = useAuth()
  const { loadLeadDetails } = useLeads()
  const dialogRef = useRef(null)
  const [lead, setLead] = useState(null)
  const [activeTab, setActiveTab] = useState('Overview')
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState('')
  const [retryCount, setRetryCount] = useState(0)

  // Cancel old reads when this lead closes or its details need refreshing.
  useEffect(() => {
    const controller = new AbortController()

    // Fetch the full profile rather than relying on the shorter table record.
    async function getLead() {
      setIsLoading(true)
      setError('')
      try {
        const data = await loadLeadDetails(leadId, controller.signal)
        if (!controller.signal.aborted) setLead(data)
      } catch (error) {
        if (!controller.signal.aborted) {
          console.log("[LeadDetails.jsx.getLead] Error", {
            message: error.message,
            serverMessage: error.response?.data?.message,
            status: error.response?.status,
            code: error.code,
            method: error.config?.method,
            path: error.config?.url?.split('?')[0],
          })
          setError(getApiErrorMessage(error, 'Unable to load lead details.'))
          toast.error(getApiErrorMessage(error, 'Unable to load lead details.'), { id: 'LeadDetails-setError' })
        }
      } finally {
        if (!controller.signal.aborted) setIsLoading(false)
      }
    }

    getLead()
    return () => controller.abort()
  }, [leadId, loadLeadDetails, refreshCount, retryCount])

  // Refresh profile values after logging an activity, which updates last follow-up.
  function refreshDetails() {
    setRetryCount((count) => count + 1)
  }

  // Close the native popup, then ask the parent to clear its selected lead and URL.
  function closeDetails() {
    dialogRef.current.close()
    onClose()
  }

  return (
    <Modal title={lead?.salon || 'Lead information'} eyebrow="Lead details"
      description={lead ? `${lead.owner} · ${lead.stage?.label || 'No stage'}` : undefined}
      size="extra-wide" padded={false} className="lead-details-dialog" dialogRef={dialogRef} onClose={closeDetails}>
      <LoadingSection loading={isLoading && Boolean(lead)} label="Refreshing lead details" className="lead-details-body">
        {error && <div className="lead-details-error" role="alert">
          <p>{error}</p>
          <button type="button" className="lead-form-cancel" onClick={refreshDetails} disabled={isLoading}>Retry</button>
        </div>}
        {isLoading && !lead && <LoadingSkeleton variant="form" label="Loading lead details" />}
        {lead && !error && <>
          {readOnly && <p className="lead-details-muted">Read-only submission. These details were captured when Sales sent the lead to QC.</p>}
          {!readOnly && <p className="lead-details-muted">Quality check: {qcStatusLabel(lead.qcSubmissions?.[0]?.status)}
            {lead.qcSubmissions?.[0]?.reason && ` — ${lead.qcSubmissions[0].reason}`}</p>}
          {!readOnly && lead.qcLocked && <p className="lead-details-muted">This lead is locked. QC decline unlocks it for corrections; Founder approval continues through salon onboarding.</p>}
          <div className="lead-details-summary">
            <div><span>Expected revenue</span><b>₹{Number(lead.expectedRevenue || 0).toLocaleString('en-IN')}</b></div>
            <div><span>Lead score</span><b>{lead.score ?? 0}/100</b></div>
            <div><span>Assigned to</span><b>{lead.exec?.name || 'Unassigned'}</b></div>
          </div>

          <div className="lead-details-tabs" role="group" aria-label="Lead sections">
            {['Overview', 'Checklist', 'Timeline', 'Notes', ...(readOnly ? ['Documents'] : [])].map((tab) => (
              <button key={tab} type="button" aria-pressed={activeTab === tab}
                onClick={() => setActiveTab(tab)}>{tab}</button>
            ))}
          </div>
          <section className="lead-details-section" aria-label={activeTab}>
            {activeTab === 'Overview' && <LeadOverview lead={lead} onEdit={readOnly || lead.qcLocked ? undefined : onEdit}
              onStageChange={readOnly || lead.qcLocked ? undefined : onStageChange} stageDisabled={stageDisabled || isLoading || Boolean(getLeadMutationError(user, lead))} editDisabled={Boolean(getLeadMutationError(user, lead))} />}
            {activeTab === 'Checklist' && <LeadChecklist readOnly={readOnly || Boolean(getLeadMutationError(user, lead))} leadId={leadId} />}
            {activeTab === 'Timeline' && <LeadTimeline readOnly={readOnly || Boolean(getLeadMutationError(user, lead))} leadId={leadId} onActivitySaved={refreshDetails} />}
            {activeTab === 'Notes' && <LeadNotes readOnly={readOnly || Boolean(getLeadMutationError(user, lead))} leadId={leadId} />}
            {activeTab === 'Documents' && <LeadDocuments lead={lead} />}
          </section>
        </>}
      </LoadingSection>
      <footer className="lead-details-footer">
        {!readOnly && onSendToQc && hasPermission('leads.send_qc') && canSendToQc(user, lead) &&
          <button type="button" className="lead-form-save" disabled={sendingQc || isLoading || Boolean(error)} onClick={() => onSendToQc(lead)} aria-busy={Boolean(sendingQc)}>
            <ButtonContent loading={sendingQc} label="Sending">{lead.qcSubmissions?.[0]?.status === 'DECLINED' ? 'Resend to QC' : 'Send to QC'}</ButtonContent>
          </button>}
        <button type="button" className="lead-form-cancel" onClick={closeDetails}>Close details</button>
      </footer>
    </Modal>
  )
}

export default LeadDetails
