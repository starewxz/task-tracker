import type { Comment } from '../types/comment'
import { api } from './client'

export function listComments(taskId: string): Promise<Comment[]> {
  return api.get<Comment[]>(`/tasks/${taskId}/comments`).then((res) => res.data)
}

export function createComment(taskId: string, input: { content: string }): Promise<Comment> {
  return api.post<Comment>(`/tasks/${taskId}/comments`, input).then((res) => res.data)
}

export function updateComment(
  taskId: string,
  commentId: string,
  input: { content: string },
): Promise<Comment> {
  return api.patch<Comment>(`/tasks/${taskId}/comments/${commentId}`, input).then((res) => res.data)
}

export function deleteComment(taskId: string, commentId: string): Promise<void> {
  return api.delete(`/tasks/${taskId}/comments/${commentId}`).then(() => undefined)
}
