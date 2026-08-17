import axios from 'axios'
import { tokenStorage } from '../lib/tokenStorage'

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

// Foundation only: access-token refresh-on-401 is implemented in a later
// stage, once the backend's auth flow exists. This response interceptor is
// the placeholder that logic will hook into.
api.interceptors.response.use(
  (response) => response,
  (error) => Promise.reject(error),
)
