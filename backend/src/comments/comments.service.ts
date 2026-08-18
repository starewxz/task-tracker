import { Injectable, NotFoundException } from '@nestjs/common';
import { Comment } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { TaskAccessService } from '../tasks/task-access.service';
import { WorkspaceAccessService } from '../workspaces/workspace-access.service';
import { CreateCommentDto } from './dto/create-comment.dto';
import { UpdateCommentDto } from './dto/update-comment.dto';
import { CommentResponseDto } from './dto/comment-response.dto';
import { toCommentResponseDto } from './comment.mapper';

@Injectable()
export class CommentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly taskAccess: TaskAccessService,
    private readonly workspaceAccess: WorkspaceAccessService,
  ) {}

  async create(taskId: string, userId: string, dto: CreateCommentDto): Promise<CommentResponseDto> {
    await this.taskAccess.requireMember(taskId, userId);

    const comment = await this.prisma.comment.create({
      data: { taskId, authorId: userId, content: dto.content },
      include: { author: true },
    });

    return toCommentResponseDto(comment);
  }

  async findAll(taskId: string, userId: string): Promise<CommentResponseDto[]> {
    await this.taskAccess.requireMember(taskId, userId);

    const comments = await this.prisma.comment.findMany({
      where: { taskId },
      include: { author: true },
      orderBy: { createdAt: 'asc' },
    });

    return comments.map(toCommentResponseDto);
  }

  async update(
    taskId: string,
    commentId: string,
    userId: string,
    dto: UpdateCommentDto,
  ): Promise<CommentResponseDto> {
    const { workspaceId } = await this.taskAccess.requireMember(taskId, userId);
    const comment = await this.findInTaskOrThrow(taskId, commentId);
    await this.requireAuthorOrOwner(workspaceId, userId, comment.authorId);

    const updated = await this.prisma.comment.update({
      where: { id: commentId },
      data: { content: dto.content },
      include: { author: true },
    });

    return toCommentResponseDto(updated);
  }

  async remove(taskId: string, commentId: string, userId: string): Promise<void> {
    const { workspaceId } = await this.taskAccess.requireMember(taskId, userId);
    const comment = await this.findInTaskOrThrow(taskId, commentId);
    await this.requireAuthorOrOwner(workspaceId, userId, comment.authorId);

    await this.prisma.comment.delete({ where: { id: commentId } });
  }

  /**
   * Scopes the lookup to (id, taskId) together so a comment that exists but
   * belongs to a different task resolves to the same 404 as one that
   * doesn't exist — same IDOR-safe pattern used for tasks/projects.
   */
  private async findInTaskOrThrow(taskId: string, commentId: string): Promise<Comment> {
    const comment = await this.prisma.comment.findFirst({
      where: { id: commentId, taskId },
    });
    if (!comment) {
      throw new NotFoundException('Comment not found');
    }
    return comment;
  }

  /**
   * The author can always edit/delete their own comment; anyone else must
   * be the workspace OWNER. Comment ownership isn't a workspace-role
   * concept, so it's checked here rather than inside WorkspaceAccessService.
   */
  private async requireAuthorOrOwner(
    workspaceId: string,
    userId: string,
    authorId: string,
  ): Promise<void> {
    if (userId === authorId) {
      return;
    }
    await this.workspaceAccess.requireOwner(workspaceId, userId);
  }
}
