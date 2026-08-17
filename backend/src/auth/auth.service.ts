import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

// Foundation only: registration/login/JWT logic is implemented in a later stage.
@Injectable()
export class AuthService {
  constructor(private readonly prisma: PrismaService) {}
}
