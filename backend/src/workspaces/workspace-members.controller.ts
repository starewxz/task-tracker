import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { AuthenticatedUser } from '../auth/types/authenticated-user';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { AddWorkspaceMemberDto } from './dto/add-workspace-member.dto';
import { WorkspaceMemberResponseDto } from './dto/workspace-response.dto';
import { WorkspaceMembersService } from './workspace-members.service';

@ApiTags('workspace-members')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@ApiResponse({ status: 401, description: 'Missing or invalid access token' })
@Controller('workspaces/:id/members')
export class WorkspaceMembersController {
  constructor(private readonly membersService: WorkspaceMembersService) {}

  @Post()
  @ApiOperation({ summary: 'Add an existing user to the workspace by email (OWNER only)' })
  @ApiResponse({ status: 201, type: WorkspaceMemberResponseDto })
  @ApiResponse({ status: 403, description: 'Caller is not the OWNER of this workspace' })
  @ApiResponse({ status: 404, description: 'Workspace not found, or no user with that email' })
  @ApiResponse({ status: 409, description: 'User is already a member of this workspace' })
  addMember(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') workspaceId: string,
    @Body() dto: AddWorkspaceMemberDto,
  ): Promise<WorkspaceMemberResponseDto> {
    return this.membersService.addMember(workspaceId, user.id, dto);
  }

  @Get()
  @ApiOperation({ summary: 'List a workspace’s members' })
  @ApiResponse({ status: 200, type: [WorkspaceMemberResponseDto] })
  @ApiResponse({ status: 403, description: 'Caller is not a member of this workspace' })
  @ApiResponse({ status: 404, description: 'Workspace not found' })
  listMembers(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') workspaceId: string,
  ): Promise<WorkspaceMemberResponseDto[]> {
    return this.membersService.listMembers(workspaceId, user.id);
  }

  @Delete(':userId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Remove a member from the workspace (OWNER only)' })
  @ApiResponse({ status: 204, description: 'Member removed' })
  @ApiResponse({ status: 403, description: 'Caller is not the OWNER, or is targeting themselves' })
  @ApiResponse({ status: 404, description: 'Workspace or membership not found' })
  removeMember(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') workspaceId: string,
    @Param('userId') targetUserId: string,
  ): Promise<void> {
    return this.membersService.removeMember(workspaceId, user.id, targetUserId);
  }
}
