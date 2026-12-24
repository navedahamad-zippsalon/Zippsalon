import toast from 'react-hot-toast'
import { createContext, useContext, useEffect, useState } from 'react'
import api, { AUTH_CHANGED_EVENT } from '../Api/api'

const AuthContext = createContext(null)
const STORAGE_KEY = 'auth'
const EMPTY_AUTH = { user: null, token: null, refreshToken: null }

/**
 * No inputs.
 * Reads the saved login from localStorage, or uses an empty session if it is missing or invalid.
 * Returns the starting session to useState(readStoredAuth), which stores it in auth.
 */
function readStoredAuth() {
  try {
    const stored = localStorage.getItem(STORAGE_KEY)
    if (!stored) return EMPTY_AUTH

    const savedAuth = JSON.parse(stored)
    if (!savedAuth?.user || typeof savedAuth.token !== 'string' || !savedAuth.token) {
      return EMPTY_AUTH
    }

    return {
      user: savedAuth.user,
      token: savedAuth.token,
      refreshToken: savedAuth.refreshToken ?? null,
    }
  } catch {
    return EMPTY_AUTH
  }
}

// Read the signed-in user's own profile; this does not require users.read.
async function getMyProfile(signal) {
  const response = await api.get('/api/auth/me', { signal })
  const profile = response.data?.data?.user
  if (!profile?.id) throw new Error('Unable to read your profile.')
  return profile
}

/**
 * Receives children: the app screens placed inside this provider in main.jsx.
 * Stores the signed-in user and permissions, and shares login/logout helpers.
 * Returns the wrapped screens to React; useAuth() reads the shared values.
 */
