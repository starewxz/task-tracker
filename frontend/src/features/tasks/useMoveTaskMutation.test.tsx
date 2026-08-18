import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, render, renderHook, screen, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ToastProvider } from '../../components/ui/ToastProvider'
import type { PaginatedResponse } from '../../types/pagination'
import type { Task } from '../../types/task'
import { useMoveTaskMutation } from './useMoveTaskMutation'

const { updateTaskMock } = vi.hoisted(() => ({ updateTaskMock: vi.fn() }))
vi.mock('../../api/tasks.api', () => ({
  updateTask: updateTaskMock,
}))

const PROJECT_ID = 'project-1'
const FILTERS_KEY = { limit: 100 }
const QUERY_KEY = ['tasks', PROJECT_ID, FILTERS_KEY]

function makeTask(overrides: Partial<Task> = {}): Task {
  return {
    id: 't1',
    projectId: PROJECT_ID,
    title: 'Ship the release',
    description: null,
    status: 'TODO',
    priority: 'MEDIUM',
    creatorId: 'user-1',
    assigneeId: null,
    dueDate: null,
    createdAt: '2026-08-01T00:00:00.000Z',
    updatedAt: '2026-08-01T00:00:00.000Z',
    ...overrides,
  }
}

function seedCache(queryClient: QueryClient, tasks: Task[]) {
  const page: PaginatedResponse<Task> = {
    data: tasks,
    meta: { page: 1, limit: 100, total: tasks.length, totalPages: 1 },
  }
  queryClient.setQueryData(QUERY_KEY, page)
}

function readCacheStatus(queryClient: QueryClient, taskId: string): string | undefined {
  const page = queryClient.getQueryData<PaginatedResponse<Task>>(QUERY_KEY)
  return page?.data.find((task) => task.id === taskId)?.status
}

function setup() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  function wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={queryClient}>
        <ToastProvider>{children}</ToastProvider>
      </QueryClientProvider>
    )
  }
  return { queryClient, wrapper }
}

