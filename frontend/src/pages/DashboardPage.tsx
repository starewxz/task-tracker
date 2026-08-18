import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { createProject, deleteProject, listProjects } from '../api/projects.api'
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
import { getErrorMessage } from '../lib/getErrorMessage'

export function DashboardPage() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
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

  const createWorkspaceMutation = useMutation({
    mutationFn: createWorkspace,
    onSuccess: async (workspace) => {
      await queryClient.invalidateQueries({ queryKey: ['workspaces'] })
      setSearchParams({ workspaceId: workspace.id })
      setWorkspaceModalOpen(false)
    },
  })

  const createProjectMutation = useMutation({
    mutationFn: (input: { name: string; description?: string }) =>
      createProject(selectedWorkspaceId!, input),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['projects', selectedWorkspaceId] })
      setProjectModalOpen(false)
    },
  })

  const deleteProjectMutation = useMutation({
    mutationFn: (projectId: string) => deleteProject(selectedWorkspaceId!, projectId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['projects', selectedWorkspaceId] }),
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
      window.alert(getErrorMessage(error))
    }
  }

  // The backend enforces this regardless (OWNER-only create/delete) — hiding
  // the actions for a MEMBER is a UX nicety, not the security boundary.
  const canManageProjects = selectedWorkspace?.role === 'OWNER'

  return (
    <div>
      <h1 style={{ marginTop: 0, marginBottom: 0 }}>Welcome back{user ? `, ${user.name}` : ''}</h1>
      {user && <p style={{ color: 'var(--color-text-muted)', marginTop: 4 }}>{user.email}</p>}

      <section
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))',
          gap: 16,
          margin: '24px 0',
        }}
      >
        {workspacesQuery.isPending && <LoadingState label="Loading your workspaces…" />}
        {workspacesQuery.isError && (
          <ErrorState
            message={getErrorMessage(workspacesQuery.error)}
            onRetry={() => workspacesQuery.refetch()}
          />
        )}
        {workspacesQuery.isSuccess && <StatCard label="Workspaces" value={workspacesQuery.data.length} />}
        {selectedWorkspace && (
          <StatCard label={`Projects in ${selectedWorkspace.name}`} value={projectsQuery.data?.length ?? '—'} />
        )}
      </section>

      <div className="section-header">
        <h2>Workspaces</h2>
        <Button type="button" onClick={() => setWorkspaceModalOpen(true)}>
          + New workspace
        </Button>
      </div>

      {workspacesQuery.isSuccess && workspacesQuery.data.length === 0 && (
        <EmptyState
          title="No workspaces yet"
          description="Create your first workspace to start organizing projects."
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

          {projectsQuery.isPending && <LoadingState label="Loading projects…" />}
          {projectsQuery.isError && (
            <ErrorState
              message={getErrorMessage(projectsQuery.error)}
              onRetry={() => projectsQuery.refetch()}
            />
          )}
          {projectsQuery.isSuccess && projectsQuery.data.length === 0 && (
            <EmptyState
              title="No projects yet"
              description={
                canManageProjects
                  ? 'Create a project to start tracking tasks.'
                  : 'The workspace owner hasn’t created any projects yet.'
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
