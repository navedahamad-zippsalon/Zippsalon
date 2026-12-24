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
import { useAuth } from '../../context API/AuthContext'
import { useTasks } from '../../context API/TaskContext'
import Table from '../../component/Table'
import Pagination from '../../component/Pagination'
import TaskFormModal from './TaskFormModal'
import './Tasks.css'

// Display relation labels without exposing record IDs.
function getAssigneeName(task) {
  return task.assignee?.name || (typeof task.assignee === 'string' ? task.assignee : '') || 'Unassigned'
}

function getLeadName(task) {
  return task.lead?.salon || (typeof task.lead === 'string' ? task.lead : '') || 'No lead linked'
}

// Display task records and save each changed record in place.
function Tasks() {
  const listRequest = useRef(null)
  const { hasPermission } = useAuth()
  const { getTasks, createTask, updateTask, updateTaskStatus, removeTask } = useTasks()
  const canRead = hasPermission('tasks.read')
  const canCreate = hasPermission('tasks.create')
  const canUpdate = hasPermission('tasks.update')
  const canDelete = hasPermission('tasks.delete')

  const [tasks, setTasks] = useState([])
  const [loading, setLoading] = useState(true)
  const [hasLoaded, setHasLoaded] = useState(false)
  const [error, setError] = useState('')
  const [refreshCount, setRefreshCount] = useState(0)
  const [showForm, setShowForm] = useState(false)
  const [selectedTask, setSelectedTask] = useState(null)
  const [savingIds, setSavingIds] = useState([])

  const [search, setSearch] = useState('')
  const [searchQuery, setSearchQuery] = useState('')
  const [page, setPage] = useState(1)
  const [paging, setPaging] = useState({ total: 0, pages: 1 })
  const [statusFilter, setStatusFilter] = useState('')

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

    // Load this page and ignore results after cleanup.
    async function loadTasks() {
      setLoading(true)
      setError('')

      try {
        const result = await getTasks({
          page, limit: 10, q: searchQuery || undefined, status: statusFilter || undefined,
        }, controller.signal)

        if (!controller.signal.aborted) {
          if (page > result.pages) { setPage(result.pages); return }
          setTasks(result.records)
          setPaging({ total: result.total, pages: result.pages })
          setHasLoaded(true)
        }
      } catch (error) {
        if (!controller.signal.aborted) {
          console.log('[Tasks.loadTasks] Error', {
            message: error.message,
            serverMessage: error.response?.data?.message,
            status: error.response?.status,
            code: error.code,
            method: error.config?.method,
            path: error.config?.url?.split('?')[0],
          })

          setError(
            getApiErrorMessage(error, 'Unable to load tasks.')
          )
          toast.error(getApiErrorMessage(error, 'Unable to load tasks.'), { id: 'Tasks-setError' })
        }
      } finally {
        if (listRequest.current === controller) listRequest.current = null
        if (!controller.signal.aborted) {
          setLoading(false)
        }
      }
    }

    loadTasks()

    return () => controller.abort()
  }, [canRead, refreshCount, getTasks, page, searchQuery, statusFilter])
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

  // Open a fresh form or populate it with the selected task.
  function openForm(task = null) {
    if (showForm) return
    if (!hasPermission(task ? 'tasks.update' : 'tasks.create')) return
    setSelectedTask(task)

    setShowForm(true)
  }

  // Read just the saved task so changed assignee/lead labels stay accurate.
  async function handleSave(values, relations = {}) {
    const id = selectedTask?.id
    const key = id || 'create'
    if (savingIds.includes(key)) throw new Error('This task is already being saved.')
    setSavingIds((current) => [...current, key])
    try {
      const result = id ? await updateTask(id, values) : await createTask(values)
      const saved = { ...selectedTask, id, status: selectedTask?.status || 'TODO', ...values, ...relations, ...result.data }
      if (!saved.id) throw new Error('The server did not return the saved task ID.')
      cancelOldRead()
      setTasks((current) => id
        ? current.map((task) => task.id === id ? { ...task, ...saved } : task)
        : [saved, ...current])
      setHasLoaded(true)
      toast.success('Task saved.')
    } finally {
      setSavingIds((current) => current.filter((id) => id !== key))
    }
  }

  // After saving, move only this task between the status groups.
  async function changeStatus(task, status) {
    if (!canUpdate || savingIds.includes(task.id) || status === task.status) return
    if (savingIds.includes(task.id)) return
    // The extra key tells the UI which control should show its spinner.
    const actionKey = `status:${task.id}`
    setSavingIds((current) => [...current, task.id, actionKey])

    try {
      const response = await updateTaskStatus(task.id, status)
      const saved = { ...task, ...response.data, status }
      cancelOldRead()
      setTasks((current) => current.map((item) => item.id === task.id ? saved : item))
      toast.success('Task status updated.')
    } catch (error) {
      console.log('[Tasks.changeStatus] Error', {
        message: error.message,
        serverMessage: error.response?.data?.message,
        status: error.response?.status,
        code: error.code,
        method: error.config?.method,
        path: error.config?.url?.split('?')[0],
      })
      toast.error(getApiErrorMessage(error, 'Unable to update task status.'))
    } finally {
      setSavingIds((current) => current.filter((id) => id !== task.id && id !== actionKey))
    }
  }

  // Confirm deletion, then remove the task from the loaded groups.
  async function deleteTask(task) {
    if (!canDelete || savingIds.includes(task.id)) return
    if (!await confirmAction({ title: 'Delete task?', text: `Delete "${task.title}"?` })) return
    if (savingIds.includes(task.id)) return
    // The extra key tells the UI which control should show its spinner.
    const actionKey = `delete:${task.id}`
    setSavingIds((current) => [...current, task.id, actionKey])

    try {
      await removeTask(task.id)
      cancelOldRead()
      setTasks((current) => current.filter((item) => item.id !== task.id))
      toast.success('Task deleted.')
    } catch (error) {
      console.log('[Tasks.deleteTask] Error', {
        message: error.message,
        serverMessage: error.response?.data?.message,
        status: error.response?.status,
        code: error.code,
        method: error.config?.method,
        path: error.config?.url?.split('?')[0],
      })
      toast.error(getApiErrorMessage(error, 'Unable to delete task.'))
    } finally {
      setSavingIds((current) => current.filter((id) => id !== task.id && id !== actionKey))
    }
  }

  const taskColumns = [
    { key: 'title', label: 'Task' },
    { key: 'assignee', label: 'Assignee', render: getAssigneeName },
    { key: 'lead', label: 'Lead / Salon', render: getLeadName },
    {
      key: 'status',
      label: 'Status',
      render: (task) => (
        <PermissionGate permission="tasks.update" fallback={<span>{task.status.replaceAll('_', ' ')}</span>}>
        <SearchableSelect
          className="tasks-status-select"
          aria-label={`Status for ${task.title}`}
          loading={savingIds.includes(`status:${task.id}`)} value={task.status}
          disabled={!canUpdate || savingIds.includes(task.id)}
          onChange={(event) => changeStatus(task, event.target.value)}
        >
          <option value="TODO">To Do</option>
          <option value="IN_PROGRESS">In Progress</option>
          <option value="DONE">Done</option>
        </SearchableSelect>
        </PermissionGate>
      ),
    },
    { key: 'priority', label: 'Priority', render: (task) => task.priority || 'MEDIUM' },
    { key: 'dueDate', label: 'Due Date', render: (task) => formatDate(task.dueDate, 'No due date') },
    ...((canUpdate || canDelete) ? [{
      key: 'actions',
      label: 'Actions',
      render: (task) => (
        <div className="tasks-row-actions">
          {canUpdate && (
            <button type="button" className="tasks-secondary-button ui-action-edit" onClick={() => openForm(task)}><FiEdit2 className="action-icon" aria-hidden="true" />
              Edit
            </button>
          )}
          {canDelete && (
            <button type="button" className="tasks-secondary-button ui-action-delete" disabled={savingIds.includes(task.id)} onClick={() => deleteTask(task)}><FiTrash2 className="action-icon" aria-hidden="true" />
              <ButtonContent loading={savingIds.includes(`delete:${task.id}`)} label="Deleting task">Delete</ButtonContent>
            </button>
          )}
        </div>
      ),
    }] : []),
  ]

  if (!canRead) {
    return <p>You do not have permission to view tasks.</p>
  }

  return (
    <section className="tasks-page">
      <header className="tasks-header">
        <div>
          <h1>Tasks</h1>
          <p>Follow-ups, reminders and action items.</p>
        </div>
        {canCreate && (
          <button type="button" className="tasks-primary-button" onClick={() => openForm()}>
            + Add Task
          </button>
        )}
      </header>

      <p className="tasks-summary-note">Summary for the current page</p>
      <div className="tasks-summary">
        <div className="tasks-summary-card">
          <span>To Do</span>
          <strong>{!hasLoaded ? '—' : tasks.filter((task) => task.status === 'TODO').length}</strong>
        </div>
        <div className="tasks-summary-card">
          <span>In Progress</span>
          <strong>{!hasLoaded ? '—' : tasks.filter((task) => task.status === 'IN_PROGRESS').length}</strong>
        </div>
        <div className="tasks-summary-card">
          <span>Done</span>
          <strong>{!hasLoaded ? '—' : tasks.filter((task) => task.status === 'DONE').length}</strong>
        </div>
      </div>


      <section className="tasks-panel" aria-label="Task list">
        <form className="tasks-toolbar" onSubmit={handleSearch}>
          <input
            type="search"
            aria-label="Search tasks, assignees or leads"
            placeholder="Search task, assignee or salon..."
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
          <button type="submit" className="tasks-secondary-button">Search</button>
          <SearchableSelect aria-label="Filter tasks by status" value={statusFilter} onChange={(event) => { setStatusFilter(event.target.value); setPage(1) }}>
            <option value="">All statuses</option>
            <option value="TODO">To Do</option>
            <option value="IN_PROGRESS">In Progress</option>
            <option value="DONE">Done</option>
          </SearchableSelect>
          <button type="button" className="tasks-secondary-button" onClick={() => { setSearch(''); setSearchQuery(''); setStatusFilter(''); setPage(1) }}>
            Reset
          </button>
        </form>
        <Table
          columns={taskColumns}
          rows={tasks}
          loading={loading && !hasLoaded} refreshing={loading && hasLoaded}
          error={error}
          onRetry={() => setRefreshCount((count) => count + 1)}
          emptyMessage="No tasks found."
          loadingLabel="Loading tasks"
          label="Tasks"
          minWidth={1000}
        />
        {hasLoaded && <Pagination page={page} pages={paging.pages} total={paging.total}
          loading={loading || Boolean(error)} onPageChange={setPage} />}
      </section>

      {showForm && (
        <TaskFormModal
          task={selectedTask}
          onClose={() => {
            setShowForm(false)
            setSelectedTask(null)
          }}
          onSave={handleSave}
          pending={savingIds.includes(selectedTask?.id || 'create')}
        />
      )}
    </section>
  )
}

export default Tasks
