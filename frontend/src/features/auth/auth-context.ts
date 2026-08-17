import { createContext } from 'react'
import type { AuthTokens } from '../../types/auth'

export interface AuthContextValue {
  isAuthenticated: boolean
  setSession: (tokens: AuthTokens) => void
  clearSession: () => void
}

export const AuthContext = createContext<AuthContextValue | undefined>(undefined)
