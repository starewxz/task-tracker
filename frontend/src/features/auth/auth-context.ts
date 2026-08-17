import { createContext } from 'react'
import type { CurrentUser } from '../../types/auth'
import type { LoginInput, RegisterInput } from './schemas'

export type AuthStatus = 'loading' | 'authenticated' | 'unauthenticated'

export interface AuthState {
  status: AuthStatus
  user: CurrentUser | null
}

export interface AuthContextValue extends AuthState {
  login: (input: LoginInput) => Promise<void>
  register: (input: RegisterInput) => Promise<void>
  logout: () => Promise<void>
}

export const AuthContext = createContext<AuthContextValue | undefined>(undefined)
