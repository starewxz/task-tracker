export type TaskStatus = 'TODO' | 'IN_PROGRESS' | 'DONE'

export type TaskPriority = 'LOW' | 'MEDIUM' | 'HIGH'

export interface Task {
  id: string
  projectId: string
  title: string
  description: string | null
  status: TaskStatus
  priority: TaskPriority
  creatorId: string
  assigneeId: string | null
  dueDate: string | null
  createdAt: string
  updatedAt: string
}

/** Query params for GET /projects/:projectId/tasks. */
export interface TaskFilters {
  status?: TaskStatus
  priority?: TaskPriority
  assigneeId?: string
  page?: number
  limit?: number
}

/** Payload of the `task.updated` WebSocket event (see backend RealtimeGateway). */
export interface TaskUpdatedEvent {
  taskId: string
  projectId: string
  changes: Partial<{ status: TaskStatus; assigneeId: string | null }>
  updatedBy: string
}
