import LoadingSection from '../../component/LoadingSection'
import ButtonContent from '../../component/ButtonContent'
import { getApiErrorMessage } from '../../utils/apiErrors'
import { formatDateTime } from '../../utils/formatDate'
import { noteSchema } from '../../validation/formSchemas'
import toast from 'react-hot-toast'
import { FiEdit2, FiTrash2 } from 'react-icons/fi'

import confirmAction from '../../component/confirmAction'
import { useEffect, useState } from 'react'
import { useLeads } from '../../context API/LeadContext'
import { useAuth } from '../../context API/AuthContext'
import LoadingSkeleton from '../../component/LoadingSkeleton'

// Keeps notes as separate records; the same form adds a note or edits one.
function LeadNotes({ leadId, readOnly = false }) {
  const { loadLeadNotes, addLeadNote, updateLeadNote, deleteLeadNote } = useLeads()
  const { user, hasPermission } = useAuth()
  const canUpdate = !readOnly && hasPermission('leads.update')
  const [notes, setNotes] = useState([])
  const [text, setText] = useState('')
  const [editingId, setEditingId] = useState(null)
  const [isLoading, setIsLoading] = useState(true)
  const [hasLoaded, setHasLoaded] = useState(false)
  const [savingIds, setSavingIds] = useState([])
  const isSaving = savingIds.includes('form')
  const [error, setError] = useState('')

  const [retryCount, setRetryCount] = useState(0)
  const [accessDenied, setAccessDenied] = useState(false)

  useEffect(() => {
    const controller = new AbortController()

    // Fetch all notes for this lead, including the author and saved dates.
    async function getNotes() {
      setIsLoading(true)
      setError('')
      try {
        const data = await loadLeadNotes(leadId, controller.signal)
        if (!controller.signal.aborted) {
          setNotes(data)
          setHasLoaded(true)
        }
      } catch (error) {
        if (!controller.signal.aborted) {
          console.log("[LeadNotes.jsx.getNotes] Error", {
            message: error.message,
            serverMessage: error.response?.data?.message,
            status: error.response?.status,
            code: error.code,
            method: error.config?.method,
            path: error.config?.url?.split('?')[0],
          })
          setError(getApiErrorMessage(error, 'Unable to load notes.'))
          toast.error(getApiErrorMessage(error, 'Unable to load notes.'), { id: 'LeadNotes-setError' })
        }
      } finally {
        if (!controller.signal.aborted) setIsLoading(false)
      }
    }

    getNotes()
    return () => controller.abort()
  }, [leadId, loadLeadNotes, retryCount])

  // The backend still verifies ownership and permissions for every change.
  function canManageNote(note) {
    return canUpdate && !accessDenied && (note.author?.id === user?.id || ['FOUNDER', 'ADMIN', 'SALES_HEAD'].includes(user?.role))
  }

  // Reset the shared note form after saving or cancelling an edit.
  function resetForm() {
    setText('')
    setEditingId(null)
  }

  // Copy a note into the form without changing the saved note yet.
  function editNote(note) {
    if (readOnly) return
    setEditingId(note.id)
    setText(note.text)

  }

  // Save non-empty text with the documented maximum length.
  async function saveNote(event) {
    event.preventDefault()
    if (readOnly || isLoading || isSaving) return
    const validation = noteSchema.safeParse({ text })
    if (!validation.success) {
      toast.error(validation.error.issues[0].message)
      return
    }
    if (editingId && savingIds.includes(editingId)) return
    if (savingIds.includes('form')) return
    setSavingIds((current) => [...current, 'form'])
    if (editingId) setSavingIds((current) => [...current, editingId])

    try {
      const result = editingId
        ? await updateLeadNote(leadId, editingId, validation.data.text)
        : await addLeadNote(leadId, validation.data.text)
      const saved = result?.id ? result : editingId ? { id: editingId, text: validation.data.text } : null
      if (saved?.id) {
        setNotes((current) => editingId
          ? current.map((note) => note.id === editingId ? { ...note, ...saved } : note)
          : [saved, ...current])
      } else {
        // Older API versions omit the saved note's author/date; read them silently.
        try { setNotes(await loadLeadNotes(leadId)) }
        catch { resetForm(); toast.error('Note saved. Reload notes to see its author and saved date.'); return }
      }
      resetForm()
      toast.success(editingId ? 'Note updated successfully.' : 'Note added successfully.')
    } catch (error) {
      console.log("[LeadNotes.jsx.saveNote] Error", {
        message: error.message,
        serverMessage: error.response?.data?.message,
        status: error.response?.status,
        code: error.code,
        method: error.config?.method,
        path: error.config?.url?.split('?')[0],
      })
      toast.error(getApiErrorMessage(error, 'Unable to save note.'))
      if (error.response?.status === 403) setAccessDenied(true)
    } finally {
      setSavingIds((current) => current.filter((id) => id !== 'form'))
      if (editingId) setSavingIds((current) => current.filter((id) => id !== editingId))
    }
  }

  // Delete only the note the user has explicitly chosen to remove.
  async function removeNote(noteId) {
    if (readOnly) return
    if (savingIds.includes(noteId)) return
    if (!await confirmAction({ title: 'Delete note?', text: 'This note will be deleted from the lead.' })) return
    const actionKey = `delete:${noteId}`
    setSavingIds((current) => [...current, noteId, actionKey])

    try {
      await deleteLeadNote(leadId, noteId)
      if (editingId === noteId) resetForm()
      setNotes((current) => current.filter((note) => note.id !== noteId))
      toast.success('Note deleted successfully.')
    } catch (error) {
      console.log("[LeadNotes.jsx.removeNote] Error", {
        message: error.message,
        serverMessage: error.response?.data?.message,
        status: error.response?.status,
        code: error.code,
        method: error.config?.method,
        path: error.config?.url?.split('?')[0],
      })
      toast.error(getApiErrorMessage(error, 'Unable to delete note.'))
      if (error.response?.status === 403) setAccessDenied(true)
    } finally {
      setSavingIds((current) => current.filter((id) => id !== noteId && id !== actionKey))
    }
  }

  return (
    <LoadingSection loading={isLoading && hasLoaded} label="Refreshing notes">
      <h3>Lead notes</h3>

      {canUpdate && !accessDenied && <form noValidate className="lead-details-form" onSubmit={saveNote}>
        <label>{editingId ? 'Edit note *' : 'Add a note *'}
          <textarea rows={4} value={text} onChange={(event) => { setText(event.target.value) }}
            placeholder="Capture requirements, objections, or next steps..." />
        </label>
        <div className="lead-details-actions">
          <button type="submit" className="lead-form-save" disabled={isLoading || isSaving} aria-busy={Boolean(isSaving)}><ButtonContent loading={isSaving} label="Saving">{editingId ? 'Save note' : 'Add note'}</ButtonContent></button>
          {editingId && <button type="button" className="lead-form-cancel" onClick={resetForm}><FiEdit2 className="action-icon" aria-hidden="true" />Cancel edit</button>}
        </div>
      </form>}

      {error && hasLoaded && <div className="lead-details-error" role="alert">{error}
        <button type="button" disabled={isLoading || isSaving} onClick={() => setRetryCount((count) => count + 1)}>Retry</button>
      </div>}
      {isLoading && !hasLoaded ? <LoadingSkeleton variant="list" label="Loading notes" /> : error && !hasLoaded ? (
        <div className="lead-details-error" role="alert">{error}
          <button type="button" className="lead-form-cancel" onClick={() => setRetryCount((count) => count + 1)}>Retry</button>
        </div>
      ) : notes.length === 0 ? <p className="lead-details-muted">No notes added yet.</p> : (
        <ul className="lead-details-notes">
          {notes.map((note) => <li key={note.id}>
            <p className="lead-details-text">{note.text}</p>
            <small>{note.author?.name || 'Unknown user'} · {formatDateTime(note.createdAt)}</small>
            {canManageNote(note) && <div className="lead-details-actions">
              <button type="button" className="lead-edit-button ui-action-edit" onClick={() => editNote(note)}><FiEdit2 className="action-icon" aria-hidden="true" />Edit</button>
              <button type="button" className="lead-edit-button ui-action-delete" disabled={savingIds.includes(note.id)} onClick={() => removeNote(note.id)} aria-busy={savingIds.includes(`delete:${note.id}`)}><FiTrash2 className="action-icon" aria-hidden="true" /><ButtonContent loading={savingIds.includes(`delete:${note.id}`)} label="Deleting">Delete</ButtonContent></button>
            </div>}
          </li>)}
        </ul>
      )}
    </LoadingSection>
  )
}

export default LeadNotes
