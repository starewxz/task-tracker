import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useCallback, useRef, useState } from 'react'
import { updateTask } from '../../api/tasks.api'
import { useToast } from '../../hooks/useToast'
import { getErrorMessage } from '../../lib/getErrorMessage'
import type { PaginatedResponse } from '../../types/pagination'
import type { Task, TaskStatus } from '../../types/task'

interface MoveTaskVars {
  taskId: string
  status: TaskStatus
}

interface MoveTaskContext {
  previous: [readonly unknown[], PaginatedResponse<Task> | undefined][]
}

/**
 * Optimistic Kanban drag-and-drop: the moved card's status updates in the
 * `['tasks', projectId]` cache immediately (before the PATCH resolves), the
 * mutation runs against the API in the background, and:
 *  - on success, the optimistic state is kept, then reconciled with the
 *    server's response via the onSettled refetch below.
 *  - on failure, every cache entry touched in onMutate is restored to its
 *    exact previous snapshot (the rollback), an error toast is shown, and
 *    the task query is invalidated so a refetch guarantees the UI matches
 *    the server even if the rollback snapshot were ever somehow stale.
 *
 * `pendingTaskIds` tracks which tasks currently have an in-flight move —
 * exposed so the board can disable dragging that specific card (via
 * dnd-kit's `disabled` option) until it settles. The membership check itself
 * lives in a ref (updated synchronously in `moveTask`, not just in state)
 * so two moves fired back-to-back for the same task — before React has had
 * a chance to re-render — still can't both slip through and race each
 * other's PATCH.
 */
export function useMoveTaskMutation(projectId: string | undefined) {
  const queryClient = useQueryClient()
  const { showToast } = useToast()
  const pendingIdsRef = useRef<Set<string>>(new Set())
  const [pendingTaskIds, setPendingTaskIds] = useState<Set<string>>(() => new Set())

  const syncPendingState = useCallback(() => {
    setPendingTaskIds(new Set(pendingIdsRef.current))
  }, [])

  const mutation = useMutation<Task, unknown, MoveTaskVars, MoveTaskContext>({
    mutationFn: ({ taskId, status }) => updateTask(projectId!, taskId, { status }),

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

    onError: (error, _variables, context) => {
      // Roll back every task-list cache entry this move optimistically
      // touched, back to its exact pre-mutation snapshot.
      context?.previous.forEach(([key, data]) => {
        queryClient.setQueryData(key, data)
      })
      showToast(getErrorMessage(error), 'error')
    },

    onSettled: (_data, _error, variables) => {
      pendingIdsRef.current.delete(variables.taskId)
      syncPendingState()
      // Refetch regardless of outcome: on success this reconciles the
      // optimistic row with whatever the server actually persisted; on
      // failure it's a second guarantee of consistency on top of the
      // rollback above, in case another update landed in the meantime.
      void queryClient.invalidateQueries({ queryKey: ['tasks', projectId] })
    },
  })

  const moveTask = useCallback(
    (taskId: string, status: TaskStatus) => {
      if (pendingIdsRef.current.has(taskId)) {
        // A move for this exact task is already in flight — drop this one
        // rather than firing a second, conflicting PATCH for the same task.
        return
      }
      pendingIdsRef.current.add(taskId)
      syncPendingState()
      mutation.mutate({ taskId, status })
    },
    [mutation, syncPendingState],
  )

  return { moveTask, pendingTaskIds }
}
