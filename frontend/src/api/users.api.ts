import type { User } from '../types/user'
import { api } from './client'

export function getCurrentUser(): Promise<User> {
  return api.get<User>('/users/me').then((res) => res.data)
}
