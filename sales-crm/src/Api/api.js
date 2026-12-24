import axios from 'axios'
import toast from 'react-hot-toast'

// axios.create() returns the shared request client stored in api.
// Contexts and pages use api.get/post/put/delete; their awaited result is usually named response.
export const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL,
  timeout: 25000,
  headers: {
    'Content-Type': 'application/json',
  },
})

// AuthContext listens for this event so React and localStorage stay in sync.
export const AUTH_CHANGED_EVENT = 'auth-session-changed'

// Several requests may expire together. They all wait for this one refresh.
let refreshPromise = null

// Read the current session each time; refresh tokens change after renewal.
function readSession() {
  try {
    return JSON.parse(localStorage.getItem('auth'))
  } catch {
    return null
  }
}

// Clear an expired session and tell React to return to the login screen.
function expireSession() {
  const hadSession = Boolean(localStorage.getItem('auth'))
  localStorage.removeItem('auth')
  window.dispatchEvent(new Event(AUTH_CHANGED_EVENT))
  if (hadSession) toast.error('Your session expired. Please log in again.', { id: 'session-expired' })
}

// Ask the backend for a new token pair and save both returned tokens.
async function refreshAccessToken(session) {
  try {
    // Plain axios avoids running this API client's refresh interceptor again.
    const response = await axios.post('/api/auth/refresh', {
      refreshToken: session.refreshToken,
    }, { baseURL: api.defaults.baseURL, timeout: 25000 })
    const tokens = response.data?.data
    if (typeof tokens?.accessToken !== 'string' || !tokens.accessToken.trim() ||
        typeof tokens?.refreshToken !== 'string' || !tokens.refreshToken.trim()) {
      throw new Error('The refresh response is missing session details.')
    }

    // A late response must not restore a session after logout or a new login.
    const currentSession = readSession()
    if (currentSession?.refreshToken !== session.refreshToken) {
      throw new Error('The login session changed while refreshing.')
    }

    const updatedSession = {
      ...currentSession,
      token: tokens.accessToken,
      refreshToken: tokens.refreshToken,
    }
    localStorage.setItem('auth', JSON.stringify(updatedSession))
    window.dispatchEvent(new Event(AUTH_CHANGED_EVENT))
    return updatedSession.token
  } catch (error) {
    // Rejected credentials need login again. Network/server errors can be retried.
    if ([400, 401, 403].includes(error.response?.status) &&
        readSession()?.refreshToken === session.refreshToken) {
      expireSession()
    }
    throw error
  }
}

api.interceptors.request.use(/* Receives config from Axios before a request. Adds the saved login token when needed; returns config to Axios so it can send the request. */ (config) => {
  const storedAuth = localStorage.getItem('auth')

  if (storedAuth) {
    try {
      const auth = JSON.parse(storedAuth)

      if (auth.token && !config.headers.Authorization) {
        config.headers.Authorization = `Bearer ${auth.token}`
        // Do not replay this request under a different user's login later.
        config._sessionUserId = auth.user?.id
      }
    } catch {
      localStorage.removeItem('auth')
    }
  }

  if (config.url === '/api/leads') {
    console.log('[Lead API] 3. Axios request prepared', {
      method: config.method,
      baseURL: config.baseURL,
      path: config.url,
      params: config.params,
      timeoutMs: config.timeout,
      authorizationAttached: Boolean(config.headers.Authorization),
      canceled: Boolean(config.signal?.aborted),
    })
  }

  return config
})

// Retry an expired-token request once. Other errors keep their existing handling.
api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const request = error.config
    const authEndpoints = ['/api/auth/login', '/api/auth/logout', '/api/auth/refresh']
    if (error.response?.status !== 401 || !request || request.skipAuthRefresh ||
        request.signal?.aborted || authEndpoints.includes(request.url)) {
      throw error
    }

    const session = readSession()
    if (!session?.token || request._sessionUserId !== session.user?.id) throw error

    // A second 401 ends this session instead of creating an endless retry loop.
    if (request._retry || !session.refreshToken) {
      if (request.headers.Authorization === `Bearer ${session.token}`) expireSession()
      throw error
    }
    request._retry = true

    // Another request may already have renewed the token before this 401 arrived.
    if (request.headers.Authorization !== `Bearer ${session.token}`) {
      request.headers.Authorization = `Bearer ${session.token}`
      return api(request)
    }

    if (!refreshPromise) {
      refreshPromise = refreshAccessToken(session).finally(() => { refreshPromise = null })
    }
    const token = await refreshPromise
    if (readSession()?.token !== token) throw error
    request.headers.Authorization = `Bearer ${token}`
    return api(request)
  }
)

export default api
