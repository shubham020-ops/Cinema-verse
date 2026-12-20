import { serializeTitle } from './catalog.service.js'
import { keyedHash } from '../security/crypto.js'

const DAY = 86_400_000
const categoryOrder = ['action', 'adventure', 'animation', 'comedy', 'drama', 'horror', 'thriller', 'romance', 'science-fiction', 'sci-fi', 'fantasy', 'crime', 'documentary', 'family', 'mystery']
const homeSelect = {
  id: true, tmdbId: true, title: true, type: true, year: true, releaseDate: true,
  duration: true, rating: true, voteCount: true, popularity: true, description: true,
  tagline: true, language: true, country: true, certification: true, quality: true,
  posterUrl: true, backdropUrl: true, original: true, featured: true, status: true,
  createdAt: true, updatedAt: true,
  genres: { include: { genre: true } },
  categories: { include: { genre: true } },
  tvShow: { select: { _count: { select: { seasons: true } } } },
  _count: { select: { favorites: true, watchlistItems: true } },
}
const published = { status: 'PUBLISHED', deletedAt: null }

export function activityBucket(kind, now = Date.now()) {
  const interval = kind === 'progress' ? 5 * 60_000 : DAY
  return new Date(Math.floor(now / interval) * interval)
}

export class HomepageService {
  constructor({ prisma, redis, config }) {
    this.prisma = prisma
    this.redis = redis
    this.config = config
  }

  async record({ movieId, kind, progressSeconds, sessionId }, { userId, ip }) {
    const movie = await this.prisma.movie.findFirst({ where: { ...published, id: movieId }, select: { id: true } })
    if (!movie) throw Object.assign(new Error('The requested title could not be found.'), { statusCode: 404, code: 'NOT_FOUND' })
    const viewerKey = keyedHash(userId ? `user:${userId}` : `session:${sessionId}:${ip || 'unknown'}`, this.config.JWT_REFRESH_SECRET)
    const bucket = activityBucket(kind)
    await this.prisma.contentActivity.upsert({
      where: { movieId_viewerKey_kind_bucket: { movieId, viewerKey, kind, bucket } },
      create: { movieId, viewerKey, kind, bucket, progressSeconds: progressSeconds ?? null },
      update: kind === 'progress' ? { progressSeconds: progressSeconds ?? null } : {},
    })
  }

  async snapshot() {
    const key = 'cineverse:public:home:snapshot:v1'
    if (this.redis?.status === 'ready') {
      try {
        const cached = await this.redis.get(key)
        if (cached) return JSON.parse(cached)
      } catch { /* reads still work without Redis */ }
    }
    const now = new Date()
    const recent = new Date(now.getTime() - 7 * DAY)
    // Count distinct viewers across days and kinds, and retain separate recent signals.
    const metrics = await this.prisma.$queryRaw`
      SELECT "movieId",
        COUNT(*) FILTER (WHERE kind = 'detail_view')::int AS views,
        COUNT(DISTINCT "viewerKey") FILTER (WHERE kind IN ('detail_view','playback_start'))::int AS viewers,
        COUNT(*) FILTER (WHERE kind = 'playback_start')::int AS starts,
        COUNT(*) FILTER (WHERE kind = 'completed')::int AS completions,
        COUNT(*) FILTER (WHERE "createdAt" >= ${recent} AND kind IN ('detail_view','playback_start','completed'))::int AS recent
      FROM "ContentActivity" WHERE "createdAt" >= ${new Date(now.getTime() - 90 * DAY)}
      GROUP BY "movieId" ORDER BY recent DESC, views DESC LIMIT 2000`
    const ids = metrics.map((row) => row.movieId)
    const candidates = await this.prisma.movie.findMany({
      where: { ...published, OR: [{ id: { in: ids } }, { popularity: { gt: 0 } }, { categories: { some: {} } }, { featured: true }, { original: true }] },
      select: homeSelect, orderBy: [{ popularity: 'desc' }, { updatedAt: 'desc' }], take: 800,
    })
    const playable = await this.prisma.movie.findMany({
      where: { id: { in: candidates.map(({ id }) => id) }, OR: [
        { streamUrl: { not: null } }, { NOT: { streamVariants: { equals: [] } } },
        { tvShow: { seasons: { some: { episodes: { some: { streamUrl: { not: null } } } } } } },
      ] },
      select: { id: true },
    })
    const result = { candidates, metrics, playable: playable.map(({ id }) => id), timestamp: now.toISOString() }
    if (this.redis?.status === 'ready') {
      try { await this.redis.set(key, JSON.stringify(result), 'EX', 60) } catch { /* cache is optional */ }
    }
    return result
  }

