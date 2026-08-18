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
import { EmptyState } from '../../components/ui/EmptyState'
import type { Task, TaskStatus } from '../../types/task'
import type { WorkspaceMember } from '../../types/workspace'
import { TaskCard } from './TaskCard'

interface KanbanBoardProps {
  tasks: Task[]
  members: WorkspaceMember[]
  onTaskMove: (taskId: string, newStatus: TaskStatus) => void
  onTaskOpen: (task: Task) => void
}

const COLUMNS: { status: TaskStatus; title: string }[] = [
  { status: 'TODO', title: 'To do' },
  { status: 'IN_PROGRESS', title: 'In progress' },
  { status: 'DONE', title: 'Done' },
]

function KanbanColumn({
  status,
  title,
  tasks,
  membersByUserId,
  onTaskOpen,
}: {
  status: TaskStatus
  title: string
  tasks: Task[]
  membersByUserId: Map<string, WorkspaceMember>
  onTaskOpen: (task: Task) => void
}) {
  const { setNodeRef, isOver } = useDroppable({ id: status })

  return (
    <div ref={setNodeRef} className={`kanban-column${isOver ? ' kanban-column--over' : ''}`}>
      <div className="kanban-column__header">
        <span>{title}</span>
        <span className="kanban-column__count">{tasks.length}</span>
      </div>
      {tasks.length === 0 && <EmptyState title="No tasks" />}
      {tasks.map((task) => (
        <TaskCard
          key={task.id}
          task={task}
          assignee={task.assigneeId ? membersByUserId.get(task.assigneeId) : undefined}
          onOpen={() => onTaskOpen(task)}
        />
      ))}
    </div>
  )
}

export function KanbanBoard({ tasks, members, onTaskMove, onTaskOpen }: KanbanBoardProps) {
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
    if (!task || task.status === newStatus) {
      return
    }
    onTaskMove(task.id, newStatus)
  }

  return (
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
      <div className="kanban-board">
        {COLUMNS.map((column) => (
          <KanbanColumn
            key={column.status}
            status={column.status}
            title={column.title}
            tasks={tasks.filter((task) => task.status === column.status)}
            membersByUserId={membersByUserId}
            onTaskOpen={onTaskOpen}
          />
        ))}
      </div>
    </DndContext>
  )
}
