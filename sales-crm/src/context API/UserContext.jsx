import { canAssignUserRole, canEditUser } from '../utils/hierarchy'
import toast from 'react-hot-toast'
import { createContext, useContext, useEffect, useRef, useState } from 'react'
import api from '../Api/api'
import { useAuth } from './AuthContext'

const UserContext = createContext(null)

// The API's q search does not document region matching. Read all accessible pages
// only during a search, so one input can match any of these four fields.
async function searchUsersAcrossPages(query, signal) {
  let records = []
  let page = 1
  let totalPages = 1
  while (page <= totalPages) {
    const response = await api.get('/api/user', {
      params: { page, limit: 100 }, signal,
    })
    if (signal?.aborted) return []
    if (!Array.isArray(response.data?.data)) throw new Error('Unable to read the user search results.')
    records = records.concat(response.data.data)
    totalPages = response.data.meta?.totalPages || 1
    page += 1
  }
  const text = query.toLowerCase()
  return records.filter((person) => [person.name, person.email, person.mobile, person.region]
    .some((value) => String(value || '').toLowerCase().includes(text)))
}

/**
 * Receives children: the UsersRoles screen wrapped in App.jsx.
 * Stores team members, roles, permissions, and the selected tab, and shares their API helpers.
 * Returns the wrapped screen to React; useUsers() reads the shared values.
 */
