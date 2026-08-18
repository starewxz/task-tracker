import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Task } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { WorkspaceAccessService } from '../workspaces/workspace-access.service';
import { CreateTaskDto } from './dto/create-task.dto';
import { UpdateTaskDto } from './dto/update-task.dto';
import { TaskResponseDto } from './dto/task-response.dto';
import { toTaskResponseDto } from './task.mapper';

@Injectable()
export class TasksService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: WorkspaceAccessService,
  ) {}

  async create(projectId: string, userId: string, dto: CreateTaskDto): Promise<TaskResponseDto> {
    const workspaceId = await this.requireProjectMember(projectId, userId);

    if (dto.assigneeId !== undefined) {
      await this.requireAssigneeInWorkspace(workspaceId, dto.assigneeId);
    }

    const task = await this.prisma.task.create({
      data: {
        projectId,
        creatorId: userId,
        title: dto.title,
        description: dto.description,
        status: dto.status,
        priority: dto.priority,
        assigneeId: dto.assigneeId,
        dueDate: dto.dueDate ? new Date(dto.dueDate) : undefined,
      },
    });

    return toTaskResponseDto(task);
  }

  async findAll(projectId: string, userId: string): Promise<TaskResponseDto[]> {
    await this.requireProjectMember(projectId, userId);

    const tasks = await this.prisma.task.findMany({
      where: { projectId },
      orderBy: { createdAt: 'desc' },
    });

    return tasks.map(toTaskResponseDto);
  }

  async findOne(projectId: string, taskId: string, userId: string): Promise<TaskResponseDto> {
    await this.requireProjectMember(projectId, userId);
    const task = await this.findInProjectOrThrow(projectId, taskId);
    return toTaskResponseDto(task);
  }

  /**
   * Fetches the current row before applying changes (rather than a raw
   * `...dto` spread) so a future TaskHistory stage can diff old vs. new
   * field values right here to record the transition.
   */
  async update(
    projectId: string,
    taskId: string,
    userId: string,
    dto: UpdateTaskDto,
  ): Promise<TaskResponseDto> {
    const workspaceId = await this.requireProjectMember(projectId, userId);
    await this.findInProjectOrThrow(projectId, taskId);

    if (dto.assigneeId !== undefined) {
      await this.requireAssigneeInWorkspace(workspaceId, dto.assigneeId);
    }

    const task = await this.prisma.task.update({
      where: { id: taskId },
      data: {
        ...(dto.title !== undefined && { title: dto.title }),
        ...(dto.description !== undefined && { description: dto.description }),
        ...(dto.status !== undefined && { status: dto.status }),
        ...(dto.priority !== undefined && { priority: dto.priority }),
        ...(dto.assigneeId !== undefined && { assigneeId: dto.assigneeId }),
        ...(dto.dueDate !== undefined && { dueDate: new Date(dto.dueDate) }),
      },
    });

    return toTaskResponseDto(task);
  }

  async remove(projectId: string, taskId: string, userId: string): Promise<void> {
    await this.requireProjectOwner(projectId, userId);
    await this.findInProjectOrThrow(projectId, taskId);
    await this.prisma.task.delete({ where: { id: taskId } });
  }

  private async requireProjectMember(projectId: string, userId: string): Promise<string> {
    const workspaceId = await this.resolveWorkspaceId(projectId);
    await this.access.requireMember(workspaceId, userId);
    return workspaceId;
  }

  private async requireProjectOwner(projectId: string, userId: string): Promise<string> {
    const workspaceId = await this.resolveWorkspaceId(projectId);
    await this.access.requireOwner(workspaceId, userId);
    return workspaceId;
  }

  private async resolveWorkspaceId(projectId: string): Promise<string> {
    const project = await this.prisma.project.findUnique({
      where: { id: projectId },
      select: { workspaceId: true },
    });
    if (!project) {
      throw new NotFoundException('Project not found');
    }
    return project.workspaceId;
  }

  /**
   * Scopes the lookup to (id, projectId) together so a task that exists but
   * belongs to a different project resolves to the same 404 as one that
   * doesn't exist at all — same IDOR-safe pattern ProjectsService uses for
   * (id, workspaceId).
   */
  private async findInProjectOrThrow(projectId: string, taskId: string): Promise<Task> {
    const task = await this.prisma.task.findFirst({
      where: { id: taskId, projectId },
    });
    if (!task) {
      throw new NotFoundException('Task not found');
    }
    return task;
  }

  private async requireAssigneeInWorkspace(workspaceId: string, assigneeId: string): Promise<void> {
    const membership = await this.prisma.workspaceMember.findUnique({
      where: { workspaceId_userId: { workspaceId, userId: assigneeId } },
    });
    if (!membership) {
      throw new BadRequestException('Assignee must be a member of this workspace');
    }
  }
}
