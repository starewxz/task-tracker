import { useNavigate } from 'react-router-dom'
import { Button } from '../components/ui/Button'
import { useAuth } from '../hooks/useAuth'

export function DashboardPage() {
  const { user, logout } = useAuth()
  const navigate = useNavigate()

  async function handleLogout() {
    await logout()
    navigate('/login')
  }

  return (
    <main style={{ maxWidth: 720, margin: '40px auto', padding: '0 16px' }}>
      <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <h1>Dashboard</h1>
        <Button onClick={handleLogout}>Log out</Button>
      </header>
      {user && (
        <p>
          Signed in as <strong>{user.name}</strong> ({user.email})
        </p>
      )}
      <p>Workspaces, projects, and tasks will appear here in a later stage.</p>
    </main>
  )
}
