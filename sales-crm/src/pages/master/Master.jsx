import LoadingSection from '../../component/LoadingSection'
import ButtonContent from '../../component/ButtonContent'
import { masterSchema, searchSchema } from '../../validation/formSchemas'
import toast from 'react-hot-toast'
import { FiEdit2, FiTrash2 } from 'react-icons/fi'

import confirmAction from '../../component/confirmAction'
import { useEffect, useRef, useState } from 'react'
import api from '../../Api/api'
import { useAuth } from '../../context API/AuthContext'
import LoadingSkeleton from '../../component/LoadingSkeleton'

const masterTypes = [
  { value: 'stages', label: 'Stages' },
  { value: 'sources', label: 'Sources' },
  { value: 'cities', label: 'Cities' },
  { value: 'lost-reasons', label: 'Lost Reasons' },
  { value: 'plans', label: 'Plans' },
]

/**
 * No inputs; reads master-data permissions from useAuth().
 * Displays the selected master category and its add/edit/status/delete controls.
 * Returns the Master Data screen to the route in App.jsx.
 */
function Masters() {
  const listRequest = useRef(null)
  const { hasPermission, permissionsLoading, permissionsError } = useAuth()
  const canRead = hasPermission('masters.read')
  const canManage = canRead && hasPermission('masters.manage')

  // List state: the selected category and its values.
  const [selectedType, setSelectedType] = useState('stages')
  const [masters, setMasters] = useState([])
  const [searchInput, setSearchInput] = useState('')
  const [searchQuery, setSearchQuery] = useState('')
  const [isLoading, setIsLoading] = useState(true)
  const [hasLoaded, setHasLoaded] = useState(false)
  const [error, setError] = useState('')
  const [refreshCount, setRefreshCount] = useState(0)

  // The same form is used for adding and editing.
  const [editingId, setEditingId] = useState(null)
  const [label, setLabel] = useState('')
  const [sortOrder, setSortOrder] = useState('')

  // Save messages are separate from errors when loading the list.

  const selectedCategory = masterTypes.find(/* Receives type; returns true or false to find() to choose the first matching item for selectedCategory. */ (type) => type.value === selectedType)
  const controlsDisabled = isLoading
  const currentType = useRef('stages')
  const currentQuery = useRef(searchQuery)
  // An overlapping older read must not overwrite a completed save.
  function cancelOldRead() {
    if (!listRequest.current) return
    listRequest.current.abort()
    listRequest.current = null
    setIsLoading(false)
    setRefreshCount((count) => count + 1)
  }

  useEffect(() => { currentQuery.current = searchQuery }, [searchQuery])
  const formVersion = useRef(0)
  const [savingIds, setSavingIds] = useState([])
  const formKey = `${selectedType}:${editingId || 'create'}`
  const isSaving = savingIds.includes(formKey)
  // A row action can disable the form without making its Save button spin.
  const isFormSaving = isSaving && !savingIds.includes(`status:${formKey}`) && !savingIds.includes(`delete:${formKey}`)

  // Load the selected category when opening, searching, or retrying.
  useEffect( /* No inputs. Runs when selectedType, access, or refreshCount changes; starts getMasters(). Takes no arguments and returns request cancellation to React for cleanup. */ () => {
    if (!canRead) return

    const controller = new AbortController()
    listRequest.current = controller

    /**
     * No inputs; reads selectedType and the effect request controller.
     * Loads the category including inactive values, then stores response.data.data in masters.
     * Returns no data; the screen reads masters and the loading/error state.
     */
    async function getMasters() {
      setIsLoading(true)
      setError('')

      try {
        const response = await api.get(`/api/masters/${selectedType}`, {
          // The backend must support q to filter master values.
          params: { includeInactive: true, q: searchQuery || undefined },
          signal: controller.signal,
        })

        if (controller.signal.aborted) return
        setMasters(response.data.data)
        setHasLoaded(true)
      } catch (error) {
        if (controller.signal.aborted) return
        console.log("[Master.jsx.getMasters] Error", {
          message: error.message,
          serverMessage: error.response?.data?.message,
          status: error.response?.status,
          code: error.code,
          method: error.config?.method,
          path: error.config?.url?.split('?')[0],
        })
        setError(error.response?.data?.message || 'Unable to load master values.')
        toast.error(error.response?.data?.message || 'Unable to load master values.', { id: 'Master-setError' })
      } finally {
      if (listRequest.current === controller) listRequest.current = null
        if (!controller.signal.aborted) setIsLoading(false)
      }
    }

    getMasters()
    return /* Takes no arguments; cancels the old request when React cleans up the effect. Returns nothing. */ () => controller.abort()
  }, [selectedType, canRead, refreshCount, searchQuery])

  // Submit a search for the selected category; Enter also submits this form.
  function handleSearch(event) {
    event.preventDefault()
    const validation = searchSchema.safeParse(searchInput)
    if (!validation.success) {
      toast.error(validation.error.issues[0].message)
      return
    }
    setSearchQuery(validation.data)
    setRefreshCount((count) => count + 1)
  }

  // Restore all values in the selected category.
  function clearSearch() {
    setSearchInput('')
    setSearchQuery('')
    setRefreshCount((count) => count + 1)
  }

  /**
   * No inputs.
   * Clears editingId, label, and sortOrder so the form is ready to add a value.
   * Returns nothing; saveMaster(), changeCategory(), deleteMaster(), and Cancel use it.
   */
  function resetForm() {
    formVersion.current += 1
    setEditingId(null)
    setLabel('')
    setSortOrder('')
  }

  /**
   * Receives the category type from a category button.
   * Selects the category, clears the form/messages, and starts its loading state.
   * Returns nothing; the effect notices selectedType and calls getMasters().
   */
  function changeCategory(type) {
    if (type === selectedType) return
    currentType.current = type

    setHasLoaded(false)
    setMasters([])
    setSelectedType(type)
    setSearchInput('')
    setSearchQuery('')
    setIsLoading(true)
    resetForm()

  }

  /**
   * Receives the master record from its Edit button.
   * Copies the record id, label, and sort order into the shared form fields.
   * Returns nothing; the form displays the selected value for editing.
   */
  function startEditing(master) {
    formVersion.current += 1
    setEditingId(master.id)
    setLabel(master.label)
    setSortOrder(String(master.sortOrder))

  }

  /**
   * Receives the form submit event.
   * Builds body, creates or updates the value, then updates only the saved value.
   * Returns no data; successMessage or actionError shows the outcome.
   */
  async function saveMaster(event) {
    event.preventDefault()
    if (!canManage || isSaving) return

    const validation = masterSchema(Boolean(editingId)).safeParse({ label, sortOrder })
    if (!validation.success) {
      toast.error(validation.error.issues[0].message)
      return
    }
    const body = { label: validation.data.label }
    // A blank order lets the backend place a new value at the end.
    if (validation.data.sortOrder !== undefined) body.sortOrder = validation.data.sortOrder

    const type = selectedType
    const version = formVersion.current
    const key = `${type}:${editingId || 'create'}`
    if (savingIds.includes(key)) return
    setSavingIds((current) => [...current, key])

    try {
      const response = editingId
        ? await api.put(`/api/masters/${type}/${editingId}`, body)
        : await api.post(`/api/masters/${type}`, body)
      const saved = response.data.data || { ...masters.find((item) => item.id === editingId), ...body }
      if (!saved.id) throw new Error('The server did not return the saved value ID.')
      if (currentType.current === type) {
        cancelOldRead()
        setMasters((current) => {
          const next = editingId ? current.map((item) => item.id === saved.id ? { ...item, ...saved } : item) : [...current, saved]
          return next.filter((item) => item.label.toLowerCase().includes(currentQuery.current.toLowerCase()))
            .sort((a, b) => Number(a.sortOrder) - Number(b.sortOrder))
        })
        if (formVersion.current === version) resetForm()
        toast.success(editingId ? 'Value updated successfully.' : 'Value created successfully.')
      }
    } catch (error) {
      console.log("[Master.jsx.saveMaster] Error", {
        message: error.message,
        serverMessage: error.response?.data?.message,
        status: error.response?.status,
        code: error.code,
        method: error.config?.method,
        path: error.config?.url?.split('?')[0],
      })
      toast.error(
        error.response?.data?.message || 'Unable to save this value. Please try again.'
      )
    } finally {
      setSavingIds((current) => current.filter((id) => id !== key))
    }
  }

  /**
   * Receives the master record from its Activate/Deactivate button.
   * Saves the opposite active value and updates that record in state.
   * Returns no data; the refreshed list and message show the outcome.
   */
  async function changeStatus(master) {
    if (!canManage || savingIds.includes(`${selectedType}:${master.id}`)) return

    const type = selectedType
    const key = `${type}:${master.id}`
    if (savingIds.includes(key)) return
    const action = master.active ? 'Deactivate' : 'Activate'
    if (!await confirmAction({ title: `${action} master value?`, text: `${action} "${master.label}"?`, confirmText: action })) return
    // The extra key tells the UI which control should show its spinner.
    const actionKey = `status:${key}`
    setSavingIds((current) => [...current, key, actionKey])

    try {
      await api.put(`/api/masters/${type}/${master.id}`, {
        active: !master.active,
      })
      toast.success(master.active ? 'Value deactivated.' : 'Value activated.')
      if (currentType.current === type) {
        cancelOldRead()
        setMasters((current) => current.map((item) => item.id === master.id ? { ...item, active: !master.active } : item))
      }
    } catch (error) {
      console.log("[Master.jsx.changeStatus] Error", {
        message: error.message,
        serverMessage: error.response?.data?.message,
        status: error.response?.status,
        code: error.code,
        method: error.config?.method,
        path: error.config?.url?.split('?')[0],
      })
      toast.error(error.response?.data?.message || 'Unable to change the status.')
    } finally {
      setSavingIds((current) => current.filter((id) => id !== key && id !== actionKey))
    }
  }

  /**
   * Receives the master record from its Delete button.
   * Asks for confirmation, requests deletion, and removes that value or displays the error.
   * Returns no data; masters, successMessage, and actionError update the screen.
   */
  async function deleteMaster(master) {
    if (!canManage || savingIds.includes(`${selectedType}:${master.id}`)) return

    const confirmed = await confirmAction({
      title: 'Delete master value?',
      text: `Permanently delete "${master.label}"? Deactivate it instead if it is still used by leads.`,
    })
    if (!confirmed) return

    const version = formVersion.current
    const type = selectedType
    const key = `${type}:${master.id}`
    if (savingIds.includes(key)) return
    // The extra key tells the UI which control should show its spinner.
    const actionKey = `delete:${key}`
    setSavingIds((current) => [...current, key, actionKey])

    try {
      await api.delete(`/api/masters/${type}/${master.id}`)
      if (currentType.current === type && formVersion.current === version && editingId === master.id) resetForm()
      toast.success('Value deleted successfully.')
      if (currentType.current === type) {
        cancelOldRead()
        setMasters((current) => current.filter((item) => item.id !== master.id))
      }
    } catch (error) {
      // The handoff documents 500 for deletes blocked by lead references.
      if (error.response?.status === 500 || error.response?.status === 409) {
        console.log("[Master.jsx.deleteMaster] Error", {
          message: error.message,
          serverMessage: error.response?.data?.message,
          status: error.response?.status,
          code: error.code,
          method: error.config?.method,
          path: error.config?.url?.split('?')[0],
        })
        toast.error('Unable to delete this value. It may be used by leads. Try deactivating it instead.')
      } else {
        console.log("[Master.jsx.deleteMaster] Error", {
          message: error.message,
          serverMessage: error.response?.data?.message,
          status: error.response?.status,
          code: error.code,
          method: error.config?.method,
          path: error.config?.url?.split('?')[0],
        })
        toast.error(error.response?.data?.message || 'Unable to delete this value.')
      }
    } finally {
      setSavingIds((current) => current.filter((id) => id !== key && id !== actionKey))
    }
  }

  if (permissionsLoading) {
    return <main className="masters-page"><LoadingSkeleton variant="page" label="Loading permissions" /></main>
  }

  if (!canRead) {
    return (
      <main className="masters-page">
        <h1>Master Data</h1>
        <p role="alert">{permissionsError || 'You do not have permission to view master values.'}</p>
      </main>
    )
  }

  return (
    <main className="masters-page">
      <header className="masters-heading">
        <h1>Master Data</h1>
        <p>Control the dropdown values used throughout the CRM forms and filters.</p>
      </header>

      <div className="masters-layout">
        <nav className="masters-categories" aria-label="Master categories">
          {masterTypes.map( /* Receives type; returns one button element to map() to build the displayed list. */ (type) => (
            <button
              key={type.value}
              type="button"
              className={`masters-category${selectedType === type.value ? ' masters-category-active' : ''}`}
              aria-current={selectedType === type.value ? 'true' : undefined}
              onClick={ /* Receives no arguments; calls changeCategory(). Returns no data to onClick. */ () => changeCategory(type.value)}
            >
              {type.label}
            </button>
          ))}
        </nav>

        <section className="masters-panel" aria-labelledby="masters-panel-title" aria-busy={controlsDisabled}>
          <header className="masters-panel-heading">
            <div>
              <h2 id="masters-panel-title">{selectedCategory.label}</h2>
              <p>Reference values used in lead creation and CRM filters.</p>
            </div>
            {hasLoaded && <span className="masters-count">{masters.length} values</span>}
          </header>

          <form noValidate className="masters-search-form" role="search" onSubmit={handleSearch}>
            <input type="search" aria-label={`Search ${selectedCategory.label}`} placeholder={`Search ${selectedCategory.label.toLowerCase()}`}
              value={searchInput} onChange={(event) => setSearchInput(event.target.value)} />
            <button type="submit" className="master-save-button">Search</button>
            <button type="button" className="master-action-button" onClick={clearSearch}>Clear</button>
          </form>

          {canManage && (
            <form noValidate className="master-form" onSubmit={saveMaster}>
              <h3>{editingId ? 'Edit value' : 'Add a value'}</h3>
              <fieldset className="master-form-fields">
                <div className="master-field master-name-field">
                  <label htmlFor="master-label">Name *</label>
                  <input
                    id="master-label"
                    type="text"
                    placeholder={`Add a value to ${selectedCategory.label.toLowerCase()}...`}
                    value={label}
                    onChange={ /* Receives event; updates label. Returns no data to onChange. */ (event) => { formVersion.current += 1; setLabel(event.target.value) }}
                 />
                </div>
                <div className="master-field master-order-field">
                  <label htmlFor="master-order">Sort order{editingId ? ' *' : ''}</label>
                  <input
                    id="master-order"
                    type="number"
                    placeholder="Auto"
                    value={sortOrder}
                    onChange={ /* Receives event; updates sortOrder. Returns no data to onChange. */ (event) => { formVersion.current += 1; setSortOrder(event.target.value) }}
                 />
                </div>
                <button className="master-save-button" type="submit" disabled={isSaving || !label.trim()} aria-busy={Boolean(isSaving)}>
                  <ButtonContent loading={isFormSaving} label="Saving">{editingId ? 'Save changes' : '+ Add value'}</ButtonContent>
                </button>
                {editingId && (
                  <button className="master-action-button" type="button" onClick={resetForm}>Cancel</button>
                )}
              </fieldset>
              {!editingId && <p>Leave sort order blank to add the value at the end.</p>}
            </form>
          )}

          {isLoading && !hasLoaded && <LoadingSkeleton variant="list" label="Loading master values" />}
          <LoadingSection loading={isLoading && hasLoaded} label="Refreshing master values">
          {error && (
            <div className="masters-error" role="alert">
              <p>{error}</p>
              <button className="master-action-button" type="button" disabled={controlsDisabled} onClick={ /* Receives no arguments; updates refreshCount. Returns no data to onClick. */ () => setRefreshCount( /* Receives count, the previous state; returns the next counter value to setRefreshCount(). */ (count) => count + 1)}>
                Retry loading
              </button>
            </div>
          )}

          {hasLoaded && (
            <ul className="master-value-list">
              {masters.length === 0 ? (
                <li className="masters-empty">No values found in {selectedCategory.label.toLowerCase()}.</li>
              ) : (
                masters.map( /* Receives master; returns one li element to map() to build the displayed list. */ (master) => (
                  <li key={master.id} className="master-value">
                    <span className="master-value-icon" aria-hidden="true">
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6">
                        <ellipse cx="12" cy="5" rx="8" ry="3" />
                        <path d="M4 5v7c0 1.7 3.6 3 8 3s8-1.3 8-3V5M4 12v7c0 1.7 3.6 3 8 3s8-1.3 8-3v-7" />
                      </svg>
                    </span>
                    <span className="master-value-name">{master.label}</span>
                    <span className="master-value-order">Order {master.sortOrder}</span>
                    <span className={`master-status${master.active ? ' master-status-active' : ' master-status-inactive'}`}>
                      {master.active ? 'Active' : 'Inactive'}
                    </span>
                    {canManage && (
                      <div className="master-row-actions">
                        <button className="master-action-button ui-action-edit" type="button" onClick={ /* Receives no arguments; calls startEditing(). Returns no data to onClick. */ () => startEditing(master)} aria-label={`Edit ${master.label}`}><FiEdit2 className="action-icon" aria-hidden="true" />Edit</button>
                        <button className="master-action-button" type="button" disabled={savingIds.includes(`${selectedType}:${master.id}`)} onClick={ /* Receives no arguments; calls changeStatus(). Returns no data to onClick. */ () => changeStatus(master)} aria-label={`${master.active ? 'Deactivate' : 'Activate'} ${master.label}`}>
                          <ButtonContent loading={savingIds.includes(`status:${selectedType}:${master.id}`)} label="Saving master value">{master.active ? 'Deactivate' : 'Activate'}</ButtonContent>
                        </button>
                        <button className="master-delete-button ui-action-delete" type="button" disabled={savingIds.includes(`${selectedType}:${master.id}`)} onClick={ /* Receives no arguments; calls deleteMaster(). Returns no data to onClick. */ () => deleteMaster(master)} aria-label={`Delete ${master.label}`}><FiTrash2 className="action-icon" aria-hidden="true" /><ButtonContent loading={savingIds.includes(`delete:${selectedType}:${master.id}`)} label="Deleting master value">Delete</ButtonContent></button>
                      </div>
                    )}
                  </li>
                ))
              )}
            </ul>
          )}
          </LoadingSection>
        </section>
      </div>
    </main>
  )
}

export default Masters
