import { api } from '../../services/api'
import type { AuthTokens } from '../../types/auth'
import type { LoginInput, RegisterInput } from './schemas'

export function login(input: LoginInput): Promise<AuthTokens> {
  return api.post<AuthTokens>('/auth/login', input).then((res) => res.data)
}

export function register(input: RegisterInput): Promise<AuthTokens> {
  return api.post<AuthTokens>('/auth/register', input).then((res) => res.data)
}
