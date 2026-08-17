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

// Single-flight lock: if several requests 401 at once, they all await the
// same in-flight refresh call instead of each triggering their own.
let refreshPromise: Promise<string> | null = null

function refreshAccessToken(): Promise<string> {
  refreshPromise ??= axios
    .post<{ accessToken: string }>(`${API_URL}/auth/refresh`, undefined, { withCredentials: true })
    .then((res) => res.data.accessToken)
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
        accessTokenStore.set(accessToken)
        originalRequest.headers.Authorization = `Bearer ${accessToken}`
        return api(originalRequest)
      } catch (refreshError) {
        accessTokenStore.set(null)
        window.dispatchEvent(new Event(AUTH_EXPIRED_EVENT))
        return Promise.reject(refreshError)
      }
    }

    return Promise.reject(error)
  },
)
