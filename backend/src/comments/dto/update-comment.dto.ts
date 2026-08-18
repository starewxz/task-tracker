import { ApiProperty } from '@nestjs/swagger';
import { IsString, MaxLength, MinLength } from 'class-validator';

export class UpdateCommentDto {
  @ApiProperty({ example: 'This looks good, thanks!' })
  @IsString()
  @MinLength(1)
  @MaxLength(2000)
  content!: string;
}
