import { Navigate, Route, Routes } from 'react-router-dom'
import { AppLayout } from '../components/layout/AppLayout'
import { GuestRoute } from '../features/auth/GuestRoute'
import { ProtectedRoute } from '../features/auth/ProtectedRoute'
import { DashboardPage } from '../pages/DashboardPage'
import { LoginPage } from '../pages/LoginPage'
import { ProjectBoardPage } from '../pages/ProjectBoardPage'
import { RegisterPage } from '../pages/RegisterPage'

export function AppRouter() {
  return (
    <Routes>
      <Route path="/" element={<Navigate to="/dashboard" replace />} />
      <Route
        path="/login"
        element={
          <GuestRoute>
            <LoginPage />
          </GuestRoute>
        }
      />
      <Route
        path="/register"
        element={
          <GuestRoute>
            <RegisterPage />
          </GuestRoute>
        }
      />
      {/* Layout route: every authenticated page renders inside the shell via
          AppLayout's <Outlet />. Add future protected pages as siblings of
          /dashboard here rather than re-wrapping each one individually. */}
      <Route
        element={
          <ProtectedRoute>
            <AppLayout />
          </ProtectedRoute>
        }
      >
        <Route path="/dashboard" element={<DashboardPage />} />
        <Route path="/workspaces/:workspaceId/projects/:projectId" element={<ProjectBoardPage />} />
      </Route>
    </Routes>
  )
}
