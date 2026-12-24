import { useEffect, useRef, useState } from 'react'
import toast from 'react-hot-toast'
import { FiChevronLeft, FiChevronRight, FiChevronDown, FiChevronUp, FiEdit2, FiTrash2, FiPlus, FiX } from 'react-icons/fi'
import { useDashboard } from '../../context API/DashboardContext'
import confirmAction from '../../component/confirmAction'
import { calendarEventSchema } from '../../validation/formSchemas'
import { getErrorMessage } from '../../utils/apiErrors'
import { indiaDateTime, monthWindow, normalizeCalendarEvent, formatCalendarDate, eventOverlapsMonth, mergeCalendarEvent } from '../../utils/calendarDates'

// Use repeating row colours and shared IST formatters for event dates and times.
const eventColors = ['bg-violet-600', 'bg-green-600', 'bg-blue-600', 'bg-orange-500']
const clockTime = (value) => formatCalendarDate(value, { hour: '2-digit', minute: '2-digit', hour12: false })
const displayDate = (value) => formatCalendarDate(value, { day: 'numeric', month: 'short', year: 'numeric' })

// Manage the selected month, its event list, and the create/edit dialog.
// Calendar API functions come from DashboardProvider; this component owns form and loading state.
function DashboardCalendar() {
  const { getCalendarEvents, saveCalendarEvent, deleteCalendarEvent } = useDashboard()
  const today = indiaDateTime().slice(0, 10)
  const [month, setMonth] = useState(today.slice(0, 7))
  const [events, setEvents] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [revision, setRevision] = useState(0)
  const [form, setForm] = useState(null)
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState('')
  // These references hold a save lock, the current request, and DOM elements across renders.
  // The lock changes immediately, preventing another save before React updates the buttons.
  const busy = useRef(false)
  const request = useRef(null)
  const titleInput = useRef(null)
  const dialog = useRef(null)
  const [visibleCount, setVisibleCount] = useState(5)
  const formOpen = Boolean(form)

  // Fetch events for the selected IST month and normalize the returned date field names.
  // Cancel obsolete requests when the month changes, the list refreshes, or the component closes.
  useEffect(() => {
    const controller = new AbortController()
    request.current = controller
    // Validate the event list, store readable errors, and stop loading only for the active request.
    async function load() {
      setLoading(true)
      setError('')
      try {
        const result = await getCalendarEvents(monthWindow(month), controller.signal)
        if (!Array.isArray(result)) throw new Error('Unable to read calendar events.')
        if (!controller.signal.aborted) {
          const normalizedEvents = result.map(normalizeCalendarEvent)
          const monthEvents = normalizedEvents.filter((event) => eventOverlapsMonth(event, month))
          setEvents(monthEvents)
        }
      } catch (failure) {
        if (!controller.signal.aborted) setError(getErrorMessage(failure))
      } finally {
        if (!controller.signal.aborted) setLoading(false)
      }
    }
    load()
    return () => controller.abort()
  }, [month, revision, getCalendarEvents])

  // Keep the native dialog open while a form exists, then focus the title when it opens.
  useEffect(() => {
    if (formOpen) dialog.current?.showModal()
    else dialog.current?.close()
  }, [formOpen])
  useEffect(() => { if (formOpen) titleInput.current?.focus() }, [formOpen])

  // Switch months only when no save is running; clear the old list and reset its visible count.
  function selectMonth(next) {
    if (!next || next === month || busy.current) return
    request.current?.abort()
    setLoading(true)
    setEvents([])
    setVisibleCount(5)
    setMonth(next)
    setForm(null)
  }

  // Move forward or backward by whole months; UTC date arithmetic handles year boundaries.
  function moveMonth(offset) {
    const [year, number] = month.split('-').map(Number)
    selectMonth(new Date(Date.UTC(year, number - 1 + offset, 1)).toISOString().slice(0, 7))
  }

  // Fill the dialog from an existing event, or start a new 09:00-10:00 event in the selected month.
  // Convert stored dates into IST input values and the attendee list into comma-separated text.
  function openForm(event) {
    setFormError('')
    setForm(event ? { ...event, start: indiaDateTime(event.start), end: indiaDateTime(event.end), attendees: (event.attendees || []).join(', '), location: event.location || '', notes: event.notes || '' }
      : { title: '', start: `${month === today.slice(0, 7) ? today : `${month}-01`}T09:00`, end: `${month === today.slice(0, 7) ? today : `${month}-01`}T10:00`, type: 'meeting', attendees: '', location: '', notes: '' })
  }

  // Discard the form state and its validation error; the dialog effect handles closing.
  function closeForm() { setForm(null); setFormError('') }

  // Validate the form, save through the context, then refresh the list and close only after success.
  // Append +05:30 because datetime-local inputs contain no timezone and this form uses IST.
  async function submit(event) {
    event.preventDefault()
    if (busy.current) return
    const parsed = calendarEventSchema.safeParse({ ...form, start: form.start ? `${form.start.length === 16 ? `${form.start}:00` : form.start}+05:30` : '', end: form.end ? `${form.end.length === 16 ? `${form.end}:00` : form.end}+05:30` : '' })
    if (!parsed.success) { setFormError(parsed.error.issues[0].message); return }
    busy.current = true
    setSaving(true)
    setFormError('')
    try {
      const savedEvent = await saveCalendarEvent(form.id, parsed.data)
      request.current?.abort()
      // Use the actual saved record now; don't depend on a later GET to show it.
      setEvents((current) => mergeCalendarEvent(current, savedEvent, month))
      setError('')
      // Expand the list so a new event sorted after the first five is visible.
      setVisibleCount((count) => Math.max(count, events.length + 1))
      setLoading(true)
      setRevision((value) => value + 1)
      toast.success(form.id ? 'Event updated.' : 'Event created.')
      closeForm()
    } catch (failure) { setFormError(getErrorMessage(failure)) }
    finally { busy.current = false; setSaving(false) }
  }

  // Ask for confirmation, delete the event, and remove it from the displayed list after success.
  // Reload the month to reconcile server data; always release the save lock, including on Cancel.
  async function remove(event) {
    if (busy.current) return
    busy.current = true
    setSaving(true)
    try {
      if (!await confirmAction({ title: 'Delete event?', text: `Delete “${event.title}” from your calendar?` })) return
      let alreadyRemoved = false
      try {
        await deleteCalendarEvent(event.id)
      } catch (failure) {
        // Another tab may already have deleted it. Remove that stale row here too.
        if (failure.response?.status !== 404) throw failure
        alreadyRemoved = true
      }
      request.current?.abort()
      setError('')
      setLoading(true)
      setEvents((current) => current.filter((item) => item.id !== event.id))
      setRevision((value) => value + 1)
      toast.success(alreadyRemoved ? 'Event was already removed.' : 'Event deleted.')
    } catch (failure) { toast.error(getErrorMessage(failure)) }
    finally { busy.current = false; setSaving(false) }
  }

  // Order events by start time without mutating state; missing or invalid times sort to the end.
  const sortedEvents = [...events].sort((a, b) => (Date.parse(a.start) || Infinity) - (Date.parse(b.start) || Infinity))
  const monthLabel = formatCalendarDate(`${month}-01T00:00:00+05:30`, { month: 'long', year: 'numeric' })

  // Render month navigation, the event list in groups of five, and the create/edit dialog.
  // Loading and saving state control which actions are available while requests run.
  return <section className="founder-panel dashboard-calendar" aria-labelledby="calendar-heading">
    <div className="calendar-heading">
      <div><h2 id="calendar-heading">Founder Calendar</h2><p>Your events and upcoming plans. All times in IST.</p></div>
      <button type="button" className="calendar-create" disabled={saving} onClick={() => openForm()}><FiPlus aria-hidden="true" /> Create new event</button>
    </div>
    <div className="calendar-toolbar">
      <div className="calendar-month-control">
        <button type="button" aria-label="Previous month" disabled={saving} onClick={() => moveMonth(-1)}><FiChevronLeft aria-hidden="true" /></button>
        <h3 aria-live="polite">{monthLabel}</h3>
        <button type="button" aria-label="Next month" disabled={saving} onClick={() => moveMonth(1)}><FiChevronRight aria-hidden="true" /></button>
      </div>
      <button type="button" disabled={loading || saving} onClick={() => setRevision((value) => value + 1)}>Refresh</button>
    </div>
    <div id="calendar-event-list" aria-busy={loading}>
      {loading && <p role="status" className="calendar-status">Loading events...</p>}
      {error && <div role="alert" className="section-error"><p>{error}</p><button type="button" disabled={loading || saving} onClick={() => setRevision((value) => value + 1)}>Retry calendar</button></div>}
      {!loading && !error && sortedEvents.length === 0 && <p className="calendar-status">No events scheduled for {monthLabel}. Create an event to get started.</p>}
      {!error && sortedEvents.slice(0, visibleCount).map((event, index) => <article className="calendar-row" key={event.id}>
        <div className="calendar-when"><time dateTime={event.start || undefined}>{clockTime(event.start)}</time><span>{displayDate(event.start)}</span></div>
        <span className={`calendar-dot ${eventColors[index % eventColors.length]}`} aria-hidden="true" />
        <div className="calendar-row-content"><h4>{event.title}</h4><p>{event.notes || event.location || event.type}</p></div>
        <span className="calendar-event-type">{event.type}</span>
        <div className="calendar-row-actions">
          <button type="button" aria-label={`Edit ${event.title}`} title="Edit event" disabled={saving || loading} onClick={() => openForm(event)}><FiEdit2 aria-hidden="true" /></button>
          <button type="button" className="calendar-delete" aria-label={`Delete ${event.title}`} title="Delete event" disabled={saving || loading} onClick={() => remove(event)}><FiTrash2 aria-hidden="true" /></button>
        </div>
      </article>)}
    </div>
    {!error && sortedEvents.length > 5 && <div className="calendar-footer">
      <span>Showing {Math.min(visibleCount, sortedEvents.length)} of {sortedEvents.length} events</span>
      <div>{visibleCount > 5 && <button type="button" aria-controls="calendar-event-list" onClick={() => setVisibleCount(5)}>Show less <FiChevronUp aria-hidden="true" /></button>}
      {visibleCount < sortedEvents.length && <button type="button" aria-controls="calendar-event-list" aria-expanded={visibleCount > 5} onClick={() => setVisibleCount((count) => count + 5)}>See more <FiChevronDown aria-hidden="true" /></button>}</div>
    </div>}
    <dialog ref={dialog} className="calendar-dialog" aria-labelledby="calendar-dialog-title"
      onCancel={(event) => { if (busy.current) event.preventDefault(); else closeForm() }} onClose={closeForm}>
      <div className="calendar-dialog-heading"><div><h2 id="calendar-dialog-title">{form?.id ? 'Edit event' : 'Create new event'}</h2><p>Plan your schedule. All times in IST.</p></div>
        <button type="button" aria-label="Close event form" disabled={saving} onClick={closeForm}><FiX aria-hidden="true" /></button></div>
    {form && <form className="calendar-form" onSubmit={submit} noValidate aria-label={form.id ? 'Edit event' : 'Create event'}>
      <fieldset disabled={saving}>
        {[[ 'title', 'Title', 'text' ], [ 'start', 'Starts (IST)', 'datetime-local' ], [ 'end', 'Ends (IST)', 'datetime-local' ], [ 'type', 'Event type', 'text' ], [ 'attendees', 'Attendees (comma separated)', 'text' ], [ 'location', 'Location', 'text' ]].map(([key, label, type]) => <label key={key}>{label}{['title', 'start', 'end', 'type'].includes(key) && ' *'}
          <input ref={key === 'title' ? titleInput : undefined} type={type} required={['title', 'start', 'end', 'type'].includes(key)} value={form[key]} onChange={(event) => setForm((current) => ({ ...current, [key]: event.target.value }))} />
        </label>)}
        <label className="calendar-notes-field">Notes<textarea rows={3} value={form.notes} onChange={(event) => setForm((current) => ({ ...current, notes: event.target.value }))} /></label>
      </fieldset>
      {formError && <p role="alert" className="section-error">{formError}</p>}
      <div className="founder-filters"><button type="submit" disabled={saving}>{saving ? 'Saving…' : 'Save event'}</button><button type="button" disabled={saving} onClick={closeForm}>Cancel</button></div>
    </form>}
    </dialog>
  </section>
}

export default DashboardCalendar
