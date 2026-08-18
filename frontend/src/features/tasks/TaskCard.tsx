import { useDraggable } from '@dnd-kit/core'
import type { KeyboardEvent } from 'react'
import type { Task, TaskPriority } from '../../types/task'
import type { WorkspaceMember } from '../../types/workspace'

interface TaskCardProps {
  task: Task
  assignee: WorkspaceMember | undefined
  onOpen: () => void
}

const priorityClass: Record<TaskPriority, string> = {
  LOW: 'badge--priority-low',
  MEDIUM: 'badge--priority-medium',
  HIGH: 'badge--priority-high',
}

function formatDueDate(dueDate: string | null): string | null {
  if (!dueDate) {
    return null
  }
  return new Date(dueDate).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
}

export function TaskCard({ task, assignee, onOpen }: TaskCardProps) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({ id: task.id })

  const style = transform
    ? { transform: `translate3d(${transform.x}px, ${transform.y}px, 0)`, zIndex: 10 }
    : undefined

  const dueDateLabel = formatDueDate(task.dueDate)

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
      className={`task-card${isDragging ? ' task-card--dragging' : ''}`}
      onClick={onOpen}
      onKeyDown={handleKeyDown}
      {...listeners}
      {...attributes}
    >
      <p className="task-card__title">{task.title}</p>
      {task.description && <p className="task-card__description">{task.description}</p>}
      <div className="task-card__meta">
        <span className={`badge ${priorityClass[task.priority]}`}>{task.priority}</span>
        {assignee && <span>{assignee.name}</span>}
        {dueDateLabel && <span>Due {dueDateLabel}</span>}
      </div>
    </div>
  )
}
