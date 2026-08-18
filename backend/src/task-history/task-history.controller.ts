import { Controller, Get, Param, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { AuthenticatedUser } from '../auth/types/authenticated-user';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { TaskHistoryResponseDto } from './dto/task-history-response.dto';
import { TaskHistoryService } from './task-history.service';

@ApiTags('task-history')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@ApiResponse({ status: 401, description: 'Missing or invalid access token' })
@Controller('tasks/:taskId/history')
export class TaskHistoryController {
  constructor(private readonly taskHistoryService: TaskHistoryService) {}

  @Get()
  @ApiOperation({ summary: "List a task's change history, newest first" })
  @ApiResponse({ status: 200, type: [TaskHistoryResponseDto] })
  @ApiResponse({ status: 403, description: 'Caller is not a member of this task’s workspace' })
  @ApiResponse({ status: 404, description: 'Task not found' })
  findAll(
    @CurrentUser() user: AuthenticatedUser,
    @Param('taskId') taskId: string,
  ): Promise<TaskHistoryResponseDto[]> {
    return this.taskHistoryService.findAll(taskId, user.id);
  }
}
