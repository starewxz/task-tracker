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
import { useToast } from '../../hooks/useToast'
import { getErrorMessage } from '../../lib/getErrorMessage'
import type { Task, TaskPriority, TaskStatus } from '../../types/task'
import type { WorkspaceMember, WorkspaceRole } from '../../types/workspace'
import { TaskActivity } from './TaskActivity'
import { TaskComments } from './TaskComments'
import { taskSchema, type TaskFormInput } from './taskSchema'

interface TaskModalProps {
  isOpen: boolean
  onClose: () => void
  projectId: string
  members: WorkspaceMember[]
  /** The current user's role in this task's workspace (gates comment moderation). */
  workspaceRole?: WorkspaceRole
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

const STATUS_META: Record<TaskStatus, { label: string; badgeClass: string }> = {
  TODO: { label: 'To do', badgeClass: 'badge--status-todo' },
  IN_PROGRESS: { label: 'In progress', badgeClass: 'badge--status-in_progress' },
  DONE: { label: 'Done', badgeClass: 'badge--status-done' },
}

const PRIORITY_META: Record<TaskPriority, { label: string; badgeClass: string }> = {
  LOW: { label: 'Low priority', badgeClass: 'badge--priority-low' },
  MEDIUM: { label: 'Medium priority', badgeClass: 'badge--priority-medium' },
  HIGH: { label: 'High priority', badgeClass: 'badge--priority-high' },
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

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
}

export function TaskModal({ isOpen, onClose, projectId, members, workspaceRole, task }: TaskModalProps) {
  const queryClient = useQueryClient()
  const { showToast } = useToast()
  const isEditMode = task !== undefined
  const [serverError, setServerError] = useState<string | null>(null)

  const {
    register,
    handleSubmit,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<TaskFormInput>({
    resolver: zodResolver(taskSchema),
    values: toFormValues(task),
  })

  const watchedStatus = watch('status')
  const watchedPriority = watch('priority')

  function invalidateTasks() {
    return queryClient.invalidateQueries({ queryKey: ['tasks', projectId] })
  }

  const createMutation = useMutation({
    mutationFn: (input: ReturnType<typeof buildInput>) => createTask(projectId, input),
    onSuccess: async () => {
      await invalidateTasks()
      showToast('Task created')
      onClose()
    },
  })

  const updateMutation = useMutation({
    mutationFn: (input: ReturnType<typeof buildInput>) => updateTask(projectId, task!.id, input),
    onSuccess: async () => {
      await invalidateTasks()
      showToast('Task updated')
      onClose()
    },
  })

  const deleteMutation = useMutation({
    mutationFn: () => deleteTask(projectId, task!.id),
    onSuccess: async () => {
      await invalidateTasks()
      showToast('Task deleted')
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

  const assigneeSelect = (
    <Select label="Assignee" error={errors.assigneeId?.message} {...register('assigneeId')}>
      <option value="">Unassigned</option>
      {members.map((member) => (
        <option key={member.userId} value={member.userId}>
          {member.name}
        </option>
      ))}
    </Select>
  )

  // --- Create mode: a focused, single-column form ---
  if (!isEditMode) {
    return (
      <Modal isOpen={isOpen} onClose={onClose} title="New task">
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
          {assigneeSelect}
          <TextField
            label="Due date (optional)"
            type="date"
            error={errors.dueDate?.message}
            {...register('dueDate')}
          />

          <div className="form-actions">
            <span />
            <div style={{ display: 'flex', gap: 8 }}>
              <Button type="button" variant="secondary" onClick={onClose}>
                Cancel
              </Button>
              <Button type="submit" isLoading={isBusy}>
                Create task
              </Button>
            </div>
          </div>
        </form>
      </Modal>
    )
  }

  // --- Edit mode: a full task-details panel (header / main / sidebar) ---
  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Task details" size="lg" hideHeader>
      <form onSubmit={handleSubmit(onSubmit)} noValidate>
        <div className="task-details__header">
          <div className="task-details__title-row">
            <input
              className="task-details__title-input"
              aria-label="Task title"
              {...register('title')}
            />
            <button type="button" className="modal-close" onClick={onClose} aria-label="Close task details">
              ×
            </button>
          </div>
          {errors.title && <span className="field__error">{errors.title.message}</span>}
          <div className="task-details__badges">
            <span className={`badge ${STATUS_META[watchedStatus].badgeClass}`}>
              {STATUS_META[watchedStatus].label}
            </span>
            <span className={`badge ${PRIORITY_META[watchedPriority].badgeClass}`}>
              {PRIORITY_META[watchedPriority].label}
            </span>
          </div>
        </div>

        {serverError && (
          <p className="form-error-banner" role="alert" style={{ margin: '12px 20px 0' }}>
            {serverError}
          </p>
        )}

        <div className="task-details__body">
          <div className="task-details__main">
            <Textarea
              label="Description"
              placeholder="Add a more detailed description…"
              error={errors.description?.message}
              {...register('description')}
            />

            <TaskComments taskId={task.id} currentWorkspaceRole={workspaceRole} />

            <TaskActivity task={task} members={members} />
          </div>

          <aside className="task-details__sidebar">
            <div className="task-details__sidebar-item">
              <Select label="Status" error={errors.status?.message} {...register('status')}>
                <option value="TODO">To do</option>
                <option value="IN_PROGRESS">In progress</option>
                <option value="DONE">Done</option>
              </Select>
            </div>
            <div className="task-details__sidebar-item">
              <Select label="Priority" error={errors.priority?.message} {...register('priority')}>
                <option value="LOW">Low</option>
                <option value="MEDIUM">Medium</option>
                <option value="HIGH">High</option>
              </Select>
            </div>
            <div className="task-details__sidebar-item">{assigneeSelect}</div>
            <div className="task-details__sidebar-item">
              <TextField
                label="Due date"
                type="date"
                error={errors.dueDate?.message}
                {...register('dueDate')}
              />
            </div>
            <div className="task-details__sidebar-item">
              <span className="field__label">Created</span>
              <span className="task-details__sidebar-static">{formatDate(task.createdAt)}</span>
            </div>
          </aside>
        </div>

        <div className="task-details__footer">
          <button type="button" className="danger-link" onClick={handleDelete} disabled={isBusy}>
            Delete task
          </button>
          <div style={{ display: 'flex', gap: 8 }}>
            <Button type="button" variant="secondary" onClick={onClose}>
              Close
            </Button>
            <Button type="submit" isLoading={isBusy}>
              Save changes
            </Button>
          </div>
        </div>
      </form>
    </Modal>
  )
}
