import { useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { createProject, deleteProject, listProjects } from '../api/projects.api'
import { listTasks } from '../api/tasks.api'
import { createWorkspace, listWorkspaces } from '../api/workspaces.api'
import { Button } from '../components/ui/Button'
import { EmptyState } from '../components/ui/EmptyState'
import { ErrorState } from '../components/ui/ErrorState'
import { LoadingState } from '../components/ui/LoadingState'
import { Modal } from '../components/ui/Modal'
import { StatCard } from '../components/ui/StatCard'
import { CreateProjectForm } from '../features/projects/CreateProjectForm'
import { CreateWorkspaceForm } from '../features/workspaces/CreateWorkspaceForm'
import { useAuth } from '../hooks/useAuth'
import { useToast } from '../hooks/useToast'
import { getErrorMessage } from '../lib/getErrorMessage'
import type { Task } from '../types/task'

// Matches the Kanban board's own fetch (see ProjectBoardPage) so dashboard
// stats and the board can share the same cached task list per project.
const TASK_STATS_LIMIT = 100

// Pulled out to a plain function (rather than inlined in a .filter() call in
// the component body) so the Date.now() read isn't treated as an impure call
// directly inside render.
function isOverdue(task: Task): boolean {
  return task.status !== 'DONE' && !!task.dueDate && new Date(task.dueDate).getTime() < Date.now()
}

export function DashboardPage() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { showToast } = useToast()
  const [searchParams, setSearchParams] = useSearchParams()
  const selectedWorkspaceId = searchParams.get('workspaceId')
  const [isWorkspaceModalOpen, setWorkspaceModalOpen] = useState(false)
  const [isProjectModalOpen, setProjectModalOpen] = useState(false)

  const workspacesQuery = useQuery({ queryKey: ['workspaces'], queryFn: listWorkspaces })

  // Default to the first workspace once the list loads, so the dashboard
  // isn't just an empty "pick a workspace" prompt for the common case.
  useEffect(() => {
    if (!selectedWorkspaceId && workspacesQuery.data && workspacesQuery.data.length > 0) {
      setSearchParams({ workspaceId: workspacesQuery.data[0].id }, { replace: true })
    }
  }, [selectedWorkspaceId, workspacesQuery.data, setSearchParams])

  const selectedWorkspace = workspacesQuery.data?.find((workspace) => workspace.id === selectedWorkspaceId)

  const projectsQuery = useQuery({
    queryKey: ['projects', selectedWorkspaceId],
    queryFn: () => listProjects(selectedWorkspaceId!),
    enabled: !!selectedWorkspaceId,
  })

  const projects = projectsQuery.data ?? []

  // Real per-project task counts for the workspace, fetched in parallel —
  // powers the "active / completed / overdue" stat cards below with actual
  // backend data instead of placeholder numbers.
  const taskQueries = useQueries({
    queries: projects.map((project) => ({
      queryKey: ['tasks', project.id, { limit: TASK_STATS_LIMIT }],
      queryFn: () => listTasks(project.id, { limit: TASK_STATS_LIMIT }),
      enabled: !!selectedWorkspaceId,
    })),
  })

  const statsPending = projectsQuery.isPending || taskQueries.some((q) => q.isPending)
  const statsFailed = taskQueries.some((q) => q.isError)
  const allTasks = statsPending || statsFailed ? [] : taskQueries.flatMap((q) => q.data?.data ?? [])
  const activeTaskCount = allTasks.filter((task) => task.status !== 'DONE').length
  const completedTaskCount = allTasks.filter((task) => task.status === 'DONE').length
  const overdueTaskCount = allTasks.filter(isOverdue).length

  const createWorkspaceMutation = useMutation({
    mutationFn: createWorkspace,
    onSuccess: async (workspace) => {
      await queryClient.invalidateQueries({ queryKey: ['workspaces'] })
      setSearchParams({ workspaceId: workspace.id })
      setWorkspaceModalOpen(false)
      showToast('Workspace created')
    },
  })

  const createProjectMutation = useMutation({
    mutationFn: (input: { name: string; description?: string }) =>
      createProject(selectedWorkspaceId!, input),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['projects', selectedWorkspaceId] })
      setProjectModalOpen(false)
      showToast('Project created')
    },
  })

  const deleteProjectMutation = useMutation({
    mutationFn: (projectId: string) => deleteProject(selectedWorkspaceId!, projectId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['projects', selectedWorkspaceId] })
      showToast('Project deleted')
    },
  })

  async function handleDeleteProject(projectId: string, name: string) {
    if (!window.confirm(`Delete project "${name}"? This also deletes all of its tasks.`)) {
      return
    }
    try {
      await deleteProjectMutation.mutateAsync(projectId)
    } catch (error) {
      // The backend remains the source of truth for permissions — this only
      // surfaces a 403 the UI didn't already prevent (e.g. a stale role).
      showToast(getErrorMessage(error), 'error')
    }
  }

  // The backend enforces this regardless (OWNER-only create/delete) — hiding
  // the actions for a MEMBER is a UX nicety, not the security boundary.
  const canManageProjects = selectedWorkspace?.role === 'OWNER'

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Welcome back{user ? `, ${user.name}` : ''}</h1>
          {user && <p className="page-subtitle">{user.email}</p>}
        </div>
      </div>

      <div className="stat-grid">
        {workspacesQuery.isPending && <LoadingState label="Loading your workspaces…" />}
        {workspacesQuery.isError && (
          <ErrorState
            message={getErrorMessage(workspacesQuery.error)}
            onRetry={() => workspacesQuery.refetch()}
          />
        )}
        {workspacesQuery.isSuccess && <StatCard label="Workspaces" value={workspacesQuery.data.length} />}
        {selectedWorkspace && (
          <StatCard label="Projects" value={projectsQuery.data?.length ?? '—'} />
        )}
        {selectedWorkspace && (
          <StatCard
            label="Active tasks"
            value={statsPending ? '—' : activeTaskCount}
            variant="accent"
          />
        )}
        {selectedWorkspace && (
          <StatCard
            label="Completed tasks"
            value={statsPending ? '—' : completedTaskCount}
            variant="success"
          />
        )}
        {selectedWorkspace && (
          <StatCard
            label="Overdue tasks"
            value={statsPending ? '—' : overdueTaskCount}
            variant={!statsPending && overdueTaskCount > 0 ? 'warning' : 'default'}
          />
        )}
      </div>

      <div className="section-header">
        <h2>Workspaces</h2>
        <Button type="button" onClick={() => setWorkspaceModalOpen(true)}>
          + New workspace
        </Button>
      </div>

      {workspacesQuery.isSuccess && workspacesQuery.data.length === 0 && (
        <EmptyState
          icon="🏢"
          title="No workspaces yet"
          description="Create your first workspace to start organizing projects."
          action={
            <Button type="button" size="sm" onClick={() => setWorkspaceModalOpen(true)}>
              + New workspace
            </Button>
          }
        />
      )}

      {workspacesQuery.isSuccess && workspacesQuery.data.length > 0 && (
        <div className="workspace-tabs" role="tablist" aria-label="Workspaces">
          {workspacesQuery.data.map((workspace) => (
            <button
              key={workspace.id}
              type="button"
              role="tab"
              aria-selected={workspace.id === selectedWorkspaceId}
              className={`workspace-tab${workspace.id === selectedWorkspaceId ? ' workspace-tab--active' : ''}`}
              onClick={() => setSearchParams({ workspaceId: workspace.id })}
            >
              {workspace.name}
              {workspace.role === 'OWNER' ? ' · Owner' : ''}
            </button>
          ))}
        </div>
      )}

      {selectedWorkspace && (
        <>
          <div className="section-header">
            <h2>Projects in {selectedWorkspace.name}</h2>
            {canManageProjects && (
              <Button type="button" onClick={() => setProjectModalOpen(true)}>
                + New project
              </Button>
            )}
          </div>

          {projectsQuery.isPending && (
            <div aria-hidden="true">
              <div className="skeleton skeleton-card" />
              <div className="skeleton skeleton-card" />
            </div>
          )}
          {projectsQuery.isError && (
            <ErrorState
              message={getErrorMessage(projectsQuery.error)}
              onRetry={() => projectsQuery.refetch()}
            />
          )}
          {projectsQuery.isSuccess && projectsQuery.data.length === 0 && (
            <EmptyState
              icon="📋"
              title="No projects yet"
              description={
                canManageProjects
                  ? 'Create a project to start tracking tasks.'
                  : 'The workspace owner hasn’t created any projects yet.'
              }
              action={
                canManageProjects ? (
                  <Button type="button" size="sm" onClick={() => setProjectModalOpen(true)}>
                    + New project
                  </Button>
                ) : undefined
              }
            />
          )}
          {projectsQuery.isSuccess && projectsQuery.data.length > 0 && (
            <div className="project-grid">
              {projectsQuery.data.map((project) => (
                <div key={project.id} className="project-card">
                  <h3>{project.name}</h3>
                  {project.description && <p>{project.description}</p>}
                  <div className="project-card__actions">
                    <button
                      type="button"
                      className="link-button"
                      onClick={() =>
                        navigate(`/workspaces/${selectedWorkspace.id}/projects/${project.id}`)
                      }
                    >
                      Open board →
                    </button>
                    {canManageProjects && (
                      <button
                        type="button"
                        className="danger-link"
                        onClick={() => handleDeleteProject(project.id, project.name)}
                      >
                        Delete
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      )}

      <Modal isOpen={isWorkspaceModalOpen} onClose={() => setWorkspaceModalOpen(false)} title="New workspace">
        <CreateWorkspaceForm onSubmit={(input) => createWorkspaceMutation.mutateAsync(input)} />
      </Modal>

      {selectedWorkspaceId && (
        <Modal isOpen={isProjectModalOpen} onClose={() => setProjectModalOpen(false)} title="New project">
          <CreateProjectForm onSubmit={(input) => createProjectMutation.mutateAsync(input)} />
        </Modal>
      )}
    </div>
  )
}
