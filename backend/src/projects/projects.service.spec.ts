import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { PrismaService } from '../prisma/prisma.service';
import { WorkspaceAccessService } from '../workspaces/workspace-access.service';
import { ProjectsService } from './projects.service';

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
  name: 'Website Revamp',
  description: 'Q1 redesign',
  createdAt: NOW,
  updatedAt: NOW,
};

function createPrismaMock() {
  return {
    project: {
      create: jest.fn(),
      findMany: jest.fn(),
      findFirst: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    },
  };
}

function createAccessMock() {
  return {
    requireMember: jest.fn(),
    requireOwner: jest.fn(),
  };
}

describe('ProjectsService', () => {
  let service: ProjectsService;
  let prisma: ReturnType<typeof createPrismaMock>;
  let access: ReturnType<typeof createAccessMock>;

  beforeEach(async () => {
    prisma = createPrismaMock();
    access = createAccessMock();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ProjectsService,
        { provide: PrismaService, useValue: prisma },
        { provide: WorkspaceAccessService, useValue: access },
      ],
    }).compile();

    service = module.get(ProjectsService);
  });

  describe('create', () => {
    it('rejects a MEMBER (non-owner) with 403 and never touches the DB', async () => {
      access.requireOwner.mockRejectedValue(new ForbiddenException());

      await expect(
        service.create(workspace.id, 'member-1', { name: 'New Project' }),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(prisma.project.create).not.toHaveBeenCalled();
    });

    it('rejects a non-member with the 403/404 raised by requireOwner', async () => {
      access.requireOwner.mockRejectedValue(new ForbiddenException());

      await expect(
        service.create(workspace.id, 'stranger', { name: 'New Project' }),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(prisma.project.create).not.toHaveBeenCalled();
    });

    it('lets the OWNER create a project scoped to the route workspaceId', async () => {
      access.requireOwner.mockResolvedValue({ workspace, membership: ownerMembership });
      prisma.project.create.mockResolvedValue(project);

      const result = await service.create(workspace.id, 'owner-1', {
        name: project.name,
        description: project.description,
      });

      expect(prisma.project.create).toHaveBeenCalledWith({
        data: { workspaceId: workspace.id, name: project.name, description: project.description },
      });
      expect(result).toMatchObject({ id: project.id, workspaceId: workspace.id });
    });
  });

  describe('findAll', () => {
    it('rejects a non-member with the 403/404 raised by requireMember', async () => {
      access.requireMember.mockRejectedValue(new ForbiddenException());

      await expect(service.findAll(workspace.id, 'stranger')).rejects.toBeInstanceOf(
        ForbiddenException,
      );
      expect(prisma.project.findMany).not.toHaveBeenCalled();
    });

    it('lets a MEMBER list projects filtered by workspaceId', async () => {
      access.requireMember.mockResolvedValue({ workspace, membership: { role: 'MEMBER' } });
      prisma.project.findMany.mockResolvedValue([project]);

      const result = await service.findAll(workspace.id, 'member-1');

      expect(prisma.project.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { workspaceId: workspace.id } }),
      );
      expect(result).toEqual([expect.objectContaining({ id: project.id })]);
    });

    it('lets the OWNER list projects too', async () => {
      access.requireMember.mockResolvedValue({ workspace, membership: ownerMembership });
      prisma.project.findMany.mockResolvedValue([project]);

      const result = await service.findAll(workspace.id, 'owner-1');

      expect(result).toHaveLength(1);
    });
  });

  describe('findOne', () => {
    it('rejects a non-member with the 403/404 raised by requireMember, before touching the project', async () => {
      access.requireMember.mockRejectedValue(new ForbiddenException());

      await expect(service.findOne(workspace.id, project.id, 'stranger')).rejects.toBeInstanceOf(
        ForbiddenException,
      );
      expect(prisma.project.findFirst).not.toHaveBeenCalled();
    });

    it('lets a MEMBER view a project belonging to the workspace', async () => {
      access.requireMember.mockResolvedValue({ workspace, membership: { role: 'MEMBER' } });
      prisma.project.findFirst.mockResolvedValue(project);

      const result = await service.findOne(workspace.id, project.id, 'member-1');

      expect(prisma.project.findFirst).toHaveBeenCalledWith({
        where: { id: project.id, workspaceId: workspace.id },
      });
      expect(result).toMatchObject({ id: project.id });
    });

    it('returns 404 for an unknown project id', async () => {
      access.requireMember.mockResolvedValue({ workspace, membership: { role: 'MEMBER' } });
      prisma.project.findFirst.mockResolvedValue(null);

      await expect(service.findOne(workspace.id, 'missing', 'member-1')).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });

    it('returns 404 (not the other workspace’s data) when the project belongs to a different workspace', async () => {
      // Caller is a genuine member of `workspace-2`; the project lives in workspace-1.
      // The scoped findFirst({id, workspaceId}) query returns null, so this can't
      // leak that project-1 exists elsewhere.
      access.requireMember.mockResolvedValue({
        workspace: { ...workspace, id: 'workspace-2' },
        membership: { role: 'MEMBER' },
      });
      prisma.project.findFirst.mockResolvedValue(null);

      await expect(service.findOne('workspace-2', project.id, 'member-1')).rejects.toBeInstanceOf(
        NotFoundException,
      );
      expect(prisma.project.findFirst).toHaveBeenCalledWith({
        where: { id: project.id, workspaceId: 'workspace-2' },
      });
    });
  });

  describe('update', () => {
    it('rejects a MEMBER (non-owner) with 403 and never updates the row', async () => {
      access.requireOwner.mockRejectedValue(new ForbiddenException());

      await expect(
        service.update(workspace.id, project.id, 'member-1', { name: 'Hijacked' }),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(prisma.project.update).not.toHaveBeenCalled();
    });

    it('returns 404 when the project does not belong to this workspace', async () => {
      access.requireOwner.mockResolvedValue({ workspace, membership: ownerMembership });
      prisma.project.findFirst.mockResolvedValue(null);

      await expect(
        service.update(workspace.id, 'missing', 'owner-1', { name: 'New name' }),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.project.update).not.toHaveBeenCalled();
    });

    it('lets the OWNER update name/description', async () => {
      access.requireOwner.mockResolvedValue({ workspace, membership: ownerMembership });
      prisma.project.findFirst.mockResolvedValue(project);
      prisma.project.update.mockResolvedValue({ ...project, name: 'New name' });

      const result = await service.update(workspace.id, project.id, 'owner-1', {
        name: 'New name',
      });

      expect(prisma.project.update).toHaveBeenCalledWith({
        where: { id: project.id },
        data: { name: 'New name' },
      });
      expect(result.name).toBe('New name');
    });
  });

  describe('remove', () => {
    it('rejects a MEMBER (non-owner) with 403 and never deletes the row', async () => {
      access.requireOwner.mockRejectedValue(new ForbiddenException());

      await expect(service.remove(workspace.id, project.id, 'member-1')).rejects.toBeInstanceOf(
        ForbiddenException,
      );
      expect(prisma.project.delete).not.toHaveBeenCalled();
    });

    it('returns 404 when the project does not belong to this workspace', async () => {
      access.requireOwner.mockResolvedValue({ workspace, membership: ownerMembership });
      prisma.project.findFirst.mockResolvedValue(null);

      await expect(service.remove(workspace.id, 'missing', 'owner-1')).rejects.toBeInstanceOf(
        NotFoundException,
      );
      expect(prisma.project.delete).not.toHaveBeenCalled();
    });

    it('lets the OWNER delete a project belonging to the workspace', async () => {
      access.requireOwner.mockResolvedValue({ workspace, membership: ownerMembership });
      prisma.project.findFirst.mockResolvedValue(project);

      await service.remove(workspace.id, project.id, 'owner-1');

      expect(prisma.project.delete).toHaveBeenCalledWith({ where: { id: project.id } });
    });
  });
});
