import { api } from '../../services/api'
import type { AuthResult, CurrentUser } from '../../types/auth'
import type { LoginInput, RegisterInput } from './schemas'

export function register(input: RegisterInput): Promise<AuthResult> {
  return api.post<AuthResult>('/auth/register', input).then((res) => res.data)
}

export function login(input: LoginInput): Promise<AuthResult> {
  return api.post<AuthResult>('/auth/login', input).then((res) => res.data)
}

// No request body: the refresh token travels exclusively as an HttpOnly
// cookie, sent automatically because the shared `api` client sets
// withCredentials.
export function refresh(): Promise<{ accessToken: string }> {
  return api.post<{ accessToken: string }>('/auth/refresh').then((res) => res.data)
}

export function logout(): Promise<{ success: boolean }> {
  return api.post<{ success: boolean }>('/auth/logout').then((res) => res.data)
}

export function getCurrentUser(): Promise<CurrentUser> {
  return api.get<CurrentUser>('/users/me').then((res) => res.data)
}
