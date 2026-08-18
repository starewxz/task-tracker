import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, Task } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { RealtimeGateway, TaskUpdatedEvent } from '../realtime/realtime.gateway';
import { WorkspaceAccessService } from '../workspaces/workspace-access.service';
import { CreateTaskDto } from './dto/create-task.dto';
import { UpdateTaskDto } from './dto/update-task.dto';
import { TaskResponseDto } from './dto/task-response.dto';
import { TaskListResponseDto } from './dto/task-list-response.dto';
import { TaskQueryDto } from './dto/task-query.dto';
import { toTaskResponseDto } from './task.mapper';

type TrackedTaskField = 'title' | 'status' | 'priority' | 'assigneeId' | 'dueDate';

interface TaskHistoryChange {
  field: TrackedTaskField;
  oldValue: string | null;
  newValue: string | null;
}

@Injectable()
export class TasksService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: WorkspaceAccessService,
    private readonly realtime: RealtimeGateway,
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

  async findAll(
    projectId: string,
    userId: string,
    query: TaskQueryDto,
  ): Promise<TaskListResponseDto> {
    await this.requireProjectMember(projectId, userId);

    const page = query.page ?? 1;
    const limit = query.limit ?? 20;

    const where: Prisma.TaskWhereInput = {
      projectId,
      ...(query.status !== undefined && { status: query.status }),
      ...(query.priority !== undefined && { priority: query.priority }),
      ...(query.assigneeId !== undefined && { assigneeId: query.assigneeId }),
    };

    // Filtering happens in the WHERE clause (never in application code), and
    // findMany + count are batched into one round trip via $transaction.
    const [tasks, total] = await this.prisma.$transaction([
      this.prisma.task.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.task.count({ where }),
    ]);

    return {
      data: tasks.map(toTaskResponseDto),
      meta: { page, limit, total, totalPages: total > 0 ? Math.ceil(total / limit) : 0 },
    };
  }

  async findOne(projectId: string, taskId: string, userId: string): Promise<TaskResponseDto> {
    await this.requireProjectMember(projectId, userId);
    const task = await this.findInProjectOrThrow(projectId, taskId);
    return toTaskResponseDto(task);
  }

  /**
   * Fetches the current row before applying changes (rather than a raw
   * `...dto` spread) so the changed tracked fields can be diffed against
   * the new values and recorded as TaskHistory entries. The task update and
   * its history entries happen in one $transaction — if history creation
   * fails, the task update rolls back with it, so there's never a task
   * mutation left without its corresponding history trail.
   */
  async update(
    projectId: string,
    taskId: string,
    userId: string,
    dto: UpdateTaskDto,
  ): Promise<TaskResponseDto> {
    const workspaceId = await this.requireProjectMember(projectId, userId);
    const existing = await this.findInProjectOrThrow(projectId, taskId);

    if (dto.assigneeId !== undefined) {
      await this.requireAssigneeInWorkspace(workspaceId, dto.assigneeId);
    }

    const data = {
      ...(dto.title !== undefined && { title: dto.title }),
      ...(dto.description !== undefined && { description: dto.description }),
      ...(dto.status !== undefined && { status: dto.status }),
      ...(dto.priority !== undefined && { priority: dto.priority }),
      ...(dto.assigneeId !== undefined && { assigneeId: dto.assigneeId }),
      ...(dto.dueDate !== undefined && { dueDate: new Date(dto.dueDate) }),
    };
    const changes = this.computeHistoryChanges(existing, dto);

    const task = await this.prisma.$transaction(async (tx) => {
      const updated = await tx.task.update({ where: { id: taskId }, data });

      if (changes.length > 0) {
        await tx.taskHistory.createMany({
          data: changes.map((change) => ({
            taskId,
            userId,
            field: change.field,
            oldValue: change.oldValue,
            newValue: change.newValue,
          })),
        });
      }

      return updated;
    });

    // Fired only after the transaction commits, and only for the fields the
    // realtime feature cares about (status/assignee) — never inside the
    // transaction, since a broadcast is a side effect, not a DB write, and
    // must not influence whether the update is rolled back.
    this.emitRealtimeUpdateIfRelevant(projectId, task, userId, changes);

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

  /**
   * Only the fields explicitly present in the DTO are considered, and only
   * when the new value actually differs from the current one — an update
   * that re-sends the same status must not create a history entry.
   * Description isn't tracked; it's out of scope for this stage.
   */
  private computeHistoryChanges(existing: Task, dto: UpdateTaskDto): TaskHistoryChange[] {
    const changes: TaskHistoryChange[] = [];

    const track = (field: TrackedTaskField, oldValue: string | null, newValue: string | null) => {
      if (oldValue !== newValue) {
        changes.push({ field, oldValue, newValue });
      }
    };

    if (dto.title !== undefined) {
      track('title', existing.title, dto.title);
    }
    if (dto.status !== undefined) {
      track('status', existing.status, dto.status);
    }
    if (dto.priority !== undefined) {
      track('priority', existing.priority, dto.priority);
    }
    if (dto.assigneeId !== undefined) {
      track('assigneeId', existing.assigneeId, dto.assigneeId);
    }
    if (dto.dueDate !== undefined) {
      const oldDueDate = existing.dueDate ? existing.dueDate.toISOString() : null;
      track('dueDate', oldDueDate, new Date(dto.dueDate).toISOString());
    }

    return changes;
  }

  /**
   * Realtime updates are only required for status/assignee changes (per the
   * spec) — a title or dueDate edit doesn't broadcast. Uses the already-
   * computed `changes` list rather than re-diffing, and reads the final
   * persisted values off `task` so the payload always reflects what was
   * actually committed.
   */
  private emitRealtimeUpdateIfRelevant(
    projectId: string,
    task: Task,
    userId: string,
    changes: TaskHistoryChange[],
  ): void {
    const relevantFields = new Set(changes.map((change) => change.field));
    const payloadChanges: TaskUpdatedEvent['changes'] = {};

    if (relevantFields.has('status')) {
      payloadChanges.status = task.status;
    }
    if (relevantFields.has('assigneeId')) {
      payloadChanges.assigneeId = task.assigneeId;
    }

    if (Object.keys(payloadChanges).length === 0) {
      return;
    }

    this.realtime.emitTaskUpdated({
      taskId: task.id,
      projectId,
      changes: payloadChanges,
      updatedBy: userId,
    });
  }
}
