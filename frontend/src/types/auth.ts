import type { User } from './user'

// Alias kept for readability at auth call sites — it's the same shape as
// `User`, just named for "the user this session belongs to".
export type CurrentUser = User

export interface AuthResult {
  accessToken: string
  user: CurrentUser
}
