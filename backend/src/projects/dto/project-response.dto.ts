import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

// Explicit response shape — never return a raw Prisma Project.
export class ProjectResponseDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  workspaceId!: string;

  @ApiProperty()
  name!: string;

  @ApiPropertyOptional({ nullable: true })
  description!: string | null;

  @ApiProperty()
  createdAt!: Date;

  @ApiProperty()
  updatedAt!: Date;
}
