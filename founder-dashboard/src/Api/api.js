import axios from 'axios'

// Create the shared HTTP client using the configured backend URL, JSON headers, and a 25-second timeout.
export const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL,
  timeout: 25000,
  headers: {
    'Content-Type': 'application/json',
  },
})

// Read the saved authentication object for a request; return null if storage or JSON parsing fails.
function readSession() {
  try {
    return JSON.parse(localStorage.getItem('auth'))
  } catch {
    return null
  }
}

// Before each request, attach the saved access token unless the caller supplied Authorization.
// Reading storage here uses the current session; this interceptor does not refresh expired tokens.
api.interceptors.request.use((config) => {
  const session = readSession()

  if (session?.token && !config.headers.Authorization) {
    config.headers.Authorization = `Bearer ${session.token}`
    config._sessionUserId = session.user?.id
  }

  // Keep the sending token so late responses cannot invalidate a newer login.
  const authorization = config.headers.Authorization
  if (typeof authorization === 'string' && authorization.startsWith('Bearer ')) {
    config._sessionToken = authorization.slice(7)
  }

  return config
})

export default api
