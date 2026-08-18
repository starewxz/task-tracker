import { zodResolver } from '@hookform/resolvers/zod'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { z } from 'zod'
import { Button } from '../../components/ui/Button'
import { TextField } from '../../components/ui/TextField'
import { Textarea } from '../../components/ui/Textarea'
import { getErrorMessage } from '../../lib/getErrorMessage'

const projectSchema = z.object({
  name: z.string().min(1, 'Name is required').max(100, 'Name must be at most 100 characters'),
  description: z.string().max(2000, 'Description must be at most 2000 characters').optional(),
})

type ProjectInput = z.infer<typeof projectSchema>

interface CreateProjectFormProps {
  onSubmit: (input: { name: string; description?: string }) => Promise<unknown>
}

export function CreateProjectForm({ onSubmit }: CreateProjectFormProps) {
  const [serverError, setServerError] = useState<string | null>(null)
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ProjectInput>({ resolver: zodResolver(projectSchema) })

  async function handleFormSubmit(values: ProjectInput) {
    setServerError(null)
    try {
      await onSubmit({
        name: values.name,
        description: values.description ? values.description : undefined,
      })
    } catch (error) {
      setServerError(getErrorMessage(error))
    }
  }

  return (
    <form onSubmit={handleSubmit(handleFormSubmit)} noValidate>
      {serverError && <p className="form-error-banner" role="alert">{serverError}</p>}
      <TextField label="Project name" error={errors.name?.message} autoFocus {...register('name')} />
      <Textarea
        label="Description (optional)"
        error={errors.description?.message}
        {...register('description')}
      />
      <Button type="submit" disabled={isSubmitting} style={{ width: '100%' }}>
        {isSubmitting ? 'Creating…' : 'Create project'}
      </Button>
    </form>
  )
}
