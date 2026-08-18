import { z } from 'zod'

// Mirrors the backend's CreateTaskDto/UpdateTaskDto constraints so invalid
// input is caught client-side before a round trip.
export const taskSchema = z.object({
  title: z.string().min(1, 'Title is required').max(200, 'Title must be at most 200 characters'),
  description: z.string().max(5000, 'Description must be at most 5000 characters').optional(),
  status: z.enum(['TODO', 'IN_PROGRESS', 'DONE']),
  priority: z.enum(['LOW', 'MEDIUM', 'HIGH']),
  assigneeId: z.string().optional(),
  dueDate: z.string().optional(),
})

export type TaskFormInput = z.infer<typeof taskSchema>
