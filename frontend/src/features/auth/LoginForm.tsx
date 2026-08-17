import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import { useMutation } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { Button } from '../../components/ui/Button'
import { TextField } from '../../components/ui/TextField'
import { login } from './authApi'
import { useAuth } from '../../hooks/useAuth'
import { loginSchema, type LoginInput } from './schemas'

export function LoginForm() {
  const navigate = useNavigate()
  const { setSession } = useAuth()
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<LoginInput>({ resolver: zodResolver(loginSchema) })

  const mutation = useMutation({
    mutationFn: login,
    onSuccess: (tokens) => {
      setSession(tokens)
      navigate('/dashboard')
    },
  })

  return (
    <form onSubmit={handleSubmit((values) => mutation.mutate(values))} noValidate>
      <TextField
        label="Email"
        type="email"
        autoComplete="email"
        error={errors.email?.message}
        {...register('email')}
      />
      <TextField
        label="Password"
        type="password"
        autoComplete="current-password"
        error={errors.password?.message}
        {...register('password')}
      />
      {mutation.isError && (
        <p style={{ color: 'var(--color-danger)' }}>Invalid email or password.</p>
      )}
      <Button type="submit" disabled={mutation.isPending}>
        {mutation.isPending ? 'Logging in…' : 'Log in'}
      </Button>
    </form>
  )
}
