import ButtonContent from '../../component/ButtonContent'
import Modal from '../../component/Modal'
import { getApiErrorMessage } from '../../utils/apiErrors'
import { meetingSchema } from '../../validation/formSchemas'
import toast from 'react-hot-toast'

import SearchableSelect from '../../component/SearchableSelect'
import { useEffect, useRef, useState } from 'react'
import api from '../../Api/api'
import { useAuth } from '../../context API/AuthContext'
import LoadingSkeleton from '../../component/LoadingSkeleton'

// Collect dropdown records across API pages so no lead or executive is left out.
async function loadOptions(path, status, signal) {
  let records = []
  let page = 1
  let totalPages = 1
  while (page <= totalPages) {
    const response = await api.get(path, { params: { page, limit: 100, status }, signal })
    if (!Array.isArray(response.data.data)) throw new Error('Unable to load form options.')
    records = records.concat(response.data.data)
    totalPages = response.data.meta?.totalPages || 1
    page = page + 1
  }
  return records
}

// A single form schedules new meetings and edits existing ones.
function MeetingFormModal({ meeting, onClose, onSave, pending = false }) {
  const { hasPermission } = useAuth()
  const dialogRef = useRef(null)
  const editing = Boolean(meeting)
  const meetingId = meeting?.id
  const canReadLeads = hasPermission('leads.read')
  const canReadUsers = hasPermission('users.read')
  const canSave = hasPermission(editing ? 'meetings.update' : 'meetings.create')
  const [form, setForm] = useState({
    leadId: '', date: '', time: '', type: 'GOOGLE_MEET',
    linkOrLocation: '', notes: '', execId: '',
  })
  const [leads, setLeads] = useState([])
  const [users, setUsers] = useState([])
  const [loading, setLoading] = useState(true)
  const [ready, setReady] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [retryCount, setRetryCount] = useState(0)

  // Load ordinary dropdowns and the full record when editing.
  useEffect(() => {
    const controller = new AbortController()

    // Wait for the required data before allowing the form to be submitted.
    async function loadForm() {
      setLoading(true)
      setError('')
      try {
        if (!meetingId && !canReadLeads) throw new Error('You need leads.read permission to choose a salon.')
        const [leadOptions, userOptions, response] = await Promise.all([
          !meetingId ? loadOptions('/api/leads', 'ACTIVE', controller.signal) : Promise.resolve([]),
          canReadUsers ? loadOptions('/api/user', 'active', controller.signal) : Promise.resolve([]),
          meetingId ? api.get(`/api/meetings/${meetingId}`, { signal: controller.signal }) : Promise.resolve(null),
        ])
        if (controller.signal.aborted) return
        if (meetingId && !response?.data.data?.id) throw new Error('Unable to read meeting details.')
        setLeads(leadOptions)
        setUsers(userOptions)
        if (response) {
          const record = response.data.data
          setForm({
            leadId: record.leadId || record.lead?.id || '',
            date: record.date?.slice(0, 10) || '',
            time: record.time?.slice(0, 5) || '',
            type: record.type || 'GOOGLE_MEET',
            linkOrLocation: record.linkOrLocation || '',
            notes: record.notes || '',
            execId: record.execId || record.exec?.id || '',
          })
        }
        setReady(true)
      } catch (error) {
        if (!controller.signal.aborted) {
          console.log("[MeetingFormModal.jsx.loadForm] Error", {
            message: error.message,
            serverMessage: error.response?.data?.message,
            status: error.response?.status,
            code: error.code,
            method: error.config?.method,
            path: error.config?.url?.split('?')[0],
          })
          setError(getApiErrorMessage(error, 'Unable to load form.'))
          toast.error(getApiErrorMessage(error, 'Unable to load form.'), { id: 'MeetingFormModal-setError' })
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false)
      }
    }

    loadForm()
    return () => controller.abort()
  }, [meetingId, canReadLeads, canReadUsers, retryCount])

  // Input names match the keys in form, so one handler updates all fields.
  function changeField(event) {
    setForm({ ...form, [event.target.name]: event.target.value })
  }

  // Creating includes leadId; editing cannot change the meeting's lead.
  async function saveMeeting(event) {
    event.preventDefault()
    if (saving || pending || !canSave || !ready) return
    const validation = meetingSchema.safeParse(form)
    if (!validation.success) {
      toast.error(validation.error.issues[0].message)
      return
    }
    setSaving(true)
    setError('')
    const values = {
      date: validation.data.date, time: validation.data.time, type: validation.data.type,
      linkOrLocation: validation.data.linkOrLocation, notes: validation.data.notes,
    }
    if (!editing) values.leadId = form.leadId
    if (canReadUsers && form.execId) values.execId = form.execId
    try {
      await onSave(values, {
        lead: meeting?.lead || leads.find((lead) => lead.id === form.leadId),
        exec: users.find((user) => user.id === form.execId) || meeting?.exec,
      })
      if (dialogRef.current) onClose()
    } catch (error) {
      console.log("[MeetingFormModal.jsx.saveMeeting] Error", {
        message: error.message,
        serverMessage: error.response?.data?.message,
        status: error.response?.status,
        code: error.code,
        method: error.config?.method,
        path: error.config?.url?.split('?')[0],
      })
      toast.error(getApiErrorMessage(error, 'Unable to save meeting.'), { id: 'MeetingFormModal-setError' })
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal title={editing ? 'Edit Meeting' : 'Schedule Meeting'} size="medium"
      className="meeting-dialog" dialogRef={dialogRef} onClose={onClose}>
      {loading && <LoadingSkeleton variant="form" label="Loading meeting form" />}
      {error && !ready && <p role="alert">{error}</p>}

      {!loading && !ready && <button type="button" className="meetings-reset-button" onClick={() => setRetryCount((count) => count + 1)}>Retry</button>}
      {!loading && ready && (
        <form noValidate onSubmit={saveMeeting}>
          <fieldset className="meeting-fields" disabled={!canSave}>
            {editing ? <p><strong>Lead / Salon:</strong> {meeting.lead?.salon || 'Not available'}</p> : (
              <label>Lead / Salon *
                <SearchableSelect name="leadId" value={form.leadId} onChange={changeField}>
                  <option value="">Select a salon</option>
                  {leads.map((lead) => <option key={lead.id} value={lead.id}>{lead.salon}</option>)}
                </SearchableSelect>
              </label>
            )}
            <div className="meeting-form-row">
              <label>Date *<input type="date" name="date" value={form.date} onChange={changeField} /></label>
              <label>Time *<input type="time" name="time" value={form.time} onChange={changeField} /></label>
            </div>
            <label>Meeting type
              <SearchableSelect name="type" value={form.type} onChange={changeField}>
                <option value="OFFLINE_VISIT">Offline Visit</option>
                <option value="GOOGLE_MEET">Google Meet</option>
                <option value="ZOOM">Zoom</option>
              </SearchableSelect>
            </label>
            <label>Link / Location
              <input type="text" name="linkOrLocation" value={form.linkOrLocation} onChange={changeField} />
            </label>
            {canReadUsers && (
              <label>Executive
                <SearchableSelect name="execId" value={form.execId} onChange={changeField}>
                  <option value="">{editing ? 'Keep current executive' : 'Use default assignment'}</option>
                  {form.execId && !users.some((user) => user.id === form.execId) && <option value={form.execId}>{meeting?.exec?.name || 'Current executive'}</option>}
                  {users.map((user) => <option key={user.id} value={user.id}>{user.name}</option>)}
                </SearchableSelect>
              </label>
            )}
            <label>Agenda / Notes
              <textarea name="notes" rows={3} value={form.notes} onChange={changeField} />
            </label>
          </fieldset>
          <footer className="meeting-form-actions">
            <button type="button" className="meetings-reset-button" onClick={onClose}>Cancel</button>
            <button type="submit" className="meetings-create-button" disabled={saving || pending || !canSave} aria-busy={Boolean(saving)}>
              <ButtonContent loading={saving} label="Saving">{editing ? 'Save Changes' : 'Schedule'}</ButtonContent>
            </button>
          </footer>
        </form>
      )}
      {!ready && <button type="button" className="meetings-reset-button meeting-close-button" onClick={onClose}>Close</button>}
    </Modal>
  )
}

export default MeetingFormModal
