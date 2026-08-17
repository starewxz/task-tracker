import { Injectable } from '@nestjs/common';
import { Task } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class TasksService {
  constructor(private readonly prisma: PrismaService) {}

  findAllForProject(projectId: string): Promise<Task[]> {
    return this.prisma.task.findMany({ where: { projectId } });
  }
}
