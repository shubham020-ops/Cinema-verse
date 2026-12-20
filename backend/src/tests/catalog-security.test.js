import { describe, expect, it } from 'vitest'
import { serializeTitle } from '../services/catalog.service.js'

describe('public catalog serialization', () => {
  it('does not expose private playback URLs or tracks', () => {
    const title = serializeTitle({
      id: 'movie-1', title: 'Feature', type: 'MOVIE', status: 'PUBLISHED', genres: [],
      cast: [], crew: [], metadata: {}, streamUrl: 'https://media.example.invalid/master.m3u8',
      streamVariants: [{ quality: '1080p', url: 'https://media.example.invalid/1080.m3u8' }],
      subtitleTracks: [{ language: 'en', label: 'English', url: 'https://media.example.invalid/en.vtt' }],
      audioTracks: [{ language: 'en' }],
    })
    expect(title.hasStream).toBe(true)
    expect(title.streamUrl).toBeUndefined()
    expect(title.streamVariants).toBeUndefined()
    expect(title.subtitleTracks).toBeUndefined()
    expect(title.audioTracks).toBeUndefined()
  })
})
