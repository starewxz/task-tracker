import { Comment, User } from '@prisma/client';
import { CommentResponseDto } from './dto/comment-response.dto';

export function toCommentResponseDto(comment: Comment & { author: User }): CommentResponseDto {
  return {
    id: comment.id,
    taskId: comment.taskId,
    content: comment.content,
    author: {
      id: comment.author.id,
      name: comment.author.name,
      email: comment.author.email,
    },
    createdAt: comment.createdAt,
    updatedAt: comment.updatedAt,
  };
}
