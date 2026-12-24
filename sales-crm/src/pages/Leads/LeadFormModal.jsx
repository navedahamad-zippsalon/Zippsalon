import ButtonContent from '../../component/ButtonContent'
import Modal from '../../component/Modal'
import { getLeadMutationError, getLeadAssignmentError } from '../../utils/hierarchy'
import { getApiErrorMessage } from '../../utils/apiErrors'
import { leadSchema } from '../../validation/formSchemas'
import toast from 'react-hot-toast'

import SearchableSelect from '../../component/SearchableSelect'
import PermissionGate from '../../component/PermissionGate'
import { useAuth } from '../../context API/AuthContext'
import { useEffect, useRef, useState } from 'react'
import { useLeads } from '../../context API/LeadContext'
import LoadingSkeleton from '../../component/LoadingSkeleton'
import LeadAssigneeSelect from './LeadAssigneeSelect'

/**
 * Receives a saved date value, such as lead.nextFollowup.
 * Converts the saved date into the local date/time format needed by the input.
 * Returns text for form.nextFollowup in loadForm(), or an empty string if no valid date exists.
 */
function toLocalDateTime(value) {
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  const localDate = new Date(date.getTime() - date.getTimezoneOffset() * 60000)
  return localDate.toISOString().slice(0, 16)
}

/**
 * Receives leadId for editing, onClose to dismiss, and onSave to submit values.
 * Loads form options and keeps the editable lead fields and save state.
 * Returns the shared Create/Edit dialog to Leads.
 */
