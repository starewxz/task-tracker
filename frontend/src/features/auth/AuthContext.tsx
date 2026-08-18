import { useEffect, useRef, useState, type ReactNode } from 'react'
import { login as loginApi, logout as logoutApi, register as registerApi } from '../../api/auth.api'
import { AUTH_EXPIRED_EVENT, refreshAccessToken } from '../../api/client'
import { getCurrentUser } from '../../api/users.api'
import { accessTokenStore } from '../../lib/accessTokenStore'
import { AuthContext, type AuthState } from './auth-context'
import type { LoginInput, RegisterInput } from './schemas'

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>({ status: 'loading', user: null })

  // Guards against React 18/19 StrictMode's dev-only double-invocation of
  // mount effects. Refs survive that synthetic unmount/remount, so the
  // second invocation sees hasStartedRestoreRef.current === true and skips.
  // This is a belt-and-suspenders guard, not the actual fix: the real
  // protection is that restoreSession() below calls the *same* deduplicated
  // refreshAccessToken() the axios interceptor uses (see api/client.ts), so
  // even if something else on the page also triggers a refresh at the same
  // moment (a StrictMode double-mount, or another request racing a 401),
  // there is still only ever one POST /auth/refresh in flight. A
  // `cancelled`-flag approach to the effect itself doesn't fix this: the
  // cleanup from the first invocation runs synchronously, before the first
  // request even resolves, as part of the same StrictMode cycle — it would
  // discard the one legitimate result too.
  const hasStartedRestoreRef = useRef(false)

  // Startup: there is no access token in memory yet (by design, it's never
  // persisted), so the only way to know if the browser holds a valid
  // refresh-token cookie is to attempt a refresh and see what comes back.
  useEffect(() => {
    if (hasStartedRestoreRef.current) {
      return
    }
    hasStartedRestoreRef.current = true

    async function restoreSession() {
      try {
        await refreshAccessToken()
        const user = await getCurrentUser()
        setState({ status: 'authenticated', user })
      } catch {
        setState({ status: 'unauthenticated', user: null })
      }
    }

    void restoreSession()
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
