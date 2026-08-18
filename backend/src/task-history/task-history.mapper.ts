import { TaskHistory, User } from '@prisma/client';
import { TaskHistoryResponseDto } from './dto/task-history-response.dto';

export function toTaskHistoryResponseDto(
  entry: TaskHistory & { user: User },
): TaskHistoryResponseDto {
  return {
    id: entry.id,
    field: entry.field,
    oldValue: entry.oldValue,
    newValue: entry.newValue,
    user: {
      id: entry.user.id,
      name: entry.user.name,
      email: entry.user.email,
    },
    createdAt: entry.createdAt,
  };
}
