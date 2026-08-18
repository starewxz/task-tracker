import { Injectable } from '@nestjs/common';
import { WorkspaceRole } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { WorkspaceAccessService } from './workspace-access.service';
import { CreateWorkspaceDto } from './dto/create-workspace.dto';
import { UpdateWorkspaceDto } from './dto/update-workspace.dto';
import { WorkspaceResponseDto } from './dto/workspace-response.dto';
import { toWorkspaceResponseDto } from './workspace.mapper';

@Injectable()
export class WorkspacesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: WorkspaceAccessService,
  ) {}

  /**
   * Creates the workspace and the creator's OWNER membership atomically —
   * a workspace must never exist without an owner membership row, and vice
   * versa. ownerId/role always come from the authenticated caller, never
   * from the request body.
   */
  async create(userId: string, dto: CreateWorkspaceDto): Promise<WorkspaceResponseDto> {
    const workspace = await this.prisma.$transaction(async (tx) => {
      const created = await tx.workspace.create({
        data: { name: dto.name, ownerId: userId },
      });
      await tx.workspaceMember.create({
        data: { workspaceId: created.id, userId, role: WorkspaceRole.OWNER },
      });
      return created;
    });

    return toWorkspaceResponseDto(workspace, WorkspaceRole.OWNER);
  }

  /**
   * Every workspace owner also holds an OWNER membership row (created in
   * `create`), so "owner or member" collapses to "has a membership row" —
   * no separate ownerId check needed.
   */
  async findAll(userId: string): Promise<WorkspaceResponseDto[]> {
    const memberships = await this.prisma.workspaceMember.findMany({
      where: { userId },
      include: { workspace: true },
      orderBy: { workspace: { createdAt: 'desc' } },
    });

    return memberships.map((m) => toWorkspaceResponseDto(m.workspace, m.role));
  }

  async findOne(workspaceId: string, userId: string): Promise<WorkspaceResponseDto> {
    const { workspace, membership } = await this.access.requireMember(workspaceId, userId);
    return toWorkspaceResponseDto(workspace, membership.role);
  }

  async update(
    workspaceId: string,
    userId: string,
    dto: UpdateWorkspaceDto,
  ): Promise<WorkspaceResponseDto> {
    const { membership } = await this.access.requireOwner(workspaceId, userId);

    const workspace = await this.prisma.workspace.update({
      where: { id: workspaceId },
      data: { name: dto.name },
    });

    return toWorkspaceResponseDto(workspace, membership.role);
  }

  /**
   * Members, projects, tasks, comments, and history all cascade from the
   * workspace via Prisma's onDelete: Cascade relations, so a single delete
   * here leaves no orphan records.
   */
  async remove(workspaceId: string, userId: string): Promise<void> {
    await this.access.requireOwner(workspaceId, userId);
    await this.prisma.workspace.delete({ where: { id: workspaceId } });
  }
}