export function UserProvider({ children }) {
  const listRequest = useRef(null)
  const { hasPermission, user, reloadPermissions } = useAuth()
  const canReadUsers = hasPermission('users.read')
  const canReadRoles = hasPermission('permissions.read')
  const [savingIds, setSavingIds] = useState([])
  const [activeTab, setActiveTab] = useState('users')

const visibleTab = canReadUsers && canReadRoles
  ? activeTab
  : canReadUsers ? 'users' : 'roles'

  const [users, setUsers] = useState([])
  const [isLoading, setIsLoading] = useState(true)
  const [hasLoaded, setHasLoaded] = useState(false)
  const [usersError, setUsersError] = useState('')
  const [page, setPage] = useState(1)
  const [meta, setMeta] = useState({ total: 0, totalPages: 0 })
  const [searchQuery, setSearchQuery] = useState('')
  const [refreshCount, setRefreshCount] = useState(0)
  const latestList = useRef({ users, searchQuery })
  // Keep search matches when changing result pages; a new search/save reloads them.
  const searchResults = useRef(null)

    // An overlapping older read must not overwrite a completed save.
  function cancelOldRead() {
    if (!listRequest.current) return
    listRequest.current.abort()
    listRequest.current = null
    setIsLoading(false)
    setRefreshCount((count) => count + 1)
  }

useEffect(() => { latestList.current = { users, searchQuery } }, [users, searchQuery])

  if (hasLoaded && page > Math.max(1, meta.totalPages)) setPage(Math.max(1, meta.totalPages))

  // Start each submitted search on page 1 of the matching users.
  function searchUsers(query) {
    setSearchQuery(query.trim())
    setPage(1)
    setRefreshCount((count) => count + 1)
  }

  // Role data
  const [roles, setRoles] = useState([])
  const [scopes, setScopes] = useState([])
  const [rolesLoading, setRolesLoading] = useState(true)
  const [rolesError, setRolesError] = useState('')
useEffect(/* No inputs. Runs for changes to the selected tab or user access; starts getUsers() only on the users tab. Returns request cancellation to React for cleanup. */ () => {
  if (visibleTab !== 'users' || !canReadUsers) return
  const controller = new AbortController()
    listRequest.current = controller

  /**
   * No inputs; uses the request controller from the surrounding effect.
   * Loads one page of matching users and stores its records and pagination totals.
   * Returns no data; the effect starts it and UsersRoles reads the updated state.
   */
  async function getUsers() {
    setIsLoading(true)
    setUsersError('')

    try {
      if (searchQuery) {
        if (searchResults.current?.query !== searchQuery || searchResults.current?.version !== refreshCount) {
          const records = await searchUsersAcrossPages(searchQuery, controller.signal)
          if (controller.signal.aborted) return
          searchResults.current = { query: searchQuery, version: refreshCount, records }
        }
        const matches = searchResults.current.records
        const totalPages = Math.max(1, Math.ceil(matches.length / 10))
        const currentPage = Math.min(page, totalPages)
        if (currentPage !== page) setPage(currentPage)
        setUsers(matches.slice((currentPage - 1) * 10, currentPage * 10))
        setMeta({ page: currentPage, limit: 10, total: matches.length, totalPages })
        setHasLoaded(true)
        return
      }

      searchResults.current = null
      const response = await api.get('/api/user', {
        params: { page, limit: 10 },
        signal: controller.signal,
      })

      if (controller.signal.aborted) return
      setUsers(response.data.data)
      setHasLoaded(true)
      setMeta(response.data.meta)
    } catch (error) {
      if (controller.signal.aborted) return
      console.log("[UserContext.jsx.getUsers] Error", {
        message: error.message,
        serverMessage: error.response?.data?.message,
        status: error.response?.status,
        code: error.code,
        method: error.config?.method,
        path: error.config?.url?.split('?')[0],
      })
      setUsersError(
        error.response?.data?.message || 'Unable to load users.'
      )
      toast.error(error.response?.data?.message || 'Unable to load users.', { id: 'UserContext-setUsersError' })
    } finally {
      if (listRequest.current === controller) listRequest.current = null
      if (!controller.signal.aborted) setIsLoading(false)
    }
  }

  getUsers()

  // Cancel this request when leaving the tab or cleaning up the effect.
  return /* Takes no arguments; cancels the old request when React cleans up the effect. Returns nothing. */ () => controller.abort()
}, [visibleTab, canReadUsers, page, searchQuery, refreshCount])

  // Load roles and available permissions
   useEffect( /* No inputs. Runs for changes to the selected tab or role access; starts getRoles() only on the roles tab. Returns nothing to React; getRoles() updates role state. */ () => {
  if (visibleTab !== 'roles' || !canReadRoles) return

  /**
   * No inputs.
   * Loads response from /api/roles and stores its roles and scopes lists.
   * Returns no data; RolesPermissions reads roles, scopes, and loading/error state.
   */
  async function getRoles() {
    setRolesLoading(true)
    setRolesError('')

    try {
      const response = await api.get('/api/roles')

      setRoles(response.data.data.roles)
      setScopes(response.data.data.scopes)
    } catch (error) {
      console.log("[UserContext.jsx.getRoles] Error", {
        message: error.message,
        serverMessage: error.response?.data?.message,
        status: error.response?.status,
        code: error.code,
        method: error.config?.method,
        path: error.config?.url?.split('?')[0],
      })
      setRolesError(
        error.response?.data?.message || 'Unable to load roles.'
      )
      toast.error(error.response?.data?.message || 'Unable to load roles.', { id: 'UserContext-setRolesError' })
    } finally {
      setRolesLoading(false)
    }
  }

  getRoles()
}, [visibleTab, canReadRoles])

  /**
   * Receives the permission key needed by a user or role action.
   * Stops the action by throwing an error if hasPermission(key) is false.
   * Returns nothing when access is allowed; the calling API helper continues.
   */
  function requirePermission(key) {
    if (!hasPermission(key)) {
      throw new Error('You do not have permission to perform this action.')
    }
  }

  /**
   * Receives values from UsersRoles.handleSaveUser().
   * Creates a user, stores the response in createdUser, and reloads page 1 with the active search.
   * Returns createdUser; handleSaveUser() waits for success without storing the result.
   */
  async function createUser(values) {
    requirePermission('users.create')
    if (!canAssignUserRole(user, values.role)) throw new Error('Cannot create a user with equal or higher role rank.')
    if (savingIds.includes('create')) throw new Error('A user is already being created.')
    setSavingIds((current) => [...current, 'create'])
    try {
      const response = await api.post('/api/user', values)
      const createdUser = response.data.data

      // Reload from the backend so the new user respects the active search.
      setPage(1)
      setRefreshCount((count) => count + 1)

      return createdUser
    } finally { setSavingIds((current) => current.filter((id) => id !== 'create')) }
  }

  /**
   * Receives the user id and edited values from UsersRoles.handleSaveUser().
   * Saves the user, stores the response in updatedUser, and updates that user in the current search results.
   * Returns updatedUser; handleSaveUser() waits for success without storing the result.
   */
  async function updateUser(id, values) {
    requirePermission('users.update')
    const target = users.find((item) => item.id === id)
    if (target && !canEditUser(user, target)) throw new Error('Cannot modify a senior user.')
    if (values.role && values.role !== target?.role && !canAssignUserRole(user, values.role)) throw new Error('Cannot assign an equal or higher role rank.')
    if (savingIds.includes(id)) throw new Error('This user is already being saved.')
    setSavingIds((current) => [...current, id])
    try {
      const response = await api.put(`/api/user/${id}`, values)
      const { name, email, mobile } = values
      cancelOldRead()
      const updatedUser = { ...target, id, name, email, mobile, ...values, ...response.data.data }
      delete updatedUser.password
      const { users: currentUsers, searchQuery: query } = latestList.current
      if (query || values.region !== undefined) setRefreshCount((count) => count + 1)
      const matches = !query || [updatedUser.name, updatedUser.email, updatedUser.mobile, updatedUser.region]
        .some((value) => String(value || '').toLowerCase().includes(query.toLowerCase()))
      const removed = !matches && currentUsers.some((item) => item.id === id)
      setUsers((current) => matches ? current.map((item) => item.id === id ? { ...item, ...updatedUser } : item) : current.filter((item) => item.id !== id))
      if (removed) setMeta((current) => {
        const total = Math.max(0, current.total - 1)
        return { ...current, total, totalPages: Math.max(1, Math.ceil(total / 10)) }
      })
      return updatedUser
    } finally {
      setSavingIds((current) => current.filter((pendingId) => pendingId !== id))
    }
  }

  /**
   * Receives the user id and desired active status from UsersRoles.
   * Saves the status with PATCH and updates only the matching user after success.
   * Returns no data; the page keeps the existing request error handling.
   */
  async function setUserActive(id, isActive) {
    requirePermission('users.delete')
    if (savingIds.includes(id)) throw new Error('This user is already being saved.')
    setSavingIds((current) => [...current, id])
    try {
      await api.patch(`/api/user/${id}`, { isActive })

      cancelOldRead()
      if (latestList.current.searchQuery) setRefreshCount((count) => count + 1)
      setUsers( /* Receives currentUsers, the previous state; returns the updated list to setUsers(). */ (currentUsers) =>
        currentUsers.map( /* Receives user; returns the updated or unchanged item to map() to build the updated list. */ (user) => {
          if (user.id === id) {
            return { ...user, isActive }
          }

          return user
        })
      )
    } finally { setSavingIds((current) => current.filter((pendingId) => pendingId !== id)) }
  }

  /**
   * Receives the role id and complete permissions list from RolesPermissions.handleSave().
   * Saves access settings, then reloads roles or the signed-in user permissions when needed.
   * Returns no data; handleSave() waits before closing the permission form.
   */
  async function saveRolePermissions(id, permissions) {
    requirePermission('permissions.manage')
    const key = `role:${id}`
    if (savingIds.includes(key)) throw new Error('This role is already being saved.')
    setSavingIds((current) => [...current, key])
    try {
      await api.put(`/api/roles/${id}/permissions`, {
        permissions,
      })

      setRoles((current) => current.map((role) =>
        role.id === id ? { ...role, permissions } : role
      ))
      if (roles.find((role) => role.id === id)?.name === user.role) {
        await reloadPermissions()
      }
    } finally { setSavingIds((current) => current.filter((id) => id !== key)) }
  }

  return (
    <UserContext.Provider
      value={{
        users,
        isLoading,
        hasLoaded,
        usersError,
        page,
        setPage,
        meta,
        searchQuery,
        searchUsers,
        createUser,
        updateUser,
        isUserSaving: (id) => savingIds.includes(id),
        setUserActive,
        roles,
        scopes,
        rolesLoading,
        rolesError,
        saveRolePermissions,
        visibleTab,
        setActiveTab,
      }}
    >
      {children}
    </UserContext.Provider>
  )
}

/**
 * No inputs; must run inside UserProvider.
 * Reads the shared user and role data into context.
 * Returns context to UsersRoles and RolesPermissions; throws if the provider is missing.
 */
// Keep this context hook beside its provider.
// eslint-disable-next-line react-refresh/only-export-components
export function useUsers() {
  const context = useContext(UserContext)

  if (!context) {
    throw new Error('useUsers must be used inside a UserProvider')
  }

  return context
}
