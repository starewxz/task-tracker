import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { AuthenticatedUser } from '../auth/types/authenticated-user';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { CreateProjectDto } from './dto/create-project.dto';
import { UpdateProjectDto } from './dto/update-project.dto';
import { ProjectResponseDto } from './dto/project-response.dto';
import { ProjectsService } from './projects.service';

@ApiTags('projects')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@ApiResponse({ status: 401, description: 'Missing or invalid access token' })
@Controller('workspaces/:workspaceId/projects')
export class ProjectsController {
  constructor(private readonly projectsService: ProjectsService) {}

  @Post()
  @ApiOperation({ summary: 'Create a project in the workspace (OWNER only)' })
  @ApiResponse({ status: 201, type: ProjectResponseDto })
  @ApiResponse({ status: 400, description: 'Validation failed' })
  @ApiResponse({ status: 403, description: 'Caller is not the OWNER of this workspace' })
  @ApiResponse({ status: 404, description: 'Workspace not found' })
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Param('workspaceId') workspaceId: string,
    @Body() dto: CreateProjectDto,
  ): Promise<ProjectResponseDto> {
    return this.projectsService.create(workspaceId, user.id, dto);
  }

  @Get()
  @ApiOperation({ summary: "List a workspace's projects" })
  @ApiResponse({ status: 200, type: [ProjectResponseDto] })
  @ApiResponse({ status: 403, description: 'Caller is not a member of this workspace' })
  @ApiResponse({ status: 404, description: 'Workspace not found' })
  findAll(
    @CurrentUser() user: AuthenticatedUser,
    @Param('workspaceId') workspaceId: string,
  ): Promise<ProjectResponseDto[]> {
    return this.projectsService.findAll(workspaceId, user.id);
  }

  @Get(':projectId')
  @ApiOperation({ summary: 'Get a project by id' })
  @ApiResponse({ status: 200, type: ProjectResponseDto })
  @ApiResponse({ status: 403, description: 'Caller is not a member of this workspace' })
  @ApiResponse({
    status: 404,
    description: 'Workspace not found, or project not found in this workspace',
  })
  findOne(
    @CurrentUser() user: AuthenticatedUser,
    @Param('workspaceId') workspaceId: string,
    @Param('projectId') projectId: string,
  ): Promise<ProjectResponseDto> {
    return this.projectsService.findOne(workspaceId, projectId, user.id);
  }

  @Patch(':projectId')
  @ApiOperation({ summary: 'Update a project (OWNER only)' })
  @ApiResponse({ status: 200, type: ProjectResponseDto })
  @ApiResponse({ status: 400, description: 'Validation failed' })
  @ApiResponse({ status: 403, description: 'Caller is not the OWNER of this workspace' })
  @ApiResponse({
    status: 404,
    description: 'Workspace not found, or project not found in this workspace',
  })
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('workspaceId') workspaceId: string,
    @Param('projectId') projectId: string,
    @Body() dto: UpdateProjectDto,
  ): Promise<ProjectResponseDto> {
    return this.projectsService.update(workspaceId, projectId, user.id, dto);
  }

  @Delete(':projectId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete a project (OWNER only)' })
  @ApiResponse({ status: 204, description: 'Project deleted' })
  @ApiResponse({ status: 403, description: 'Caller is not the OWNER of this workspace' })
  @ApiResponse({
    status: 404,
    description: 'Workspace not found, or project not found in this workspace',
  })
  remove(
    @CurrentUser() user: AuthenticatedUser,
    @Param('workspaceId') workspaceId: string,
    @Param('projectId') projectId: string,
  ): Promise<void> {
    return this.projectsService.remove(workspaceId, projectId, user.id);
  }
}
