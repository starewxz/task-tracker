import type { ReactNode } from 'react'
import { Navigate } from 'react-router-dom'
import { useAuth } from '../../hooks/useAuth'

export function ProtectedRoute({ children }: { children: ReactNode }) {
  const { status } = useAuth()

  // While we don't yet know the auth state, render nothing rather than
  // redirecting — redirecting here (before restoreSession finishes) is
  // exactly what causes a loop / flash-of-login-page on every reload.
  if (status === 'loading') {
    return null
  }

  if (status === 'unauthenticated') {
    return <Navigate to="/login" replace />
  }

  return <>{children}</>
}
