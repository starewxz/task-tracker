import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { createTask, deleteTask, updateTask } from '../../api/tasks.api'
import { Button } from '../../components/ui/Button'
import { Modal } from '../../components/ui/Modal'
import { Select } from '../../components/ui/Select'
import { TextField } from '../../components/ui/TextField'
import { Textarea } from '../../components/ui/Textarea'
import { getErrorMessage } from '../../lib/getErrorMessage'
import type { Task } from '../../types/task'
import type { WorkspaceMember } from '../../types/workspace'
import { taskSchema, type TaskFormInput } from './taskSchema'

interface TaskModalProps {
  isOpen: boolean
  onClose: () => void
  projectId: string
  members: WorkspaceMember[]
  /** Omit for create mode; pass the task being edited for edit mode. */
  task?: Task
}

const emptyValues: TaskFormInput = {
  title: '',
  description: '',
  status: 'TODO',
  priority: 'MEDIUM',
  assigneeId: '',
  dueDate: '',
}

function toFormValues(task: Task | undefined): TaskFormInput {
  if (!task) {
    return emptyValues
  }
  return {
    title: task.title,
    description: task.description ?? '',
    status: task.status,
    priority: task.priority,
    assigneeId: task.assigneeId ?? '',
    dueDate: task.dueDate ? task.dueDate.slice(0, 10) : '',
  }
}

export function TaskModal({ isOpen, onClose, projectId, members, task }: TaskModalProps) {
  const queryClient = useQueryClient()
  const isEditMode = task !== undefined
  const [serverError, setServerError] = useState<string | null>(null)

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<TaskFormInput>({
    resolver: zodResolver(taskSchema),
    values: toFormValues(task),
  })

  function invalidateTasks() {
    return queryClient.invalidateQueries({ queryKey: ['tasks', projectId] })
  }

  const createMutation = useMutation({
    mutationFn: (input: ReturnType<typeof buildInput>) => createTask(projectId, input),
    onSuccess: async () => {
      await invalidateTasks()
      onClose()
    },
  })

  const updateMutation = useMutation({
    mutationFn: (input: ReturnType<typeof buildInput>) => updateTask(projectId, task!.id, input),
    onSuccess: async () => {
      await invalidateTasks()
      onClose()
    },
  })

  const deleteMutation = useMutation({
    mutationFn: () => deleteTask(projectId, task!.id),
    onSuccess: async () => {
      await invalidateTasks()
      onClose()
    },
  })

  function buildInput(values: TaskFormInput) {
    return {
      title: values.title,
      description: values.description ? values.description : undefined,
      status: values.status,
      priority: values.priority,
      assigneeId: values.assigneeId ? values.assigneeId : undefined,
      dueDate: values.dueDate ? values.dueDate : undefined,
    }
  }

  async function onSubmit(values: TaskFormInput) {
    setServerError(null)
    try {
      const input = buildInput(values)
      if (isEditMode) {
        await updateMutation.mutateAsync(input)
      } else {
        await createMutation.mutateAsync(input)
      }
    } catch (error) {
      setServerError(getErrorMessage(error))
    }
  }

  async function handleDelete() {
    if (!task) {
      return
    }
    if (!window.confirm(`Delete task "${task.title}"? This cannot be undone.`)) {
      return
    }
    setServerError(null)
    try {
      await deleteMutation.mutateAsync()
    } catch (error) {
      setServerError(getErrorMessage(error))
    }
  }

  const isBusy =
    isSubmitting || createMutation.isPending || updateMutation.isPending || deleteMutation.isPending

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={isEditMode ? 'Edit task' : 'New task'}>
      <form onSubmit={handleSubmit(onSubmit)} noValidate>
        {serverError && (
          <p className="form-error-banner" role="alert">
            {serverError}
          </p>
        )}
        <TextField label="Title" error={errors.title?.message} autoFocus {...register('title')} />
        <Textarea
          label="Description (optional)"
          error={errors.description?.message}
          {...register('description')}
        />
        <Select label="Status" error={errors.status?.message} {...register('status')}>
          <option value="TODO">To do</option>
          <option value="IN_PROGRESS">In progress</option>
          <option value="DONE">Done</option>
        </Select>
        <Select label="Priority" error={errors.priority?.message} {...register('priority')}>
          <option value="LOW">Low</option>
          <option value="MEDIUM">Medium</option>
          <option value="HIGH">High</option>
        </Select>
        <Select label="Assignee (optional)" error={errors.assigneeId?.message} {...register('assigneeId')}>
          <option value="">Unassigned</option>
          {members.map((member) => (
            <option key={member.userId} value={member.userId}>
              {member.name}
            </option>
          ))}
        </Select>
        <TextField
          label="Due date (optional)"
          type="date"
          error={errors.dueDate?.message}
          {...register('dueDate')}
        />

        <div className="form-actions">
          {isEditMode ? (
            <button type="button" className="danger-link" onClick={handleDelete} disabled={isBusy}>
              Delete task
            </button>
          ) : (
            <span />
          )}
          <div style={{ display: 'flex', gap: 8 }}>
            <Button
              type="button"
              onClick={onClose}
              style={{ background: 'var(--color-border)', color: 'var(--color-text)' }}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={isBusy}>
              {isEditMode ? 'Save changes' : 'Create task'}
            </Button>
          </div>
        </div>
      </form>
    </Modal>
  )
}
