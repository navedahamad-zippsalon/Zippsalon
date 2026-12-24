import { createContext, useContext } from 'react'
import api from '../Api/api'

const TaskContext = createContext(null)

// Load one page of tasks with backend search and filters.
async function getTasks(filters, signal) {
  const response = await api.get('/api/tasks', { params: filters, signal })
  const body = response.data
  if (!Array.isArray(body?.data)) throw new Error('The tasks response does not contain a list.')

  return {
    records: body.data,
    total: Number(body.meta?.total ?? body.total) || 0,
    pages: Math.max(1, Number(body.meta?.totalPages ?? body.pages) || 1),
  }
}

// Collect every page of records used by a form dropdown.
async function loadTaskOptions(path, status, signal) {
  let records = []
  let page = 1
  let totalPages = 1

  while (page <= totalPages) {
    const response = await api.get(path, {
      params: { page, limit: 100, status },
      signal,
    })
    if (!Array.isArray(response.data?.data)) {
      throw new Error('Unable to load task form options.')
    }
    records = records.concat(response.data.data)
    totalPages = response.data.meta?.totalPages || 1
    page += 1
  }

  return records
}

// Fetch only the dropdown lists the current user is permitted to read.
async function getTaskFormOptions(canReadLeads, canReadUsers, signal) {
  const [leads, users] = await Promise.all([
    canReadLeads ? loadTaskOptions('/api/leads', 'ACTIVE', signal) : Promise.resolve([]),
    canReadUsers ? loadTaskOptions('/api/user', 'active', signal) : Promise.resolve([]),
  ])

  return { leads, users }
}

// Create a task using the form values.
async function createTask(values) {
  const response = await api.post('/api/tasks', values)
  return response.data
}

// Update the supplied fields of an existing task.
async function updateTask(taskId, values) {
  const response = await api.put(`/api/tasks/${taskId}`, values)
  return response.data
}

// Save a task's selected status.
async function updateTaskStatus(taskId, status) {
  const response = await api.put(`/api/tasks/${taskId}/status`, { status })
  return response.data
}

// Delete a task by its ID.
async function removeTask(taskId) {
  const response = await api.delete(`/api/tasks/${taskId}`)
  return response.data
}

// Share task API functions with the task page and form.
export function TaskProvider({ children }) {
  const value = { getTasks, getTaskFormOptions, createTask, updateTask, updateTaskStatus, removeTask }

  return (
    <TaskContext.Provider value={value}>
      {children}
    </TaskContext.Provider>
  )
}

// Read the functions supplied by TaskProvider.
// Keep this context hook beside its provider.
// eslint-disable-next-line react-refresh/only-export-components
export function useTasks() {
  const context = useContext(TaskContext)

  if (context === null) {
    console.log('[useTasks] TaskProvider is missing')
    throw new Error('useTasks must be used inside a TaskProvider')
  }

  return context
}
