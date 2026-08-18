import type { Workspace, WorkspaceMember } from '../types/workspace'
import { api } from './client'

export function listWorkspaces(): Promise<Workspace[]> {
  return api.get<Workspace[]>('/workspaces').then((res) => res.data)
}

export function getWorkspace(workspaceId: string): Promise<Workspace> {
  return api.get<Workspace>(`/workspaces/${workspaceId}`).then((res) => res.data)
}

export function createWorkspace(input: { name: string }): Promise<Workspace> {
  return api.post<Workspace>('/workspaces', input).then((res) => res.data)
}

export function updateWorkspace(workspaceId: string, input: { name: string }): Promise<Workspace> {
  return api.patch<Workspace>(`/workspaces/${workspaceId}`, input).then((res) => res.data)
}

export function deleteWorkspace(workspaceId: string): Promise<void> {
  return api.delete(`/workspaces/${workspaceId}`).then(() => undefined)
}

export function listWorkspaceMembers(workspaceId: string): Promise<WorkspaceMember[]> {
  return api.get<WorkspaceMember[]>(`/workspaces/${workspaceId}/members`).then((res) => res.data)
}

export function addWorkspaceMember(workspaceId: string, input: { email: string }): Promise<WorkspaceMember> {
  return api.post<WorkspaceMember>(`/workspaces/${workspaceId}/members`, input).then((res) => res.data)
}

export function removeWorkspaceMember(workspaceId: string, userId: string): Promise<void> {
  return api.delete(`/workspaces/${workspaceId}/members/${userId}`).then(() => undefined)
}
