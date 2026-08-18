import { Link } from 'react-router-dom'
import { RegisterForm } from '../features/auth/RegisterForm'

export function RegisterPage() {
  return (
    <main className="auth-page">
      <div className="auth-card">
        <h1>Create an account</h1>
        <p className="auth-card__subtitle">Set up your account to start tracking work.</p>
        <RegisterForm />
        <p className="auth-card__footer">
          Already have an account? <Link to="/login">Log in</Link>
        </p>
      </div>
    </main>
  )
}
