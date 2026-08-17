import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

// Foundation only: task CRUD is implemented in a later stage.
@Injectable()
export class TasksService {
  constructor(private readonly prisma: PrismaService) {}
}
