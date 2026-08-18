import axios from 'axios'
import type { ApiErrorResponse } from '../types/api-error'

const FALLBACK_MESSAGE = 'Something went wrong. Please try again.'

function firstString(value: string | string[] | undefined): string | undefined {
  if (Array.isArray(value)) {
    return value[0]
  }
  return value
}

// NestJS's built-in exceptions (UnauthorizedException, ConflictException,
// etc.) always produce a nested `{ statusCode, message, error }` object as
// their response body, even for a single string message — never a bare
// string — so `message` always needs one level of unwrapping first. Only
// ValidationPipe's array-of-strings form skips that nesting.
function extractMessage(raw: ApiErrorResponse['message'] | undefined): string | string[] | undefined {
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    return raw.message
  }
  return raw
}

/**
 * General-purpose, user-facing translation of an API error — for use
 * outside the auth forms (which have their own more specific copy in
 * features/auth/errorMessages.ts). Never surfaces a raw stack trace or
 * internal exception name.
 */
export function getErrorMessage(error: unknown): string {
  if (!axios.isAxiosError(error)) {
    return FALLBACK_MESSAGE
  }

  if (!error.response) {
    return 'Unable to reach the server. Check your connection and try again.'
  }

  const status = error.response.status
  const body = error.response.data as ApiErrorResponse | undefined
  const message = firstString(extractMessage(body?.message))

  switch (status) {
    case 400:
      return message ?? 'Please check your input and try again.'
    case 401:
      return 'You need to log in to do that.'
    case 403:
      return "You don't have permission to do that."
    case 404:
      return 'The requested item could not be found.'
    case 409:
      return message ?? 'This conflicts with existing data.'
    default:
      if (status >= 500) {
        return 'The server ran into a problem. Please try again shortly.'
      }
      return message ?? FALLBACK_MESSAGE
  }
}
