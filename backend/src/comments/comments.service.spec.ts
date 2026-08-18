import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { PrismaService } from '../prisma/prisma.service';
import { TaskAccessService } from '../tasks/task-access.service';
import { WorkspaceAccessService } from '../workspaces/workspace-access.service';
import { CommentsService } from './comments.service';

const NOW = new Date('2026-01-01T00:00:00.000Z');

const author = {
  id: 'member-1',
  email: 'member@example.com',
  name: 'Member',
  passwordHash: 'hash',
  createdAt: NOW,
  updatedAt: NOW,
};

const comment = {
  id: 'comment-1',
  taskId: 'task-1',
  authorId: author.id,
  content: 'This looks good.',
  createdAt: NOW,
  updatedAt: NOW,
};

function createPrismaMock() {
  return {
    comment: {
      create: jest.fn(),
      findMany: jest.fn(),
      findFirst: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    },
  };
}

function createTaskAccessMock() {
  return { requireMember: jest.fn(), requireOwner: jest.fn() };
}

function createWorkspaceAccessMock() {
  return { requireMember: jest.fn(), requireOwner: jest.fn() };
}

describe('CommentsService', () => {
  let service: CommentsService;
  let prisma: ReturnType<typeof createPrismaMock>;
  let taskAccess: ReturnType<typeof createTaskAccessMock>;
  let workspaceAccess: ReturnType<typeof createWorkspaceAccessMock>;

  beforeEach(async () => {
    prisma = createPrismaMock();
    taskAccess = createTaskAccessMock();
    workspaceAccess = createWorkspaceAccessMock();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CommentsService,
        { provide: PrismaService, useValue: prisma },
        { provide: TaskAccessService, useValue: taskAccess },
        { provide: WorkspaceAccessService, useValue: workspaceAccess },
      ],
    }).compile();

    service = module.get(CommentsService);
  });

  describe('create', () => {
    it('rejects a non-member with the 403/404 raised by TaskAccessService', async () => {
      taskAccess.requireMember.mockRejectedValue(new ForbiddenException());

      await expect(service.create('task-1', 'stranger', { content: 'hi' })).rejects.toBeInstanceOf(
        ForbiddenException,
      );
      expect(prisma.comment.create).not.toHaveBeenCalled();
    });

    it('lets a MEMBER create a comment, taking authorId from the authenticated user', async () => {
      taskAccess.requireMember.mockResolvedValue({ workspaceId: 'workspace-1' });
      prisma.comment.create.mockResolvedValue({ ...comment, author });

      const result = await service.create('task-1', author.id, { content: comment.content });

      expect(prisma.comment.create).toHaveBeenCalledWith({
        data: { taskId: 'task-1', authorId: author.id, content: comment.content },
        include: { author: true },
      });
      expect(result.author).not.toHaveProperty('passwordHash');
    });
  });

  describe('findAll', () => {
    it('rejects a non-member with the 403/404 raised by TaskAccessService', async () => {
      taskAccess.requireMember.mockRejectedValue(new NotFoundException());

      await expect(service.findAll('missing-task', 'stranger')).rejects.toBeInstanceOf(
        NotFoundException,
      );
      expect(prisma.comment.findMany).not.toHaveBeenCalled();
    });

    it('lets a MEMBER list comments without exposing passwordHash', async () => {
      taskAccess.requireMember.mockResolvedValue({ workspaceId: 'workspace-1' });
      prisma.comment.findMany.mockResolvedValue([{ ...comment, author }]);

      const result = await service.findAll('task-1', 'member-2');

      expect(JSON.stringify(result)).not.toContain('hash');
    });
  });

  describe('update', () => {
    it('returns 404 when the comment does not belong to this task', async () => {
      taskAccess.requireMember.mockResolvedValue({ workspaceId: 'workspace-1' });
      prisma.comment.findFirst.mockResolvedValue(null);

      await expect(
        service.update('task-1', 'comment-from-another-task', author.id, { content: 'x' }),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.comment.update).not.toHaveBeenCalled();
    });

    it('lets the author update their own comment', async () => {
      taskAccess.requireMember.mockResolvedValue({ workspaceId: 'workspace-1' });
      prisma.comment.findFirst.mockResolvedValue(comment);
      prisma.comment.update.mockResolvedValue({ ...comment, content: 'edited', author });

      const result = await service.update('task-1', comment.id, author.id, { content: 'edited' });

      expect(workspaceAccess.requireOwner).not.toHaveBeenCalled();
      expect(result.content).toBe('edited');
    });

    it('rejects another MEMBER editing someone else’s comment', async () => {
      taskAccess.requireMember.mockResolvedValue({ workspaceId: 'workspace-1' });
      prisma.comment.findFirst.mockResolvedValue(comment);
      workspaceAccess.requireOwner.mockRejectedValue(new ForbiddenException());

      await expect(
        service.update('task-1', comment.id, 'other-member', { content: 'hijacked' }),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(prisma.comment.update).not.toHaveBeenCalled();
    });

    it('lets the OWNER update any comment, even one they did not author', async () => {
      taskAccess.requireMember.mockResolvedValue({ workspaceId: 'workspace-1' });
      prisma.comment.findFirst.mockResolvedValue(comment);
      workspaceAccess.requireOwner.mockResolvedValue({});
      prisma.comment.update.mockResolvedValue({ ...comment, content: 'moderated', author });

      const result = await service.update('task-1', comment.id, 'owner-1', {
        content: 'moderated',
      });

      expect(workspaceAccess.requireOwner).toHaveBeenCalledWith('workspace-1', 'owner-1');
      expect(result.content).toBe('moderated');
    });
  });

  describe('remove', () => {
    it('lets the author delete their own comment', async () => {
      taskAccess.requireMember.mockResolvedValue({ workspaceId: 'workspace-1' });
      prisma.comment.findFirst.mockResolvedValue(comment);

      await service.remove('task-1', comment.id, author.id);

      expect(prisma.comment.delete).toHaveBeenCalledWith({ where: { id: comment.id } });
    });

    it('rejects another MEMBER deleting someone else’s comment', async () => {
      taskAccess.requireMember.mockResolvedValue({ workspaceId: 'workspace-1' });
      prisma.comment.findFirst.mockResolvedValue(comment);
      workspaceAccess.requireOwner.mockRejectedValue(new ForbiddenException());

      await expect(service.remove('task-1', comment.id, 'other-member')).rejects.toBeInstanceOf(
        ForbiddenException,
      );
      expect(prisma.comment.delete).not.toHaveBeenCalled();
    });

    it('lets the OWNER delete any comment', async () => {
      taskAccess.requireMember.mockResolvedValue({ workspaceId: 'workspace-1' });
      prisma.comment.findFirst.mockResolvedValue(comment);
      workspaceAccess.requireOwner.mockResolvedValue({});

      await service.remove('task-1', comment.id, 'owner-1');

      expect(prisma.comment.delete).toHaveBeenCalledWith({ where: { id: comment.id } });
    });
  });
});
