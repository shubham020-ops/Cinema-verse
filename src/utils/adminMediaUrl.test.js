import { describe, expect, it } from 'vitest'
import { isSecureAdminMediaUrl } from './adminMediaUrl.js'

describe('admin media URL form validation', () => {
  it('allows blank optional URLs and HTTPS media URLs without embedded credentials', () => {
    expect(isSecureAdminMediaUrl('')).toBe(true)
    expect(isSecureAdminMediaUrl('https://cdn.example.com/video.m3u8')).toBe(true)
    expect(isSecureAdminMediaUrl('https://user:secret@cdn.example.com/video.m3u8')).toBe(false)
  })

  it('rejects HTTP and local network URLs that the backend blocks', () => {
    expect(isSecureAdminMediaUrl('http://localhost:3001/media/video.mp4')).toBe(false)
    expect(isSecureAdminMediaUrl('https://192.168.1.25/media/poster.jpg')).toBe(false)
    expect(isSecureAdminMediaUrl('not a URL')).toBe(false)
  })
})
