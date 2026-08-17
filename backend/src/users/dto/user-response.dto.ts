import { ApiProperty } from '@nestjs/swagger';

// Explicit response shape — never return a raw Prisma User (would leak
// passwordHash and other internal fields).
export class UserResponseDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  email!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty()
  createdAt!: Date;

  @ApiProperty()
  updatedAt!: Date;
}
