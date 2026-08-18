import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { PrismaService } from '../prisma/prisma.service';
import { TaskAccessService } from '../tasks/task-access.service';
import { TaskHistoryService } from './task-history.service';

const NOW = new Date('2026-01-01T00:00:00.000Z');

const user = {
  id: 'owner-1',
  email: 'owner@example.com',
  name: 'Owner',
  passwordHash: 'hash',
  createdAt: NOW,
  updatedAt: NOW,
};

const entry = {
  id: 'history-1',
  taskId: 'task-1',
  userId: user.id,
  field: 'status',
  oldValue: 'TODO',
  newValue: 'IN_PROGRESS',
  createdAt: NOW,
};

function createPrismaMock() {
  return {
    taskHistory: { findMany: jest.fn() },
  };
}

function createTaskAccessMock() {
  return { requireMember: jest.fn(), requireOwner: jest.fn() };
}

describe('TaskHistoryService', () => {
  let service: TaskHistoryService;
  let prisma: ReturnType<typeof createPrismaMock>;
  let taskAccess: ReturnType<typeof createTaskAccessMock>;

  beforeEach(async () => {
    prisma = createPrismaMock();
    taskAccess = createTaskAccessMock();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        TaskHistoryService,
        { provide: PrismaService, useValue: prisma },
        { provide: TaskAccessService, useValue: taskAccess },
      ],
    }).compile();

    service = module.get(TaskHistoryService);
  });

  it('rejects a non-member with the 403/404 raised by TaskAccessService', async () => {
    taskAccess.requireMember.mockRejectedValue(new ForbiddenException());

    await expect(service.findAll('task-1', 'stranger')).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.taskHistory.findMany).not.toHaveBeenCalled();
  });

  it('returns 404 when the task does not exist', async () => {
    taskAccess.requireMember.mockRejectedValue(new NotFoundException());

    await expect(service.findAll('missing-task', 'user-1')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('lets a workspace member view the task history, newest first, without exposing passwordHash', async () => {
    taskAccess.requireMember.mockResolvedValue({ workspaceId: 'workspace-1' });
    prisma.taskHistory.findMany.mockResolvedValue([{ ...entry, user }]);

    const result = await service.findAll('task-1', 'member-1');

    expect(prisma.taskHistory.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { taskId: 'task-1' }, orderBy: { createdAt: 'desc' } }),
    );
    expect(result).toHaveLength(1);
    expect(JSON.stringify(result)).not.toContain('hash');
  });
});
