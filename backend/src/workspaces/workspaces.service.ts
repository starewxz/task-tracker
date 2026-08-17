import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

// Foundation only: workspace CRUD is implemented in a later stage.
@Injectable()
export class WorkspacesService {
  constructor(private readonly prisma: PrismaService) {}
}
