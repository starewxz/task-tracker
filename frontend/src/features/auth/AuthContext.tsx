import { useState, type ReactNode } from 'react'
import { tokenStorage } from '../../lib/tokenStorage'
import type { AuthTokens } from '../../types/auth'
import { AuthContext } from './auth-context'

export function AuthProvider({ children }: { children: ReactNode }) {
  const [isAuthenticated, setIsAuthenticated] = useState(() => Boolean(tokenStorage.getAccessToken()))

  const setSession = (tokens: AuthTokens): void => {
    tokenStorage.setTokens(tokens)
    setIsAuthenticated(true)
  }

  const clearSession = (): void => {
    tokenStorage.clear()
    setIsAuthenticated(false)
  }

  return (
    <AuthContext.Provider value={{ isAuthenticated, setSession, clearSession }}>
      {children}
    </AuthContext.Provider>
  )
}
