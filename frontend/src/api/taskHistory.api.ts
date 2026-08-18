import type { TaskHistoryEntry } from '../types/taskHistory'
import { api } from './client'

export function listTaskHistory(taskId: string): Promise<TaskHistoryEntry[]> {
  return api.get<TaskHistoryEntry[]>(`/tasks/${taskId}/history`).then((res) => res.data)
}
