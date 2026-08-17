import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

// Foundation only: project CRUD is implemented in a later stage.
@Injectable()
export class ProjectsService {
  constructor(private readonly prisma: PrismaService) {}
}
