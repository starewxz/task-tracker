import { Task } from '@prisma/client';
import { TaskResponseDto } from './dto/task-response.dto';

export function toTaskResponseDto(task: Task): TaskResponseDto {
  return {
    id: task.id,
    projectId: task.projectId,
    title: task.title,
    description: task.description,
    status: task.status,
    priority: task.priority,
    creatorId: task.creatorId,
    assigneeId: task.assigneeId,
    dueDate: task.dueDate,
    createdAt: task.createdAt,
    updatedAt: task.updatedAt,
  };
}
