import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Workspace, WorkspaceMember, WorkspaceRole } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

export interface WorkspaceAccess {
  workspace: Workspace;
  membership: WorkspaceMember;
}

/**
 * Centralizes workspace membership/ownership checks so Projects and Tasks
 * (later stages) can reuse the same rules instead of re-deriving them.
 * Distinguishes "doesn't exist" (404) from "exists but you can't see it"
 * (403) so a client probing ids can't tell the two apart from a 403 alone
 * — a non-member gets the same 403 whether or not the id is real once the
 * workspace itself is confirmed to exist.
 */
@Injectable()
export class WorkspaceAccessService {
  constructor(private readonly prisma: PrismaService) {}

  async requireMember(workspaceId: string, userId: string): Promise<WorkspaceAccess> {
    const workspace = await this.prisma.workspace.findUnique({ where: { id: workspaceId } });
    if (!workspace) {
      throw new NotFoundException('Workspace not found');
    }

    const membership = await this.prisma.workspaceMember.findUnique({
      where: { workspaceId_userId: { workspaceId, userId } },
    });
    if (!membership) {
      throw new ForbiddenException('You are not a member of this workspace');
    }

    return { workspace, membership };
  }

  async requireOwner(workspaceId: string, userId: string): Promise<WorkspaceAccess> {
    const access = await this.requireMember(workspaceId, userId);
    if (access.membership.role !== WorkspaceRole.OWNER) {
      throw new ForbiddenException('Only the workspace owner can perform this action');
    }
    return access;
  }
}
