import { ApiProperty } from '@nestjs/swagger';
import { IsString, MaxLength, MinLength } from 'class-validator';

export class UpdateWorkspaceDto {
  @ApiProperty({ example: 'Renamed Workspace' })
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  name!: string;
}
