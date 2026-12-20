import { describe, expect, it, vi } from 'vitest'
import { selectProfiles } from '../services/hlsTranscode.service.js'
import { createContentDiscovery } from '../services/contentDiscovery.service.js'

describe('media processing', () => {
  it('only selects renditions supported by the source height', () => {
    expect(selectProfiles(720).map(({ height }) => height)).toEqual([360, 480, 720])
    expect(selectProfiles(300).map(({ height }) => height)).toEqual([300])
    expect(() => selectProfiles(0)).toThrow()
  })

  it('returns provider metadata as pending review', async () => {
    const request = vi.fn(async () => ({ ok: true, json: async () => ({
      response: { numFound: 1, docs: [{ identifier: 'sample', title: 'A film', licenseurl: 'https://example.org/license' }] },
    }) }))
    const discovery = createContentDiscovery(request)
    const result = await discovery.provider('internet-archive').search('film')
    expect(result.items[0]).toMatchObject({ externalId: 'sample', rightsStatus: 'pending' })
    await discovery.provider('internet-archive').search('film')
    expect(request).toHaveBeenCalledOnce()
  })

  it('returns Commons attribution metadata without approving rights', async () => {
    const request = vi.fn(async () => ({ ok: true, json: async () => ({
      query: { pages: [{ title: 'File:Film.webm', imageinfo: [{ descriptionurl: 'https://example.org/file',
        extmetadata: { Artist: { value: '<b>Creator</b>' }, LicenseUrl: { value: 'https://example.org/license' } } }] }] },
    }) }))
    const result = await createContentDiscovery(request).provider('wikimedia-commons').search('film')
    expect(result.items[0]).toMatchObject({ creator: 'Creator', rightsStatus: 'pending' })
  })

  it('retries a temporary provider connection failure', async () => {
    const request = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue({
      ok: true, json: async () => ({ response: { numFound: 0, docs: [] } }),
    })
    const result = await createContentDiscovery(request).provider('internet-archive').search('film')
    expect(result.items).toEqual([])
    expect(request).toHaveBeenCalledTimes(2)
  })

  it('retries a busy Wikimedia response even when HTTP succeeds', async () => {
    const request = vi.fn()
      .mockResolvedValueOnce({ ok: true, json: async () => ({ error: { code: 'cirrussearch-too-busy-error' } }) })
      .mockResolvedValue({ ok: true, json: async () => ({ query: { pages: [] } }) })
    await expect(createContentDiscovery(request).provider('wikimedia-commons').search('animation'))
      .resolves.toMatchObject({ items: [] })
    expect(request).toHaveBeenCalledTimes(2)
  })
})
