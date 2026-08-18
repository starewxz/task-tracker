import { useEffect, useRef } from 'react'
import { io, type Socket } from 'socket.io-client'
import { accessTokenStore } from '../../lib/accessTokenStore'
import type { TaskUpdatedEvent } from '../../types/task'

const API_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:3000'

/**
 * Joins the project's realtime room and invokes `onTaskUpdated` whenever the
 * backend broadcasts a status/assignee change made by anyone (see backend
 * RealtimeGateway/TasksService). One socket per mounted board; disconnected
 * on unmount or project change.
 *
 * `onTaskUpdated` is read through a ref so the effect doesn't reconnect on
 * every render just because the caller passed a fresh callback identity.
 */
export function useProjectRealtime(
  projectId: string | undefined,
  onTaskUpdated: (event: TaskUpdatedEvent) => void,
): void {
  const callbackRef = useRef(onTaskUpdated)
  useEffect(() => {
    callbackRef.current = onTaskUpdated
  })

  useEffect(() => {
    if (!projectId) {
      return
    }
    const token = accessTokenStore.get()
    if (!token) {
      return
    }

    const socket: Socket = io(API_URL, {
      auth: { token },
      transports: ['websocket'],
    })

    socket.on('connect', () => {
      socket.emit('project:join', { projectId })
    })
    socket.on('task.updated', (event: TaskUpdatedEvent) => {
      callbackRef.current(event)
    })

    return () => {
      socket.disconnect()
    }
  }, [projectId])
}
