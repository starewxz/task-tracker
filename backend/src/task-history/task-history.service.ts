import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { TaskAccessService } from '../tasks/task-access.service';
import { TaskHistoryResponseDto } from './dto/task-history-response.dto';
import { toTaskHistoryResponseDto } from './task-history.mapper';

@Injectable()
export class TaskHistoryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly taskAccess: TaskAccessService,
  ) {}

  async findAll(taskId: string, userId: string): Promise<TaskHistoryResponseDto[]> {
    await this.taskAccess.requireMember(taskId, userId);

    const entries = await this.prisma.taskHistory.findMany({
      where: { taskId },
      include: { user: true },
      orderBy: { createdAt: 'desc' },
    });

    return entries.map(toTaskHistoryResponseDto);
  }
}
