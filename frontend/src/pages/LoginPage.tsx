import { Link } from 'react-router-dom'
import { LoginForm } from '../features/auth/LoginForm'

export function LoginPage() {
  return (
    <main className="auth-page">
      <div className="auth-card">
        <h1>Log in</h1>
        <p className="auth-card__subtitle">Welcome back — enter your details to continue.</p>
        <LoginForm />
        <p className="auth-card__footer">
          No account? <Link to="/register">Register</Link>
        </p>
      </div>
    </main>
  )
}
