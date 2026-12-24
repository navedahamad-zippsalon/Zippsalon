import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import api from '../Api/api'
import { shouldClearSession } from '../Api/sessionErrors'

// Shared session state and sign-in/sign-out functions for components inside AuthProvider.
const AuthContext = createContext(null)

// Represent a signed-out session consistently during startup failures and logout.
const EMPTY_AUTH = {
  user: null,
  token: null,
  refreshToken: null,
}

// Restore a saved user and nonempty token when AuthProvider first mounts.
// Invalid or unreadable storage falls back to signed-out state; this does not verify the token with the server.
function readStoredAuth() {
  try {
    const stored = localStorage.getItem('auth')
    if (!stored) return EMPTY_AUTH

    const savedAuth = JSON.parse(stored)
    if (
      !savedAuth?.user ||
      typeof savedAuth.token !== 'string' ||
      !savedAuth.token.trim()
    ) {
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

// Keep the current session in React state so login and logout update every consumer.
// Local storage preserves the session across reloads; useAuth exposes it to the rest of the app.
export function AuthProvider({ children }) {
  const [auth, setAuth] = useState(readStoredAuth)
  const [sessionStatus, setSessionStatus] = useState(() => auth.token ? 'checking' : 'signedOut')
  const [sessionError, setSessionError] = useState('')
  const [checkRevision, setCheckRevision] = useState(0)
  const currentToken = useRef(auth.token)
  const verifiedToken = useRef(null)

  // Clear storage and React state together. Ignore cleanup from an older login.
  const clearSession = useCallback((expectedToken) => {
    if (expectedToken !== undefined && expectedToken !== currentToken.current) return

    currentToken.current = null
    verifiedToken.current = null
    localStorage.removeItem('auth')
    setAuth(EMPTY_AUTH)
    setSessionStatus('signedOut')
    setSessionError('')
  }, [])

  // Protected API 401s end the session. Network errors and 403s do not.
  useEffect(() => {
    const interceptor = api.interceptors.response.use(
      (response) => response,
      (error) => {
        if (shouldClearSession(error, currentToken.current)) {
          clearSession(currentToken.current)
        }
        return Promise.reject(error)
      },
    )
    return () => api.interceptors.response.eject(interceptor)
  }, [clearSession])

  // A token in storage is a candidate session, not proof of a valid login.
  // Dashboard pages remain unmounted until /auth/me accepts the saved token.
  useEffect(() => {
    const token = auth.token
    if (!token || verifiedToken.current === token) return

    const controller = new AbortController()

    async function checkSession() {
      try {
        const response = await api.get('api/auth/me', {
          headers: { Authorization: `Bearer ${token}` },
          signal: controller.signal,
        })
        if (controller.signal.aborted || currentToken.current !== token) return

        const user = response.data.data?.user
        if (!user) throw new Error('Unable to read your account details.')

        const nextAuth = { ...auth, user }
        localStorage.setItem('auth', JSON.stringify(nextAuth))
        verifiedToken.current = token
        setAuth(nextAuth)
        setSessionStatus('authenticated')
        setSessionError('')
      } catch (error) {
        if (controller.signal.aborted || currentToken.current !== token) return

        if (error.response?.status === 401) {
          clearSession(token)
          return
        }

        // Keep the saved login during outages, but require a successful retry
        // before opening protected pages.
        setSessionStatus('error')
        setSessionError(error.response?.data?.error?.message || error.response?.data?.message || 'Unable to verify your session. Check your connection and try again.')
      }
    }

    checkSession()
    return () => controller.abort()
  }, [auth, checkRevision, clearSession])

  function retrySessionCheck() {
    setSessionError('')
    setSessionStatus('checking')
    setCheckRevision((value) => value + 1)
  }

  // Exchange credentials for tokens, then fetch the account using the new access token.
  // Save the complete session only after both responses are valid, and return the signed-in user.
  async function login({ email, password }) {
    const response = await api.post(
      'api/auth/login',
      { email, password },
      { skipAuthRefresh: true, skipSessionInvalidation: true },
    )

    const data = response.data.data
    if (!data?.accessToken || !data?.refreshToken) {
      throw new Error('The login response is missing session details.')
    }

    // Use the new token explicitly so a previously saved session cannot identify the wrong account.
    const accountResponse = await api.get('api/auth/me', {
      headers: {
        Authorization: `Bearer ${data.accessToken}`,
      },
      skipAuthRefresh: true,
      skipSessionInvalidation: true,
    })

    const account = accountResponse.data.data
    if (!account?.user) {
      throw new Error('Unable to load your account details.')
    }

    const nextAuth = {
      user: account.user,
      token: data.accessToken,
      refreshToken: data.refreshToken,
    }

    // Persist the session for reloads and update React state for the current screen.
    localStorage.setItem('auth', JSON.stringify(nextAuth))
    currentToken.current = nextAuth.token
    // login() already verified this token through /auth/me above.
    verifiedToken.current = nextAuth.token
    setAuth(nextAuth)
    setSessionStatus('authenticated')
    setSessionError('')
    return nextAuth.user
  }

  // Ask the server to end the refresh-token session, then always clear local authentication.
  // A server failure still signs out locally and is passed back to the caller.
  async function logout() {
    const tokenAtLogout = currentToken.current
    try {
      if (auth.refreshToken) {
        await api.post('api/auth/logout', { refreshToken: auth.refreshToken }, { skipSessionInvalidation: true })
      }
    } finally {
      clearSession(tokenAtLogout)
    }
  }

  // Expose the user, tokens, session flag, and actions to all components below this provider.
  const value = {
    user: auth.user,
    token: auth.token,
    refreshToken: auth.refreshToken,
    isAuthenticated: sessionStatus === 'authenticated' && Boolean(auth.token),
    sessionStatus,
    sessionError,
    retrySessionCheck,
    clearSession,
    login,
    logout,
  }

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  )
}

// Read the shared session; throw a clear setup error if AuthProvider is missing.
// eslint-disable-next-line react-refresh/only-export-components
export function useAuth() {
  const context = useContext(AuthContext)
  if (context === null) {
    throw new Error('useAuth must be used inside AuthProvider')
  }
  return context
}
