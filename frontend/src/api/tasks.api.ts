import type { PaginatedResponse } from '../types/pagination'
import type { Task, TaskFilters, TaskPriority, TaskStatus } from '../types/task'
import { api } from './client'

export function listTasks(projectId: string, filters: TaskFilters = {}): Promise<PaginatedResponse<Task>> {
  return api
    .get<PaginatedResponse<Task>>(`/projects/${projectId}/tasks`, { params: filters })
    .then((res) => res.data)
}

export function getTask(projectId: string, taskId: string): Promise<Task> {
  return api.get<Task>(`/projects/${projectId}/tasks/${taskId}`).then((res) => res.data)
}

export interface CreateTaskInput {
  title: string
  description?: string
  status?: TaskStatus
  priority?: TaskPriority
  assigneeId?: string
  dueDate?: string
}

export type UpdateTaskInput = Partial<CreateTaskInput>

export function createTask(projectId: string, input: CreateTaskInput): Promise<Task> {
  return api.post<Task>(`/projects/${projectId}/tasks`, input).then((res) => res.data)
}

export function updateTask(projectId: string, taskId: string, input: UpdateTaskInput): Promise<Task> {
  return api.patch<Task>(`/projects/${projectId}/tasks/${taskId}`, input).then((res) => res.data)
}

export function deleteTask(projectId: string, taskId: string): Promise<void> {
  return api.delete(`/projects/${projectId}/tasks/${taskId}`).then(() => undefined)
}
