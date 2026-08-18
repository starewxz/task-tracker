import {
  DndContext,
  closestCenter,
  PointerSensor,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core'
import { useMemo } from 'react'
import type { Task, TaskStatus } from '../../types/task'
import type { WorkspaceMember } from '../../types/workspace'
import { TaskCard } from './TaskCard'

interface KanbanBoardProps {
  tasks: Task[]
  members: WorkspaceMember[]
  /** Task ids with an optimistic move currently in flight — dragging is disabled for these. */
  pendingTaskIds: Set<string>
  onTaskMove: (taskId: string, newStatus: TaskStatus) => void
  onTaskOpen: (task: Task) => void
}

const COLUMNS: { status: TaskStatus; title: string; dotClass: string }[] = [
  { status: 'TODO', title: 'To do', dotClass: 'kanban-column__dot--todo' },
  { status: 'IN_PROGRESS', title: 'In progress', dotClass: 'kanban-column__dot--progress' },
  { status: 'DONE', title: 'Done', dotClass: 'kanban-column__dot--done' },
]

function KanbanColumn({
  status,
  title,
  dotClass,
  tasks,
  membersByUserId,
  pendingTaskIds,
  onTaskOpen,
}: {
  status: TaskStatus
  title: string
  dotClass: string
  tasks: Task[]
  membersByUserId: Map<string, WorkspaceMember>
  pendingTaskIds: Set<string>
  onTaskOpen: (task: Task) => void
}) {
  const { setNodeRef, isOver } = useDroppable({ id: status })

  return (
    <div ref={setNodeRef} className={`kanban-column${isOver ? ' kanban-column--over' : ''}`}>
      <div className="kanban-column__header">
        <span className={`kanban-column__dot ${dotClass}`} aria-hidden="true" />
        <span className="kanban-column__title">{title}</span>
        <span className="kanban-column__count">{tasks.length}</span>
      </div>
      {tasks.length === 0 && <div className="kanban-column__empty">No tasks here</div>}
      {tasks.map((task) => (
        <TaskCard
          key={task.id}
          task={task}
          assignee={task.assigneeId ? membersByUserId.get(task.assigneeId) : undefined}
          isMoving={pendingTaskIds.has(task.id)}
          onOpen={() => onTaskOpen(task)}
        />
      ))}
    </div>
  )
}

export function KanbanBoard({ tasks, members, pendingTaskIds, onTaskMove, onTaskOpen }: KanbanBoardProps) {
  // A small activation distance lets a plain click on a card still fire
  // onOpen — without it, dnd-kit's pointer sensor treats every mousedown as
  // a potential drag start and a click never lands.
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 8 } }))
  const membersByUserId = useMemo(() => new Map(members.map((m) => [m.userId, m])), [members])

  function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event
    if (!over) {
      return
    }
    const newStatus = over.id as TaskStatus
    const task = tasks.find((t) => t.id === active.id)
    if (!task || task.status === newStatus || pendingTaskIds.has(task.id)) {
      return
    }
    onTaskMove(task.id, newStatus)
  }

  return (
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
      <div className="kanban-scroll">
        <div className="kanban-board">
          {COLUMNS.map((column) => (
            <KanbanColumn
              key={column.status}
              status={column.status}
              title={column.title}
              dotClass={column.dotClass}
              tasks={tasks.filter((task) => task.status === column.status)}
              membersByUserId={membersByUserId}
              pendingTaskIds={pendingTaskIds}
              onTaskOpen={onTaskOpen}
            />
          ))}
        </div>
      </div>
    </DndContext>
  )
}
