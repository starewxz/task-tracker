import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { PrismaService } from '../prisma/prisma.service';
import { WorkspaceAccessService } from '../workspaces/workspace-access.service';
import { TaskAccessService } from './task-access.service';

const NOW = new Date('2026-01-01T00:00:00.000Z');

const task = {
  id: 'task-1',
  projectId: 'project-1',
  title: 'Implement authentication',
  description: null,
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
    task: { findUnique: jest.fn() },
  };
}

function createWorkspaceAccessMock() {
  return {
    requireMember: jest.fn(),
    requireOwner: jest.fn(),
  };
}

describe('TaskAccessService', () => {
  let service: TaskAccessService;
  let prisma: ReturnType<typeof createPrismaMock>;
  let workspaceAccess: ReturnType<typeof createWorkspaceAccessMock>;

  beforeEach(async () => {
    prisma = createPrismaMock();
    workspaceAccess = createWorkspaceAccessMock();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        TaskAccessService,
        { provide: PrismaService, useValue: prisma },
        { provide: WorkspaceAccessService, useValue: workspaceAccess },
      ],
    }).compile();

    service = module.get(TaskAccessService);
  });

  describe('requireMember', () => {
    it('throws NotFoundException when the task does not exist', async () => {
      prisma.task.findUnique.mockResolvedValue(null);

      await expect(service.requireMember('missing', 'user-1')).rejects.toBeInstanceOf(
        NotFoundException,
      );
      expect(workspaceAccess.requireMember).not.toHaveBeenCalled();
    });

    it('resolves the workspace from task -> project and defers to WorkspaceAccessService', async () => {
      prisma.task.findUnique.mockResolvedValue({
        ...task,
        project: { workspaceId: 'workspace-1' },
      });
      workspaceAccess.requireMember.mockResolvedValue({});

      const result = await service.requireMember(task.id, 'user-1');

      expect(workspaceAccess.requireMember).toHaveBeenCalledWith('workspace-1', 'user-1');
      expect(result).toEqual({ task, workspaceId: 'workspace-1' });
    });

    it('propagates the 403 raised by WorkspaceAccessService for a non-member', async () => {
      prisma.task.findUnique.mockResolvedValue({
        ...task,
        project: { workspaceId: 'workspace-1' },
      });
      workspaceAccess.requireMember.mockRejectedValue(new ForbiddenException());

      await expect(service.requireMember(task.id, 'stranger')).rejects.toBeInstanceOf(
        ForbiddenException,
      );
    });
  });

  describe('requireOwner', () => {
    it('throws NotFoundException when the task does not exist', async () => {
      prisma.task.findUnique.mockResolvedValue(null);

      await expect(service.requireOwner('missing', 'user-1')).rejects.toBeInstanceOf(
        NotFoundException,
      );
      expect(workspaceAccess.requireOwner).not.toHaveBeenCalled();
    });

    it('propagates the 403 raised by WorkspaceAccessService for a non-owner', async () => {
      prisma.task.findUnique.mockResolvedValue({
        ...task,
        project: { workspaceId: 'workspace-1' },
      });
      workspaceAccess.requireOwner.mockRejectedValue(new ForbiddenException());

      await expect(service.requireOwner(task.id, 'member-1')).rejects.toBeInstanceOf(
        ForbiddenException,
      );
    });

    it('resolves for the OWNER', async () => {
      prisma.task.findUnique.mockResolvedValue({
        ...task,
        project: { workspaceId: 'workspace-1' },
      });
      workspaceAccess.requireOwner.mockResolvedValue({});

      const result = await service.requireOwner(task.id, 'owner-1');

      expect(result).toEqual({ task, workspaceId: 'workspace-1' });
    });
  });
});
