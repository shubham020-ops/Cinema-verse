import { describe, expect, it, vi } from 'vitest'

const { sendRequest } = vi.hoisted(() => ({ sendRequest: vi.fn() }))
vi.mock('./apiClient.js', () => ({
  apiBaseUrl: '',
  apiClient: { request: sendRequest },
  missingApiConfiguration: () => ({ success: false, data: null, message: 'Backend API URL is not configured.' }),
  toApiError: vi.fn(),
}))

import { apiRequest } from './request'

describe('apiRequest configuration guard', () => {
  it('does not make a network request when the backend URL is empty', async () => {
    await expect(apiRequest('get', '/titles')).resolves.toMatchObject({ success: false, message: 'Backend API URL is not configured.' })
    expect(sendRequest).not.toHaveBeenCalled()
  })
})
