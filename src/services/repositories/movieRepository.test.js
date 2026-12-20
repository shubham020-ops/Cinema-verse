import { beforeEach, describe, expect, it, vi } from 'vitest'

const { apiRequest } = vi.hoisted(() => ({ apiRequest: vi.fn() }))
vi.mock('../api/request.js', () => ({ apiRequest }))

import { movieRepository } from './movieRepository'

describe('movieRepository API methods', () => {
  beforeEach(() => { apiRequest.mockReset() })

  it('shares concurrent homepage requests without sharing between users', async () => {
    let resolve
    apiRequest.mockImplementation(() => new Promise((done) => { resolve = done }))
    const first = movieRepository.getHome('viewer-a')
    const repeated = movieRepository.getHome('viewer-a')
    expect(first).toBe(repeated)
    expect(apiRequest).toHaveBeenCalledTimes(1)
    resolve({ success: true, data: {} })
    await first
    const next = movieRepository.getHome('viewer-a')
    expect(apiRequest).toHaveBeenCalledTimes(2)
    resolve({ success: true, data: {} })
    await next
  })

  it('fetches the title catalog with requested filters', async () => {
    const payload = { success: true, data: [{ id: 'feature-1', title: 'Feature' }] }
    apiRequest.mockResolvedValue(payload)
    await expect(movieRepository.getAll({ genre: 'Drama', year: 2026 })).resolves.toEqual(payload)
    expect(apiRequest).toHaveBeenCalledWith('get', '/titles', { params: { genre: 'Drama', year: 2026 } })
  })

  it('encodes title IDs before requesting title metadata', async () => {
    apiRequest.mockResolvedValue({ success: true, data: { id: 'movie/1' } })
    await movieRepository.getById('movie/1')
    expect(apiRequest).toHaveBeenCalledWith('get', '/titles/movie%2F1')
  })

  it('sends search terms through the backend API', async () => {
    apiRequest.mockResolvedValue({ success: true, data: { items: [] } })
    await movieRepository.search('Dev Patel')
    expect(apiRequest).toHaveBeenCalledWith('get', '/titles/search', { params: { q: 'Dev Patel' } })
  })
})
