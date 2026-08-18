import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { getProject } from '../api/projects.api'
import { listTasks, updateTask } from '../api/tasks.api'
import { listWorkspaceMembers } from '../api/workspaces.api'
import { Button } from '../components/ui/Button'
import { ErrorState } from '../components/ui/ErrorState'
import { LoadingState } from '../components/ui/LoadingState'
import { KanbanBoard } from '../features/tasks/KanbanBoard'
import { TaskModal } from '../features/tasks/TaskModal'
import { useProjectRealtime } from '../features/tasks/useProjectRealtime'
import { getErrorMessage } from '../lib/getErrorMessage'
import type { PaginatedResponse } from '../types/pagination'
import type { Task, TaskPriority, TaskStatus } from '../types/task'

// Kanban shows every task at once (grouped into columns), not page-by-page,
// so we fetch with the backend's maximum page size rather than building
// page-number UI that wouldn't make sense for a board layout.
const TASK_FETCH_LIMIT = 100

export function ProjectBoardPage() {
  const { workspaceId, projectId } = useParams<{ workspaceId: string; projectId: string }>()
  const queryClient = useQueryClient()
  const [priorityFilter, setPriorityFilter] = useState<TaskPriority | ''>('')
  const [assigneeFilter, setAssigneeFilter] = useState('')
  const [activeTask, setActiveTask] = useState<Task | 'new' | null>(null)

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

  useProjectRealtime(projectId, handleRealtimeUpdate)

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

  return (
    <div>
      <Link
        to={`/dashboard?workspaceId=${workspaceId}`}
        className="link-button"
        style={{ display: 'inline-block', marginBottom: 12 }}
      >
        ← Back to dashboard
      </Link>

      <div className="board-header">
        <div>
          <h1 style={{ margin: 0 }}>{projectQuery.data.name}</h1>
          {projectQuery.data.description && (
            <p style={{ margin: '4px 0 0', color: 'var(--color-text-muted)' }}>
              {projectQuery.data.description}
            </p>
          )}
        </div>
        <Button type="button" onClick={() => setActiveTask('new')}>
          + New task
        </Button>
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

      {tasksQuery.isPending && <LoadingState label="Loading tasks…" />}
      {tasksQuery.isError && (
        <ErrorState message={getErrorMessage(tasksQuery.error)} onRetry={() => tasksQuery.refetch()} />
      )}
      {tasksQuery.isSuccess && (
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
        task={activeTask && activeTask !== 'new' ? activeTask : undefined}
      />
    </div>
  )
}
