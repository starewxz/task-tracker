import { ApiProperty } from '@nestjs/swagger';
import { WorkspaceRole } from '@prisma/client';

// Explicit response shape — never return a raw Prisma Workspace/WorkspaceMember.
export class WorkspaceResponseDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty()
  ownerId!: string;

  @ApiProperty({
    enum: WorkspaceRole,
    description: "The authenticated user's role in this workspace",
  })
  role!: WorkspaceRole;

  @ApiProperty()
  createdAt!: Date;

  @ApiProperty()
  updatedAt!: Date;
}

export class WorkspaceMemberResponseDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  userId!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty()
  email!: string;

  @ApiProperty({ enum: WorkspaceRole })
  role!: WorkspaceRole;

  @ApiProperty()
  createdAt!: Date;
}
