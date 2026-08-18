import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { TaskPriority, TaskStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { WorkspaceAccessService } from '../workspaces/workspace-access.service';
import { TasksService } from './tasks.service';

const NOW = new Date('2026-01-01T00:00:00.000Z');

const workspace = {
  id: 'workspace-1',
  name: 'Acme',
  ownerId: 'owner-1',
  createdAt: NOW,
  updatedAt: NOW,
};

const ownerMembership = {
  id: 'member-owner',
  workspaceId: workspace.id,
  userId: 'owner-1',
  role: 'OWNER',
  createdAt: NOW,
};

const project = {
  id: 'project-1',
  workspaceId: workspace.id,
};

const task = {
  id: 'task-1',
  projectId: project.id,
  title: 'Implement authentication',
  description: 'Finish JWT authentication',
  status: 'TODO',
  priority: 'MEDIUM',
  creatorId: 'owner-1',
  assigneeId: null,
  dueDate: null,
  createdAt: NOW,
  updatedAt: NOW,
};

function createTxMock() {
  return {
    task: { update: jest.fn() },
    taskHistory: { createMany: jest.fn() },
  };
}

function createPrismaMock() {
  const tx = createTxMock();
  return {
    project: { findUnique: jest.fn() },
    task: {
      create: jest.fn(),
      findMany: jest.fn(),
      findFirst: jest.fn(),
      count: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    },
    taskHistory: { createMany: jest.fn() },
    workspaceMember: { findUnique: jest.fn() },
    // Array form (findAll: [findMany, count]) resolves both promises;
    // callback form (update) invokes the callback with the `tx` mock.
    $transaction: jest.fn(async (arg: unknown) => {
      if (Array.isArray(arg)) {
        return Promise.all(arg);
      }
      return (arg as (tx: ReturnType<typeof createTxMock>) => unknown)(tx);
    }),
    __tx: tx,
  };
}

function createAccessMock() {
  return {
    requireMember: jest.fn(),
    requireOwner: jest.fn(),
  };
}

function createRealtimeMock() {
  return { emitTaskUpdated: jest.fn() };
}

describe('TasksService', () => {
  let service: TasksService;
  let prisma: ReturnType<typeof createPrismaMock>;
  let access: ReturnType<typeof createAccessMock>;
  let realtime: ReturnType<typeof createRealtimeMock>;

  beforeEach(async () => {
    prisma = createPrismaMock();
    access = createAccessMock();
    realtime = createRealtimeMock();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        TasksService,
        { provide: PrismaService, useValue: prisma },
        { provide: WorkspaceAccessService, useValue: access },
        { provide: RealtimeGateway, useValue: realtime },
      ],
    }).compile();

    service = module.get(TasksService);
  });

  describe('create', () => {
    it('returns 404 when the project does not exist, before checking access', async () => {
      prisma.project.findUnique.mockResolvedValue(null);

      await expect(
        service.create('missing-project', 'owner-1', { title: 'New task' }),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(access.requireMember).not.toHaveBeenCalled();
      expect(prisma.task.create).not.toHaveBeenCalled();
    });

    it('rejects a non-member with 403 and never touches the DB', async () => {
      prisma.project.findUnique.mockResolvedValue({ workspaceId: workspace.id });
      access.requireMember.mockRejectedValue(new ForbiddenException());

      await expect(
        service.create(project.id, 'stranger', { title: 'New task' }),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(prisma.task.create).not.toHaveBeenCalled();
    });

    it('lets a MEMBER create a task, taking creatorId from the authenticated user', async () => {
      prisma.project.findUnique.mockResolvedValue({ workspaceId: workspace.id });
      access.requireMember.mockResolvedValue({ workspace, membership: { role: 'MEMBER' } });
      prisma.task.create.mockResolvedValue(task);

      const result = await service.create(project.id, 'member-1', { title: task.title });

      expect(prisma.task.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ projectId: project.id, creatorId: 'member-1' }),
        }),
      );
      expect(result).toMatchObject({ id: task.id });
    });

    it('lets the OWNER create a task too', async () => {
      prisma.project.findUnique.mockResolvedValue({ workspaceId: workspace.id });
      access.requireMember.mockResolvedValue({ workspace, membership: ownerMembership });
      prisma.task.create.mockResolvedValue(task);

      await service.create(project.id, 'owner-1', { title: task.title });

      expect(prisma.task.create).toHaveBeenCalledWith(
        expect.objectContaining({ data: expect.objectContaining({ creatorId: 'owner-1' }) }),
      );
    });

    it('rejects an assignee who is not a member of the workspace', async () => {
      prisma.project.findUnique.mockResolvedValue({ workspaceId: workspace.id });
      access.requireMember.mockResolvedValue({ workspace, membership: { role: 'MEMBER' } });
      prisma.workspaceMember.findUnique.mockResolvedValue(null);

      await expect(
        service.create(project.id, 'member-1', {
          title: task.title,
          assigneeId: 'outsider-user',
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.task.create).not.toHaveBeenCalled();
    });

    it('accepts an assignee who is a member of the same workspace', async () => {
      prisma.project.findUnique.mockResolvedValue({ workspaceId: workspace.id });
      access.requireMember.mockResolvedValue({ workspace, membership: { role: 'MEMBER' } });
      prisma.workspaceMember.findUnique.mockResolvedValue({ id: 'member-2' });
      prisma.task.create.mockResolvedValue({ ...task, assigneeId: 'member-2-user' });

      await service.create(project.id, 'member-1', {
        title: task.title,
        assigneeId: 'member-2-user',
      });

      expect(prisma.workspaceMember.findUnique).toHaveBeenCalledWith({
        where: { workspaceId_userId: { workspaceId: workspace.id, userId: 'member-2-user' } },
      });
      expect(prisma.task.create).toHaveBeenCalled();
    });
  });

  describe('findAll', () => {
    it('rejects a non-member with the 403/404 raised along the access chain', async () => {
      prisma.project.findUnique.mockResolvedValue(null);

      await expect(service.findAll('missing-project', 'stranger', {})).rejects.toBeInstanceOf(
        NotFoundException,
      );
      expect(prisma.task.findMany).not.toHaveBeenCalled();
    });

    it('lets a MEMBER list tasks filtered by projectId, with default pagination', async () => {
      prisma.project.findUnique.mockResolvedValue({ workspaceId: workspace.id });
      access.requireMember.mockResolvedValue({ workspace, membership: { role: 'MEMBER' } });
      prisma.task.findMany.mockResolvedValue([task]);
      prisma.task.count.mockResolvedValue(1);

      const result = await service.findAll(project.id, 'member-1', {});

      expect(prisma.task.findMany).toHaveBeenCalledWith({
        where: { projectId: project.id },
        orderBy: { createdAt: 'desc' },
        skip: 0,
        take: 20,
      });
      expect(prisma.task.count).toHaveBeenCalledWith({ where: { projectId: project.id } });
      expect(result).toEqual({
        data: [expect.objectContaining({ id: task.id })],
        meta: { page: 1, limit: 20, total: 1, totalPages: 1 },
      });
    });

    it('applies status/priority/assigneeId filters at the database level (never in JS)', async () => {
      prisma.project.findUnique.mockResolvedValue({ workspaceId: workspace.id });
      access.requireMember.mockResolvedValue({ workspace, membership: { role: 'MEMBER' } });
      prisma.task.findMany.mockResolvedValue([]);
      prisma.task.count.mockResolvedValue(0);

      await service.findAll(project.id, 'member-1', {
        status: TaskStatus.IN_PROGRESS,
        priority: TaskPriority.HIGH,
        assigneeId: 'user-2',
      });

      expect(prisma.task.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            projectId: project.id,
            status: TaskStatus.IN_PROGRESS,
            priority: TaskPriority.HIGH,
            assigneeId: 'user-2',
          },
        }),
      );
      expect(prisma.task.count).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            projectId: project.id,
            status: TaskStatus.IN_PROGRESS,
            priority: TaskPriority.HIGH,
            assigneeId: 'user-2',
          },
        }),
      );
    });

    it('applies custom page/limit as skip/take and computes totalPages correctly', async () => {
      prisma.project.findUnique.mockResolvedValue({ workspaceId: workspace.id });
      access.requireMember.mockResolvedValue({ workspace, membership: { role: 'MEMBER' } });
      prisma.task.findMany.mockResolvedValue([]);
      prisma.task.count.mockResolvedValue(45);

      const result = await service.findAll(project.id, 'member-1', { page: 2, limit: 10 });

      expect(prisma.task.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ skip: 10, take: 10 }),
      );
      expect(result.meta).toEqual({ page: 2, limit: 10, total: 45, totalPages: 5 });
    });

    it('reports zero totalPages for an empty result set', async () => {
      prisma.project.findUnique.mockResolvedValue({ workspaceId: workspace.id });
      access.requireMember.mockResolvedValue({ workspace, membership: { role: 'MEMBER' } });
      prisma.task.findMany.mockResolvedValue([]);
      prisma.task.count.mockResolvedValue(0);

      const result = await service.findAll(project.id, 'member-1', {});

      expect(result.meta.totalPages).toBe(0);
    });
  });

  describe('findOne', () => {
    it('returns 404 for an unknown task id', async () => {
      prisma.project.findUnique.mockResolvedValue({ workspaceId: workspace.id });
      access.requireMember.mockResolvedValue({ workspace, membership: { role: 'MEMBER' } });
      prisma.task.findFirst.mockResolvedValue(null);

      await expect(service.findOne(project.id, 'missing-task', 'member-1')).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });

    it('returns 404 (not the other project’s data) when the task belongs to a different project', async () => {
      prisma.project.findUnique.mockResolvedValue({ workspaceId: workspace.id });
      access.requireMember.mockResolvedValue({ workspace, membership: { role: 'MEMBER' } });
      prisma.task.findFirst.mockResolvedValue(null);

      await expect(
        service.findOne('project-A', 'task-from-project-B', 'member-1'),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.task.findFirst).toHaveBeenCalledWith({
        where: { id: 'task-from-project-B', projectId: 'project-A' },
      });
    });

    it('lets a MEMBER view a task belonging to the project', async () => {
      prisma.project.findUnique.mockResolvedValue({ workspaceId: workspace.id });
      access.requireMember.mockResolvedValue({ workspace, membership: { role: 'MEMBER' } });
      prisma.task.findFirst.mockResolvedValue(task);

      const result = await service.findOne(project.id, task.id, 'member-1');

      expect(result).toMatchObject({ id: task.id });
    });
  });

  describe('update', () => {
    it('lets a MEMBER update task fields inside a single transaction', async () => {
      prisma.project.findUnique.mockResolvedValue({ workspaceId: workspace.id });
      access.requireMember.mockResolvedValue({ workspace, membership: { role: 'MEMBER' } });
      prisma.task.findFirst.mockResolvedValue(task);
      prisma.__tx.task.update.mockResolvedValue({ ...task, status: 'IN_PROGRESS' });

      const result = await service.update(project.id, task.id, 'member-1', {
        status: TaskStatus.IN_PROGRESS,
      });

      expect(prisma.$transaction).toHaveBeenCalledTimes(1);
      expect(prisma.__tx.task.update).toHaveBeenCalledWith({
        where: { id: task.id },
        data: { status: 'IN_PROGRESS' },
      });
      expect(result.status).toBe('IN_PROGRESS');
    });

    it('records a history entry for a changed field, attributed to the authenticated user', async () => {
      prisma.project.findUnique.mockResolvedValue({ workspaceId: workspace.id });
      access.requireMember.mockResolvedValue({ workspace, membership: { role: 'MEMBER' } });
      prisma.task.findFirst.mockResolvedValue(task);
      prisma.__tx.task.update.mockResolvedValue({ ...task, status: 'IN_PROGRESS' });

      await service.update(project.id, task.id, 'member-1', { status: TaskStatus.IN_PROGRESS });

      expect(prisma.__tx.taskHistory.createMany).toHaveBeenCalledWith({
        data: [
          {
            taskId: task.id,
            userId: 'member-1',
            field: 'status',
            oldValue: 'TODO',
            newValue: 'IN_PROGRESS',
          },
        ],
      });
    });

    it('creates one history entry per changed field when several fields change at once', async () => {
      prisma.project.findUnique.mockResolvedValue({ workspaceId: workspace.id });
      access.requireMember.mockResolvedValue({ workspace, membership: { role: 'MEMBER' } });
      prisma.task.findFirst.mockResolvedValue(task);
      prisma.__tx.task.update.mockResolvedValue({
        ...task,
        status: 'IN_PROGRESS',
        priority: 'HIGH',
      });

      await service.update(project.id, task.id, 'member-1', {
        status: TaskStatus.IN_PROGRESS,
        priority: TaskPriority.HIGH,
      });

      expect(prisma.__tx.taskHistory.createMany).toHaveBeenCalledWith({
        data: [
          {
            taskId: task.id,
            userId: 'member-1',
            field: 'status',
            oldValue: 'TODO',
            newValue: 'IN_PROGRESS',
          },
          {
            taskId: task.id,
            userId: 'member-1',
            field: 'priority',
            oldValue: 'MEDIUM',
            newValue: 'HIGH',
          },
        ],
      });
    });

    it('does not create a history entry when the resent value matches the current one', async () => {
      prisma.project.findUnique.mockResolvedValue({ workspaceId: workspace.id });
      access.requireMember.mockResolvedValue({ workspace, membership: { role: 'MEMBER' } });
      prisma.task.findFirst.mockResolvedValue(task);
      prisma.__tx.task.update.mockResolvedValue(task);

      await service.update(project.id, task.id, 'member-1', { status: TaskStatus.TODO });

      expect(prisma.__tx.taskHistory.createMany).not.toHaveBeenCalled();
    });

    it('rolls back the whole update if history creation fails inside the transaction', async () => {
      prisma.project.findUnique.mockResolvedValue({ workspaceId: workspace.id });
      access.requireMember.mockResolvedValue({ workspace, membership: { role: 'MEMBER' } });
      prisma.task.findFirst.mockResolvedValue(task);
      prisma.__tx.task.update.mockResolvedValue({ ...task, status: 'IN_PROGRESS' });
      prisma.__tx.taskHistory.createMany.mockRejectedValue(new Error('db constraint violation'));

      await expect(
        service.update(project.id, task.id, 'member-1', { status: TaskStatus.IN_PROGRESS }),
      ).rejects.toThrow('db constraint violation');
      expect(realtime.emitTaskUpdated).not.toHaveBeenCalled();
    });

    it('emits task.updated to the project room when status changes, after the transaction commits', async () => {
      prisma.project.findUnique.mockResolvedValue({ workspaceId: workspace.id });
      access.requireMember.mockResolvedValue({ workspace, membership: { role: 'MEMBER' } });
      prisma.task.findFirst.mockResolvedValue(task);
      prisma.__tx.task.update.mockResolvedValue({ ...task, status: 'IN_PROGRESS' });

      await service.update(project.id, task.id, 'member-1', { status: TaskStatus.IN_PROGRESS });

      expect(realtime.emitTaskUpdated).toHaveBeenCalledWith({
        taskId: task.id,
        projectId: project.id,
        changes: { status: 'IN_PROGRESS' },
        updatedBy: 'member-1',
      });
    });

    it('emits task.updated when the assignee changes', async () => {
      prisma.project.findUnique.mockResolvedValue({ workspaceId: workspace.id });
      access.requireMember.mockResolvedValue({ workspace, membership: { role: 'MEMBER' } });
      prisma.task.findFirst.mockResolvedValue(task);
      prisma.workspaceMember.findUnique.mockResolvedValue({ id: 'membership-2' });
      prisma.__tx.task.update.mockResolvedValue({ ...task, assigneeId: 'member-2-user' });

      await service.update(project.id, task.id, 'member-1', { assigneeId: 'member-2-user' });

      expect(realtime.emitTaskUpdated).toHaveBeenCalledWith({
        taskId: task.id,
        projectId: project.id,
        changes: { assigneeId: 'member-2-user' },
        updatedBy: 'member-1',
      });
    });

    it('includes both fields when status and assignee change together', async () => {
      prisma.project.findUnique.mockResolvedValue({ workspaceId: workspace.id });
      access.requireMember.mockResolvedValue({ workspace, membership: { role: 'MEMBER' } });
      prisma.task.findFirst.mockResolvedValue(task);
      prisma.workspaceMember.findUnique.mockResolvedValue({ id: 'membership-2' });
      prisma.__tx.task.update.mockResolvedValue({
        ...task,
        status: 'DONE',
        assigneeId: 'member-2-user',
      });

      await service.update(project.id, task.id, 'member-1', {
        status: TaskStatus.DONE,
        assigneeId: 'member-2-user',
      });

      expect(realtime.emitTaskUpdated).toHaveBeenCalledWith({
        taskId: task.id,
        projectId: project.id,
        changes: { status: 'DONE', assigneeId: 'member-2-user' },
        updatedBy: 'member-1',
      });
    });

    it('does not emit when only non-realtime fields (e.g. title) change', async () => {
      prisma.project.findUnique.mockResolvedValue({ workspaceId: workspace.id });
      access.requireMember.mockResolvedValue({ workspace, membership: { role: 'MEMBER' } });
      prisma.task.findFirst.mockResolvedValue(task);
      prisma.__tx.task.update.mockResolvedValue({ ...task, title: 'New title' });

      await service.update(project.id, task.id, 'member-1', { title: 'New title' });

      expect(realtime.emitTaskUpdated).not.toHaveBeenCalled();
    });

    it('does not emit when the resent status matches the current one', async () => {
      prisma.project.findUnique.mockResolvedValue({ workspaceId: workspace.id });
      access.requireMember.mockResolvedValue({ workspace, membership: { role: 'MEMBER' } });
      prisma.task.findFirst.mockResolvedValue(task);
      prisma.__tx.task.update.mockResolvedValue(task);

      await service.update(project.id, task.id, 'member-1', { status: TaskStatus.TODO });

      expect(realtime.emitTaskUpdated).not.toHaveBeenCalled();
    });

    it('rejects a non-member with 403 and never opens a transaction', async () => {
      prisma.project.findUnique.mockResolvedValue({ workspaceId: workspace.id });
      access.requireMember.mockRejectedValue(new ForbiddenException());

      await expect(
        service.update(project.id, task.id, 'stranger', { title: 'Hijacked' }),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('returns 404 when the task does not belong to this project', async () => {
      prisma.project.findUnique.mockResolvedValue({ workspaceId: workspace.id });
      access.requireMember.mockResolvedValue({ workspace, membership: { role: 'MEMBER' } });
      prisma.task.findFirst.mockResolvedValue(null);

      await expect(
        service.update(project.id, 'missing-task', 'member-1', { title: 'New title' }),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('rejects reassigning to a user outside the workspace', async () => {
      prisma.project.findUnique.mockResolvedValue({ workspaceId: workspace.id });
      access.requireMember.mockResolvedValue({ workspace, membership: { role: 'MEMBER' } });
      prisma.task.findFirst.mockResolvedValue(task);
      prisma.workspaceMember.findUnique.mockResolvedValue(null);

      await expect(
        service.update(project.id, task.id, 'member-1', { assigneeId: 'outsider-user' }),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });
  });

  describe('remove', () => {
    it('rejects a MEMBER (non-owner) with 403 and never deletes the row', async () => {
      prisma.project.findUnique.mockResolvedValue({ workspaceId: workspace.id });
      access.requireOwner.mockRejectedValue(new ForbiddenException());

      await expect(service.remove(project.id, task.id, 'member-1')).rejects.toBeInstanceOf(
        ForbiddenException,
      );
      expect(prisma.task.delete).not.toHaveBeenCalled();
    });

    it('returns 404 when the task does not belong to this project', async () => {
      prisma.project.findUnique.mockResolvedValue({ workspaceId: workspace.id });
      access.requireOwner.mockResolvedValue({ workspace, membership: ownerMembership });
      prisma.task.findFirst.mockResolvedValue(null);

      await expect(service.remove(project.id, 'missing-task', 'owner-1')).rejects.toBeInstanceOf(
        NotFoundException,
      );
      expect(prisma.task.delete).not.toHaveBeenCalled();
    });

    it('lets the OWNER delete a task belonging to the project', async () => {
      prisma.project.findUnique.mockResolvedValue({ workspaceId: workspace.id });
      access.requireOwner.mockResolvedValue({ workspace, membership: ownerMembership });
      prisma.task.findFirst.mockResolvedValue(task);

      await service.remove(project.id, task.id, 'owner-1');

      expect(prisma.task.delete).toHaveBeenCalledWith({ where: { id: task.id } });
    });
  });
});
