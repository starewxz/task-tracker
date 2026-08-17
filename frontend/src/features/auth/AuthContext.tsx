import { useEffect, useState, type ReactNode } from 'react'
import { accessTokenStore } from '../../lib/accessTokenStore'
import { AUTH_EXPIRED_EVENT } from '../../services/api'
import { AuthContext, type AuthState } from './auth-context'
import { getCurrentUser, login as loginApi, logout as logoutApi, refresh, register as registerApi } from './authApi'
import type { LoginInput, RegisterInput } from './schemas'

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>({ status: 'loading', user: null })

  // Startup: there is no access token in memory yet (by design, it's never
  // persisted), so the only way to know if the browser holds a valid
  // refresh-token cookie is to attempt a refresh and see what comes back.
  useEffect(() => {
    let cancelled = false

    async function restoreSession() {
      try {
        const { accessToken } = await refresh()
        accessTokenStore.set(accessToken)
        const user = await getCurrentUser()
        if (!cancelled) {
          setState({ status: 'authenticated', user })
        }
      } catch {
        if (!cancelled) {
          accessTokenStore.set(null)
          setState({ status: 'unauthenticated', user: null })
        }
      }
    }

    void restoreSession()
    return () => {
      cancelled = true
    }
  }, [])

  // The Axios interceptor can decide the session is over (a failed refresh
  // triggered from any request, not just ones made here) — this keeps
  // AuthProvider's state in sync with that.
  useEffect(() => {
    function handleAuthExpired() {
      setState({ status: 'unauthenticated', user: null })
    }
    window.addEventListener(AUTH_EXPIRED_EVENT, handleAuthExpired)
    return () => window.removeEventListener(AUTH_EXPIRED_EVENT, handleAuthExpired)
  }, [])

  async function login(input: LoginInput): Promise<void> {
    const { accessToken, user } = await loginApi(input)
    accessTokenStore.set(accessToken)
    setState({ status: 'authenticated', user })
  }

  async function register(input: RegisterInput): Promise<void> {
    const { accessToken, user } = await registerApi(input)
    accessTokenStore.set(accessToken)
    setState({ status: 'authenticated', user })
  }

  async function logout(): Promise<void> {
    try {
      await logoutApi()
    } finally {
      accessTokenStore.set(null)
      setState({ status: 'unauthenticated', user: null })
    }
  }

  return (
    <AuthContext.Provider value={{ ...state, login, register, logout }}>{children}</AuthContext.Provider>
  )
}
