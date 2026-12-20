import { describe, expect, it } from 'vitest'
import { displayLabels, displayText, genreLabels, genreText } from './movieMetadata'

describe('movie metadata display normalization', () => {
  it('uses the display name for object and array genre/category payloads', () => {
    const movie = {
      genre: { id: 'g1', name: 'Drama', slug: 'drama' },
      categories: [{ id: 'g2', name: 'Mystery', slug: 'mystery' }],
    }
    expect(genreLabels(movie)).toEqual(['Drama', 'Mystery'])
    expect(genreText(movie)).toBe('Drama, Mystery')
  })

  it('accepts the backend string contract and ignores missing or malformed optional values', () => {
    expect(genreText({ genre: 'Drama', genres: ['Drama', 'Mystery'] })).toBe('Drama, Mystery')
    expect(displayLabels([null, {}, { id: 'g1' }, 'English', { name: 'French' }])).toEqual(['English', 'French'])
    expect(displayText(undefined)).toBe('')
    expect(genreLabels(null)).toEqual([])
  })
})
