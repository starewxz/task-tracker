export interface TaskHistoryUser {
  id: string
  name: string
  email: string
}

export interface TaskHistoryEntry {
  id: string
  field: string
  oldValue: string | null
  newValue: string | null
  user: TaskHistoryUser
  createdAt: string
}
