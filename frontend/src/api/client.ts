import axios, { AxiosError, type InternalAxiosRequestConfig } from 'axios'
import { accessTokenStore } from '../lib/accessTokenStore'

const API_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:3000'

// Custom event AuthProvider listens for: fired when a refresh attempt fails,
// so the app-wide auth state can drop to "unauthenticated" from anywhere,
// not just from a component that happened to make the failing request.
export const AUTH_EXPIRED_EVENT = 'auth:expired'

export const api = axios.create({
  baseURL: API_URL,
  // Required so the HttpOnly refresh-token cookie is sent to/accepted from
  // the backend, which is on a different origin (port) in development.
  withCredentials: true,
})

api.interceptors.request.use((config) => {
  const accessToken = accessTokenStore.get()
  if (accessToken) {
    config.headers.Authorization = `Bearer ${accessToken}`
  }
  return config
})

interface RetriableRequestConfig extends InternalAxiosRequestConfig {
  _retry?: boolean
}

// Single-flight lock for POST /auth/refresh, shared by *every* trigger in
// the app: AuthProvider's startup session-restore, and the 401 interceptor
// below. This is the only function anywhere that's allowed to call
// /auth/refresh — funneling every caller through one module-level promise
// is what makes "only one request in flight at a time" actually true,
// rather than true-by-coincidence of two separately-written call sites
// happening not to overlap. Concurrent callers (however they got here —
// AuthProvider mounting, three API calls 401ing at once, ...) all await
// this same promise; only the first one reaches the network, and its
// result — success or failure — is what every caller sees.
//
// Uses the raw `axios` (not the `api` instance) so a 401 on this call can
// never re-enter `api`'s own response interceptor and loop.
let refreshPromise: Promise<string> | null = null

export function refreshAccessToken(): Promise<string> {
  refreshPromise ??= axios
    .post<{ accessToken: string }>(`${API_URL}/auth/refresh`, undefined, { withCredentials: true })
    .then((res) => {
      const { accessToken } = res.data
      accessTokenStore.set(accessToken)
      return accessToken
    })
    .catch((error: unknown) => {
      accessTokenStore.set(null)
      window.dispatchEvent(new Event(AUTH_EXPIRED_EVENT))
      throw error
    })
    .finally(() => {
      refreshPromise = null
    })
  return refreshPromise
}

api.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    const originalRequest = error.config as RetriableRequestConfig | undefined
    const isRefreshCall = originalRequest?.url?.includes('/auth/refresh')

    if (error.response?.status === 401 && originalRequest && !originalRequest._retry && !isRefreshCall) {
      originalRequest._retry = true
      try {
        const accessToken = await refreshAccessToken()
        originalRequest.headers.Authorization = `Bearer ${accessToken}`
        return api(originalRequest)
      } catch (refreshError) {
        return Promise.reject(refreshError)
      }
    }

    return Promise.reject(error)
  },
)
