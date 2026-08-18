import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { TaskStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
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

function createPrismaMock() {
  return {
    project: { findUnique: jest.fn() },
    task: {
      create: jest.fn(),
      findMany: jest.fn(),
      findFirst: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    },
    workspaceMember: { findUnique: jest.fn() },
  };
}

function createAccessMock() {
  return {
    requireMember: jest.fn(),
    requireOwner: jest.fn(),
  };
}

describe('TasksService', () => {
  let service: TasksService;
  let prisma: ReturnType<typeof createPrismaMock>;
  let access: ReturnType<typeof createAccessMock>;

  beforeEach(async () => {
    prisma = createPrismaMock();
    access = createAccessMock();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        TasksService,
        { provide: PrismaService, useValue: prisma },
        { provide: WorkspaceAccessService, useValue: access },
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

      await expect(service.findAll('missing-project', 'stranger')).rejects.toBeInstanceOf(
        NotFoundException,
      );
      expect(prisma.task.findMany).not.toHaveBeenCalled();
    });

    it('lets a MEMBER list tasks filtered by projectId', async () => {
      prisma.project.findUnique.mockResolvedValue({ workspaceId: workspace.id });
      access.requireMember.mockResolvedValue({ workspace, membership: { role: 'MEMBER' } });
      prisma.task.findMany.mockResolvedValue([task]);

      const result = await service.findAll(project.id, 'member-1');

      expect(prisma.task.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { projectId: project.id } }),
      );
      expect(result).toEqual([expect.objectContaining({ id: task.id })]);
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
    it('lets a MEMBER update task fields', async () => {
      prisma.project.findUnique.mockResolvedValue({ workspaceId: workspace.id });
      access.requireMember.mockResolvedValue({ workspace, membership: { role: 'MEMBER' } });
      prisma.task.findFirst.mockResolvedValue(task);
      prisma.task.update.mockResolvedValue({ ...task, status: 'IN_PROGRESS' });

      const result = await service.update(project.id, task.id, 'member-1', {
        status: TaskStatus.IN_PROGRESS,
      });

      expect(prisma.task.update).toHaveBeenCalledWith({
        where: { id: task.id },
        data: { status: 'IN_PROGRESS' },
      });
      expect(result.status).toBe('IN_PROGRESS');
    });

    it('rejects a non-member with 403 and never updates the row', async () => {
      prisma.project.findUnique.mockResolvedValue({ workspaceId: workspace.id });
      access.requireMember.mockRejectedValue(new ForbiddenException());

      await expect(
        service.update(project.id, task.id, 'stranger', { title: 'Hijacked' }),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(prisma.task.update).not.toHaveBeenCalled();
    });

    it('returns 404 when the task does not belong to this project', async () => {
      prisma.project.findUnique.mockResolvedValue({ workspaceId: workspace.id });
      access.requireMember.mockResolvedValue({ workspace, membership: { role: 'MEMBER' } });
      prisma.task.findFirst.mockResolvedValue(null);

      await expect(
        service.update(project.id, 'missing-task', 'member-1', { title: 'New title' }),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.task.update).not.toHaveBeenCalled();
    });

    it('rejects reassigning to a user outside the workspace', async () => {
      prisma.project.findUnique.mockResolvedValue({ workspaceId: workspace.id });
      access.requireMember.mockResolvedValue({ workspace, membership: { role: 'MEMBER' } });
      prisma.task.findFirst.mockResolvedValue(task);
      prisma.workspaceMember.findUnique.mockResolvedValue(null);

      await expect(
        service.update(project.id, task.id, 'member-1', { assigneeId: 'outsider-user' }),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.task.update).not.toHaveBeenCalled();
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
