import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import { useMutation } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { Button } from '../../components/ui/Button'
import { TextField } from '../../components/ui/TextField'
import { register as registerUser } from './authApi'
import { useAuth } from '../../hooks/useAuth'
import { registerSchema, type RegisterInput } from './schemas'

export function RegisterForm() {
  const navigate = useNavigate()
  const { setSession } = useAuth()
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<RegisterInput>({ resolver: zodResolver(registerSchema) })

  const mutation = useMutation({
    mutationFn: registerUser,
    onSuccess: (tokens) => {
      setSession(tokens)
      navigate('/dashboard')
    },
  })

  return (
    <form onSubmit={handleSubmit((values) => mutation.mutate(values))} noValidate>
      <TextField label="Name" autoComplete="name" error={errors.name?.message} {...register('name')} />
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
        autoComplete="new-password"
        error={errors.password?.message}
        {...register('password')}
      />
      {mutation.isError && (
        <p style={{ color: 'var(--color-danger)' }}>Could not create your account.</p>
      )}
      <Button type="submit" disabled={mutation.isPending}>
        {mutation.isPending ? 'Creating account…' : 'Create account'}
      </Button>
    </form>
  )
}