function LeadFormModal({ leadId, onClose, onSave, pending = false }) {
  const { user, hasPermission } = useAuth()
  const canReadMasters = hasPermission('masters.read')
  const canAssign = hasPermission('leads.assign') && hasPermission('users.read')
  const isEditing = Boolean(leadId)
  const { loadLeadForm, assignees, assigneesError, retryAssignees } = useLeads()
  const [originalAssignee, setOriginalAssignee] = useState(null)
  const [originalMobile, setOriginalMobile] = useState('')
  const dialogRef = useRef(null)
  const [sources, setSources] = useState([])
  const [cities, setCities] = useState([])
  const [originalLead, setOriginalLead] = useState(null)
  const [isLoading, setIsLoading] = useState(true)
  const [isSaving, setIsSaving] = useState(false)
  const [loadError, setLoadError] = useState('')

  const [retryCount, setRetryCount] = useState(0)
  const [form, setForm] = useState({
    salon: '', owner: '', mobile: '', email: '', address: '', state: '',
    cityId: '', sourceId: '', priority: 'MEDIUM', expectedRevenue: '',
    nextFollowup: '', painPoints: '', requirements: '', execId: '',
  })

  useEffect( /* No inputs. Runs when leadId or retryCount changes; starts loadForm(). Takes no arguments and returns request cancellation to React for cleanup. */ () => {
    const controller = new AbortController()

    /**
     * No inputs; uses leadId and the effect request controller.
     * Waits for loadLeadForm() into data, then fills sources and form when editing.
     * Returns no data; the effect starts it and state updates fill the inputs.
     */
    async function loadForm() {
      setIsLoading(true)
      setLoadError('')
      try {
        const data = await loadLeadForm(leadId, controller.signal)
        if (controller.signal.aborted) return

        const lead = data.lead
        const mutationError = getLeadMutationError(user, lead)
        if (mutationError) throw new Error(mutationError)
        setOriginalLead(lead)
        const cityOptions = [...(data.cities || [])]
        if (lead?.city && !cityOptions.some((city) => city.id === lead.city.id)) cityOptions.push(lead.city)
        setCities(cityOptions)
        // Keep an existing inactive source visible when editing a lead.
        const sourceOptions = [...data.sources]
        if (lead?.source && !sourceOptions.some( /* Receives source; returns true or false to some() to check whether a matching item exists. */ (source) => source.id === lead.source.id)) {
          sourceOptions.push(lead.source)
        }
        setSources(sourceOptions)

        if (lead) {
          setOriginalMobile(lead.mobile || '')
          setOriginalAssignee({ ...lead.exec, id: lead.execId || lead.exec?.id || '', name: lead.exec?.name || 'Unassigned' })
          setForm({
            salon: lead.salon || '', owner: lead.owner || '', mobile: lead.mobile || '',
            email: lead.email || '', address: lead.address || '', state: lead.state || '',
            cityId: lead.cityId || lead.city?.id || '',
            sourceId: lead.sourceId || lead.source?.id || '',
            priority: lead.priority || 'MEDIUM',
            execId: lead.execId || lead.exec?.id || '',
            expectedRevenue: lead.expectedRevenue ?? '',
            nextFollowup: toLocalDateTime(lead.nextFollowup),
            painPoints: lead.painPoints || '', requirements: lead.requirements || '',
          })
        }
      } catch (error) {
        if (!controller.signal.aborted) {
          console.log("[LeadFormModal.jsx.loadForm] Error", {
            message: error.message,
            serverMessage: error.response?.data?.message,
            status: error.response?.status,
            code: error.code,
            method: error.config?.method,
            path: error.config?.url?.split('?')[0],
          })
          setLoadError(error.response?.data?.message || 'Unable to load the lead form. Check access to leads and master lists.')
          toast.error(error.response?.data?.message || 'Unable to load the lead form. Check access to leads and master lists.', { id: 'LeadFormModal-setLoadError' })
        }
      } finally {
        if (!controller.signal.aborted) setIsLoading(false)
      }
    }

    loadForm()
    return /* Takes no arguments; cancels the old request when React cleans up the effect. Returns nothing. */ () => controller.abort()
  }, [leadId, loadLeadForm, retryCount, user])

  /**
   * Receives the input change event.
   * Uses the input name and value to replace the matching field in form.
   * Returns nothing; the changed form value appears in the input.
   */
  function handleChange(event) {
    const { name, value } = event.target
    setForm( /* Receives currentForm, the previous state; returns the form with the changed field to setForm(). */ (currentForm) => ({ ...currentForm, [name]: value }))
  }

  /**
   * Receives the form submit event.
   * Checks the fields, prepares values, and waits for the onSave callback supplied by Leads.
   * Returns no data; Leads closes the form on success and saveError displays failures.
   */
  async function handleSubmit(event) {
    event.preventDefault()
    if (isLoading || isSaving || pending || loadError) return

    const validation = leadSchema(isEditing ? originalMobile : undefined).safeParse(form)
    if (!validation.success) {
      toast.error(validation.error.issues[0].message)
      return
    }
    const data = validation.data

    // Send only these editable fields, never the entire lead object.
    // Stage, executive, score, and probability are managed separately by the server.
    const values = {
      salon: data.salon.trim(), owner: data.owner, mobile: data.mobile,
      email: data.email.trim() || null, address: data.address.trim() || null,
      state: data.state.trim() || null,
      priority: data.priority,
      expectedRevenue: data.expectedRevenue,
      nextFollowup: data.nextFollowup ? new Date(data.nextFollowup).toISOString() : null,
      painPoints: data.painPoints.trim() || null,
      requirements: data.requirements.trim() || null,
    }

    // Use real Masters IDs. Keep an inactive saved city available while editing.
    if (canReadMasters) {
      if (data.cityId && !cities.some((city) => city.id === data.cityId)) { toast.error('Choose a city from the list.'); return }
      values.cityId = data.cityId || null
      values.sourceId = form.sourceId || null
    }

    const relations = canReadMasters ? {
      city: cities.find((city) => city.id === data.cityId) || null,
      source: sources.find((source) => source.id === form.sourceId) || null,
    } : {}
    let assignee
    if (canAssign && form.execId && (!isEditing || form.execId !== originalAssignee?.id)) {
      assignee = assignees.find((user) => user.id === form.execId)
      if (!assignee) {
        toast.error('Select an active assignee before saving.')
        return
      }
    }

    if (assignee) {
      const message = getLeadAssignmentError(user, { ...originalLead, city: relations.city }, assignee)
      if (message) { toast.error(message); return }
    }
    setIsSaving(true)
    try {
      await onSave(values, relations, assignee)
      if (dialogRef.current) onClose()
      // The parent closes the form only after the API succeeds.
    } catch (error) {
      console.log("[LeadFormModal.jsx.handleSubmit] Error", {
        message: error.message,
        serverMessage: error.response?.data?.message,
        status: error.response?.status,
        code: error.code,
        method: error.config?.method,
        path: error.config?.url?.split('?')[0],
      })
      toast.error(getApiErrorMessage(error, 'Unable to save lead.'))
    } finally {
      setIsSaving(false)
    }
  }

  /**
   * No inputs.
   * Clears loadError, shows the shimmer, and increases retryCount to run loadForm() again.
   * Returns nothing; the Retry button uses the resulting state changes.
   */
  function retryLoad() {
    setLoadError('')
    setIsLoading(true)
    setRetryCount( /* Receives count, the previous state; returns the next counter value to setRetryCount(). */ (count) => count + 1)
  }

  return (
    <Modal title={isEditing ? 'Edit Lead' : 'Create Lead'} description="Fields marked * are required."
      size="wide" padded={false} className="lead-form-dialog" dialogRef={dialogRef} onClose={onClose}>
      {isLoading && <LoadingSkeleton variant="form" label="Loading lead form" />}
      {loadError && <div className="lead-form-error" role="alert"><p>{loadError}</p><button type="button" className="lead-form-cancel" onClick={retryLoad}>Retry</button></div>}

      <form noValidate onSubmit={handleSubmit}>
        {!isLoading && !loadError && <fieldset className="lead-form-fields" disabled={isSaving || pending}>
          <div className="lead-form-grid">
            <label className="lead-form-label">Salon name *
              <input className="lead-form-input" name="salon" value={form.salon} onChange={handleChange} />
            </label>
            <label className="lead-form-label">Owner name *
              <input className="lead-form-input" name="owner" value={form.owner} onChange={handleChange} />
            </label>
            <label className="lead-form-label">Mobile *
              <input className="lead-form-input" type="tel" name="mobile" value={form.mobile} onChange={handleChange} 
                inputMode="numeric" title="Enter a 10-digit mobile number" placeholder="10-digit mobile number" />
            </label>
            <label className="lead-form-label">Email
              <input className="lead-form-input" type="email" name="email" value={form.email} onChange={handleChange} />
            </label>
            <PermissionGate permission="masters.read"><label className="lead-form-label">City
              <SearchableSelect className="lead-form-input" name="cityId" value={form.cityId} onChange={handleChange}>
                <option value="">No city selected</option>
                {cities.map((city) => <option key={city.id} value={city.id}>{city.label}</option>)}
              </SearchableSelect>
            </label></PermissionGate>
            <label className="lead-form-label">State
              <input className="lead-form-input" name="state" value={form.state} onChange={handleChange} />
            </label>
            <PermissionGate permission="masters.read"><label className="lead-form-label">Source
              <SearchableSelect className="lead-form-input" name="sourceId" value={form.sourceId} onChange={handleChange}>
                <option value="">No source selected</option>
                {sources.map( /* Receives source; returns one option element to map() to build the displayed list. */ (source) => <option key={source.id} value={source.id}>{source.label}</option>)}
              </SearchableSelect>
            </label></PermissionGate>
            <label className="lead-form-label">Priority
              <SearchableSelect className="lead-form-input" name="priority" value={form.priority} onChange={handleChange}>
                <option value="HIGH">High</option><option value="MEDIUM">Medium</option><option value="LOW">Low</option>
              </SearchableSelect>
            </label>
            {canAssign && <label className="lead-form-label">Assigned to
              <LeadAssigneeSelect className="lead-form-input"
                lead={{ ...originalLead, id: leadId, salon: form.salon, execId: form.execId, exec: originalAssignee }}
                assignmentLead={{ ...originalLead, city: cities.find((city) => city.id === form.cityId) }}
                disabled={isSaving || pending}
                onAssign={(lead, user) => setForm((current) => ({ ...current, execId: user.id }))} />
              {assigneesError && <span role="alert">{assigneesError} <button type="button" onClick={retryAssignees}>Retry assignees</button></span>}
            </label>}
            <label className="lead-form-label">Expected Value
              <span className="relative">
                <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-slate-500" aria-hidden="true">₹</span>
                <input className="lead-form-input pl-8" aria-label="Expected value in rupees" type="number" name="expectedRevenue" placeholder="Enter expected value" value={form.expectedRevenue} onChange={handleChange} />
              </span>
            </label>
            <label className="lead-form-label">Next follow-up (local time)
              <input className="lead-form-input" type="datetime-local" name="nextFollowup" value={form.nextFollowup} onChange={handleChange} />
            </label>
            <label className="lead-form-label lead-form-wide">Address
              <textarea className="lead-form-input" name="address" rows="2" value={form.address} onChange={handleChange} />
            </label>
            <label className="lead-form-label">Pain points
              <textarea className="lead-form-input" name="painPoints" rows="3" value={form.painPoints} onChange={handleChange} />
            </label>
            <label className="lead-form-label">Requirements
              <textarea className="lead-form-input" name="requirements" rows="3" value={form.requirements} onChange={handleChange} />
            </label>
          </div>
        </fieldset>}

        <div className="lead-form-footer">
          <button type="button" className="lead-form-cancel" onClick={onClose}>Cancel</button>
          <button type="submit" className="lead-form-save" disabled={isLoading || isSaving || pending || Boolean(loadError)} aria-busy={Boolean(isSaving)}>
            <ButtonContent loading={isSaving} label="Saving">{isEditing ? 'Save Changes' : 'Create Lead'}</ButtonContent>
          </button>
        </div>
      </form>
    </Modal>
  )
}

export default LeadFormModal
