export interface CommentAuthor {
  id: string
  name: string
  email: string
}

export interface Comment {
  id: string
  taskId: string
  content: string
  author: CommentAuthor
  createdAt: string
  updatedAt: string
}
