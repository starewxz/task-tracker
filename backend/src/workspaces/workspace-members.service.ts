import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { WorkspaceRole } from '@prisma/client';
import { normalizeEmail } from '../common/utils/email';
import { PrismaService } from '../prisma/prisma.service';
import { WorkspaceAccessService } from './workspace-access.service';
import { AddWorkspaceMemberDto } from './dto/add-workspace-member.dto';
import { WorkspaceMemberResponseDto } from './dto/workspace-response.dto';
import { toWorkspaceMemberResponseDto } from './workspace.mapper';

@Injectable()
export class WorkspaceMembersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: WorkspaceAccessService,
  ) {}

  async addMember(
    workspaceId: string,
    requesterId: string,
    dto: AddWorkspaceMemberDto,
  ): Promise<WorkspaceMemberResponseDto> {
    await this.access.requireOwner(workspaceId, requesterId);

    const email = normalizeEmail(dto.email);
    const targetUser = await this.prisma.user.findUnique({ where: { email } });
    if (!targetUser) {
      throw new NotFoundException('User not found');
    }

    const existing = await this.prisma.workspaceMember.findUnique({
      where: { workspaceId_userId: { workspaceId, userId: targetUser.id } },
    });
    if (existing) {
      throw new ConflictException('User is already a member of this workspace');
    }

    const member = await this.prisma.workspaceMember.create({
      data: { workspaceId, userId: targetUser.id, role: WorkspaceRole.MEMBER },
      include: { user: true },
    });

    return toWorkspaceMemberResponseDto(member);
  }

  async listMembers(
    workspaceId: string,
    requesterId: string,
  ): Promise<WorkspaceMemberResponseDto[]> {
    await this.access.requireMember(workspaceId, requesterId);

    const members = await this.prisma.workspaceMember.findMany({
      where: { workspaceId },
      include: { user: true },
      orderBy: { createdAt: 'asc' },
    });

    return members.map(toWorkspaceMemberResponseDto);
  }

  async removeMember(
    workspaceId: string,
    requesterId: string,
    targetUserId: string,
  ): Promise<void> {
    await this.access.requireOwner(workspaceId, requesterId);

    if (targetUserId === requesterId) {
      throw new ForbiddenException('Owners cannot remove themselves from the workspace');
    }

    const membership = await this.prisma.workspaceMember.findUnique({
      where: { workspaceId_userId: { workspaceId, userId: targetUserId } },
    });
    if (!membership) {
      throw new NotFoundException('Membership not found');
    }

    await this.prisma.workspaceMember.delete({ where: { id: membership.id } });
  }
}
