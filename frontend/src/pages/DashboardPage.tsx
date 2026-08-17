import { Link } from 'react-router-dom'

export function DashboardPage() {
  return (
    <main style={{ maxWidth: 720, margin: '40px auto', padding: '0 16px' }}>
      <h1>Dashboard</h1>
      <p>Workspaces, projects, and tasks will appear here in a later stage.</p>
      <p>
        <Link to="/login">Back to login</Link>
      </p>
    </main>
  )
}
