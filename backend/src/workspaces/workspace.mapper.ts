import { User, Workspace, WorkspaceMember, WorkspaceRole } from '@prisma/client';
import { WorkspaceMemberResponseDto, WorkspaceResponseDto } from './dto/workspace-response.dto';

export function toWorkspaceResponseDto(
  workspace: Workspace,
  role: WorkspaceRole,
): WorkspaceResponseDto {
  return {
    id: workspace.id,
    name: workspace.name,
    ownerId: workspace.ownerId,
    role,
    createdAt: workspace.createdAt,
    updatedAt: workspace.updatedAt,
  };
}

export function toWorkspaceMemberResponseDto(
  member: WorkspaceMember & { user: User },
): WorkspaceMemberResponseDto {
  return {
    id: member.id,
    userId: member.userId,
    name: member.user.name,
    email: member.user.email,
    role: member.role,
    createdAt: member.createdAt,
  };
}
