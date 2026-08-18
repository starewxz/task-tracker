import { ForbiddenException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { WorkspaceRole } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { WorkspaceAccessService } from './workspace-access.service';
import { WorkspacesService } from './workspaces.service';

const NOW = new Date('2026-01-01T00:00:00.000Z');

const workspace = {
  id: 'workspace-1',
  name: 'Acme',
  ownerId: 'owner-1',
  createdAt: NOW,
  updatedAt: NOW,
};

function createTxMock() {
  return {
    workspace: { create: jest.fn() },
    workspaceMember: { create: jest.fn() },
  };
}

function createPrismaMock() {
  const tx = createTxMock();
  return {
    $transaction: jest.fn(async (callback: (tx: ReturnType<typeof createTxMock>) => unknown) =>
      callback(tx),
    ),
    workspace: {
      update: jest.fn(),
      delete: jest.fn(),
    },
    workspaceMember: {
      findMany: jest.fn(),
    },
    __tx: tx,
  };
}

function createAccessMock() {
  return {
    requireMember: jest.fn(),
    requireOwner: jest.fn(),
  };
}

describe('WorkspacesService', () => {
  let service: WorkspacesService;
  let prisma: ReturnType<typeof createPrismaMock>;
  let access: ReturnType<typeof createAccessMock>;

  beforeEach(async () => {
    prisma = createPrismaMock();
    access = createAccessMock();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        WorkspacesService,
        { provide: PrismaService, useValue: prisma },
        { provide: WorkspaceAccessService, useValue: access },
      ],
    }).compile();

    service = module.get(WorkspacesService);
  });

  describe('create', () => {
    it('creates the workspace and an OWNER membership for the caller, atomically', async () => {
      prisma.__tx.workspace.create.mockResolvedValue(workspace);
      prisma.__tx.workspaceMember.create.mockResolvedValue({
        id: 'member-1',
        workspaceId: workspace.id,
        userId: 'owner-1',
        role: WorkspaceRole.OWNER,
        createdAt: NOW,
      });

      const result = await service.create('owner-1', { name: 'Acme' });

      expect(prisma.$transaction).toHaveBeenCalledTimes(1);
      expect(prisma.__tx.workspace.create).toHaveBeenCalledWith({
        data: { name: 'Acme', ownerId: 'owner-1' },
      });
      expect(prisma.__tx.workspaceMember.create).toHaveBeenCalledWith({
        data: { workspaceId: workspace.id, userId: 'owner-1', role: WorkspaceRole.OWNER },
      });
      expect(result).toMatchObject({ id: workspace.id, name: 'Acme', role: WorkspaceRole.OWNER });
    });

    it('never lets the caller pick ownerId or role — only name is accepted as input', async () => {
      prisma.__tx.workspace.create.mockResolvedValue(workspace);
      prisma.__tx.workspaceMember.create.mockResolvedValue({});

      // The DTO type itself has no ownerId/role field; this asserts the
      // service also never derives them from anything but the caller id.
      await service.create('owner-1', { name: 'Acme' });

      expect(prisma.__tx.workspace.create).toHaveBeenCalledWith({
        data: { name: 'Acme', ownerId: 'owner-1' },
      });
    });
  });

  describe('findAll', () => {
    it('returns only workspaces the caller has a membership row in', async () => {
      prisma.workspaceMember.findMany.mockResolvedValue([{ role: WorkspaceRole.OWNER, workspace }]);

      const result = await service.findAll('owner-1');

      expect(prisma.workspaceMember.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { userId: 'owner-1' } }),
      );
      expect(result).toEqual([
        expect.objectContaining({ id: workspace.id, role: WorkspaceRole.OWNER }),
      ]);
    });
  });

  describe('update', () => {
    it('rejects a MEMBER (non-owner) with 403 and never touches the row', async () => {
      access.requireOwner.mockRejectedValue(new ForbiddenException());

      await expect(
        service.update(workspace.id, 'member-1', { name: 'New name' }),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(prisma.workspace.update).not.toHaveBeenCalled();
    });

    it('allows the OWNER to rename the workspace', async () => {
      access.requireOwner.mockResolvedValue({
        workspace,
        membership: { role: WorkspaceRole.OWNER },
      });
      prisma.workspace.update.mockResolvedValue({ ...workspace, name: 'New name' });

      const result = await service.update(workspace.id, 'owner-1', { name: 'New name' });

      expect(result.name).toBe('New name');
    });
  });

  describe('remove', () => {
    it('rejects a MEMBER (non-owner) with 403 and never deletes the row', async () => {
      access.requireOwner.mockRejectedValue(new ForbiddenException());

      await expect(service.remove(workspace.id, 'member-1')).rejects.toBeInstanceOf(
        ForbiddenException,
      );
      expect(prisma.workspace.delete).not.toHaveBeenCalled();
    });

    it('allows the OWNER to delete the workspace', async () => {
      access.requireOwner.mockResolvedValue({
        workspace,
        membership: { role: WorkspaceRole.OWNER },
      });
      prisma.workspace.delete.mockResolvedValue(workspace);

      await service.remove(workspace.id, 'owner-1');

      expect(prisma.workspace.delete).toHaveBeenCalledWith({ where: { id: workspace.id } });
    });
  });

  describe('findOne', () => {
    it('propagates the 403/404 raised by requireMember for non-members / missing workspaces', async () => {
      access.requireMember.mockRejectedValue(new ForbiddenException());

      await expect(service.findOne(workspace.id, 'stranger')).rejects.toBeInstanceOf(
        ForbiddenException,
      );
    });
  });
});
