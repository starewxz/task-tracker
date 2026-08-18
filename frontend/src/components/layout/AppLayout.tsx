import { NavLink, Outlet, useNavigate } from 'react-router-dom'
import { useAuth } from '../../hooks/useAuth'
import { Button } from '../ui/Button'

function initials(name: string): string {
  return name
    .split(' ')
    .map((part) => part[0])
    .filter(Boolean)
    .slice(0, 2)
    .join('')
    .toUpperCase()
}

export function AppLayout() {
  const { user, logout } = useAuth()
  const navigate = useNavigate()

  async function handleLogout() {
    await logout()
    navigate('/login', { replace: true })
  }

  return (
    <div className="app-shell">
      <header className="app-shell__header">
        <span className="app-shell__brand">
          <span className="app-shell__brand-mark" aria-hidden="true" />
          Task Tracker
        </span>
        <div className="app-shell__user">
          {user && (
            <>
              <span className="app-shell__user-name">{user.name}</span>
              <span className="avatar" aria-hidden="true">
                {initials(user.name)}
              </span>
            </>
          )}
          <Button type="button" variant="secondary" size="sm" onClick={handleLogout}>
            Log out
          </Button>
        </div>
      </header>
      <div className="app-shell__body">
        <nav className="app-shell__sidebar" aria-label="Main navigation">
          <NavLink
            to="/dashboard"
            className={({ isActive }) => `app-shell__nav-link${isActive ? ' app-shell__nav-link--active' : ''}`}
          >
            Dashboard
          </NavLink>
        </nav>
        <main className="app-shell__main">
          <Outlet />
        </main>
      </div>
    </div>
  )
}
