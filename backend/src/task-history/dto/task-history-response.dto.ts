import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

// Never expose passwordHash or other internal user fields.
export class TaskHistoryUserDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty()
  email!: string;
}

export class TaskHistoryResponseDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  field!: string;

  @ApiPropertyOptional({ nullable: true })
  oldValue!: string | null;

  @ApiPropertyOptional({ nullable: true })
  newValue!: string | null;

  @ApiProperty({ type: TaskHistoryUserDto })
  user!: TaskHistoryUserDto;

  @ApiProperty()
  createdAt!: Date;
}
