import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState, type KeyboardEvent } from 'react'
import { createComment, deleteComment, listComments, updateComment } from '../../api/comments.api'
import { Button } from '../../components/ui/Button'
import { EmptyState } from '../../components/ui/EmptyState'
import { ErrorState } from '../../components/ui/ErrorState'
import { useAuth } from '../../hooks/useAuth'
import { useToast } from '../../hooks/useToast'
import { getErrorMessage } from '../../lib/getErrorMessage'
import type { Comment } from '../../types/comment'
import type { WorkspaceRole } from '../../types/workspace'

interface TaskCommentsProps {
  taskId: string
  /** The current user's role in this task's workspace — OWNER can moderate any comment. */
  currentWorkspaceRole: WorkspaceRole | undefined
}

function initials(name: string): string {
  return name
    .split(' ')
    .map((part) => part[0])
    .filter(Boolean)
    .slice(0, 2)
    .join('')
    .toUpperCase()
}

function formatTime(iso: string): string {
  return new Date(iso).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
}

export function TaskComments({ taskId, currentWorkspaceRole }: TaskCommentsProps) {
  const { user } = useAuth()
  const queryClient = useQueryClient()
  const { showToast } = useToast()
  const [draft, setDraft] = useState('')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editDraft, setEditDraft] = useState('')

  const commentsQuery = useQuery({ queryKey: ['comments', taskId], queryFn: () => listComments(taskId) })

  function invalidate() {
    return queryClient.invalidateQueries({ queryKey: ['comments', taskId] })
  }

  const createMutation = useMutation({
    mutationFn: (content: string) => createComment(taskId, { content }),
    onSuccess: async () => {
      setDraft('')
      await invalidate()
    },
    onError: (error: unknown) => showToast(getErrorMessage(error), 'error'),
  })

  const updateMutation = useMutation({
    mutationFn: ({ commentId, content }: { commentId: string; content: string }) =>
      updateComment(taskId, commentId, { content }),
    onSuccess: async () => {
      setEditingId(null)
      await invalidate()
    },
    onError: (error: unknown) => showToast(getErrorMessage(error), 'error'),
  })

  const deleteMutation = useMutation({
    mutationFn: (commentId: string) => deleteComment(taskId, commentId),
    onSuccess: () => invalidate(),
    onError: (error: unknown) => showToast(getErrorMessage(error), 'error'),
  })

  function handleAdd() {
    const content = draft.trim()
    if (!content || createMutation.isPending) {
      return
    }
    createMutation.mutate(content)
  }

  function handleComposerKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    // Enter posts the comment (Shift+Enter still inserts a newline) — this is
    // a plain keydown handler, not a form submit, since the composer is
    // intentionally not an HTML <form> (see note below on why).
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault()
      handleAdd()
    }
  }

  function startEdit(comment: Comment) {
    setEditingId(comment.id)
    setEditDraft(comment.content)
  }

  function saveEdit(commentId: string) {
    const content = editDraft.trim()
    if (!content) {
      return
    }
    updateMutation.mutate({ commentId, content })
  }

  function handleDelete(commentId: string) {
    if (!window.confirm('Delete this comment?')) {
      return
    }
    deleteMutation.mutate(commentId)
  }

  function canModify(comment: Comment): boolean {
    return comment.author.id === user?.id || currentWorkspaceRole === 'OWNER'
  }

  return (
    <div>
      <p className="task-details__label">Comments</p>

      {commentsQuery.isPending && (
        <div aria-hidden="true">
          <div className="skeleton skeleton-line" style={{ width: '55%' }} />
          <div className="skeleton skeleton-line" style={{ width: '85%' }} />
        </div>
      )}
      {commentsQuery.isError && (
        <ErrorState
          message={getErrorMessage(commentsQuery.error)}
          onRetry={() => commentsQuery.refetch()}
        />
      )}
      {commentsQuery.isSuccess && commentsQuery.data.length === 0 && (
        <EmptyState title="No comments yet" description="Start the conversation below." />
      )}
      {commentsQuery.isSuccess && commentsQuery.data.length > 0 && (
        <ul className="comment-list" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
          {commentsQuery.data.map((comment) => (
            <li key={comment.id} className="comment">
              <span className="avatar" aria-hidden="true">
                {initials(comment.author.name)}
              </span>
              <div className="comment__body">
                <div className="comment__header">
                  <span className="comment__author">{comment.author.name}</span>
                  <span className="comment__time">
                    {formatTime(comment.createdAt)}
                    {comment.updatedAt !== comment.createdAt ? ' (edited)' : ''}
                  </span>
                </div>
                {editingId === comment.id ? (
                  <div>
                    <textarea
                      className="field__control"
                      value={editDraft}
                      onChange={(event) => setEditDraft(event.target.value)}
                      rows={2}
                      aria-label="Edit comment"
                    />
                    <div className="comment__actions">
                      <button
                        type="button"
                        className="comment__action"
                        onClick={() => saveEdit(comment.id)}
                        disabled={updateMutation.isPending}
                      >
                        Save
                      </button>
                      <button type="button" className="comment__action" onClick={() => setEditingId(null)}>
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    <p className="comment__content">{comment.content}</p>
                    {canModify(comment) && (
                      <div className="comment__actions">
                        <button type="button" className="comment__action" onClick={() => startEdit(comment)}>
                          Edit
                        </button>
                        <button
                          type="button"
                          className="comment__action"
                          onClick={() => handleDelete(comment.id)}
                          disabled={deleteMutation.isPending}
                        >
                          Delete
                        </button>
                      </div>
                    )}
                  </>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      {/*
        Intentionally a <div>, not a <form>: this composer lives inside
        TaskModal's own outer <form> (the edit-mode task-details panel), and
        HTML does not allow nested forms. A nested <form> here previously
        caused the submit event to also bubble into — and be handled by —
        the outer form, silently PATCHing the task instead of (or in
        addition to) posting the comment. See TaskComments.integration.test.tsx.
      */}
      <div className="comment-composer" style={{ marginTop: 12 }}>
        <div className="comment-composer__field">
          <textarea
            className="field__control"
            placeholder="Write a comment…"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={handleComposerKeyDown}
            aria-label="Write a comment"
          />
        </div>
        <Button
          type="button"
          size="sm"
          isLoading={createMutation.isPending}
          disabled={!draft.trim()}
          onClick={handleAdd}
        >
          Post
        </Button>
      </div>
    </div>
  )
}
