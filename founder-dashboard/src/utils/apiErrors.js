// Choose a readable error from the backend response, then network/client details, then a fallback.
// Pages and contexts use this to avoid exposing raw response objects in the interface.
export function getErrorMessage(error) {
  return error.response?.data?.error?.message || error.response?.data?.message ||
    (error.code === 'ERR_NETWORK' ? 'Unable to connect. Please try again.' : error.message) ||
    'Unable to load this information. Please try again.'
}
