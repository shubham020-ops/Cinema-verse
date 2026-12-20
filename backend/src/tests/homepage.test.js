import { describe, expect, it, vi } from 'vitest'
import { activityBucket, HomepageService, selectHomepage } from '../services/homepage.service.js'

const action = { id: 'action', name: 'Action', slug: 'action' }
const adventure = { id: 'adventure', name: 'Adventure', slug: 'adventure' }
const timestamp = '2026-12-18T12:00:00.000Z'
function title(id, categories = [action], extra = {}) {
  return {
    id, title: id, type: 'MOVIE', status: 'PUBLISHED', genres: [],
    categories: categories.map((genre) => ({ genreId: genre.id, genre })),
    popularity: 0, rating: 0, createdAt: timestamp, releaseDate: null,
    posterUrl: 'https://example.com/poster.jpg', _count: { favorites: 0, watchlistItems: 0 }, ...extra,
  }
}
function select(candidates, metrics = [], signals = {}) {
  return selectHomepage({ candidates, metrics, playable: candidates.map(({ id }) => id), timestamp }, signals, { random: () => 0.5 })
}
function section(result, id) { return result.sections.find((item) => item.id === id)?.items || [] }

describe('homepage selection', () => {
  it('qualifies trending and ranks only titles with actual engagement', () => {
    const result = select([title('quiet'), title('recent'), title('loved')], [
      { movieId: 'recent', recent: 2, views: 2, viewers: 2 },
      { movieId: 'loved', recent: 0, views: 10, viewers: 5, starts: 4, completions: 2 },
    ])
    expect(section(result, 'trending').map(({ id }) => id)).toEqual(['recent'])
    expect(section(result, 'top-10').map(({ id }) => id)).toEqual(['loved', 'recent'])
    expect(section(result, 'fan-favorites').map(({ id }) => id)).not.toContain('quiet')
  })

  it('uses category membership independently of original genres and deduplicates each shelf', () => {
    const a = title('a', [action, adventure])
    const b = title('b', [adventure])
    const result = select([a, a, b])
    expect(section(result, 'category-action').map(({ id }) => id)).toEqual(['a'])
    expect(section(result, 'category-adventure').map(({ id }) => id).sort()).toEqual(['a', 'b'])
    for (const row of result.sections) expect(new Set(row.items.map(({ id }) => id)).size).toBe(row.items.length)
    expect(section(result, 'top-10')).toEqual([])
  })

  it('personalizes by activity, excludes watched titles and uses fresh IDs when available', () => {
    const candidates = Array.from({ length: 40 }, (_, i) => title(String(i), i < 20 ? [action] : [adventure]))
    const result = select(candidates, [], { history: [{ movieId: '0', completed: true, movie: { categories: [{ genreId: 'action' }] } }] })
    const recommended = section(result, 'recommended').map(({ id }) => id)
    expect(recommended).not.toContain('0')
    expect(recommended.every((id) => Number(id) < 20)).toBe(true)
    const first = new Set(recommended)
    expect(section(result, 'category-action').every(({ id }) => !first.has(id))).toBe(true)
  })

  it('uses saved genre preferences for recommendations', () => {
    const result = select([title('action-title', [action]), title('adventure-title', [adventure])], [], {
      profile: { preferredGenres: ['adventure'] },
    })
    expect(section(result, 'recommended').map(({ id }) => id)).toEqual(['adventure-title'])
  })

  it('shows published artwork in the hero while excluding unavailable titles from charts', () => {
    const result = selectHomepage({ candidates: [title('unavailable')], metrics: [{ movieId: 'unavailable', recent: 5, views: 5 }], playable: [], timestamp })
    expect(result.hero).toMatchObject([{ id: 'unavailable', hasStream: false }])
    expect(section(result, 'trending')).toEqual([])
    expect(section(result, 'top-10')).toEqual([])
    expect(section(result, 'recommended').map(({ id }) => id)).toEqual(['unavailable'])
    expect(select([]).sections.map(({ id, items }) => [id, items])).toEqual([
      ['trending', []], ['recommended', []], ['fan-favorites', []], ['top-10', []],
    ])
  })
})

describe('content activity', () => {
  it('uses stable daily buckets and shorter progress buckets', () => {
    const now = Date.parse(timestamp)
    expect(activityBucket('detail_view', now).toISOString()).toBe('2026-12-18T00:00:00.000Z')
    expect(activityBucket('progress', now + 1000)).toEqual(activityBucket('progress', now + 2000))
  })

  it('upserts a pseudonymous viewer event and rejects unpublished titles', async () => {
    const prisma = { movie: { findFirst: vi.fn(async () => ({ id: 'movie' })) }, contentActivity: { upsert: vi.fn() } }
    const home = new HomepageService({ prisma, config: { JWT_REFRESH_SECRET: 'test-only-key' } })
    await home.record({ movieId: 'movie', kind: 'detail_view', sessionId: 'session' }, { userId: 'user', ip: '127.0.0.1' })
    const call = prisma.contentActivity.upsert.mock.calls[0][0]
    expect(call.create.viewerKey).toMatch(/^[a-f0-9]{64}$/)
    expect(call.create.viewerKey).not.toContain('user')
    prisma.movie.findFirst.mockResolvedValueOnce(null)
    await expect(home.record({ movieId: 'missing', kind: 'detail_view' }, {})).rejects.toMatchObject({ statusCode: 404 })
    expect(prisma.contentActivity.upsert).toHaveBeenCalledTimes(1)
  })
})
