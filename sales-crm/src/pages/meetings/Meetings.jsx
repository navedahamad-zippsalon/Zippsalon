import ButtonContent from '../../component/ButtonContent'
import { getApiErrorMessage } from '../../utils/apiErrors'
import { formatDate } from '../../utils/formatDate'
import { searchSchema } from '../../validation/formSchemas'
import toast from 'react-hot-toast'
import { FiEdit2, FiTrash2 } from 'react-icons/fi'

import SearchableSelect from '../../component/SearchableSelect'
import PermissionGate from '../../component/PermissionGate'
import confirmAction from '../../component/confirmAction'
import { useEffect, useRef, useState } from 'react'
import api from '../../Api/api'
import { useAuth } from '../../context API/AuthContext'
import Table from '../../component/Table'
import Pagination from '../../component/Pagination'
import MeetingFormModal from './MeetingFormModal'
import { useMeetings } from '../../context API/MeetingContext'

const meetingTypes = {
  OFFLINE_VISIT: 'Offline Visit',
  GOOGLE_MEET: 'Google Meet',
  ZOOM: 'Zoom',
}

// Display the meeting list and handle its simple table actions.
function Meetings() {
  const listRequest = useRef(null)
  const { hasPermission } = useAuth()
  const { getMeetings } = useMeetings()
  const canRead = hasPermission('meetings.read')
  const canUpdate = hasPermission('meetings.update')
  const [meetings, setMeetings] = useState([])
  const [search, setSearch] = useState('')
  const [searchQuery, setSearchQuery] = useState('')
  const [page, setPage] = useState(1)
  const [paging, setPaging] = useState({ total: 0, pages: 1 })
  const [statusFilter, setStatusFilter] = useState('')
  const [loading, setLoading] = useState(true)
  const [hasLoaded, setHasLoaded] = useState(false)
  const [error, setError] = useState('')

  const [savingIds, setSavingIds] = useState([])
  const [showForm, setShowForm] = useState(false)
  const [selectedMeeting, setSelectedMeeting] = useState(null)
  const [refreshCount, setRefreshCount] = useState(0)

  // Reload when the page, submitted search, or status filter changes.
  // An overlapping older read must not overwrite a completed save.
  function cancelOldRead() {
    listRequest.current?.abort()
    listRequest.current = null
    setLoading(false)
    setRefreshCount((count) => count + 1)
  }

  useEffect(() => {
    if (!canRead) return
    const controller = new AbortController()
    listRequest.current = controller

    // Cancelled requests cannot update the page after it closes.
    async function loadMeetings() {
      setLoading(true)
      setError('')
      try {
        const result = await getMeetings({
          page, limit: 10, q: searchQuery || undefined, status: statusFilter || undefined,
        }, controller.signal)
        if (!controller.signal.aborted) {
          if (page > result.pages) { setPage(result.pages); return }
          setMeetings(result.records)
          setPaging({ total: result.total, pages: result.pages })
          setHasLoaded(true)
        }
      } catch (error) {
        if (!controller.signal.aborted) {
          console.log("[Meetings.jsx.loadMeetings] Error", {
            message: error.message,
            serverMessage: error.response?.data?.message,
            status: error.response?.status,
            code: error.code,
            method: error.config?.method,
            path: error.config?.url?.split('?')[0],
          })
          setError(getApiErrorMessage(error, 'Unable to load meetings.'))
          toast.error(getApiErrorMessage(error, 'Unable to load meetings.'), { id: 'Meetings-setError' })
        }
      } finally {
        if (listRequest.current === controller) listRequest.current = null
        if (!controller.signal.aborted) setLoading(false)
      }
    }

    loadMeetings()
    return () => controller.abort()
  }, [canRead, refreshCount, getMeetings, page, searchQuery, statusFilter])

  // The same popup is used for a new meeting and an existing meeting.
  function openForm(meeting = null) {

    setSelectedMeeting(meeting)
    setShowForm(true)

  }

  // Save the form and replace just this meeting, including its relation labels.
  async function handleSave(values, relations = {}) {
    const id = selectedMeeting?.id
    if (!hasPermission(id ? 'meetings.update' : 'meetings.create')) throw new Error('You do not have permission to save this meeting.')
    const key = id || 'create'
    if (savingIds.includes(key)) throw new Error('This meeting is already being saved.')
    setSavingIds((current) => [...current, key])
    try {
      const response = id
        ? await api.put(`/api/meetings/${id}`, values)
        : await api.post('/api/meetings', values)
      const saved = { ...selectedMeeting, id, ...values, ...relations, ...response.data.data }
      if (!saved.id) throw new Error('The server did not return the saved meeting ID.')
      cancelOldRead()
      setMeetings((current) => id ? current.map((item) => item.id === saved.id ? { ...item, ...saved } : item) : [saved, ...current])
      setHasLoaded(true)

      toast.success('Meeting saved.')
    } finally {
      setSavingIds((current) => current.filter((id) => id !== key))
    }
  }

  // Save a status immediately using the backend's outcome endpoint.
  async function changeStatus(meeting, status) {
    if (!canUpdate || status === meeting.status || savingIds.includes(meeting.id)) return
    // The extra key tells the UI which control should show its spinner.
    const actionKey = `status:${meeting.id}`
    setSavingIds((current) => [...current, meeting.id, actionKey])

    try {
      await api.put(`/api/meetings/${meeting.id}/outcome`, { status })
      cancelOldRead()
      setMeetings((current) => current.map((item) =>
        item.id === meeting.id ? { ...item, status } : item
      ))

      toast.success('Meeting status updated.')
    } catch (error) {
      console.log("[Meetings.jsx.changeStatus] Error", {
        message: error.message,
        serverMessage: error.response?.data?.message,
        status: error.response?.status,
        code: error.code,
        method: error.config?.method,
        path: error.config?.url?.split('?')[0],
      })

      toast.error(getApiErrorMessage(error, 'Unable to update meeting status.'))
    } finally {
      setSavingIds((current) => current.filter((id) => id !== meeting.id && id !== actionKey))
    }
  }

  // Confirm deletion before removing a meeting, as in the reference app.
  async function deleteMeeting(meeting) {
    if (!hasPermission('meetings.delete') || savingIds.includes(meeting.id)) return
    if (!await confirmAction({ title: 'Delete meeting?', text: `Delete the meeting for ${meeting.lead?.salon || 'this salon'}?` })) return
    if (savingIds.includes(meeting.id)) return
    // The extra key tells the UI which control should show its spinner.
    const actionKey = `delete:${meeting.id}`
    setSavingIds((current) => [...current, meeting.id, actionKey])

    try {
      await api.delete(`/api/meetings/${meeting.id}`)
      cancelOldRead()
      setMeetings((current) => current.filter((item) => item.id !== meeting.id))

      toast.success('Meeting deleted.')
    } catch (error) {
      console.log("[Meetings.jsx.deleteMeeting] Error", {
        message: error.message,
        serverMessage: error.response?.data?.message,
        status: error.response?.status,
        code: error.code,
        method: error.config?.method,
        path: error.config?.url?.split('?')[0],
      })

      toast.error(getApiErrorMessage(error, 'Unable to delete meeting.'))
    } finally {
      setSavingIds((current) => current.filter((id) => id !== meeting.id && id !== actionKey))
    }
  }

  // Submit the typed text and start the backend search from page 1.
  function handleSearch(event) {
    event.preventDefault()
    const validation = searchSchema.safeParse(search)
    if (!validation.success) {
      toast.error(validation.error.issues[0].message)
      return
    }
    setSearchQuery(validation.data)
    setPage(1)
    setRefreshCount((count) => count + 1)
  }

  const scheduledCount = meetings.filter((meeting) => meeting.status === 'SCHEDULED').length
  const completedCount = meetings.filter((meeting) => meeting.status === 'COMPLETED').length

  // Count dates from this Monday up to the following Monday.
  const weekStart = new Date()
  weekStart.setHours(0, 0, 0, 0)
  weekStart.setDate(weekStart.getDate() - (weekStart.getDay() + 6) % 7)
  const weekEnd = new Date(weekStart)
  weekEnd.setDate(weekEnd.getDate() + 7)
  const weekCount = meetings.filter((meeting) => {
    const date = new Date(`${meeting.date?.slice(0, 10)}T00:00:00`)
    return date >= weekStart && date < weekEnd
  }).length

  // Each column explains how to display one cell for a meeting.
  // The shared Table handles rows and headings, while meeting actions stay here.
  const columns = [
    {
      key: 'salon',
      label: 'Lead / Salon',
      render: (meeting) => meeting.lead?.salon || 'Not available',
    },
    {
      key: 'executive',
      label: 'Executive',
      render: (meeting) => meeting.exec?.name || 'Not available',
    },
    {
      key: 'date',
      label: 'Date',
      render: (meeting) => formatDate(meeting.date),
    },
    {
      key: 'time',
      label: 'Time',
      render: (meeting) => meeting.time || '—',
    },
    {
      key: 'type',
      label: 'Type',
      render: (meeting) => meetingTypes[meeting.type] || meeting.type,
    },
    {
      key: 'status',
      label: 'Status',
      render: (meeting) => (
        <PermissionGate permission="meetings.update" fallback={<span>{meeting.status.replaceAll('_', ' ')}</span>}>
        <SearchableSelect
          aria-label={`Status for ${meeting.lead?.salon || 'meeting'}`}
          loading={savingIds.includes(`status:${meeting.id}`)} value={meeting.status}
          disabled={!canUpdate || savingIds.includes(meeting.id)}
          onChange={(event) => changeStatus(meeting, event.target.value)}
        >
          <option value="SCHEDULED">Scheduled</option>
          <option value="COMPLETED">Completed</option>
          <option value="NO_SHOW">No-show</option>
          <option value="CANCELLED">Cancelled</option>
        </SearchableSelect>
        </PermissionGate>
      ),
    },
    ...((canUpdate || hasPermission('meetings.delete')) ? [{
      key: 'actions',
      label: 'Actions',
      render: (meeting) => (
        <div className="meeting-row-actions">
          {canUpdate && (
            <button className="ui-action-edit" type="button" onClick={() => openForm(meeting)}><FiEdit2 className="action-icon" aria-hidden="true" />Edit</button>
          )}
          {hasPermission('meetings.delete') && (
            <button className="ui-action-delete" type="button" disabled={savingIds.includes(meeting.id)} onClick={() => deleteMeeting(meeting)}><FiTrash2 className="action-icon" aria-hidden="true" /><ButtonContent loading={savingIds.includes(`delete:${meeting.id}`)} label="Deleting meeting">Delete</ButtonContent></button>
          )}
        </div>
      ),
    }] : []),
  ]

  if (!canRead) return <p className="meetings-page">You do not have permission to view meetings.</p>

  return (
    <section className="meetings-page">
      <header className="meetings-header">
        <div>
          <h1>Meetings</h1>
          <p>Organize demos, discovery calls and customer check-ins.</p>
        </div>
        {hasPermission('meetings.create') && (
          <button type="button" className="meetings-create-button" onClick={() => openForm()}>
            + Schedule Meeting
          </button>
        )}
      </header>

      <p className="meetings-summary-note">Summary for the current page</p>
      <div className="meetings-summary">
        <div className="meetings-summary-card"><span>Scheduled</span><strong>{!hasLoaded ? '—' : scheduledCount}</strong></div>
        <div className="meetings-summary-card"><span>Completed</span><strong>{!hasLoaded ? '—' : completedCount}</strong></div>
        <div className="meetings-summary-card"><span>This week</span><strong>{!hasLoaded ? '—' : weekCount}</strong></div>
      </div>


      <section className="meetings-panel" aria-label="Meeting list">
        <form className="meetings-toolbar" onSubmit={handleSearch}>
          <input type="search" aria-label="Search meetings" placeholder="Search salon or executive..."
            value={search} onChange={(event) => setSearch(event.target.value)} />
          <button type="submit" className="meetings-reset-button">Search</button>
          <SearchableSelect aria-label="Filter by status" value={statusFilter} onChange={(event) => { setStatusFilter(event.target.value); setPage(1) }}>
            <option value="">All statuses</option>
            <option value="SCHEDULED">Scheduled</option>
            <option value="COMPLETED">Completed</option>
            <option value="NO_SHOW">No-show</option>
            <option value="CANCELLED">Cancelled</option>
          </SearchableSelect>
          <button type="button" className="meetings-reset-button" onClick={() => { setSearch(''); setSearchQuery(''); setStatusFilter(''); setPage(1) }}>Reset</button>
        </form>

        <Table
          columns={columns}
          rows={meetings}
          loading={loading && !hasLoaded} refreshing={loading && hasLoaded}
          error={error}
          onRetry={() => setRefreshCount((count) => count + 1)}
          emptyMessage="No meetings found."
          loadingLabel="Loading meetings"
          label="Meetings"
          minWidth={850}
        />
        {hasLoaded && <Pagination page={page} pages={paging.pages} total={paging.total}
          loading={loading || Boolean(error)} onPageChange={setPage} />}
      </section>

      {showForm && <MeetingFormModal meeting={selectedMeeting} onClose={() => setShowForm(false)} onSave={handleSave} pending={savingIds.includes(selectedMeeting?.id || 'create')} />}
    </section>
  )
}

export default Meetings
