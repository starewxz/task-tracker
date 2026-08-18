export type WorkspaceRole = 'OWNER' | 'MEMBER'

export interface Workspace {
  id: string
  name: string
  ownerId: string
  /** The authenticated caller's role in this workspace. */
  role: WorkspaceRole
  createdAt: string
  updatedAt: string
}

export interface WorkspaceMember {
  id: string
  userId: string
  name: string
  email: string
  role: WorkspaceRole
  createdAt: string
}
