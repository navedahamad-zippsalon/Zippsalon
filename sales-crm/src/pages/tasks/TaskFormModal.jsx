import ButtonContent from '../../component/ButtonContent'
import Modal from '../../component/Modal'
import { getApiErrorMessage } from '../../utils/apiErrors'
import { taskSchema } from '../../validation/formSchemas'
import toast from 'react-hot-toast'

import SearchableSelect from '../../component/SearchableSelect'
import PermissionGate from '../../component/PermissionGate'
import { useEffect, useRef, useState } from 'react'
import { useAuth } from '../../context API/AuthContext'
import { useTasks } from '../../context API/TaskContext'
import LoadingSkeleton from '../../component/LoadingSkeleton'

// Collect task fields and pass them to the page for saving.
function TaskFormModal({ task, onClose, onSave, pending = false }) {
  const { hasPermission } = useAuth()
  const { getTaskFormOptions } = useTasks()
  const dialogRef = useRef(null)
  const editing = Boolean(task)
  const canSave = hasPermission(editing ? 'tasks.update' : 'tasks.create')
  const canReadLeads = hasPermission('leads.read')
  const canReadUsers = hasPermission('users.read')
  const initialLeadId = task?.leadId || task?.lead?.id || ''
  const initialAssigneeId = task?.assigneeId || task?.assignee?.id || ''
  const [form, setForm] = useState({
    title: task?.title || '',
    priority: task?.priority || 'MEDIUM',
    dueDate: task?.dueDate?.slice(0, 10) || '',
    leadId: initialLeadId,
    assigneeId: initialAssigneeId,
  })
  const [saving, setSaving] = useState(false)

  const [leads, setLeads] = useState([])
  const [users, setUsers] = useState([])
  const [loadingOptions, setLoadingOptions] = useState(true)
  const [optionsError, setOptionsError] = useState('')
  const [retryCount, setRetryCount] = useState(0)

  useEffect(() => {
    const controller = new AbortController()

    // Cancel dropdown loading when the modal closes or its permissions change.
    async function loadFormOptions() {
      setLoadingOptions(true)
      setOptionsError('')
      try {
        const options = await getTaskFormOptions(canReadLeads, canReadUsers, controller.signal)
        if (controller.signal.aborted) return
        setLeads(options.leads)
        setUsers(options.users)
      } catch (error) {
        if (!controller.signal.aborted) {
          console.log('[TaskFormModal.loadFormOptions] Error', {
            message: error.message,
            serverMessage: error.response?.data?.message,
            status: error.response?.status,
            code: error.code,
            method: error.config?.method,
            path: error.config?.url?.split('?')[0],
          })
          setOptionsError(getApiErrorMessage(error, 'Unable to load task form options.'))
          toast.error(getApiErrorMessage(error, 'Unable to load task form options.'), { id: 'TaskFormModal-setOptionsError' })
        }
      } finally {
        if (!controller.signal.aborted) setLoadingOptions(false)
      }
    }

    loadFormOptions()
    return () => controller.abort()
  }, [canReadLeads, canReadUsers, getTaskFormOptions, retryCount])

  // Update the field whose name matches the changed input.
  function changeField(event) {
    const { name, value } = event.target
    setForm((currentForm) => ({ ...currentForm, [name]: value }))
  }

  // Validate and wait for the page's save function.
  async function handleSubmit(event) {
    event.preventDefault()
    if (saving || pending || !canSave || loadingOptions || optionsError) return

    const validation = taskSchema.safeParse(form)
    if (!validation.success) {
      toast.error(validation.error.issues[0].message)
      return
    }

    const values = {
      title: validation.data.title,
      priority: validation.data.priority,
      dueDate: validation.data.dueDate || null,
    }
    // Omit untouched links during editing and let the backend choose the default assignee on creation.
    if (canReadLeads && ((!editing && form.leadId) || (editing && form.leadId !== initialLeadId))) {
      values.leadId = form.leadId || null
    }
    if (canReadUsers && form.assigneeId && (!editing || form.assigneeId !== initialAssigneeId)) {
      values.assigneeId = form.assigneeId
    }
    setSaving(true)

    try {
      await onSave(values, {
        lead: form.leadId ? leads.find((lead) => lead.id === form.leadId) || task?.lead : null,
        assignee: users.find((user) => user.id === form.assigneeId) || task?.assignee,
      })
      if (dialogRef.current) onClose()
    } catch (error) {
      console.log('[TaskFormModal.handleSubmit] Error', {
        message: error.message,
        serverMessage: error.response?.data?.message,
        status: error.response?.status,
        code: error.code,
        method: error.config?.method,
        path: error.config?.url?.split('?')[0],
      })
      toast.error(getApiErrorMessage(error, 'Unable to save task.'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal title={editing ? 'Edit Task' : 'Add Task'} size="medium"
      className="task-dialog" dialogRef={dialogRef} onClose={onClose}>
      {loadingOptions && <LoadingSkeleton variant="form" label="Loading task form options" />}
      {!loadingOptions && optionsError && (
        <div className="tasks-error" role="alert">
          <p>{optionsError}</p>
          <button type="button" className="tasks-secondary-button" onClick={() => setRetryCount((count) => count + 1)}>
            Retry
          </button>
        </div>
      )}

      {!loadingOptions && (
      <form noValidate onSubmit={handleSubmit}>
        <fieldset className="task-fields" disabled={!canSave || loadingOptions || Boolean(optionsError)}>
          <label>Task title *
            <input name="title" value={form.title} onChange={changeField} />
          </label>
          <label>Priority
            <SearchableSelect name="priority" value={form.priority} onChange={changeField}>
              <option value="HIGH">High</option>
              <option value="MEDIUM">Medium</option>
              <option value="LOW">Low</option>
            </SearchableSelect>
          </label>
          <label>Due date
            <input type="date" name="dueDate" value={form.dueDate} onChange={changeField} />
          </label>
          <PermissionGate permission="leads.read"><label>Lead / Salon
            <SearchableSelect name="leadId" value={form.leadId} onChange={changeField} disabled={!canReadLeads}>
              <option value="">No lead linked</option>
              {form.leadId && !leads.some((lead) => lead.id === form.leadId) && (
                <option value={form.leadId}>{task?.lead?.salon || 'Current lead'}</option>
              )}
              {leads.map((lead) => <option key={lead.id} value={lead.id}>{lead.salon}</option>)}
            </SearchableSelect>
          </label></PermissionGate>
          <PermissionGate permission="users.read"><label>Assignee
            <SearchableSelect name="assigneeId" value={form.assigneeId} onChange={changeField} disabled={!canReadUsers}>
              <option value="">{editing ? 'Keep current assignee' : 'Assign to me (default)'}</option>
              {form.assigneeId && !users.some((user) => user.id === form.assigneeId) && (
                <option value={form.assigneeId}>{task?.assignee?.name || 'Current assignee'}</option>
              )}
              {users.map((user) => <option key={user.id} value={user.id}>{user.name}</option>)}
            </SearchableSelect>
          </label></PermissionGate>
        </fieldset>

        <footer className="task-form-actions">
          <button type="button" className="tasks-secondary-button" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="tasks-primary-button" disabled={saving || pending || !canSave || loadingOptions || Boolean(optionsError)} aria-busy={Boolean(saving)}>
            <ButtonContent loading={saving} label="Saving">{editing ? 'Save Changes' : 'Add Task'}</ButtonContent>
          </button>
        </footer>
      </form>
      )}
    </Modal>
  )
}

export default TaskFormModal
