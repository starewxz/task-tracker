import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { Project } from '@prisma/client';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { IsUUID } from 'class-validator';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { ProjectsService } from './projects.service';

class FindProjectsQuery {
  @IsUUID()
  workspaceId!: string;
}

@ApiTags('projects')
@ApiBearerAuth()
@Controller('projects')
@UseGuards(JwtAuthGuard)
export class ProjectsController {
  constructor(private readonly projectsService: ProjectsService) {}

  @Get()
  @ApiOperation({ summary: 'List projects for a workspace' })
  findAll(@Query() query: FindProjectsQuery): Promise<Project[]> {
    return this.projectsService.findAllForWorkspace(query.workspaceId);
  }
}
