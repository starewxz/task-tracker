import { Injectable, NotFoundException } from '@nestjs/common';
import { Project } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { WorkspaceAccessService } from '../workspaces/workspace-access.service';
import { CreateProjectDto } from './dto/create-project.dto';
import { UpdateProjectDto } from './dto/update-project.dto';
import { ProjectResponseDto } from './dto/project-response.dto';
import { toProjectResponseDto } from './project.mapper';

@Injectable()
export class ProjectsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: WorkspaceAccessService,
  ) {}

  async create(
    workspaceId: string,
    userId: string,
    dto: CreateProjectDto,
  ): Promise<ProjectResponseDto> {
    await this.access.requireOwner(workspaceId, userId);

    const project = await this.prisma.project.create({
      data: { workspaceId, name: dto.name, description: dto.description },
    });

    return toProjectResponseDto(project);
  }

  async findAll(workspaceId: string, userId: string): Promise<ProjectResponseDto[]> {
    await this.access.requireMember(workspaceId, userId);

    const projects = await this.prisma.project.findMany({
      where: { workspaceId },
      orderBy: { createdAt: 'desc' },
    });

    return projects.map(toProjectResponseDto);
  }

  async findOne(
    workspaceId: string,
    projectId: string,
    userId: string,
  ): Promise<ProjectResponseDto> {
    await this.access.requireMember(workspaceId, userId);
    const project = await this.findInWorkspaceOrThrow(workspaceId, projectId);
    return toProjectResponseDto(project);
  }

  async update(
    workspaceId: string,
    projectId: string,
    userId: string,
    dto: UpdateProjectDto,
  ): Promise<ProjectResponseDto> {
    await this.access.requireOwner(workspaceId, userId);
    await this.findInWorkspaceOrThrow(workspaceId, projectId);

    const project = await this.prisma.project.update({
      where: { id: projectId },
      data: {
        ...(dto.name !== undefined && { name: dto.name }),
        ...(dto.description !== undefined && { description: dto.description }),
      },
    });

    return toProjectResponseDto(project);
  }

  async remove(workspaceId: string, projectId: string, userId: string): Promise<void> {
    await this.access.requireOwner(workspaceId, userId);
    await this.findInWorkspaceOrThrow(workspaceId, projectId);
    await this.prisma.project.delete({ where: { id: projectId } });
  }

  /**
   * Scopes the lookup to (id, workspaceId) together so a project that
   * exists but belongs to a different workspace resolves to the same 404
   * as one that doesn't exist at all — a caller can't use this to learn
   * that a given project id exists somewhere outside their workspace.
   */
  private async findInWorkspaceOrThrow(workspaceId: string, projectId: string): Promise<Project> {
    const project = await this.prisma.project.findFirst({
      where: { id: projectId, workspaceId },
    });
    if (!project) {
      throw new NotFoundException('Project not found');
    }
    return project;
  }
}
