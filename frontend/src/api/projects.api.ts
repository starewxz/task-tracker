import type { Project } from '../types/project'
import { api } from './client'

export function listProjects(workspaceId: string): Promise<Project[]> {
  return api.get<Project[]>(`/workspaces/${workspaceId}/projects`).then((res) => res.data)
}

export function getProject(workspaceId: string, projectId: string): Promise<Project> {
  return api.get<Project>(`/workspaces/${workspaceId}/projects/${projectId}`).then((res) => res.data)
}

export function createProject(
  workspaceId: string,
  input: { name: string; description?: string },
): Promise<Project> {
  return api.post<Project>(`/workspaces/${workspaceId}/projects`, input).then((res) => res.data)
}

export function updateProject(
  workspaceId: string,
  projectId: string,
  input: { name?: string; description?: string },
): Promise<Project> {
  return api
    .patch<Project>(`/workspaces/${workspaceId}/projects/${projectId}`, input)
    .then((res) => res.data)
}

export function deleteProject(workspaceId: string, projectId: string): Promise<void> {
  return api.delete(`/workspaces/${workspaceId}/projects/${projectId}`).then(() => undefined)
}
