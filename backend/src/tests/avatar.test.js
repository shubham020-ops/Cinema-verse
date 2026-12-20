import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { mkdtemp, unlink, rmdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import express from 'express'
import sharp from 'sharp'
import supertest from 'supertest'
import { prepareAvatar } from '../services/avatarImage.js'
import { StorageService } from '../services/storage.service.js'
import { createUsersRouter } from '../routes/users.routes.js'

const userId = 'a1251ed5-e54b-4a33-bab2-1c66f7a6e219'
let directory, png, storage
const keys = []
beforeAll(async () => {
  directory = await mkdtemp(join(tmpdir(), 'cineverse-avatar-test-'))
  png = await sharp({ create: { width: 12, height: 12, channels: 3, background: '#aa4444' } }).png().toBuffer()
  storage = new StorageService({ AVATAR_STORAGE_DIR: directory })
})
afterAll(async () => {
  for (const key of keys) await unlink(storage.avatarFile(key, userId)).catch(() => {})
  await rmdir(directory)
})

describe('private profile images', () => {
  it('decodes actual image content and rejects spoofed or malformed files', async () => {
    const result = await prepareAvatar(png, 'image/png')
    expect((await sharp(result).metadata()).format).toBe('webp')
    await expect(prepareAvatar(png, 'image/jpeg')).rejects.toMatchObject({ code: 'AVATAR_INVALID' })
    await expect(prepareAvatar(Buffer.from('<svg></svg>'), 'image/png')).rejects.toMatchObject({ code: 'AVATAR_INVALID' })
  })
  it('persists across storage instances and rejects other users and traversal', async () => {
    const bytes = await prepareAvatar(png, 'image/png')
    const key = await storage.storeAvatar(bytes, userId); keys.push(key)
    const restarted = new StorageService({ AVATAR_STORAGE_DIR: directory })
    expect((await restarted.readAvatar(key, userId)).body).toEqual(bytes)
    await expect(restarted.readAvatar(key, 'other-user')).rejects.toMatchObject({ statusCode: 404 })
    await expect(restarted.readAvatar('private/avatar/../../file', userId)).rejects.toMatchObject({ statusCode: 404 })
  })
  it('saves the validated key and serves it only to the authenticated user', async () => {
    let avatarKey
    const prisma = { user: {
      update: vi.fn(async ({ data }) => { avatarKey = data.avatarKey; keys.push(avatarKey); return { id: userId, avatarKey } }),
      findUnique: vi.fn(async () => ({ avatarKey })),
    } }
    const app = express()
    app.use('/users', createUsersRouter({ prisma, storage, authMiddleware: { required: (req, res, next) => {
      if (req.get('x-test-guest')) return res.sendStatus(401)
      req.user = { id: userId }; next()
    } } }))
    app.use((error, _req, res, _next) => res.status(error.status || error.statusCode || 500).json({ code: error.code }))
    await supertest(app).post('/users/me/avatar').set('Content-Type', 'image/png').send(png).expect(200)
    expect(prisma.user.update).toHaveBeenCalledOnce()
    const image = await supertest(app).get('/users/me/avatar/image').expect(200).expect('Content-Type', /image\/webp/)
    expect(image.body.length).toBeGreaterThan(0)
    await supertest(app).get('/users/me/avatar/image').set('x-test-guest', '1').expect(401)
    await supertest(app).post('/users/me/avatar').set('Content-Type', 'image/png').send(Buffer.from('fake')).expect(422)
    expect(prisma.user.update).toHaveBeenCalledOnce()
  })
})
