import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { Task } from '@prisma/client';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { IsUUID } from 'class-validator';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { TasksService } from './tasks.service';

class FindTasksQuery {
  @IsUUID()
  projectId!: string;
}

@ApiTags('tasks')
@ApiBearerAuth()
@Controller('tasks')
@UseGuards(JwtAuthGuard)
export class TasksController {
  constructor(private readonly tasksService: TasksService) {}

  @Get()
  @ApiOperation({ summary: 'List tasks for a project' })
  findAll(@Query() query: FindTasksQuery): Promise<Task[]> {
    return this.tasksService.findAllForProject(query.projectId);
  }
}
