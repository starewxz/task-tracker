import { useAuth } from '../hooks/useAuth'
import { Button } from '../components/ui/Button'

export function DashboardPage() {
  const { clearSession } = useAuth()

  return (
    <main style={{ maxWidth: 720, margin: '40px auto', padding: '0 16px' }}>
      <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <h1>Dashboard</h1>
        <Button onClick={clearSession}>Log out</Button>
      </header>
      <p>Workspaces, projects, and tasks will appear here in a later step.</p>
    </main>
  )
}
