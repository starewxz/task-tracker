import { act, render, screen, waitFor } from '@testing-library/react'
import { StrictMode, useEffect } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { accessTokenStore } from '../../lib/accessTokenStore'
import { useAuth } from '../../hooks/useAuth'
import type { AuthContextValue } from './auth-context'
import { AuthProvider } from './AuthContext'

const { loginMock, logoutMock, registerMock } = vi.hoisted(() => ({
  loginMock: vi.fn(),
  logoutMock: vi.fn(),
  registerMock: vi.fn(),
}))
vi.mock('../../api/auth.api', () => ({
  login: loginMock,
  logout: logoutMock,
  register: registerMock,
}))

const { getCurrentUserMock } = vi.hoisted(() => ({ getCurrentUserMock: vi.fn() }))
vi.mock('../../api/users.api', () => ({
  getCurrentUser: getCurrentUserMock,
}))

const { refreshAccessTokenMock } = vi.hoisted(() => ({ refreshAccessTokenMock: vi.fn() }))
vi.mock('../../api/client', async () => {
  const actual = await vi.importActual<typeof import('../../api/client')>('../../api/client')
  return {
    ...actual,
    refreshAccessToken: refreshAccessTokenMock,
  }
})

const user = {
  id: 'user-1',
  email: 'jane@example.com',
  name: 'Jane',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
}

function Probe() {
  const { status, user: currentUser } = useAuth()
  return <div data-testid="status">{status}:{currentUser?.name ?? 'none'}</div>
}

// Reports the live auth context value to the test via a callback fired from
// an effect (not during render) — reassigning an outer variable mid-render
// is a render-purity violation the lint config now flags.
function Capture({ onAuth }: { onAuth: (auth: AuthContextValue) => void }) {
  const auth = useAuth()
  useEffect(() => {
    onAuth(auth)
  })
  return <Probe />
}

describe('AuthProvider — session restore on mount', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    accessTokenStore.set(null)
  })

  it('calls refreshAccessToken exactly once and resolves to authenticated on success', async () => {
    refreshAccessTokenMock.mockResolvedValue('access-token')
    getCurrentUserMock.mockResolvedValue(user)

    render(
      <AuthProvider>
        <Probe />
      </AuthProvider>,
    )

    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('authenticated:Jane'))
    expect(refreshAccessTokenMock).toHaveBeenCalledTimes(1)
    expect(getCurrentUserMock).toHaveBeenCalledTimes(1)
  })

  it('resolves to unauthenticated when refresh fails, without calling getCurrentUser', async () => {
    refreshAccessTokenMock.mockRejectedValue(new Error('no session'))

    render(
      <AuthProvider>
        <Probe />
      </AuthProvider>,
    )

    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('unauthenticated:none'))
    expect(refreshAccessTokenMock).toHaveBeenCalledTimes(1)
    expect(getCurrentUserMock).not.toHaveBeenCalled()
  })

  it('still only calls refreshAccessToken once under StrictMode’s double-invoked mount effect', async () => {
    refreshAccessTokenMock.mockResolvedValue('access-token')
    getCurrentUserMock.mockResolvedValue(user)

    render(
      <StrictMode>
        <AuthProvider>
          <Probe />
        </AuthProvider>
      </StrictMode>,
    )

    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('authenticated:Jane'))
    // This is the exact regression this fix targets: StrictMode's dev-only
    // double mount must not translate into two POST /auth/refresh calls.
    expect(refreshAccessTokenMock).toHaveBeenCalledTimes(1)
  })
})

describe('AuthProvider — logout', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    accessTokenStore.set(null)
  })

  it('calls the logout API, clears the access token, and resolves to unauthenticated', async () => {
    refreshAccessTokenMock.mockResolvedValue('access-token')
    getCurrentUserMock.mockResolvedValue(user)
    logoutMock.mockResolvedValue({ success: true })

    let auth: AuthContextValue | undefined
    render(
      <AuthProvider>
        <Capture onAuth={(value) => (auth = value)} />
      </AuthProvider>,
    )

    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('authenticated:Jane'))

    await act(async () => {
      await auth!.logout()
    })

    expect(logoutMock).toHaveBeenCalledTimes(1)
    expect(accessTokenStore.get()).toBeNull()
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('unauthenticated:none'))
  })

  it('still clears state to unauthenticated even if the logout API call fails', async () => {
    refreshAccessTokenMock.mockResolvedValue('access-token')
    getCurrentUserMock.mockResolvedValue(user)
    logoutMock.mockRejectedValue(new Error('network error'))

    let auth: AuthContextValue | undefined
    render(
      <AuthProvider>
        <Capture onAuth={(value) => (auth = value)} />
      </AuthProvider>,
    )

    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('authenticated:Jane'))

    await act(async () => {
      await expect(auth!.logout()).rejects.toThrow('network error')
    })

    expect(accessTokenStore.get()).toBeNull()
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('unauthenticated:none'))
  })
})
