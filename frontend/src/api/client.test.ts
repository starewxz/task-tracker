import axios, { AxiosError, type AxiosResponse, type InternalAxiosRequestConfig } from 'axios'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { accessTokenStore } from '../lib/accessTokenStore'
import { api, AUTH_EXPIRED_EVENT, refreshAccessToken } from './client'

describe('refreshAccessToken', () => {
  beforeEach(() => {
    accessTokenStore.set(null)
    vi.restoreAllMocks()
  })

  it('makes exactly one network call for a single caller and stores the token', async () => {
    const postSpy = vi.spyOn(axios, 'post').mockResolvedValue({ data: { accessToken: 'token-1' } })

    const token = await refreshAccessToken()

    expect(token).toBe('token-1')
    expect(postSpy).toHaveBeenCalledTimes(1)
    expect(accessTokenStore.get()).toBe('token-1')
  })

  it('shares one in-flight promise across concurrent callers (requirement 1 & 2)', async () => {
    let resolvePost!: (value: { data: { accessToken: string } }) => void
    const postPromise = new Promise((resolve) => {
      resolvePost = resolve
    })
    const postSpy = vi.spyOn(axios, 'post').mockReturnValue(postPromise as never)

    const call1 = refreshAccessToken()
    const call2 = refreshAccessToken()
    const call3 = refreshAccessToken()

    // All three callers are pending, but only one request has actually gone out.
    expect(postSpy).toHaveBeenCalledTimes(1)

    resolvePost({ data: { accessToken: 'shared-token' } })
    const [t1, t2, t3] = await Promise.all([call1, call2, call3])

    expect(t1).toBe('shared-token')
    expect(t2).toBe('shared-token')
    expect(t3).toBe('shared-token')
    expect(postSpy).toHaveBeenCalledTimes(1)
  })

  it('allows a fresh refresh after the previous one has settled', async () => {
    const postSpy = vi
      .spyOn(axios, 'post')
      .mockResolvedValueOnce({ data: { accessToken: 'first' } } as never)
      .mockResolvedValueOnce({ data: { accessToken: 'second' } } as never)

    const first = await refreshAccessToken()
    const second = await refreshAccessToken()

    expect(first).toBe('first')
    expect(second).toBe('second')
    expect(postSpy).toHaveBeenCalledTimes(2)
  })

  it('clears the access token and dispatches AUTH_EXPIRED_EVENT on failure (requirement 9)', async () => {
    accessTokenStore.set('stale-token')
    vi.spyOn(axios, 'post').mockRejectedValue(new Error('refresh failed'))

    const handler = vi.fn()
    window.addEventListener(AUTH_EXPIRED_EVENT, handler)

    await expect(refreshAccessToken()).rejects.toThrow('refresh failed')

    expect(accessTokenStore.get()).toBeNull()
    expect(handler).toHaveBeenCalledTimes(1)
    window.removeEventListener(AUTH_EXPIRED_EVENT, handler)
  })

  it('lets every concurrent caller see the same failure, not a partial success', async () => {
    let rejectPost!: (error: Error) => void
    const postPromise = new Promise((_, reject) => {
      rejectPost = reject
    })
    vi.spyOn(axios, 'post').mockReturnValue(postPromise as never)

    const call1 = refreshAccessToken()
    const call2 = refreshAccessToken()

    rejectPost(new Error('network down'))

    await expect(call1).rejects.toThrow('network down')
    await expect(call2).rejects.toThrow('network down')
  })
})

describe('api 401 interceptor — concurrent requests', () => {
  beforeEach(() => {
    accessTokenStore.set(null)
    vi.restoreAllMocks()
  })

  function fakeAxiosResponse<T>(config: InternalAxiosRequestConfig, data: T): AxiosResponse<T> {
    return { data, status: 200, statusText: 'OK', headers: {}, config }
  }

  function fakeUnauthorizedError(config: InternalAxiosRequestConfig): AxiosError {
    return new AxiosError(
      'Request failed with status code 401',
      'ERR_BAD_REQUEST',
      config,
      undefined,
      { status: 401, statusText: 'Unauthorized', data: {}, headers: {}, config },
    )
  }

  it('shares one refresh across several requests that 401 at the same time, then retries all of them (requirement 7 & 8)', async () => {
    const postSpy = vi.spyOn(axios, 'post').mockResolvedValue({ data: { accessToken: 'fresh-token' } })

    // Custom adapter for the `api` instance: rejects with 401 unless the
    // request already carries the post-refresh token, simulating an
    // expired access token that every in-flight request hits at once.
    const originalAdapter = api.defaults.adapter
    api.defaults.adapter = async (config: InternalAxiosRequestConfig) => {
      const authHeader = config.headers?.Authorization as string | undefined
      if (authHeader === 'Bearer fresh-token') {
        return fakeAxiosResponse(config, { ok: true })
      }
      throw fakeUnauthorizedError(config)
    }

    try {
      const results = await Promise.all([
        api.get('/protected-a'),
        api.get('/protected-b'),
        api.get('/protected-c'),
      ])

      expect(results.every((res) => res.data.ok === true)).toBe(true)
      // Three requests all 401'd "simultaneously" — still exactly one refresh.
      expect(postSpy).toHaveBeenCalledTimes(1)
      expect(accessTokenStore.get()).toBe('fresh-token')
    } finally {
      api.defaults.adapter = originalAdapter
    }
  })
})
