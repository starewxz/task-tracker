import { zodResolver } from '@hookform/resolvers/zod'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { z } from 'zod'
import { Button } from '../../components/ui/Button'
import { TextField } from '../../components/ui/TextField'
import { getErrorMessage } from '../../lib/getErrorMessage'

const workspaceSchema = z.object({
  name: z.string().min(1, 'Name is required').max(100, 'Name must be at most 100 characters'),
})

type WorkspaceInput = z.infer<typeof workspaceSchema>

interface CreateWorkspaceFormProps {
  onSubmit: (input: WorkspaceInput) => Promise<unknown>
}

export function CreateWorkspaceForm({ onSubmit }: CreateWorkspaceFormProps) {
  const [serverError, setServerError] = useState<string | null>(null)
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<WorkspaceInput>({ resolver: zodResolver(workspaceSchema) })

  async function handleFormSubmit(values: WorkspaceInput) {
    setServerError(null)
    try {
      await onSubmit(values)
    } catch (error) {
      setServerError(getErrorMessage(error))
    }
  }

  return (
    <form onSubmit={handleSubmit(handleFormSubmit)} noValidate>
      {serverError && <p className="form-error-banner" role="alert">{serverError}</p>}
      <TextField label="Workspace name" error={errors.name?.message} autoFocus {...register('name')} />
      <Button type="submit" disabled={isSubmitting} style={{ width: '100%' }}>
        {isSubmitting ? 'Creating…' : 'Create workspace'}
      </Button>
    </form>
  )
}
