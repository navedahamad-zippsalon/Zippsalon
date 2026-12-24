import { getLeadMutationError, getLeadAssignmentError } from '../utils/hierarchy'
import toast from 'react-hot-toast'
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import api from '../Api/api'
import { useAuth } from './AuthContext'

const LeadContext = createContext(null)

// Reuse lead tabs with a saved submission, without starting normal lead-list requests.
export function ReadOnlyLeadProvider({ snapshot, children }) {
  const value = useMemo(() => ({
    loadLeadDetails: async () => snapshot,
    loadLeadChecklist: async () => snapshot.checklist,
    loadLeadTimeline: async () => snapshot.timeline || [],
    loadLeadNotes: async () => snapshot.notes || [],
  }), [snapshot])
  return <LeadContext.Provider value={value}>{children}</LeadContext.Provider>
}

/**
 * Receives children: the Leads screen wrapped in App.jsx.
 * Stores lead lists, Kanban columns, stages, and loading state, and shares lead API helpers.
 * Returns the wrapped screen to React; useLeads() reads the shared values.
 */
export function LeadProvider({ children }) {
  const listRequest = useRef(null)
  const boardRequest = useRef(null)
  const { user, hasPermission } = useAuth()
  const canReadLeads = hasPermission('leads.read')
  const canReadMasters = hasPermission('masters.read')
  const canAssignLeads = hasPermission('leads.assign')
  const canReadUsers = hasPermission('users.read')

  const [savingIds, setSavingIds] = useState([])
  const [leads, setLeads] = useState([])
  const [isLoading, setIsLoading] = useState(true)
  const [hasLeadsLoaded, setHasLeadsLoaded] = useState(false)
  const [leadsError, setLeadsError] = useState('')
  const [page, setPage] = useState(1)
  const [searchQuery, setSearchQuery] = useState('')
  const [stageFilter, setStageFilter] = useState('')
  const [priorityFilter, setPriorityFilter] = useState('')
  const [meta, setMeta] = useState({ total: 0, totalPages: 0 })
  const [kanbanColumns, setKanbanColumns] = useState([])
  const [isKanbanLoading, setIsKanbanLoading] = useState(true)
  const [hasKanbanLoaded, setHasKanbanLoaded] = useState(false)
  const [kanbanError, setKanbanError] = useState('')
  const [kanbanTotal, setKanbanTotal] = useState(0)
  const [view, setView] = useState('list')
  const [refreshCount, setRefreshCount] = useState(0)
  const [stages, setStages] = useState([])
  const [stagesLoading, setStagesLoading] = useState(true)
  const [stagesError, setStagesError] = useState('')
  const [assignees, setAssignees] = useState([])
  const [assigneesLoading, setAssigneesLoading] = useState(true)
  const [assigneesError, setAssigneesError] = useState('')
  const [assigneesRetry, setAssigneesRetry] = useState(0)
  const latestLists = useRef({ leads, kanbanColumns, searchQuery, stageFilter, priorityFilter })
  useEffect(() => { latestLists.current = { leads, kanbanColumns, searchQuery, stageFilter, priorityFilter } }, [leads, kanbanColumns, searchQuery, stageFilter, priorityFilter])

  // Restart only a read that overlaps a successful save.
  function cancelOldRead() {
    if (!listRequest.current && !boardRequest.current) return
    listRequest.current?.abort()
    boardRequest.current?.abort()
    listRequest.current = null
    boardRequest.current = null
    setIsLoading(false)
    setIsKanbanLoading(false)
    setRefreshCount((count) => count + 1)
  }

  // Merge one full server record into both loaded views without reloading either.
  function applyLead(saved) {
    cancelOldRead()
    const { leads: currentLeads, kanbanColumns: currentColumns, searchQuery: query } = latestLists.current
    const previous = currentLeads.find((lead) => lead.id === saved.id) || currentColumns.flatMap((column) => column.leads).find((lead) => lead.id === saved.id)
    const record = { ...previous, ...saved }
    const matches = !query || [record.salon, record.owner, record.mobile, record.email]
      .some((value) => String(value || '').toLowerCase().includes(query.toLowerCase()))
    const matchesFilters = (!latestLists.current.stageFilter || (record.stage?.id || record.stageId) === latestLists.current.stageFilter)
      && (!latestLists.current.priorityFilter || record.priority === latestLists.current.priorityFilter)
    setLeads((current) => matches && matchesFilters ? current.map((item) => item.id === saved.id ? { ...item, ...saved } : item) : current.filter((lead) => lead.id !== saved.id))
    // Refill a filtered page and its totals after a lead changes stage or priority.
    if ((latestLists.current.stageFilter || latestLists.current.priorityFilter) && view === 'list') setRefreshCount((count) => count + 1)
    setKanbanColumns((current) => {
      const oldColumn = current.find((column) => column.leads.some((lead) => lead.id === record.id))
      if (!oldColumn) return current
      return current.map((column) => {
        const wasHere = column === oldColumn
        const belongsHere = matches && column.stage.id === record.stage?.id
        if (wasHere && belongsHere) {
          return { ...column, leads: column.leads.map((lead) => lead.id === record.id ? record : lead) }
        }
        if (wasHere) return { ...column, count: Math.max(0, column.count - 1), leads: column.leads.filter((lead) => lead.id !== record.id) }
        if (belongsHere) return { ...column, count: Number(column.count) + 1, leads: [record, ...column.leads] }
        return column
      })
    })
    if (!matches && currentLeads.some((lead) => lead.id === saved.id)) setMeta((current) => {
      const total = Math.max(0, current.total - 1)
      return { ...current, total, totalPages: Math.max(1, Math.ceil(total / 10)) }
    })
    if (!matches && currentColumns.some((column) => column.leads.some((lead) => lead.id === saved.id))) {
      setKanbanTotal((total) => Math.max(0, total - 1))
    }
  }

  if (hasLeadsLoaded && page > Math.max(1, meta.totalPages)) setPage(Math.max(1, meta.totalPages))

  // Start each submitted search on page 1 and reload only the selected view.
  function searchLeads(query) {
    setSearchQuery(query.trim())
    setPage(1)
    setRefreshCount((count) => count + 1)
  }

  // Filters belong to the list only; the Kanban request stays independent.
  function filterLeads(stage, priority) {
    setStageFilter(stage)
    setPriorityFilter(priority)
    setPage(1)
  }

  // Send the CSV file to the backend, then refresh only the selected view.
  async function uploadLeadsCsv(file) {
    if (!hasPermission('leads.import')) throw new Error('You do not have permission to upload leads.')
    const formData = new FormData()
    formData.append('file', file)
    const response = await api.post('/api/leads/import', formData, {
      // Remove the shared JSON header so the browser can add the file boundary.
      headers: { 'Content-Type': undefined },
    })
    setRefreshCount((count) => count + 1)
    return response.data.data
  }

  // Download all matching leads; pagination does not limit the exported file.
  async function downloadLeadsCsv() {
    if (!hasPermission('leads.export')) throw new Error('You do not have permission to download leads.')
    try {
      const response = await api.get('/api/leads/export', {
        params: {
          format: 'csv',
          q: searchQuery || undefined,
          stage: view === 'list' ? stageFilter || undefined : undefined,
          priority: view === 'list' ? priorityFilter || undefined : undefined,
        },
        responseType: 'blob',
      })
      return response.data
    } catch (error) {
      // Blob requests also receive server JSON errors as a Blob.
      if (error.response?.data instanceof Blob) {
        let message = ''
        try { message = JSON.parse(await error.response.data.text()).message } catch { /* Use the normal error below. */ }
        if (message) throw new Error(message, { cause: error })
      }
      throw error
    }
  }

  // Load every page of active users once for the table and edit popup.
  useEffect(() => {
    if (!canReadLeads || !canAssignLeads || !canReadUsers) return
    const controller = new AbortController()

    async function loadAssignees() {
      setAssigneesLoading(true)
      setAssigneesError('')
      try {
        let users = []
        let page = 1
        let totalPages = 1
        while (page <= totalPages) {
          const response = await api.get('/api/user', {
            params: { page, limit: 100, status: 'active' }, signal: controller.signal,
          })
          if (controller.signal.aborted) return
          if (!Array.isArray(response.data.data)) throw new Error('Unable to load assignees.')
          users = users.concat(response.data.data)
          totalPages = response.data.meta?.totalPages || 1
          page += 1
        }
        setAssignees(users)
      } catch (error) {
        if (!controller.signal.aborted) {
          console.log('[LeadContext.loadAssignees] Error', {
            message: error.message, status: error.response?.status,
          })
          setAssigneesError(error.response?.data?.message || error.message || 'Unable to load assignees.')
          toast.error(error.response?.data?.message || error.message || 'Unable to load assignees.', { id: 'LeadContext-setAssigneesError' })
        }
      } finally {
        if (!controller.signal.aborted) setAssigneesLoading(false)
      }
    }

    loadAssignees()
    return () => controller.abort()
  }, [canReadLeads, canAssignLeads, canReadUsers, assigneesRetry])

  // Find an already loaded record; the backend remains the final access check.
  function checkLeadMutation(leadId) {
    const lead = leads.find((item) => item.id === leadId) || kanbanColumns.flatMap((column) => column.leads).find((item) => item.id === leadId)
    const message = getLeadMutationError(user, lead)
    if (message) throw new Error(message)
    return lead
  }

  // Save the new executive, then update the same lead in both loaded views.
  async function assignLead(leadId, assignee) {
    if (!hasPermission('leads.assign')) throw new Error('You do not have permission to assign leads.')
    if (!assignee?.id) throw new Error('Select an assignee.')
    const lead = checkLeadMutation(leadId)
    const assignmentError = getLeadAssignmentError(user, lead, assignee)
    if (assignmentError) throw new Error(assignmentError)
    if (savingIds.includes(leadId)) throw new Error('This lead is already being saved.')
    // Keep the lead locked while showing progress only on its assignee control.
    const actionKey = `assign:${leadId}`
    setSavingIds((current) => [...current, leadId, actionKey])
    try {
      const response = await api.put(`/api/leads/${leadId}/assign`, { execId: assignee.id })
      const saved = { ...response.data.data, id: leadId, execId: assignee.id, exec: { ...assignee, ...response.data.data?.exec } }
      applyLead(saved)
      // Ownership changes can change which leads the current user may see.
      setRefreshCount((count) => count + 1)
      return saved
    } finally {
      setSavingIds((current) => current.filter((id) => id !== leadId && id !== actionKey))
    }
  }

  // Both the table dropdown and Kanban use active stage IDs from the backend.
  useEffect(/* No inputs. Runs when lead read/update access changes; loads stage options through getStages(). Returns request cancellation to React for cleanup. */ () => {
    if (!canReadLeads || !canReadMasters) return
    const controller = new AbortController()

    /**
     * No inputs; uses the surrounding request controller.
     * Loads active stage records into response, then stores them in stages for dropdowns.
     * Returns no data; LeadStageSelect reads stages and the loading/error state.
     */
    async function getStages() {
      try {
        const response = await api.get('/api/masters/stages', { signal: controller.signal })
        if (!controller.signal.aborted) setStages(response.data.data)
      } catch (error) {
        if (!controller.signal.aborted) {
          console.log("[LeadContext.jsx.getStages] Error", {
            message: error.message,
            serverMessage: error.response?.data?.message,
            status: error.response?.status,
            code: error.code,
            method: error.config?.method,
            path: error.config?.url?.split('?')[0],
          })
          setStagesError(error.response?.data?.message || 'Unable to load stages. Refresh the page to try again.')
          toast.error(error.response?.data?.message || 'Unable to load stages. Refresh the page to try again.', { id: 'LeadContext-setStagesError' })
        }
      } finally {
        if (!controller.signal.aborted) setStagesLoading(false)
      }
    }

    getStages()
    return /* Takes no arguments; cancels the old request when React cleans up the effect. Returns nothing. */ () => controller.abort()
  }, [canReadLeads, canReadMasters])

  /**
   * Receives signal so the Lost Reason form can cancel an old request.
   * Loads active lost reasons from the backend.
   * Returns the reason list; LeadLostReasonModal.getReasons() stores it in data, then reasons.
   */
  const loadLostReasons = useCallback(async (signal) => {
    const response = await api.get('/api/masters/lost-reasons', { signal })
    return response.data.data
  }, [])

  // Load the full profile for the selected lead popup.
  const loadLeadDetails = useCallback(async (leadId, signal) => {
    const response = await api.get(`/api/leads/${leadId}`, { signal })
    return response.data.data
  }, [])

  // Read the selected lead's checklist flags and completion totals.
  const loadLeadChecklist = useCallback(async (leadId, signal) => {
    const response = await api.get(`/api/leads/${leadId}/checklist`, { signal })
    return response.data.data
  }, [])

  // Read activities in the newest-first order returned by the backend.
  const loadLeadTimeline = useCallback(async (leadId, signal) => {
    const response = await api.get(`/api/leads/${leadId}/timeline`, { signal })
    return response.data.data
  }, [])

  // Read this lead's notes, including their saved authors and dates.
  const loadLeadNotes = useCallback(async (leadId, signal) => {
    const response = await api.get(`/api/leads/${leadId}/notes`, { signal })
    return response.data.data
  }, [])

  // Save one checklist flag without changing the lead stage.
  async function saveLeadChecklist(leadId, key, done) {
    checkLeadMutation(leadId)
    if (!hasPermission('leads.update')) throw new Error('You do not have permission to update this lead.')
    await api.put(`/api/leads/${leadId}/checklist`, { key, done })
  }

  // Save a real activity; the backend also updates lastFollowup.
  async function addLeadActivity(leadId, values) {
    checkLeadMutation(leadId)
    if (!hasPermission('leads.update')) throw new Error('You do not have permission to update this lead.')
    const response = await api.post(`/api/leads/${leadId}/timeline`, values)
    let refreshWarning = ''
    try {
      applyLead(await loadLeadDetails(leadId))
    } catch {
      refreshWarning = 'Activity saved. Reload the lead to check its latest follow-up details.'
      setLeadsError(refreshWarning)
    }
    return { ...response.data.data, refreshWarning }
  }

  // Create a separate note record for the selected lead.
  async function addLeadNote(leadId, text) {
    checkLeadMutation(leadId)
    if (!hasPermission('leads.update')) throw new Error('You do not have permission to update this lead.')
    const response = await api.post(`/api/leads/${leadId}/notes`, { text })
    return response.data.data
  }

  // Save an existing note; the backend checks its author and the user's role.
  async function updateLeadNote(leadId, noteId, text) {
    checkLeadMutation(leadId)
    if (!hasPermission('leads.update')) throw new Error('You do not have permission to update this lead.')
    const response = await api.put(`/api/leads/${leadId}/notes/${noteId}`, { text })
    return response.data.data
  }

  // Remove only the selected note after the user confirms in the popup.
  async function deleteLeadNote(leadId, noteId) {
    checkLeadMutation(leadId)
    if (!hasPermission('leads.update')) throw new Error('You do not have permission to update this lead.')
    await api.delete(`/api/leads/${leadId}/notes/${noteId}`)
  }

  // Submit once and merge its status into the loaded list and Kanban records.
  async function sendLeadToQc(leadId) {
    if (!hasPermission('leads.send_qc')) throw new Error('You do not have permission to send leads to QC.')
    if (savingIds.includes(leadId)) throw new Error('This lead is already being saved.')
    const actionKey = `qc:${leadId}`
    setSavingIds((current) => [...current, leadId, actionKey])
    try {
      const response = await api.post(`/api/leads/${leadId}/qc`)
      applyLead({ id: leadId, qcLocked: true, qcSubmissions: [response.data.data] })
      return response.data.data
    } finally { setSavingIds((current) => current.filter((id) => id !== leadId && id !== actionKey)) }
  }

  /**
   * Receives leadId, the target stageId, and an optional lostReasonId from Leads.saveStage().
   * Saves the stage and merges the updated lead into the loaded views.
   * Returns the updated lead; saveStage() waits for success without storing the result.
   */
  async function changeLeadStage(leadId, stageId, lostReasonId) {
    checkLeadMutation(leadId)
    if (!hasPermission('leads.update')) throw new Error('You do not have permission to change stages.')
    const body = { stageId }
    if (lostReasonId) body.lostReasonId = lostReasonId
    if (savingIds.includes(leadId)) throw new Error('This lead is already being saved.')
    const actionKey = `stage:${leadId}`
    setSavingIds((current) => [...current, leadId, actionKey])
    try {
      const response = await api.put(`/api/leads/${leadId}/stage`, body)
      const previous = leads.find((lead) => lead.id === leadId) || kanbanColumns.flatMap((column) => column.leads).find((lead) => lead.id === leadId)
      let saved = { ...previous, id: leadId, stage: stages.find((stage) => stage.id === stageId), ...response.data.data }
      let refreshWarning = ''
      // The detail endpoint supplies the server-calculated score and probability.
      try { saved = await loadLeadDetails(leadId) }
      catch {
        refreshWarning = 'Stage saved. Reload the lead to check its latest score.'
        setLeadsError(refreshWarning)
      }
      applyLead(saved)
      return { ...saved, refreshWarning }
    } finally {
      setSavingIds((current) => current.filter((id) => id !== leadId && id !== actionKey))
    }
  }

  /**
   * Receives an optional leadId and a signal for cancelling requests.
   * Loads sources, plus full lead details when editing.
   * Returns { sources, lead }; LeadFormModal.loadForm() stores this object in data.
   */
  const loadLeadForm = useCallback(async (leadId, signal) => {
    const [sourcesResponse, leadResponse, citiesResponse] = await Promise.all([
      canReadMasters ? api.get('/api/masters/sources', { signal }) : Promise.resolve(null),
      leadId ? api.get(`/api/leads/${leadId}`, { signal }) : Promise.resolve(null),
      canReadMasters ? api.get('/api/masters/cities', { signal }) : Promise.resolve(null),
    ])

    return {
      sources: sourcesResponse?.data.data || [],
      cities: citiesResponse?.data.data || [],
      lead: leadResponse ? leadResponse.data.data : null,
    }
  }, [canReadMasters])

  /**
   * Receives the form values from Leads.saveLead().
   * Creates the lead, returns the list to page 1, and refreshes the selected view.
   * Returns the created lead; saveLead() waits for success without storing the result.
   */
  async function createLead(values) {
    if (!hasPermission('leads.create')) throw new Error('You do not have permission to create leads.')
    if (savingIds.includes('create')) throw new Error('A lead is already being created.')
    setSavingIds((current) => [...current, 'create'])
    try {
      const response = await api.post('/api/leads', values)
      setPage(1)
      setRefreshCount( /* Receives count, the previous state; returns the next counter value to setRefreshCount(). */ (count) => count + 1)
      return response.data.data
    } finally { setSavingIds((current) => current.filter((id) => id !== 'create')) }
  }

  /**
   * Receives leadId and form values from Leads.saveLead().
   * Updates only that lead in the loaded views.
   * Returns the updated lead; saveLead() waits for success without storing the result.
   */
  async function updateLead(leadId, values, relations = {}) {
    checkLeadMutation(leadId)
    if (!hasPermission('leads.update')) throw new Error('You do not have permission to edit leads.')
    if (savingIds.includes(leadId)) throw new Error('This lead is already being saved.')
    setSavingIds((current) => [...current, leadId])
    try {
      const response = await api.put(`/api/leads/${leadId}`, values)
      const saved = { id: leadId, ...values, ...relations, ...response.data.data }
      applyLead(saved)
      return saved
    } finally {
      setSavingIds((current) => current.filter((id) => id !== leadId))
    }
  }

  useEffect( /* No inputs. Runs when page, view, access, or refreshCount changes; calls getLeads() only for List. Returns request cancellation to React for cleanup. */ () => {
    if (!canReadLeads || view !== 'list') {
      return
    }
    console.log('[LeadContext] 1. Load effect started', { page, canReadLeads, view })
    const controller = new AbortController()
    listRequest.current = controller
    const startedAt = Date.now()

    /**
     * No inputs; reads page and the request controller from the effect.
     * Loads ten leads into response and stores the records in leads and page totals in meta.
     * Returns no data; Leads reads the updated list, loading state, and errors.
     */
    async function getLeads() {
      setIsLoading(true)
      setLeadsError('')

      try {
        console.log('[LeadContext] 2. Calling GET /api/leads', { page, limit: 10 })
        const response = await api.get('/api/leads', {
          params: {
            page: page,
            limit: 10,
            q: searchQuery || undefined,
            stage: stageFilter || undefined,
            priority: priorityFilter || undefined,
          },
          signal: controller.signal,
        })

        if (controller.signal.aborted) {
          console.log('[LeadContext] Ignoring a canceled request response', { page })
          return
        }
        console.log('[LeadContext] 4. Response received', {
          page,
          status: response.status,
          success: response.data?.success,
          dataIsArray: Array.isArray(response.data?.data),
          leadCount: Array.isArray(response.data?.data) ? response.data.data.length : null,
          total: response.data?.meta?.total,
          totalPages: response.data?.meta?.totalPages,
          elapsedMs: Date.now() - startedAt,
        })
        setLeads(response.data.data)
        setHasLeadsLoaded(true)
        setMeta(response.data.meta)
        console.log('[LeadContext] 5. Lead records and pagination state updates requested', { page })
      } catch (error) {
        if (controller.signal.aborted) {
          console.log('[LeadContext] Request canceled during effect cleanup', { page })
          return
        }
        console.log('[LeadContext] ERROR: loading leads failed', {
          page,
          message: error.message,
          code: error.code,
          status: error.response?.status,
          serverMessage: error.response?.data?.message,
          hasServerResponse: Boolean(error.response),
          hasRequest: Boolean(error.request),
          elapsedMs: Date.now() - startedAt,
        })
        setLeadsError(
          error.response?.data?.message || 'Unable to load leads.'
        )
        toast.error(error.response?.data?.message || 'Unable to load leads.', { id: 'LeadContext-setLeadsError' })
      } finally {
      if (listRequest.current === controller) listRequest.current = null
        console.log('[LeadContext] 6. Load attempt finished', {
          page,
          canceled: controller.signal.aborted,
          elapsedMs: Date.now() - startedAt,
        })
        if (!controller.signal.aborted) setIsLoading(false)
      }
    }

    getLeads()

    // Cancel the old request when changing pages, switching views, or leaving Leads.
    return /* Takes no arguments; cancels the old request when React cleans up the effect. Returns nothing. */ () => {
      console.log('[LeadContext] Cleanup: canceling any remaining request', { page })
      controller.abort()
    }
  }, [canReadLeads, page, view, refreshCount, searchQuery, stageFilter, priorityFilter])

useEffect( /* No inputs. Runs when view, access, or refreshCount changes; calls getKanbanLeads() only for Kanban. Returns request cancellation to React for cleanup. */ () => {
  if (!canReadLeads || view !== 'kanban') {
    return
  }

  const controller = new AbortController()
    boardRequest.current = controller

  /**
   * No inputs; uses the surrounding request controller.
   * Loads the board into response, then updates kanbanColumns and kanbanTotal.
   * Returns no data; Leads passes the updated columns to LeadKanban.
   */
  async function getKanbanLeads() {
    setIsKanbanLoading(true)
    setKanbanError('')

    try {
      const response = await api.get('/api/leads/kanban', {
        params: { q: searchQuery || undefined },
        signal: controller.signal,
      })

      if (controller.signal.aborted) {
        return
      }

      setKanbanColumns(response.data.data)
      setHasKanbanLoaded(true)
      setKanbanTotal(response.data.meta.totalLeads)
    } catch (error) {
      if (controller.signal.aborted) {
        return
      }

      console.log("[LeadContext.jsx.getKanbanLeads] Error", {
        message: error.message,
        serverMessage: error.response?.data?.message,
        status: error.response?.status,
        code: error.code,
        method: error.config?.method,
        path: error.config?.url?.split('?')[0],
      })
      setKanbanError(
        error.response?.data?.message || 'Unable to load the Kanban board.'
      )
      toast.error(error.response?.data?.message || 'Unable to load the Kanban board.', { id: 'LeadContext-setKanbanError' })
    } finally {
      if (boardRequest.current === controller) boardRequest.current = null
      if (!controller.signal.aborted) {
        setIsKanbanLoading(false)
      }
    }
  }

  getKanbanLeads()

  return /* Takes no arguments; cancels the old request when React cleans up the effect. Returns nothing. */ () => {
    controller.abort()
  }
}, [canReadLeads, view, refreshCount, searchQuery])

  return (
    <LeadContext.Provider
      value={{
        view,
        setView,
        searchLeads,
        stageFilter,
        priorityFilter,
        filterLeads,
        leads,
        isLoading,
        hasLeadsLoaded,
        hasKanbanLoaded,
        leadsError,
        page,
        setPage,
        meta,
        kanbanColumns,
        isKanbanLoading,
        kanbanError,
        kanbanTotal,
        loadLeadForm,
        createLead,
        uploadLeadsCsv,
        downloadLeadsCsv,
        updateLead,
        assignLead,
        assignees,
        assigneesLoading,
        assigneesError,
        retryAssignees: () => setAssigneesRetry((count) => count + 1),
        isLeadSaving: (id) => savingIds.includes(id),
        isLeadActionSaving: (id, action) => savingIds.includes(`${action}:${id}`),
        stages,
        stagesLoading: canReadMasters && stagesLoading,
        stagesError: canReadMasters ? stagesError : 'Stage options require master data access.',
        loadLostReasons,
        changeLeadStage,
        sendLeadToQc,
        loadLeadDetails,
        loadLeadChecklist,
        saveLeadChecklist,
        loadLeadTimeline,
        addLeadActivity,
        loadLeadNotes,
        addLeadNote,
        updateLeadNote,
        deleteLeadNote,
      }}
    >
      {children}
    </LeadContext.Provider>
  )
}

/**
 * No inputs; must run inside LeadProvider.
 * Reads the shared lead data and helpers into context.
 * Returns context to lead components; throws an error if the provider is missing.
 */
// Keep this context hook beside its provider.
// eslint-disable-next-line react-refresh/only-export-components
export function useLeads() {
  const context = useContext(LeadContext)

  if (!context) {
    throw new Error('useLeads must be used inside a LeadProvider')
  }

  return context
}
