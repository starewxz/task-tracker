import axios from 'axios'

interface BackendErrorBody {
  message?: { message?: string | string[] }
}

const FALLBACK_MESSAGE = 'Something went wrong. Please try again.'

// Translates backend error responses into short, user-facing copy —
// never surfaces raw exception names or internal details.
export function getAuthErrorMessage(error: unknown): string {
  if (!axios.isAxiosError(error)) {
    return FALLBACK_MESSAGE
  }

  const status = error.response?.status
  if (status === 401) {
    return 'Invalid email or password.'
  }
  if (status === 409) {
    return 'An account with this email already exists.'
  }
  if (status === 429) {
    return 'Too many attempts. Please wait a moment and try again.'
  }
  if (status === 400) {
    const backendMessage = (error.response?.data as BackendErrorBody | undefined)?.message?.message
    if (Array.isArray(backendMessage) && backendMessage.length > 0) {
      return backendMessage[0]
    }
    if (typeof backendMessage === 'string') {
      return backendMessage
    }
    return 'Please check the form for errors.'
  }

  return FALLBACK_MESSAGE
}
