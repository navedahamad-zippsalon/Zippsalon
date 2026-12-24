import LoadingSection from '../../component/LoadingSection'
import ButtonContent from '../../component/ButtonContent'
import { getLeadMutationError } from '../../utils/hierarchy'
import { getApiErrorMessage } from '../../utils/apiErrors'
import { searchSchema, csvFileSchema, csvTextSchema } from '../../validation/formSchemas'
import toast from 'react-hot-toast'
import confirmAction from '../../component/confirmAction'

import PermissionGate from '../../component/PermissionGate'
import { useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router'
import { useAuth } from '../../context API/AuthContext'
import { useLeads } from '../../context API/LeadContext'
import LeadTable from './LeadsTable'
import LeadPagination from './LeadPagination'
import LeadViewToggle from './LeadViewToggle'
import LeadKanban from './LeadKanban'
import LeadFormModal from './LeadFormModal'
import LoadingSkeleton from '../../component/LoadingSkeleton'
import LeadLostReasonModal from './LeadLostReasonModal'
import LeadDetails from './LeadDetails'
import SearchableSelect from '../../component/SearchableSelect'
import { FiFilter } from 'react-icons/fi'

/**
 * No inputs; reads login permissions, URL options, and useLeads() values.
 * Connects the list, board, forms, and stage actions for the Leads page.
 * Returns the Leads screen to React through the route in App.jsx.
 */
function Leads() {
  const { user: currentUser, hasPermission } = useAuth()
  const [searchParams, setSearchParams] = useSearchParams()
  const [searchInput, setSearchInput] = useState('')
  const [editingLeadId, setEditingLeadId] = useState(null)
  const [selectedLeadId, setSelectedLeadId] = useState(null)
  const displayedLeadId = searchParams.get('leadId') || selectedLeadId
  const currentDetailsId = useRef(displayedLeadId)
  useEffect(() => { currentDetailsId.current = displayedLeadId }, [displayedLeadId])
  const [detailsRefreshCount, setDetailsRefreshCount] = useState(0)
  const csvInput = useRef(null)
  const [csvAction, setCsvAction] = useState('')
  const [csvResult, setCsvResult] = useState(null)

  const [stageSavingIds, setStageSavingIds] = useState([])
  const isChangingStage = stageSavingIds.length > 0

  const [lostMove, setLostMove] = useState(null)
  const canCreate = hasPermission('leads.create')
  const canEdit = hasPermission('leads.update')
  const canAssign = hasPermission('leads.assign') && hasPermission('users.read')

  const isCreating = searchParams.get('create') === 'true'
  const {
    view,
    setView,
    searchLeads,
    stageFilter,
    priorityFilter,
    filterLeads,
    stages,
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
    createLead,
    uploadLeadsCsv,
    downloadLeadsCsv,
    updateLead,
    assignLead,
    assigneesError,
    retryAssignees,
    changeLeadStage,
    sendLeadToQc,
    isLeadSaving,
    isLeadActionSaving,
    stagesLoading,
    stagesError,
  } = useLeads()

  function cannotEditLead(lead) { return Boolean(getLeadMutationError(currentUser, lead)) }

  async function handleSendToQc(lead) {
    if (isLeadSaving(lead.id) || !await confirmAction({ title: 'Send lead to QC?', text: `Send the current details of ${lead.salon} for a quality check?`, confirmText: 'Send to QC' })) return
    try {
      await sendLeadToQc(lead.id)
      setDetailsRefreshCount((count) => count + 1)
      toast.success('Lead sent to QC.')
    } catch (error) { toast.error(getApiErrorMessage(error, 'Unable to send lead to QC.')) }
  }

  // Upload the chosen file and display the backend's import summary.
  async function handleCsvUpload(event) {
    const file = event.target.files[0]
    event.target.value = '' // Allow choosing the same file again after correcting it.
    if (!file || csvAction) return
    const validation = csvFileSchema.safeParse(file)
    if (!validation.success) {
      toast.error(validation.error.issues[0].message)
      return
    }
    setCsvAction('upload')
    setCsvResult(null)
    try {
      const contentValidation = csvTextSchema.safeParse(await file.text())
      if (!contentValidation.success) {
        toast.error(contentValidation.error.issues[0].message)
        return
      }
      const result = await uploadLeadsCsv(file)
      setCsvResult(result)
      if (result.skipped > 0) toast(`${result.imported} imported, ${result.skipped} skipped. See the CSV results below.`)
      else toast.success(`${result.imported} leads imported.`)
    } catch (error) {
      toast.error(error.response?.data?.message || error.message || 'Unable to upload CSV.')
    } finally {
      setCsvAction('')
    }
  }

  // Turn the downloaded file into a browser download, then release its URL.
  async function handleCsvDownload() {
    if (csvAction) return
    setCsvAction('download')
    try {
      const file = await downloadLeadsCsv()
      const url = URL.createObjectURL(file)
      const link = document.createElement('a')
      link.href = url
      link.download = 'leads.csv'
      document.body.appendChild(link)
      link.click()
      link.remove()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch (error) {
      toast.error(error.response?.data?.message || error.message || 'Unable to download CSV.')
    } finally {
      setCsvAction('')
    }
  }

  // Submit the typed value to the backend; Enter also submits the form.
  function handleSearch(event) {
    event.preventDefault()
    const validation = searchSchema.safeParse(searchInput)
    if (!validation.success) {
      toast.error(validation.error.issues[0].message)
      return
    }
    searchLeads(validation.data)
  }

  // Restore the unsearched list or board.
  function clearSearch() {
    setSearchInput('')
    searchLeads('')
  }

  // The table saves an assignment as soon as a different user is selected.
  async function changeAssignee(lead, user) {
    if (!canAssign || isLeadSaving(lead.id) || (lead.execId || lead.exec?.id) === user.id) return

    try {
      await assignLead(lead.id, user)
      if (currentDetailsId.current === lead.id) setDetailsRefreshCount((count) => count + 1)
      toast.success(`${lead.salon} assigned to ${user.name}.`)
    } catch (error) {
      console.log('[Leads.changeAssignee] Error', { message: error.message, status: error.response?.status })
      toast.error(getApiErrorMessage(error, 'Unable to change assignee.'))
    }
  }

  // Keep the opened lead in React state, preserving the current list and search.
  function openLeadDetails(leadId) {

    setSelectedLeadId(leadId)
    if (searchParams.has('leadId')) {
      const nextParams = new URLSearchParams(searchParams)
      nextParams.delete('leadId')
      setSearchParams(nextParams, { replace: true })
    }
  }

  // Clear both opening sources, using the latest URL when removing a search/notification link.
  function closeLeadDetails() {
    setSelectedLeadId(null)
    setSearchParams((currentParams) => {
      const nextParams = new URLSearchParams(currentParams)
      nextParams.delete('leadId')
      return nextParams
    }, { replace: true })
  }

  /**
   * Receives the lead and target stage from a dropdown or Kanban drop.
   * Ignores an unchanged stage; opens Lost Reason for Lost, otherwise calls saveStage().
   * Returns nothing; the selected action updates screen state or starts the API request.
   */
  function requestStageChange(lead, stage) {
    if (!canEdit || cannotEditLead(lead) || isLeadSaving(lead.id) || lead.stage?.id === stage.id) return

    if (stage.label.toLowerCase() === 'lost') {
      setLostMove({ lead, stage })
    } else {
      saveStage(lead, stage)
    }
  }

  /**
   * Receives a lead, target stage, and optional lostReasonId.
   * Waits for changeLeadStage(), then shows success or keeps the backend error on screen.
   * Returns no data; requestStageChange() or the Lost Reason form starts it.
   */
  async function saveStage(lead, stage, lostReasonId) {
    if (stageSavingIds.includes(lead.id)) return
    setStageSavingIds((current) => [...current, lead.id])

    try {
      const saved = await changeLeadStage(lead.id, stage.id, lostReasonId)
      if (currentDetailsId.current === lead.id) setDetailsRefreshCount((count) => count + 1)
      if (saved?.refreshWarning) toast.error(saved.refreshWarning)
      else toast.success(`${lead.salon} moved to ${stage.label}.`)
      return true
    } catch (error) {
      console.log("[Leads.jsx.saveStage] Error", {
        message: error.message,
        serverMessage: error.response?.data?.message,
        status: error.response?.status,
        code: error.code,
        method: error.config?.method,
        path: error.config?.url?.split('?')[0],
      })
      toast.error(getApiErrorMessage(error, 'Unable to change stage.'))
      return false
    } finally {
      setStageSavingIds((current) => current.filter((id) => id !== lead.id))
    }
  }

  /**
   * No inputs.
   * Clears lostMove and stageError to close the Lost Reason form.
   * Returns nothing; LeadLostReasonModal calls it through onClose.
   */
  function cancelLostMove() {
    setLostMove(null)

  }

  /**
   * No inputs.
   * Clears editingLeadId and removes create from the URL to close the lead form.
   * Returns nothing; the form calls it through onClose, or saveLead() calls it after success.
   */
  function closeForm() {
    setEditingLeadId(null)
    const nextParams = new URLSearchParams(searchParams)
    nextParams.delete('create')
    setSearchParams(nextParams, { replace: true })
  }

  /**
   * No inputs.
   * Clears the previous message and edited lead, then adds create=true to the URL.
   * Returns nothing; the New Lead button uses the state change to open an empty form.
   */
  function openCreateForm() {

    setEditingLeadId(null)
    const nextParams = new URLSearchParams(searchParams)
    nextParams.set('create', 'true')
    setSearchParams(nextParams)
  }

  /**
   * Receives leadId from a table row or card Edit button.
   * Clears the previous message and stores the id in editingLeadId.
   * Returns nothing; LeadFormModal uses editingLeadId to load the selected lead.
   */
  function openEditForm(leadId) {

    const lead = leads.find((item) => item.id === leadId) || kanbanColumns.flatMap((column) => column.leads).find((item) => item.id === leadId)
    if (cannotEditLead(lead)) { toast.error(getLeadMutationError(currentUser, lead)); return }
    setEditingLeadId(leadId)
  }

  /**
   * Receives values from LeadFormModal.handleSubmit().
   * Calls updateLead() when editing or createLead() otherwise, then closes the form on success.
   * Returns no data; handleSubmit() waits for it and displays any error.
   */
  async function saveLead(values, relations = {}, assignee) {
    if (editingLeadId) {
      await updateLead(editingLeadId, values, relations)
      if (assignee) {
        try {
          await assignLead(editingLeadId, assignee)
        } catch (error) {
          if (currentDetailsId.current === editingLeadId) setDetailsRefreshCount((count) => count + 1)
          throw new Error(`Lead details saved, but assignment failed: ${error.response?.data?.message || error.message}`, { cause: error })
        }
      }
      if (currentDetailsId.current === editingLeadId) setDetailsRefreshCount((count) => count + 1)
      toast.success('Lead updated successfully.')
    } else {
      const saved = await createLead(values)
      if (assignee) {
        try {
          await assignLead(saved.id, assignee)
        } catch (error) {
          // Close the successful create form so retrying cannot create a duplicate lead.
          toast.error(`Lead created, but assignment failed: ${error.response?.data?.message || error.message}. Assign it from the lead list.`)
          return
        }
      }
      toast.success('Lead created successfully.')
    }
  }

  const isKanbanView = view === 'kanban'
  const currentLoading = isKanbanView ? isKanbanLoading : isLoading
  const hasCurrentData = isKanbanView ? hasKanbanLoaded : hasLeadsLoaded
  const currentError = isKanbanView ? kanbanError : leadsError
  const currentTotal = isKanbanView ? kanbanTotal : meta.total

  useEffect(/* No inputs. Runs when the listed screen-state values change and logs their current values. Takes no arguments and returns nothing to React. */ () => {
    console.log('[Leads page] Screen state updated', {
      page,
      isLoading,
      leadsError,
      displayedLeadCount: leads.length,
    })
  }, [page, isLoading, leadsError, leads.length])

  if (!hasPermission('leads.read')) {
    return (
      <main className="leads-page">
        <p className="leads-error" role="alert">You do not have permission to view leads.</p>
      </main>
    )
  }

  return (
    <main className="leads-page">
      <header className="leads-heading">
        <div className="leads-heading-content">
          <p className="leads-eyebrow">Sales workspace</p>
          <h1 className="leads-title">Leads</h1>
          <p className="leads-description">Your salon contacts, pipeline stages, and team assignments in one place.</p>
          <div className="leads-heading-actions">
            <div className="leads-create-actions">
              {hasCurrentData && <div className="leads-total">
                <span className="leads-total-dot" aria-hidden="true" />
                <b>{currentTotal}</b> total leads
              </div>}
              <PermissionGate permission="leads.create"><button type="button" className="lead-form-save" onClick={openCreateForm}>New Lead</button></PermissionGate>
            </div>
            <div className="leads-csv-actions">
              <PermissionGate permission="leads.import">
                <input ref={csvInput} type="file" accept=".csv,text/csv" hidden onChange={handleCsvUpload} />
                <button type="button" className="leads-page-button" disabled={Boolean(csvAction)}
                  title="CSV: salon, owner, mobile required. Maximum 500 rows."
                  onClick={() => csvInput.current.click()} aria-busy={Boolean(csvAction === 'upload')}>
                  <ButtonContent loading={csvAction === 'upload'} label="Uploading">Upload CSV</ButtonContent>
                </button>
              </PermissionGate>
              <PermissionGate permission="leads.export">
                <button type="button" className="leads-page-button" disabled={Boolean(csvAction)} onClick={handleCsvDownload} aria-busy={Boolean(csvAction === 'download')}>
                  <ButtonContent loading={csvAction === 'download'} label="Downloading">Download CSV</ButtonContent>
                </button>
              </PermissionGate>
            </div>
          </div>
        </div>
      </header>

      {csvResult && <section className="leads-csv-result" aria-label="CSV upload results">
        <p role="status">{csvResult.imported} leads imported. {csvResult.skipped} skipped.</p>
        {csvResult.errors?.length > 0 && <ul>
          {csvResult.errors.map((error, index) => <li key={index}>Row {error.row}: {error.message}</li>)}
        </ul>}
        <button type="button" className="leads-page-button" onClick={() => setCsvResult(null)}>Dismiss</button>
      </section>}

      {canAssign && assigneesError && <p className="leads-error" role="alert">{assigneesError} <button type="button" onClick={retryAssignees}>Retry assignees</button></p>}
      {stagesError && <p className="leads-error" role="alert">{stagesError}</p>}


      <section
        className="leads-panel"
        aria-label={isKanbanView ? 'Lead Kanban board' : 'Lead list'}
        aria-busy={currentLoading}
      >
        <div className="leads-panel-heading">
          <div className="leads-panel-label">
            <span className="leads-panel-icon" aria-hidden="true">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                <rect x="3" y="4" width="18" height="16" rx="3" />
                <path d="M3 9h18M9 9v11" />
              </svg>
            </span>
            <div>
              <h2>Lead directory</h2>
              <p>Track each conversation and its next opportunity.</p>
            </div>
          </div>
          <div className="leads-panel-actions">
            {hasCurrentData && (
              <span className="leads-page-count">
                {isKanbanView
                  ? `${kanbanColumns.length} stages`
                  : `${leads.length} on this page`}
              </span>
            )}
            <LeadViewToggle view={view} onViewChange={setView} />
          </div>
        </div>

        <div className="leads-directory-toolbar">
        <form className="leads-search-form" role="search" onSubmit={handleSearch}>
          <input type="search" aria-label="Search leads" placeholder="Search leads"
            value={searchInput} onChange={(event) => setSearchInput(event.target.value)} />
          <button type="submit" className="leads-page-button">Search</button>
          <button type="button" className="leads-page-button" onClick={clearSearch}>Clear</button>
        </form>

        {!isKanbanView && <div className="leads-filter-controls">
          <span className="flex items-center gap-2 py-2 text-sm font-semibold text-slate-600"><FiFilter aria-hidden="true" /> Filters</span>
          <label className="leads-filter-field">Stage
            <SearchableSelect className="lead-form-input" loading={stagesLoading} aria-label="Filter by stage" value={stageFilter}
              disabled={stagesLoading || Boolean(stagesError)} onChange={(event) => filterLeads(event.target.value, priorityFilter)}>
              <option value="">All stages</option>
              {stages.map((stage) => <option key={stage.id} value={stage.id}>{stage.label}</option>)}
            </SearchableSelect>
          </label>
          <label className="leads-filter-field">Priority
            <SearchableSelect className="lead-form-input" aria-label="Filter by priority" value={priorityFilter}
              onChange={(event) => filterLeads(stageFilter, event.target.value)}>
              <option value="">All priorities</option>
              <option value="HIGH">High</option><option value="MEDIUM">Medium</option><option value="LOW">Low</option>
            </SearchableSelect>
          </label>
          {(stageFilter || priorityFilter) && <button type="button" className="leads-page-button" onClick={() => filterLeads('', '')}>Reset filters</button>}
        </div>}
        </div>

        <LoadingSection loading={currentLoading && hasCurrentData} label="Refreshing leads">
        {currentError && hasCurrentData && <p className="leads-error" role="alert">{currentError}</p>}
        {currentLoading && !hasCurrentData ? (
          <LoadingSkeleton variant={isKanbanView ? 'board' : 'table'} label={isKanbanView ? 'Loading pipeline' : 'Loading leads'} />
        ) : currentError && !hasCurrentData ? (
          <div className="leads-error" role="alert">
            <b>Unable to load leads</b>
            <p>{currentError}</p>
          </div>
        ) : isKanbanView ? (
          kanbanColumns.length === 0 ? (
            <div className="leads-message">
              <h3>No stages available</h3>
              <p>Active stages are needed to display the pipeline.</p>
            </div>
          ) : (
            <LeadKanban editDisabled={cannotEditLead} columns={kanbanColumns} onOpen={openLeadDetails} onEdit={canEdit ? openEditForm : undefined}
              onStageChange={canEdit ? requestStageChange : undefined}
              stageDisabled={(lead) => cannotEditLead(lead) || isLeadSaving(lead.id) || stagesLoading || Boolean(stagesError)} />
          )
        ) : leads.length === 0 ? (
          <div className="leads-message">
            <span className="leads-empty-icon" aria-hidden="true">
              <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                <path d="M8 4H5a2 2 0 0 0-2 2v14h18V6a2 2 0 0 0-2-2h-3M8 2h8v5H8zM7 12h10M7 16h6" />
              </svg>
            </span>
            <h3>No leads found</h3>
            <p>Leads available to your account will appear here.</p>
          </div>
        ) : (
          <LeadTable editDisabled={cannotEditLead} leads={leads} onOpen={openLeadDetails} onEdit={canEdit ? openEditForm : undefined}
            onAssign={canAssign ? changeAssignee : undefined}
            onStageChange={canEdit ? requestStageChange : undefined} stageDisabled={(lead) => cannotEditLead(lead) || isLeadSaving(lead.id)} />
        )}

        </LoadingSection>
        {!isKanbanView && hasLeadsLoaded && (
          <LeadPagination
            page={page}
            totalPages={meta.totalPages}
            total={meta.total}
            isLoading={isLoading}
            onPageChange={setPage}
          />
        )}
      </section>
      {displayedLeadId && <LeadDetails key={displayedLeadId} leadId={displayedLeadId}
        onSendToQc={handleSendToQc} sendingQc={Boolean(isLeadActionSaving?.(displayedLeadId, 'qc'))}
        onClose={closeLeadDetails} onEdit={canEdit ? openEditForm : undefined}
        onStageChange={canEdit ? requestStageChange : undefined}
        stageDisabled={isLeadSaving(displayedLeadId) || stagesLoading || Boolean(stagesError)}
        isChangingStage={isChangingStage}
        refreshCount={detailsRefreshCount} />}
      {lostMove && <LeadLostReasonModal lead={lostMove.lead} isSaving={isLeadSaving(lostMove.lead.id)}
        onClose={cancelLostMove} onSave={ /* Receives reasonId; calls saveStage(). Returns the pending save to onSave; the form does not store a value. */ (reasonId) => saveStage(lostMove.lead, lostMove.stage, reasonId)} />}
      {((isCreating && canCreate) || (editingLeadId && canEdit)) && (
        <LeadFormModal
          key={editingLeadId || 'create'}
          leadId={editingLeadId}
          onClose={closeForm}
          onSave={saveLead}
          pending={isLeadSaving(editingLeadId || 'create')}
        />
      )}
    </main>
  )
}

export default Leads
