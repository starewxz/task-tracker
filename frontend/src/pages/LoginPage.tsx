import { Link } from 'react-router-dom'
import { LoginForm } from '../features/auth/LoginForm'

export function LoginPage() {
  return (
    <main style={{ maxWidth: 360, margin: '80px auto', padding: '0 16px' }}>
      <h1>Log in</h1>
      <LoginForm />
      <p>
        No account? <Link to="/register">Register</Link>
      </p>
    </main>
  )
}