  async userSignals(userId) {
    if (!userId) return { history: [], favorites: [], watchlist: null }
    return this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        profile: true,
        history: { orderBy: { lastWatchedAt: 'desc' }, take: 50, select: { movieId: true, episodeId: true, completed: true, progressSeconds: true, durationSeconds: true, movie: { select: { categories: { select: { genreId: true } } } } } },
        favorites: { take: 100, select: { movieId: true, movie: { select: { categories: { select: { genreId: true } } } } } },
        watchlist: { select: { items: { take: 100, select: { movieId: true, movie: { select: { categories: { select: { genreId: true } } } } } } } },
      },
    }) || { history: [], favorites: [], watchlist: null }
  }

  async get(userId) {
    const [snapshot, signals] = await Promise.all([this.snapshot(), this.userSignals(userId)])
    return selectHomepage(snapshot, signals || {}, { random: Math.random })
  }
}

export function selectHomepage({ candidates, metrics, playable, timestamp }, signals = {}, { random = Math.random } = {}) {
  const metric = new Map(metrics.map((row) => [row.movieId, row]))
  const playableIds = new Set(playable)
  const all = [...new Map(candidates.map((item) => [item.id, item])).values()]
  const stats = (item) => metric.get(item.id) || {}
  const engagement = (item) => {
    const m = stats(item)
    return (m.views || 0) + 2 * (m.viewers || 0) + 3 * (m.starts || 0) + 6 * (m.completions || 0)
      + 4 * (item._count?.favorites || 0) + 2 * (item._count?.watchlistItems || 0)
  }
  const used = new Set()
  const jitter = new Map(all.map(({ id }) => [id, random()]))
  const sort = (items, score) => [...items].sort((a, b) => score(b) - score(a) || jitter.get(b.id) - jitter.get(a.id))
  const take = (pool, limit = 12, minimum = 3) => {
    pool = [...new Map(pool.map((item) => [item.id, item])).values()]
    const fresh = pool.filter(({ id }) => !used.has(id))
    const chosen = fresh.slice(0, limit)
    if (chosen.length < minimum) {
      const ids = new Set(chosen.map(({ id }) => id))
      for (const item of pool) {
        if (chosen.length >= Math.min(minimum, limit)) break
        if (!ids.has(item.id)) { chosen.push(item); ids.add(item.id) }
      }
    }
    chosen.forEach(({ id }) => used.add(id))
    return chosen
  }
  const now = new Date(timestamp).getTime()
  const trending = all.filter((item) => playableIds.has(item.id) && ((stats(item).recent || 0) > 0
    || (item.popularity > 0 && item.releaseDate && now - new Date(item.releaseDate).getTime() >= 0 && now - new Date(item.releaseDate).getTime() <= 30 * DAY)))
  const recentScore = (item) => (stats(item).recent || 0) * 10 + Math.min(item.popularity || 0, 100) / 100
  const top = sort(all.filter((item) => engagement(item) > 0 && playableIds.has(item.id)), (item) => engagement(item) + (stats(item).recent || 0) * 2).slice(0, 10)
  // Reserve chart positions so ranks reflect the actual engagement ranking.
  top.forEach(({ id }) => used.add(id))
  const sections = []
  const add = (id, title, items, extra = {}) => {
    if (items.length || ['trending', 'recommended', 'fan-favorites', 'top-10'].includes(id)) sections.push({ id, title, items: items.map((item) => ({
      ...serializeTitle(item), hasStream: playableIds.has(item.id), seasons: undefined, seasonCount: item.tvShow?._count?.seasons || undefined,
      ...(item.resumeProgress ? { progress: { current: item.resumeProgress } } : {}),
      ...(item.resumeEpisodeId ? { resumeEpisodeId: item.resumeEpisodeId } : {}),
    })), ...extra })
  }
  add('trending', 'Trending Now', take(sort(trending, recentScore)))
  const weights = new Map()
  const watched = new Set()
  const preferred = new Set(Array.isArray(signals.profile?.preferredGenres) ? signals.profile.preferredGenres : [])
  for (const item of all) for (const { genreId, genre } of item.categories || []) {
    if (preferred.has(genre?.slug)) weights.set(genreId, 5)
  }
  for (const [entries, weight] of [[signals.history || [], 3], [signals.favorites || [], 5], [signals.watchlist?.items || [], 4]]) {
    for (const entry of entries) {
      if (weight === 3) watched.add(entry.movieId)
      for (const { genreId } of entry.movie?.categories || []) weights.set(genreId, (weights.get(genreId) || 0) + weight)
    }
  }
  const diversity = (items, score) => {
    const remaining = [...items], result = [], counts = new Map()
    while (remaining.length && result.length < 24) {
      const ranked = sort(remaining, (item) => score(item) - Math.max(0, ...(item.categories || []).map(({ genreId }) => counts.get(genreId) || 0)) * 2)
      const next = ranked[0]
      result.push(next)
      remaining.splice(remaining.findIndex(({ id }) => id === next.id), 1)
      for (const { genreId } of next.categories || []) counts.set(genreId, (counts.get(genreId) || 0) + 1)
    }
    return result
  }
  const recommendedPool = all.filter((item) => !watched.has(item.id)
    && (item.popularity > 0 || engagement(item) > 0 || item.categories?.some(({ genreId }) => weights.has(genreId))))
  const recommended = diversity(recommendedPool.filter(({ id }) => !used.has(id)), (item) =>
    (item.categories || []).reduce((sum, { genreId }) => sum + (weights.get(genreId) || 0), 0) * 10
      + Math.log1p(engagement(item)) * 3 + Math.log1p(item.popularity || 0) + jitter.get(item.id) * 1.5)
  add('recommended', 'Recommended For You', take([...recommended, ...recommendedPool]))
  add('fan-favorites', 'Fan Favorites', take(sort(all.filter((item) => playableIds.has(item.id) && engagement(item) > 0), (item) => engagement(item) + jitter.get(item.id) * 1.25)))
  const categories = new Map()
  for (const item of all) for (const { genre } of item.categories || []) categories.set(genre.slug, genre)
  const ordered = [...categories.values()].sort((a, b) => {
    const rank = (slug) => categoryOrder.includes(slug) ? categoryOrder.indexOf(slug) : 100
    return rank(a.slug) - rank(b.slug) || a.name.localeCompare(b.name)
  })
  for (const genre of ordered) {
    const pool = all.filter((item) => item.categories?.some(({ genreId }) => genreId === genre.id))
    add(`category-${genre.slug}`, genre.name, take(sort(pool, () => 0)))
    if (genre.slug === 'animation') add('top-10', 'Top 10', top, { ranked: true })
  }
  if (!ordered.some(({ slug }) => slug === 'animation')) add('top-10', 'Top 10', top, { ranked: true })
  const history = (signals.history || []).filter((entry) => !entry.completed && entry.progressSeconds > 0)
  const byId = new Map(all.map((item) => [item.id, item]))
  const resume = [...new Set(history.map(({ movieId }) => movieId))].map((id) => {
    const item = byId.get(id)
    const entry = history.find(({ movieId }) => movieId === id)
    return item && { ...item, resumeEpisodeId: entry.episodeId, resumeProgress: entry.durationSeconds ? Math.min(100, Math.round(entry.progressSeconds / entry.durationSeconds * 100)) : 0 }
  }).filter(Boolean)
  if (resume.length) add('continue', 'Pick up where you left off', take(resume))
  add('popular', 'Popular movies', take(sort(all.filter((item) => item.type === 'MOVIE' && playableIds.has(item.id)), (item) => item.popularity || 0)))
  add('originals', 'Only on Cineverse', take(sort(all.filter((item) => item.original), (item) => item.popularity || 0)))
  add('series', 'Series to settle into', take(sort(all.filter((item) => item.type === 'SERIES'), (item) => item.popularity || 0)))
  add('new', 'Just added to the collection', take([...all].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))))
  const heroPool = sort(all.filter((item) => item.backdropUrl || item.posterUrl), (item) => (item.featured ? 1000 : 0) + recentScore(item) + Math.log1p(item.popularity || 0))
  const hero = [
    ...heroPool.filter(({ id }) => playableIds.has(id) && !used.has(id)),
    ...heroPool.filter(({ id }) => playableIds.has(id) && used.has(id)),
    ...heroPool.filter(({ id }) => !playableIds.has(id) && !used.has(id)),
    ...heroPool.filter(({ id }) => !playableIds.has(id) && used.has(id)),
  ].slice(0, 5)
  return { hero: hero.map((item) => ({ ...serializeTitle(item), hasStream: playableIds.has(item.id), seasons: undefined, seasonCount: item.tvShow?._count?.seasons || undefined })), sections, genres: ordered }
}
