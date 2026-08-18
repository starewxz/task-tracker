import type { LoginInput, RegisterInput } from '../features/auth/schemas'
import type { AuthResult } from '../types/auth'
import { api } from './client'

export function register(input: RegisterInput): Promise<AuthResult> {
  return api.post<AuthResult>('/auth/register', input).then((res) => res.data)
}

export function login(input: LoginInput): Promise<AuthResult> {
  return api.post<AuthResult>('/auth/login', input).then((res) => res.data)
}

// Deliberately no `refresh()` export here — `refreshAccessToken()` in
// ./client is the single, shared, deduplicated entry point for
// POST /auth/refresh, used by both AuthProvider and the 401 interceptor.
// A second implementation here would reintroduce the exact bug this fixes:
// two independent call sites racing on the same refresh-token cookie.

export function logout(): Promise<{ success: boolean }> {
  return api.post<{ success: boolean }>('/auth/logout').then((res) => res.data)
}