export function AuthProvider({ children }) {
  const [auth, setAuthState] = useState(readStoredAuth)
  // Restore the login, but always ask /api/auth/me for current permissions.
  // ProtectedRoute waits for this check before displaying the workspace.
  const [permissions, setPermissions] = useState([])
  const [permissionsToken, setPermissionsToken] = useState('')
  const [permissionsError, setPermissionsError] = useState('')
  const [permissionsVersion, setPermissionsVersion] = useState(0)

  useEffect(/* No inputs. Runs when the login or permission-check details change; starts getPermissions() if needed. Returns a cleanup function to React that ignores a late response. */ () => {
    if (!auth.token || permissionsToken === auth.token) return
    let active = true

    /**
     * No inputs; uses the current auth token.
     * Loads /api/auth/me into response and data, then updates the saved user and permissions.
     * Returns no data; the effect starts it and the state updates refresh the screen.
     */
    async function getPermissions() {
      try {
        const response = await api.get('/api/auth/me')
        const data = response.data.data

        if (!data.user || !Array.isArray(data.permissions)) {
          throw new Error('The account response is missing user permissions.')
        }

        if (!active || readStoredAuth().token !== auth.token) return
        const updatedAuth = {
          user: data.user,
          token: auth.token,
          refreshToken: auth.refreshToken,
          permissions: data.permissions,
        }

        localStorage.setItem(STORAGE_KEY, JSON.stringify(updatedAuth))
        setAuthState(updatedAuth)
        setPermissions(data.permissions)
        setPermissionsError('')
      } catch (error) {
        if (!active || readStoredAuth().token !== auth.token) return
        setPermissions([])
        console.log("[AuthContext.jsx.getPermissions] Error", {
          message: error.message,
          serverMessage: error.response?.data?.message,
          status: error.response?.status,
          code: error.code,
          method: error.config?.method,
          path: error.config?.url?.split('?')[0],
        })
        setPermissionsError(
          error.response?.data?.message || error.message || 'Unable to load permissions.'
        )
        toast.error(error.response?.data?.message || error.message || 'Unable to load permissions.', { id: 'AuthContext-setPermissionsError' })

        if (error.response?.status === 401 || error.response?.status === 403) {
          localStorage.removeItem(STORAGE_KEY)
          setAuthState(EMPTY_AUTH)
        }
      } finally {
        if (active && readStoredAuth().token === auth.token) setPermissionsToken(auth.token)
      }
    }

    getPermissions()
    return /* Takes no arguments; marks this request inactive so late results are ignored when React cleans up the effect. Returns nothing. */ () => { active = false }
  }, [auth.token, auth.refreshToken, permissionsVersion, permissionsToken])

  // The API client announces token renewal or session expiry.
  // Updating auth starts a fresh /api/auth/me check for the renewed token.
  useEffect(() => {
    function syncSession() {
      setAuthState(readStoredAuth())
      setPermissions([])
      setPermissionsToken('')
      setPermissionsError('')
    }
    window.addEventListener(AUTH_CHANGED_EVENT, syncSession)
    return () => window.removeEventListener(AUTH_CHANGED_EVENT, syncSession)
  }, [])

  /**
   * No inputs.
   * Clears the previous permission check and changes permissionsVersion to start a new check.
   * Returns nothing; ProtectedRoute and UserProvider use the resulting state changes.
   */
  function reloadPermissions() {
    setPermissionsToken('')
    setPermissionsError('')
    setPermissionsVersion( /* Receives version, the previous state; returns the next counter value to setPermissionsVersion(). */ (version) => version + 1)
  }

  /**
   * The single access check used by routes, buttons, forms, and navigation.
   * A string checks one permission. An array allows ANY permission in that list.
   * The backend may return * to grant all permissions.
   */
  function hasPermission(key) {
    const requiredPermissions = Array.isArray(key) ? key : [key]
    return Boolean(auth.token) && permissionsToken === auth.token &&
      !permissionsError && requiredPermissions.some((permission) =>
        permissions.includes('*') || permissions.includes(permission)
      )
  }

  /**
   * Receives data from login and account from /api/auth/me.
   * Saves the tokens, account, and permissions in localStorage and React state.
   * Returns nextAuth.user to login(), which passes it back to its caller.
   */
  function saveSession(data, account) {
    const nextAuth = {
      user: account.user,
      token: data.accessToken,
      refreshToken: data.refreshToken,
      permissions: account.permissions,
    }

    localStorage.setItem(STORAGE_KEY, JSON.stringify(nextAuth))
    setPermissions(account.permissions)
    setPermissionsToken(data.accessToken)
    setPermissionsError('')
    setAuthState(nextAuth)
    return nextAuth.user
  }

  /**
   * No inputs.
   * Removes the saved login and clears the user and permission state.
   * Returns nothing; logout() calls it even when the logout request fails.
   */
  function clearSession() {
    try {
      localStorage.removeItem(STORAGE_KEY)
    } finally {
      setAuthState(EMPTY_AUTH)
      setPermissions([])
      setPermissionsToken('')
      setPermissionsError('')
    }
  }

  /**
   * Receives email and password from Login.handleSubmit().
   * Checks the login, loads account permissions, and calls saveSession().
   * Returns the saved user; handleSubmit() waits for success without storing that user. Errors go to its catch block.
   */
  async function login({ email, password }) {
    try {
      const response = await api.post('/api/auth/login', {
        email: email.trim(),
        password,
      }, { timeout: 25000 })

      console.log('Login response:', {
        status: response.status,
        success: response.data?.success,
        user: {
          id: response.data?.data?.user?.id,
          name: response.data?.data?.user?.name,
          role: response.data?.data?.user?.role,
        },
      })

      const data = response.data?.data
      if (!data?.user || !data.accessToken || !data.refreshToken) {
        throw new Error('The login response is missing session details.')
      }

      // Keep the login form open until the account and permissions are ready.
      const accountResponse = await api.get('/api/auth/me', {
        headers: { Authorization: `Bearer ${data.accessToken}` },
        // This token belongs to the new login, not an older saved session.
        skipAuthRefresh: true,
      })
      const account = accountResponse.data.data

      if (!account?.user || !Array.isArray(account.permissions)) {
        throw new Error('The account response is missing user permissions.')
      }

      return saveSession(data, account)
    } catch (error) {
      console.log('[AuthContext.login] Error', {
        message: error.message,
        serverMessage: error.response?.data?.message,
        status: error.response?.status,
        code: error.code,
        method: error.config?.method,
        path: error.config?.url?.split('?')[0],
      })
      throw new Error(
        error.response?.data?.message ||
        ((error.message === 'The login response is missing session details.' ||
          error.message === 'The account response is missing user permissions.') ? error.message : '') ||
        'Unable to log in. Check your connection and try again.',
        { cause: error }
      )
    }
  }

  /**
   * No inputs; reads the current refresh token from auth.
   * Asks the backend to end the session and always calls clearSession().
   * Returns no data; Sidebar.handleLogout() waits before leaving the page.
   */
  async function logout() {
    try {
      // Read the latest rotated token, even if React has not rendered it yet.
      const session = readStoredAuth()
      if (session.refreshToken) {
        const response = await api.post('/api/auth/logout', {
          refreshToken: session.refreshToken,
        }, { timeout: 10000 })

        console.log('Logout response:', {
          status: response.status,
          success: response.data?.success,
          message: response.data?.data?.message ?? response.data?.message,
        })
      }
    } finally {
      clearSession()
    }
  }

  // Update only personal details. Role, password, and status are not editable here.
  async function updateMyProfile(values) {
    if (!hasPermission('users.update')) {
      throw new Error('You do not have permission to edit your profile.')
    }
    const id = auth.user.id
    const details = {
      name: values.name.trim(),
      email: values.email.trim(),
      mobile: values.mobile.trim() || null,
    }
    const response = await api.put(`/api/user/${id}`, details)
    const saved = response.data?.data
    const updatedDetails = {
      name: saved?.name ?? details.name,
      email: saved?.email ?? details.email,
      mobile: saved?.mobile !== undefined ? saved.mobile : details.mobile,
    }

    // Keep rotated tokens and update the header/sidebar with the saved name.
    const session = readStoredAuth()
    if (session.user?.id !== id) throw new Error('Your login session has changed.')
    const updatedAuth = { ...session, user: { ...session.user, ...updatedDetails } }
    localStorage.setItem(STORAGE_KEY, JSON.stringify(updatedAuth))
    setAuthState(updatedAuth)
    return updatedDetails
  }

  const value = {
    ...auth,
    isAuthenticated: Boolean(auth.token),
    permissions,
    permissionsLoading: Boolean(auth.token) && permissionsToken !== auth.token,
    permissionsError,
    hasPermission,
    reloadPermissions,
    getMyProfile,
    updateMyProfile,
    login,
    logout,
  }

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

/**
 * No inputs; must run inside AuthProvider.
 * Reads the shared login and permission values into context.
 * Returns context to components using useAuth(); throws an error if the provider is missing.
 */
// Keep this context hook beside its provider.
// eslint-disable-next-line react-refresh/only-export-components
export function useAuth() {
  const context = useContext(AuthContext)
  if (!context) {
    throw new Error('useAuth must be used inside an AuthProvider')
  }
  return context
}

export default AuthContext
