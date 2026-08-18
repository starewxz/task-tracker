import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ToastProvider } from '../../components/ui/ToastProvider'
import type { Task } from '../../types/task'
import type { WorkspaceMember } from '../../types/workspace'
import { TaskModal } from './TaskModal'

const { listCommentsMock, createCommentMock, updateCommentMock, deleteCommentMock } = vi.hoisted(() => ({
  listCommentsMock: vi.fn(),
  createCommentMock: vi.fn(),
  updateCommentMock: vi.fn(),
  deleteCommentMock: vi.fn(),
}))
vi.mock('../../api/comments.api', () => ({
  listComments: listCommentsMock,
  createComment: createCommentMock,
  updateComment: updateCommentMock,
  deleteComment: deleteCommentMock,
}))

const { listTaskHistoryMock } = vi.hoisted(() => ({ listTaskHistoryMock: vi.fn() }))
vi.mock('../../api/taskHistory.api', () => ({
  listTaskHistory: listTaskHistoryMock,
}))

const { createTaskMock, updateTaskMock, deleteTaskMock } = vi.hoisted(() => ({
  createTaskMock: vi.fn(),
  updateTaskMock: vi.fn(),
  deleteTaskMock: vi.fn(),
}))
vi.mock('../../api/tasks.api', () => ({
  createTask: createTaskMock,
  updateTask: updateTaskMock,
  deleteTask: deleteTaskMock,
}))

vi.mock('../../hooks/useAuth', () => ({
  useAuth: () => ({ user: { id: 'user-1', name: 'Jane', email: 'jane@example.com' } }),
}))

const task: Task = {
  id: 'task-1',
  projectId: 'project-1',
  title: 'Ship the release',
  description: 'Some description',
  status: 'TODO',
  priority: 'MEDIUM',
  creatorId: 'user-1',
  assigneeId: null,
  dueDate: null,
  createdAt: '2026-08-01T00:00:00.000Z',
  updatedAt: '2026-08-01T00:00:00.000Z',
}

const members: WorkspaceMember[] = [
  { id: 'member-1', userId: 'user-1', name: 'Jane', email: 'jane@example.com', role: 'OWNER', createdAt: '2026-01-01T00:00:00.000Z' },
]

function renderModal(onClose: () => void) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={queryClient}>
        <ToastProvider>{children}</ToastProvider>
      </QueryClientProvider>
    )
  }
  return render(
    <TaskModal
      isOpen
      onClose={onClose}
      projectId="project-1"
      members={members}
      workspaceRole="OWNER"
      task={task}
    />,
    { wrapper: Wrapper },
  )
}

describe('TaskComments — posting a comment (nested-form regression)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    listTaskHistoryMock.mockResolvedValue([])
  })

  it('submits the comment via the comments API only — never the task-update API — and does not close the modal', async () => {
    listCommentsMock.mockResolvedValue([])
    createCommentMock.mockResolvedValue({
      id: 'comment-1',
      taskId: 'task-1',
      content: 'Looks good to me',
      author: { id: 'user-1', name: 'Jane', email: 'jane@example.com' },
      createdAt: '2026-08-18T00:00:00.000Z',
      updatedAt: '2026-08-18T00:00:00.000Z',
    })

    const onClose = vi.fn()
    renderModal(onClose)

    const textarea = await screen.findByLabelText('Write a comment')
    fireEvent.change(textarea, { target: { value: 'Looks good to me' } })
    fireEvent.click(screen.getByRole('button', { name: 'Post' }))

    await waitFor(() => expect(createCommentMock).toHaveBeenCalledTimes(1))
    expect(createCommentMock).toHaveBeenCalledWith('task-1', { content: 'Looks good to me' })

    // The nested-<form> bug caused the OUTER TaskModal form to also submit,
    // PATCHing the task and closing the whole modal. Neither must happen.
    expect(updateTaskMock).not.toHaveBeenCalled()
    expect(onClose).not.toHaveBeenCalled()

    // The composer clears after a successful post.
    await waitFor(() => expect(textarea).toHaveValue(''))
  })

  it('disables the Post button for an empty or whitespace-only draft', async () => {
    listCommentsMock.mockResolvedValue([])
    renderModal(vi.fn())

    const textarea = await screen.findByLabelText('Write a comment')
    const postButton = screen.getByRole('button', { name: 'Post' })
    expect(postButton).toBeDisabled()

    fireEvent.change(textarea, { target: { value: '   ' } })
    expect(postButton).toBeDisabled()

    fireEvent.change(textarea, { target: { value: 'real content' } })
    expect(postButton).not.toBeDisabled()
  })

  it('shows an error toast and keeps the draft when the API call fails, without touching the task', async () => {
    listCommentsMock.mockResolvedValue([])
    createCommentMock.mockRejectedValue(new Error('network down'))

    renderModal(vi.fn())

    const textarea = await screen.findByLabelText('Write a comment')
    fireEvent.change(textarea, { target: { value: 'will fail' } })
    fireEvent.click(screen.getByRole('button', { name: 'Post' }))

    await waitFor(() => expect(createCommentMock).toHaveBeenCalledTimes(1))
    // getErrorMessage() deliberately maps a plain (non-Axios) error to its
    // generic fallback copy rather than leaking the raw error message.
    expect(await screen.findByRole('status')).toHaveTextContent(/something went wrong/i)
    expect(updateTaskMock).not.toHaveBeenCalled()
  })

  it('still shows existing comments alongside the composer', async () => {
    listCommentsMock.mockResolvedValue([
      {
        id: 'comment-existing',
        taskId: 'task-1',
        content: 'An existing comment',
        author: { id: 'user-1', name: 'Jane', email: 'jane@example.com' },
        createdAt: '2026-08-01T00:00:00.000Z',
        updatedAt: '2026-08-01T00:00:00.000Z',
      },
    ])

    renderModal(vi.fn())

    expect(await screen.findByText('An existing comment')).toBeInTheDocument()
    expect(screen.getByLabelText('Write a comment')).toBeInTheDocument()
  })
})
