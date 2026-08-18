import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { getProject } from '../api/projects.api'
import { listTasks, updateTask } from '../api/tasks.api'
import { getWorkspace, listWorkspaceMembers } from '../api/workspaces.api'
import { Button } from '../components/ui/Button'
import { EmptyState } from '../components/ui/EmptyState'
import { ErrorState } from '../components/ui/ErrorState'
import { LoadingState } from '../components/ui/LoadingState'
import { KanbanBoard } from '../features/tasks/KanbanBoard'
import { TaskModal } from '../features/tasks/TaskModal'
import { useProjectRealtime, type RealtimeStatus } from '../features/tasks/useProjectRealtime'
import { getErrorMessage } from '../lib/getErrorMessage'
import type { PaginatedResponse } from '../types/pagination'
import type { Task, TaskPriority, TaskStatus } from '../types/task'

// Kanban shows every task at once (grouped into columns), not page-by-page,
// so we fetch with the backend's maximum page size rather than building
// page-number UI that wouldn't make sense for a board layout.
const TASK_FETCH_LIMIT = 100

const CONNECTION_META: Record<RealtimeStatus, { label: string; className: string }> = {
  connecting: { label: 'Connecting…', className: '' },
  live: { label: 'Live', className: 'connection-indicator--live' },
  reconnecting: { label: 'Reconnecting…', className: 'connection-indicator--reconnecting' },
  offline: { label: 'Offline', className: 'connection-indicator--offline' },
  error: { label: 'Connection error', className: 'connection-indicator--offline' },
}

