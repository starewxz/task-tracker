import { Injectable, NotFoundException } from '@nestjs/common';
import { Task } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { WorkspaceAccessService } from '../workspaces/workspace-access.service';

export interface TaskAccess {
  task: Task;
  workspaceId: string;
}

/**
 * Mirrors WorkspaceAccessService one level down: Comments and TaskHistory
 * only have a taskId (their routes aren't nested under :projectId), so they
 * need to resolve task -> project -> workspace before deferring to
 * WorkspaceAccessService for the actual permission decision. TasksService's
 * own routes already carry :projectId and don't need this.
 */
@Injectable()
export class TaskAccessService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly workspaceAccess: WorkspaceAccessService,
  ) {}

  async requireMember(taskId: string, userId: string): Promise<TaskAccess> {
    const { task, workspaceId } = await this.getTaskOrThrow(taskId);
    await this.workspaceAccess.requireMember(workspaceId, userId);
    return { task, workspaceId };
  }

  async requireOwner(taskId: string, userId: string): Promise<TaskAccess> {
    const { task, workspaceId } = await this.getTaskOrThrow(taskId);
    await this.workspaceAccess.requireOwner(workspaceId, userId);
    return { task, workspaceId };
  }

  private async getTaskOrThrow(taskId: string): Promise<TaskAccess> {
    const task = await this.prisma.task.findUnique({
      where: { id: taskId },
      include: { project: { select: { workspaceId: true } } },
    });
    if (!task) {
      throw new NotFoundException('Task not found');
    }
    const { project, ...rest } = task;
    return { task: rest, workspaceId: project.workspaceId };
  }
}
