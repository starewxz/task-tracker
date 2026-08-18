import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { AuthenticatedUser } from '../auth/types/authenticated-user';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { CreateTaskDto } from './dto/create-task.dto';
import { UpdateTaskDto } from './dto/update-task.dto';
import { TaskResponseDto } from './dto/task-response.dto';
import { TaskListResponseDto } from './dto/task-list-response.dto';
import { TaskQueryDto } from './dto/task-query.dto';
import { TasksService } from './tasks.service';

@ApiTags('tasks')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@ApiResponse({ status: 401, description: 'Missing or invalid access token' })
@Controller('projects/:projectId/tasks')
export class TasksController {
  constructor(private readonly tasksService: TasksService) {}

  @Post()
  @ApiOperation({ summary: 'Create a task in the project (workspace OWNER or MEMBER)' })
  @ApiResponse({ status: 201, type: TaskResponseDto })
  @ApiResponse({
    status: 400,
    description: 'Validation failed, or assignee is not a workspace member',
  })
  @ApiResponse({ status: 403, description: 'Caller is not a member of this project’s workspace' })
  @ApiResponse({ status: 404, description: 'Project not found' })
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Param('projectId') projectId: string,
    @Body() dto: CreateTaskDto,
  ): Promise<TaskResponseDto> {
    return this.tasksService.create(projectId, user.id, dto);
  }

  @Get()
  @ApiOperation({
    summary: "List a project's tasks",
    description: 'Supports optional status/priority/assigneeId filters and page/limit pagination.',
  })
  @ApiResponse({ status: 200, type: TaskListResponseDto })
  @ApiResponse({ status: 400, description: 'Invalid filter or pagination query parameter' })
  @ApiResponse({ status: 403, description: 'Caller is not a member of this project’s workspace' })
  @ApiResponse({ status: 404, description: 'Project not found' })
  findAll(
    @CurrentUser() user: AuthenticatedUser,
    @Param('projectId') projectId: string,
    @Query() query: TaskQueryDto,
  ): Promise<TaskListResponseDto> {
    return this.tasksService.findAll(projectId, user.id, query);
  }

  @Get(':taskId')
  @ApiOperation({ summary: 'Get a task by id' })
  @ApiResponse({ status: 200, type: TaskResponseDto })
  @ApiResponse({ status: 403, description: 'Caller is not a member of this project’s workspace' })
  @ApiResponse({ status: 404, description: 'Project not found, or task not found in this project' })
  findOne(
    @CurrentUser() user: AuthenticatedUser,
    @Param('projectId') projectId: string,
    @Param('taskId') taskId: string,
  ): Promise<TaskResponseDto> {
    return this.tasksService.findOne(projectId, taskId, user.id);
  }

  @Patch(':taskId')
  @ApiOperation({ summary: 'Update a task (workspace OWNER or MEMBER)' })
  @ApiResponse({ status: 200, type: TaskResponseDto })
  @ApiResponse({
    status: 400,
    description: 'Validation failed, or assignee is not a workspace member',
  })
  @ApiResponse({ status: 403, description: 'Caller is not a member of this project’s workspace' })
  @ApiResponse({ status: 404, description: 'Project not found, or task not found in this project' })
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('projectId') projectId: string,
    @Param('taskId') taskId: string,
    @Body() dto: UpdateTaskDto,
  ): Promise<TaskResponseDto> {
    return this.tasksService.update(projectId, taskId, user.id, dto);
  }

  @Delete(':taskId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete a task (workspace OWNER only)' })
  @ApiResponse({ status: 204, description: 'Task deleted' })
  @ApiResponse({ status: 403, description: 'Caller is not the OWNER of this project’s workspace' })
  @ApiResponse({ status: 404, description: 'Project not found, or task not found in this project' })
  remove(
    @CurrentUser() user: AuthenticatedUser,
    @Param('projectId') projectId: string,
    @Param('taskId') taskId: string,
  ): Promise<void> {
    return this.tasksService.remove(projectId, taskId, user.id);
  }
}
