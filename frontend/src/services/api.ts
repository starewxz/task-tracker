import axios, { AxiosError, type InternalAxiosRequestConfig } from 'axios'
import { tokenStorage } from '../lib/tokenStorage'
import type { AuthTokens } from '../types/auth'

const API_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:3000'

export const api = axios.create({
  baseURL: API_URL,
})

api.interceptors.request.use((config) => {
  const accessToken = tokenStorage.getAccessToken()
  if (accessToken) {
    config.headers.Authorization = `Bearer ${accessToken}`
  }
  return config
})

interface RetriableRequestConfig extends InternalAxiosRequestConfig {
  _retry?: boolean
}

// Foundation only: refreshes the access token once on a 401 and retries the
// original request. No request queueing/de-duplication yet — that will be
// added once the full auth flow is implemented.
async function refreshAccessToken(): Promise<AuthTokens> {
  const refreshToken = tokenStorage.getRefreshToken()
  if (!refreshToken) {
    throw new Error('No refresh token available')
  }
  const response = await axios.post<AuthTokens>(`${API_URL}/auth/refresh`, { refreshToken })
  tokenStorage.setTokens(response.data)
  return response.data
}

api.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    const originalRequest = error.config as RetriableRequestConfig | undefined

    if (error.response?.status === 401 && originalRequest && !originalRequest._retry) {
      originalRequest._retry = true
      try {
        const tokens = await refreshAccessToken()
        originalRequest.headers.Authorization = `Bearer ${tokens.accessToken}`
        return api(originalRequest)
      } catch (refreshError) {
        tokenStorage.clear()
        return Promise.reject(refreshError)
      }
    }

    return Promise.reject(error)
  },
)
