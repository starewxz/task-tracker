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
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { AuthenticatedUser } from '../auth/types/authenticated-user';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { CreateCommentDto } from './dto/create-comment.dto';
import { UpdateCommentDto } from './dto/update-comment.dto';
import { CommentResponseDto } from './dto/comment-response.dto';
import { CommentsService } from './comments.service';

@ApiTags('comments')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@ApiResponse({ status: 401, description: 'Missing or invalid access token' })
@Controller('tasks/:taskId/comments')
export class CommentsController {
  constructor(private readonly commentsService: CommentsService) {}

  @Post()
  @ApiOperation({ summary: 'Add a comment to a task (workspace OWNER or MEMBER)' })
  @ApiResponse({ status: 201, type: CommentResponseDto })
  @ApiResponse({ status: 400, description: 'Validation failed' })
  @ApiResponse({ status: 403, description: 'Caller is not a member of this task’s workspace' })
  @ApiResponse({ status: 404, description: 'Task not found' })
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Param('taskId') taskId: string,
    @Body() dto: CreateCommentDto,
  ): Promise<CommentResponseDto> {
    return this.commentsService.create(taskId, user.id, dto);
  }

  @Get()
  @ApiOperation({ summary: "List a task's comments" })
  @ApiResponse({ status: 200, type: [CommentResponseDto] })
  @ApiResponse({ status: 403, description: 'Caller is not a member of this task’s workspace' })
  @ApiResponse({ status: 404, description: 'Task not found' })
  findAll(
    @CurrentUser() user: AuthenticatedUser,
    @Param('taskId') taskId: string,
  ): Promise<CommentResponseDto[]> {
    return this.commentsService.findAll(taskId, user.id);
  }

  @Patch(':commentId')
  @ApiOperation({ summary: 'Update a comment (author, or workspace OWNER)' })
  @ApiResponse({ status: 200, type: CommentResponseDto })
  @ApiResponse({ status: 400, description: 'Validation failed' })
  @ApiResponse({
    status: 403,
    description: 'Caller is neither the comment author nor the workspace OWNER',
  })
  @ApiResponse({ status: 404, description: 'Task not found, or comment not found on this task' })
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('taskId') taskId: string,
    @Param('commentId') commentId: string,
    @Body() dto: UpdateCommentDto,
  ): Promise<CommentResponseDto> {
    return this.commentsService.update(taskId, commentId, user.id, dto);
  }

  @Delete(':commentId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete a comment (author, or workspace OWNER)' })
  @ApiResponse({ status: 204, description: 'Comment deleted' })
  @ApiResponse({
    status: 403,
    description: 'Caller is neither the comment author nor the workspace OWNER',
  })
  @ApiResponse({ status: 404, description: 'Task not found, or comment not found on this task' })
  remove(
    @CurrentUser() user: AuthenticatedUser,
    @Param('taskId') taskId: string,
    @Param('commentId') commentId: string,
  ): Promise<void> {
    return this.commentsService.remove(taskId, commentId, user.id);
  }
}
