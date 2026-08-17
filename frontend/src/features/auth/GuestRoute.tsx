import type { ReactNode } from 'react'
import { Navigate } from 'react-router-dom'
import { useAuth } from '../../hooks/useAuth'

// The inverse of ProtectedRoute: keeps an already-authenticated user from
// landing back on /login or /register. Renders children while status is
// still "loading" (rather than blocking every visit with a blank screen)
// since most visitors here are, in fact, logged out.
export function GuestRoute({ children }: { children: ReactNode }) {
  const { status } = useAuth()

  if (status === 'authenticated') {
    return <Navigate to="/dashboard" replace />
  }

  return <>{children}</>
}
