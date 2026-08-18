import { useQuery } from '@tanstack/react-query'
import { listTaskHistory } from '../../api/taskHistory.api'
import { ErrorState } from '../../components/ui/ErrorState'
import { getErrorMessage } from '../../lib/getErrorMessage'
import type { Task } from '../../types/task'
import type { TaskHistoryEntry } from '../../types/taskHistory'
import type { WorkspaceMember } from '../../types/workspace'

interface TaskActivityProps {
  task: Task
  members: WorkspaceMember[]
}

const FIELD_LABELS: Record<string, string> = {
  title: 'title',
  status: 'status',
  priority: 'priority',
  assigneeId: 'assignee',
  dueDate: 'due date',
}

const STATUS_LABELS: Record<string, string> = {
  TODO: 'To do',
  IN_PROGRESS: 'In progress',
  DONE: 'Done',
}

const PRIORITY_LABELS: Record<string, string> = {
  LOW: 'Low',
  MEDIUM: 'Medium',
  HIGH: 'High',
}

function formatValue(field: string, value: string): string {
  if (field === 'status') return STATUS_LABELS[value] ?? value
  if (field === 'priority') return PRIORITY_LABELS[value] ?? value
  if (field === 'dueDate') return new Date(value).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
  return value
}

function formatTime(iso: string): string {
  return new Date(iso).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
}

function describeChange(entry: TaskHistoryEntry, membersById: Map<string, WorkspaceMember>): string {
  if (entry.field === 'assigneeId') {
    const oldLabel = entry.oldValue ? (membersById.get(entry.oldValue)?.name ?? 'a former member') : 'nobody'
    const newLabel = entry.newValue ? (membersById.get(entry.newValue)?.name ?? 'a former member') : 'nobody'
    return `reassigned the task from ${oldLabel} to ${newLabel}`
  }

  const label = FIELD_LABELS[entry.field] ?? entry.field
  if (!entry.oldValue) {
    return `set ${label} to "${formatValue(entry.field, entry.newValue ?? '')}"`
  }
  return `changed ${label} from "${formatValue(entry.field, entry.oldValue)}" to "${formatValue(entry.field, entry.newValue ?? '')}"`
}

export function TaskActivity({ task, members }: TaskActivityProps) {
  const historyQuery = useQuery({
    queryKey: ['task-history', task.id],
    queryFn: () => listTaskHistory(task.id),
  })

  const membersById = new Map(members.map((member) => [member.userId, member]))
  const creator = membersById.get(task.creatorId)

  return (
    <div>
      <p className="task-details__label">Activity</p>

      {historyQuery.isPending && (
        <div className="skeleton skeleton-line" style={{ width: '65%' }} aria-hidden="true" />
      )}
      {historyQuery.isError && (
        <ErrorState message={getErrorMessage(historyQuery.error)} onRetry={() => historyQuery.refetch()} />
      )}
      {historyQuery.isSuccess && (
        <div className="activity-feed">
          {/* Task creation isn't a TaskHistory row on the backend — this line
              is derived from the task's own real createdAt/creatorId fields,
              not mock data. */}
          <div className="activity-item">
            <div className="activity-item__rail">
              <span className="activity-item__dot" />
              {historyQuery.data.length > 0 && <span className="activity-item__line" />}
            </div>
            <div className="activity-item__content">
              <p className="activity-item__text">
                <strong>{creator?.name ?? 'Someone'}</strong> created this task
              </p>
              <p className="activity-item__time">{formatTime(task.createdAt)}</p>
            </div>
          </div>

          {historyQuery.data.map((entry, index) => (
            <div key={entry.id} className="activity-item">
              <div className="activity-item__rail">
                <span className="activity-item__dot" />
                {index < historyQuery.data.length - 1 && <span className="activity-item__line" />}
              </div>
              <div className="activity-item__content">
                <p className="activity-item__text">
                  <strong>{entry.user.name}</strong> {describeChange(entry, membersById)}
                </p>
                <p className="activity-item__time">{formatTime(entry.createdAt)}</p>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