describe('useMoveTaskMutation', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('applies the status change optimistically, then keeps it once the API succeeds', async () => {
    const { queryClient, wrapper } = setup()
    seedCache(queryClient, [makeTask({ status: 'TODO' })])

    let resolveUpdate!: (task: Task) => void
    updateTaskMock.mockReturnValue(
      new Promise<Task>((resolve) => {
        resolveUpdate = resolve
      }),
    )

    const { result } = renderHook(() => useMoveTaskMutation(PROJECT_ID), { wrapper })

    act(() => {
      result.current.moveTask('t1', 'IN_PROGRESS')
    })

    // The task is marked pending synchronously (before the mutation's async
    // onMutate/mutationFn have even run), so a second drag can be blocked
    // immediately rather than racing a not-yet-pending flag.
    expect(result.current.pendingTaskIds.has('t1')).toBe(true)

    // Optimistic: the cache reflects the new status before the API call
    // resolves (onMutate applies it ahead of the network response).
    await waitFor(() => expect(readCacheStatus(queryClient, 't1')).toBe('IN_PROGRESS'))
    expect(updateTaskMock).toHaveBeenCalledTimes(1)
    expect(updateTaskMock).toHaveBeenCalledWith(PROJECT_ID, 't1', { status: 'IN_PROGRESS' })

    await act(async () => {
      resolveUpdate(makeTask({ status: 'IN_PROGRESS' }))
    })

    await waitFor(() => expect(result.current.pendingTaskIds.has('t1')).toBe(false))
    // Optimistic state is kept — no rollback occurred.
    expect(readCacheStatus(queryClient, 't1')).toBe('IN_PROGRESS')
  })

  it('rolls back to the previous status and shows an error toast when the API fails', async () => {
    const { queryClient, wrapper } = setup()
    seedCache(queryClient, [makeTask({ status: 'TODO' })])

    let rejectUpdate!: (error: Error) => void
    updateTaskMock.mockReturnValue(
      new Promise<Task>((_resolve, reject) => {
        rejectUpdate = reject
      }),
    )

    function Harness() {
      const { moveTask, pendingTaskIds } = useMoveTaskMutation(PROJECT_ID)
      return (
        <button type="button" data-pending={pendingTaskIds.has('t1')} onClick={() => moveTask('t1', 'DONE')}>
          move
        </button>
      )
    }
    render(<Harness />, { wrapper })

    act(() => {
      screen.getByText('move').click()
    })

    expect(screen.getByText('move')).toHaveAttribute('data-pending', 'true')

    // Optimistic update applied ahead of the (still-pending) API response.
    await waitFor(() => expect(readCacheStatus(queryClient, 't1')).toBe('DONE'))

    await act(async () => {
      rejectUpdate(new Error('network down'))
      // Let the rejection propagate through onError without an unhandled-
      // rejection warning from the mutation's own internal promise chain.
      await Promise.resolve().catch(() => undefined)
    })

    // Rollback: the status reverts to its pre-mutation value once the
    // rejection is handled, and the pending flag clears.
    await waitFor(() => expect(readCacheStatus(queryClient, 't1')).toBe('TODO'))
    await waitFor(() => expect(screen.getByText('move')).toHaveAttribute('data-pending', 'false'))

    expect(await screen.findByRole('status')).toHaveTextContent(/something went wrong/i)
  })

  it('ignores a second move for the same task while one is already in flight', async () => {
    const { queryClient, wrapper } = setup()
    seedCache(queryClient, [makeTask({ status: 'TODO' })])

    let resolveUpdate!: (task: Task) => void
    updateTaskMock.mockReturnValue(
      new Promise<Task>((resolve) => {
        resolveUpdate = resolve
      }),
    )

    const { result } = renderHook(() => useMoveTaskMutation(PROJECT_ID), { wrapper })

    act(() => {
      result.current.moveTask('t1', 'IN_PROGRESS')
      // Fired back-to-back, before the first PATCH has settled (or even
      // started) — the ref-backed guard must drop this synchronously.
      result.current.moveTask('t1', 'DONE')
    })

    expect(result.current.pendingTaskIds.size).toBe(1)

    await waitFor(() => expect(updateTaskMock).toHaveBeenCalledTimes(1))
    expect(updateTaskMock).toHaveBeenCalledWith(PROJECT_ID, 't1', { status: 'IN_PROGRESS' })
    // The first (only accepted) move's optimistic value wins.
    await waitFor(() => expect(readCacheStatus(queryClient, 't1')).toBe('IN_PROGRESS'))

    await act(async () => {
      resolveUpdate(makeTask({ status: 'IN_PROGRESS' }))
    })
    await waitFor(() => expect(result.current.pendingTaskIds.size).toBe(0))

    // Once settled, a fresh move for the same task is accepted again.
    updateTaskMock.mockResolvedValueOnce(makeTask({ status: 'DONE' }))
    act(() => {
      result.current.moveTask('t1', 'DONE')
    })
    await waitFor(() => expect(updateTaskMock).toHaveBeenCalledTimes(2))
  })

  it('does not block moving a different task while one task has a move in flight', async () => {
    const { queryClient, wrapper } = setup()
    seedCache(queryClient, [makeTask({ id: 't1', status: 'TODO' }), makeTask({ id: 't2', status: 'TODO' })])

    updateTaskMock.mockReturnValue(new Promise<Task>(() => {})) // never resolves

    const { result } = renderHook(() => useMoveTaskMutation(PROJECT_ID), { wrapper })

    act(() => {
      result.current.moveTask('t1', 'IN_PROGRESS')
      result.current.moveTask('t2', 'DONE')
    })

    expect(result.current.pendingTaskIds.has('t1')).toBe(true)
    expect(result.current.pendingTaskIds.has('t2')).toBe(true)

    await waitFor(() => expect(updateTaskMock).toHaveBeenCalledTimes(2))
    await waitFor(() => expect(readCacheStatus(queryClient, 't1')).toBe('IN_PROGRESS'))
    await waitFor(() => expect(readCacheStatus(queryClient, 't2')).toBe('DONE'))
  })
})