export function ProjectBoardPage() {
  const { workspaceId, projectId } = useParams<{ workspaceId: string; projectId: string }>()
  const queryClient = useQueryClient()
  const [priorityFilter, setPriorityFilter] = useState<TaskPriority | ''>('')
  const [assigneeFilter, setAssigneeFilter] = useState('')
  const [activeTask, setActiveTask] = useState<Task | 'new' | null>(null)

  const workspaceQuery = useQuery({
    queryKey: ['workspace', workspaceId],
    queryFn: () => getWorkspace(workspaceId!),
    enabled: !!workspaceId,
  })

  const projectQuery = useQuery({
    queryKey: ['project', workspaceId, projectId],
    queryFn: () => getProject(workspaceId!, projectId!),
    enabled: !!workspaceId && !!projectId,
  })

  const membersQuery = useQuery({
    queryKey: ['members', workspaceId],
    queryFn: () => listWorkspaceMembers(workspaceId!),
    enabled: !!workspaceId,
  })

  const hasFilters = priorityFilter !== '' || assigneeFilter !== ''
  const filters = {
    limit: TASK_FETCH_LIMIT,
    ...(priorityFilter ? { priority: priorityFilter } : {}),
    ...(assigneeFilter ? { assigneeId: assigneeFilter } : {}),
  }

  const tasksQuery = useQuery({
    queryKey: ['tasks', projectId, filters],
    queryFn: () => listTasks(projectId!, filters),
    enabled: !!projectId,
  })

  const handleRealtimeUpdate = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: ['tasks', projectId] })
  }, [projectId, queryClient])

  const connectionStatus = useProjectRealtime(projectId, handleRealtimeUpdate)
  const connectionMeta = CONNECTION_META[connectionStatus]

  const moveTaskMutation = useMutation({
    mutationFn: ({ taskId, status }: { taskId: string; status: TaskStatus }) =>
      updateTask(projectId!, taskId, { status }),
    onMutate: async ({ taskId, status }) => {
      await queryClient.cancelQueries({ queryKey: ['tasks', projectId] })
      const previous = queryClient.getQueriesData<PaginatedResponse<Task>>({
        queryKey: ['tasks', projectId],
      })
      queryClient.setQueriesData<PaginatedResponse<Task>>({ queryKey: ['tasks', projectId] }, (old) => {
        if (!old) {
          return old
        }
        return { ...old, data: old.data.map((task) => (task.id === taskId ? { ...task, status } : task)) }
      })
      return { previous }
    },
    onError: (_error, _vars, context) => {
      // Roll back every task-list cache entry we optimistically touched.
      context?.previous.forEach(([key, data]) => {
        queryClient.setQueryData(key, data)
      })
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ['tasks', projectId] })
    },
  })

  if (!workspaceId || !projectId) {
    return <ErrorState message="Missing project reference." />
  }

  if (projectQuery.isPending) {
    return <LoadingState label="Loading project…" />
  }
  if (projectQuery.isError) {
    return (
      <ErrorState message={getErrorMessage(projectQuery.error)} onRetry={() => projectQuery.refetch()} />
    )
  }

  const members = membersQuery.data ?? []
  const tasks = tasksQuery.data?.data ?? []
  const meta = tasksQuery.data?.meta

  function clearFilters() {
    setPriorityFilter('')
    setAssigneeFilter('')
  }

  return (
    <div>
      <Link to={`/dashboard?workspaceId=${workspaceId}`} className="link-button" style={{ display: 'inline-block', marginBottom: 12 }}>
        ← Back to dashboard
      </Link>

      <div className="board-header">
        <div>
          <h1 className="page-title">{projectQuery.data.name}</h1>
          {projectQuery.data.description && <p className="page-subtitle">{projectQuery.data.description}</p>}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <span className={`connection-indicator ${connectionMeta.className}`}>
            <span className="connection-indicator__dot" aria-hidden="true" />
            {connectionMeta.label}
          </span>
          <Button type="button" onClick={() => setActiveTask('new')}>
            + New task
          </Button>
        </div>
      </div>

      <div className="board-filters">
        <div className="filter-field">
          <label htmlFor="priority-filter">Priority</label>
          <select
            id="priority-filter"
            value={priorityFilter}
            onChange={(event) => setPriorityFilter(event.target.value as TaskPriority | '')}
          >
            <option value="">All</option>
            <option value="LOW">Low</option>
            <option value="MEDIUM">Medium</option>
            <option value="HIGH">High</option>
          </select>
        </div>
        <div className="filter-field">
          <label htmlFor="assignee-filter">Assignee</label>
          <select
            id="assignee-filter"
            value={assigneeFilter}
            onChange={(event) => setAssigneeFilter(event.target.value)}
          >
            <option value="">Everyone</option>
            {members.map((member) => (
              <option key={member.userId} value={member.userId}>
                {member.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {tasksQuery.isPending && (
        <div aria-hidden="true">
          <div className="skeleton skeleton-card" />
          <div className="skeleton skeleton-card" />
          <div className="skeleton skeleton-card" />
        </div>
      )}
      {tasksQuery.isError && (
        <ErrorState message={getErrorMessage(tasksQuery.error)} onRetry={() => tasksQuery.refetch()} />
      )}
      {tasksQuery.isSuccess && tasks.length === 0 && hasFilters && (
        <EmptyState
          icon="🔍"
          title="No tasks match these filters"
          description="Try a different priority or assignee, or clear the filters to see everything."
          action={
            <Button type="button" variant="secondary" size="sm" onClick={clearFilters}>
              Clear filters
            </Button>
          }
        />
      )}
      {tasksQuery.isSuccess && tasks.length === 0 && !hasFilters && (
        <EmptyState
          icon="🗂️"
          title="No tasks yet"
          description="Create the first task to start tracking work on this project."
          action={
            <Button type="button" size="sm" onClick={() => setActiveTask('new')}>
              + New task
            </Button>
          }
        />
      )}
      {tasksQuery.isSuccess && tasks.length > 0 && (
        <>
          <KanbanBoard
            tasks={tasks}
            members={members}
            onTaskMove={(taskId, status) => moveTaskMutation.mutate({ taskId, status })}
            onTaskOpen={(task) => setActiveTask(task)}
          />
          {meta && meta.total > tasks.length && (
            <p style={{ marginTop: 12, fontSize: 13, color: 'var(--color-text-muted)' }}>
              Showing the first {tasks.length} of {meta.total} tasks.
            </p>
          )}
        </>
      )}

      <TaskModal
        isOpen={activeTask !== null}
        onClose={() => setActiveTask(null)}
        projectId={projectId}
        members={members}
        workspaceRole={workspaceQuery.data?.role}
        task={activeTask && activeTask !== 'new' ? activeTask : undefined}
      />
    </div>
  )
}
