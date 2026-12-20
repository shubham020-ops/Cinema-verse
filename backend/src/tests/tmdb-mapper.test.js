import { describe, expect, it } from 'vitest'
import { mapTMDBTitle, mapTMDBSearchResult } from '../services/tmdb.mapper.js'

describe('TMDB metadata mapping', () => {
  it('maps external IDs, relations, and image paths without inventing a stream URL', () => {
    const mapped = mapTMDBTitle({
      id: 4242, title: 'A Feature', release_date: '2024-01-02', vote_average: 8.2,
      poster_path: '/poster.jpg', backdrop_path: '/backdrop.jpg', genres: [{ id: 18, name: 'Drama' }],
      credits: { cast: [{ id: 9, name: 'Actor', character: 'Lead', profile_path: '/actor.jpg' }], crew: [{ id: 10, name: 'Director', job: 'Director' }] },
      videos: { results: [{ id: 'v', key: 'trailer', site: 'YouTube', type: 'Trailer' }] },
    }, 'movie', 'https://image.tmdb.org/t/p')

    expect(mapped.tmdbId).toBe(4242)
    expect(mapped.genres).toEqual(['Drama'])
    expect(mapped.cast[0]).toMatchObject({ tmdbId: 9, character: 'Lead' })
    expect(mapped.crew[0]).toMatchObject({ tmdbId: 10, job: 'Director' })
    expect(mapped.posterUrl).toBe('https://image.tmdb.org/t/p/w500/poster.jpg')
    expect(mapped.metadata.trailerKeys).toEqual(['trailer'])
    expect(mapped.streamUrl).toBeUndefined()
  })

  it('maps TV seasons and episodes without adding playback URLs', () => {
    const mapped = mapTMDBTitle({
      id: 7, name: 'A Series', first_air_date: '2023-01-01',
      seasons: [{ id: 8, season_number: 1, name: 'Season 1', episodes: [{ id: 11, episode_number: 1, name: 'Pilot' }] }],
    }, 'tv', 'https://image.tmdb.org/t/p')
    expect(mapped.type).toBe('SERIES')
    expect(mapped.seasons[0].episodes[0]).toMatchObject({ tmdbId: 11, episodeNumber: 1, name: 'Pilot' })
    expect(mapped.seasons[0].episodes[0].streamUrl).toBeUndefined()
  })

  it('keeps preview results small and does not return raw external records', () => {
    const mapped = mapTMDBSearchResult({ id: 2, title: 'Feature', overview: '<unsafe>', vote_average: 7 }, 'movie', 'https://image.tmdb.org/t/p')
    expect(mapped).toMatchObject({ tmdbId: 2, title: 'Feature', rating: 7 })
    expect(mapped.raw).toBeUndefined()
  })
})
