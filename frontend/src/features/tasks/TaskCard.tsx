import { useDraggable } from '@dnd-kit/core'
import type { KeyboardEvent } from 'react'
import type { Task, TaskPriority } from '../../types/task'
import type { WorkspaceMember } from '../../types/workspace'

interface TaskCardProps {
  task: Task
  assignee: WorkspaceMember | undefined
  /** True while this task has an optimistic status move in flight. */
  isMoving?: boolean
  onOpen: () => void
}

const priorityClass: Record<TaskPriority, string> = {
  LOW: 'badge--priority-low',
  MEDIUM: 'badge--priority-medium',
  HIGH: 'badge--priority-high',
}

const priorityBarColor: Record<TaskPriority, string> = {
  LOW: 'var(--color-priority-low)',
  MEDIUM: 'var(--color-priority-medium)',
  HIGH: 'var(--color-priority-high)',
}

function initials(name: string): string {
  return name
    .split(' ')
    .map((part) => part[0])
    .filter(Boolean)
    .slice(0, 2)
    .join('')
    .toUpperCase()
}

function formatDueDate(dueDate: string | null): string | null {
  if (!dueDate) {
    return null
  }
  return new Date(dueDate).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
}

function isOverdue(task: Task): boolean {
  if (!task.dueDate || task.status === 'DONE') {
    return false
  }
  return new Date(task.dueDate).getTime() < Date.now()
}

export function TaskCard({ task, assignee, isMoving = false, onOpen }: TaskCardProps) {
  // Disabled while a move for this task is already in flight, so a second
  // drag can't start and race the first PATCH for the same task.
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({
    id: task.id,
    disabled: isMoving,
  })

  const style = transform
    ? { transform: `translate3d(${transform.x}px, ${transform.y}px, 0)`, zIndex: 10 }
    : undefined

  const dueDateLabel = formatDueDate(task.dueDate)
  const overdue = isOverdue(task)

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      onOpen()
    }
  }

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`task-card${isDragging ? ' task-card--dragging' : ''}${isMoving ? ' task-card--moving' : ''}`}
      aria-label={`Open task ${task.title}${isMoving ? ' (moving…)' : ''}`}
      aria-busy={isMoving}
      onClick={onOpen}
      onKeyDown={handleKeyDown}
      {...listeners}
      {...attributes}
    >
      <span className="task-card__priority-bar" style={{ background: priorityBarColor[task.priority] }} />
      <p className="task-card__title">{task.title}</p>
      {task.description && <p className="task-card__description">{task.description}</p>}
      <div className="task-card__meta">
        <div className="task-card__meta-left">
          <span className={`badge ${priorityClass[task.priority]}`}>{task.priority}</span>
          {dueDateLabel && (
            <span className={`task-card__due${overdue ? ' task-card__due--overdue' : ''}`}>
              {overdue ? 'Overdue ' : 'Due '}
              {dueDateLabel}
            </span>
          )}
        </div>
        {assignee && (
          <span className="avatar avatar--sm" title={assignee.name} aria-label={`Assigned to ${assignee.name}`}>
            {initials(assignee.name)}
          </span>
        )}
      </div>
    </div>
  )
}
