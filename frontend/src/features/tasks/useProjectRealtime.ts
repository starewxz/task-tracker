import { useEffect, useRef, useState } from 'react'
import { io, type Socket } from 'socket.io-client'
import { useAuth } from '../../hooks/useAuth'
import { accessTokenStore } from '../../lib/accessTokenStore'
import type { TaskUpdatedEvent } from '../../types/task'

const API_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:3000'

export type RealtimeStatus = 'connecting' | 'live' | 'reconnecting' | 'offline' | 'error'

/**
 * Joins the project's realtime room and invokes `onTaskUpdated` whenever the
 * backend broadcasts a status/assignee change made by another user (see
 * backend RealtimeGateway/TasksService). One socket per mounted board;
 * disconnected on unmount or project change. Returns the connection's
 * current status so callers can surface it in the UI.
 *
 * `onTaskUpdated` is read through a ref so the effect doesn't reconnect on
 * every render just because the caller passed a fresh callback identity.
 */
export function useProjectRealtime(
  projectId: string | undefined,
  onTaskUpdated: (event: TaskUpdatedEvent) => void,
): RealtimeStatus {
  const { user } = useAuth()
  const callbackRef = useRef(onTaskUpdated)
  const userIdRef = useRef(user?.id)
  const [status, setStatus] = useState<RealtimeStatus>('connecting')

  useEffect(() => {
    callbackRef.current = onTaskUpdated
  })
  useEffect(() => {
    userIdRef.current = user?.id
  })

  useEffect(() => {
    if (!projectId) {
      return
    }
    const token = accessTokenStore.get()
    if (!token) {
      // Deferred so we don't call setState synchronously from the effect body.
      queueMicrotask(() => setStatus('offline'))
      return
    }

    queueMicrotask(() => setStatus('connecting'))

    const socket: Socket = io(API_URL, {
      auth: { token },
      transports: ['websocket'],
    })

    socket.on('connect', () => {
      setStatus('live')
      socket.emit('project:join', { projectId })
    })
    socket.on('disconnect', () => {
      setStatus('reconnecting')
    })
    socket.io.on('reconnect_attempt', () => {
      setStatus('reconnecting')
    })
    socket.on('connect_error', () => {
      setStatus('error')
    })
    socket.on('task.updated', (event: TaskUpdatedEvent) => {
      // The backend broadcasts to the whole room, including the socket that
      // triggered the change — skip our own updates so we don't redundantly
      // re-invalidate for a change this tab already applied optimistically.
      if (event.updatedBy === userIdRef.current) {
        return
      }
      callbackRef.current(event)
    })

    return () => {
      socket.disconnect()
    }
  }, [projectId])

  return status
}
