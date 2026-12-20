import { renderHook, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

const { instances } = vi.hoisted(() => ({ instances: [] }))
vi.mock('hls.js', () => {
  class Hls {
    static isSupported() { return true }
    static Events = { MANIFEST_PARSED: 'manifest', ERROR: 'error' }
    static ErrorTypes = { NETWORK_ERROR: 'network', MEDIA_ERROR: 'media' }
    levels = [{ height: 720, bitrate: 2000000 }]
    on = vi.fn((name, callback) => { if (name === 'manifest') this.manifest = callback })
    loadSource = vi.fn()
    attachMedia = vi.fn()
    destroy = vi.fn()
    constructor() { instances.push(this) }
  }
  return { default: Hls }
})
import { isHlsSource, useHlsPlayback } from './useHlsPlayback'

describe('HLS playback', () => {
  it('recognizes playlist URLs with query parameters', () => {
    expect(isHlsSource('https://example.com/master.m3u8?version=1')).toBe(true)
    expect(isHlsSource('https://example.com/video.mp4')).toBe(false)
  })
  it('attaches HLS and releases the instance on unmount', async () => {
    const video = { canPlayType: () => '' }
    const ref = { current: video }
    const { unmount } = renderHook(() => useHlsPlayback(ref, 'https://example.com/master.m3u8', false, vi.fn()))
    await waitFor(() => expect(instances.at(-1)?.attachMedia).toHaveBeenCalledWith(video))
    expect(instances.at(-1).loadSource).toHaveBeenCalledWith('https://example.com/master.m3u8')
    unmount()
    expect(instances.at(-1).destroy).toHaveBeenCalledOnce()
  })
})
