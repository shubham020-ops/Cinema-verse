import { describe, expect, it, vi } from 'vitest'
import { createTMDBClient } from '../services/tmdb.client.js'

function makeClient(credentials) {
  const http = { get: vi.fn(async () => ({ data: { results: [] } })) }
  const client = createTMDBClient({
    TMDB_API_BASE_URL: 'https://api.themoviedb.org/3',
    TMDB_API_READ_ACCESS_TOKEN: '',
    TMDB_API_KEY: '',
    ...credentials,
  }, { http })
  return { client, http }
}

describe('TMDB credential modes', () => {
  it('uses a v4 read token as a bearer credential', async () => {
    const { client, http } = makeClient({ TMDB_API_READ_ACCESS_TOKEN: 'read-token' })
    await client.searchMovies('Arrival')
    const [, options] = http.get.mock.calls[0]
    expect(options.headers.Authorization).toBe('Bearer read-token')
    expect(options.params).not.toHaveProperty('api_key')
  })

  it('uses a v3 API key as a server-side query parameter', async () => {
    const { client, http } = makeClient({ TMDB_API_KEY: 'v3-key' })
    await client.searchMovies('Arrival')
    const [, options] = http.get.mock.calls[0]
    expect(options.params.api_key).toBe('v3-key')
    expect(options.headers).toEqual({ Accept: 'application/json' })
  })

  it('reports a missing TMDB title without retrying it', async () => {
    const { client, http } = makeClient({ TMDB_API_KEY: 'v3-key' })
    http.get.mockRejectedValueOnce(Object.assign(new Error('Not found'), { response: { status: 404 } }))
    await expect(client.movie(42)).rejects.toMatchObject({ status: 404, code: 'TMDB_NOT_FOUND' })
    expect(http.get).toHaveBeenCalledOnce()
  })
})
