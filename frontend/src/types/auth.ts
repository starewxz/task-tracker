export interface CurrentUser {
  id: string
  email: string
  name: string
  createdAt: string
  updatedAt: string
}

export interface AuthResult {
  accessToken: string
  user: CurrentUser
}
