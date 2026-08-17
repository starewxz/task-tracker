import { Injectable } from '@nestjs/common';
import { Project } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class ProjectsService {
  constructor(private readonly prisma: PrismaService) {}

  findAllForWorkspace(workspaceId: string): Promise<Project[]> {
    return this.prisma.project.findMany({ where: { workspaceId } });
  }
}
