// A late 401 from an older login must not clear the current session.
export function shouldClearSession(error, currentToken) {
  const request = error.config
  if (error.response?.status !== 401 || request?.skipSessionInvalidation) {
    return false
  }
  return Boolean(currentToken) && request?._sessionToken === currentToken
}
