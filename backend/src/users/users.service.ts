import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

// Foundation only: user lookup/profile logic is implemented in a later stage.
@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}
}
