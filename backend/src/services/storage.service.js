import { mkdir, readFile, unlink, writeFile } from 'node:fs/promises'
import { resolve, join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3'
import { getSignedUrl } from '@aws-sdk/s3-request-presigner'

const uploadTypes = {
  subtitle: new Map([['text/vtt', '.vtt'], ['application/x-subrip', '.srt']]),
  poster: new Map([['image/jpeg', '.jpg'], ['image/png', '.png'], ['image/webp', '.webp']]),
}

export class StorageService {
  constructor(config) {
    this.config = config
    this.avatarDirectory = resolve(config.AVATAR_STORAGE_DIR || './data/avatars')
    this.enabled = Boolean(config.STORAGE_ENDPOINT && config.STORAGE_BUCKET && config.STORAGE_ACCESS_KEY && config.STORAGE_SECRET_KEY)
    if (this.enabled) {
      this.client = new S3Client({
        endpoint: config.STORAGE_ENDPOINT, region: config.STORAGE_REGION, forcePathStyle: true,
        credentials: { accessKeyId: config.STORAGE_ACCESS_KEY, secretAccessKey: config.STORAGE_SECRET_KEY },
      })
    }
  }

  avatarFile(key, userId) {
    const uuid = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}'
    const pattern = new RegExp('^private/avatar/(' + uuid + ')/(' + uuid + '\\.(?:webp|jpg|png|avif))' + '$', 'i')
    const match = typeof key === 'string' && pattern.exec(key)
    if (!match || match[1].toLowerCase() !== String(userId).toLowerCase()) throw Object.assign(new Error('Profile image not found.'), { statusCode: 404, code: 'MEDIA_NOT_FOUND' })
    return join(this.avatarDirectory, match[2])
  }

  async storeAvatar(bytes, userId) {
    const key = 'private/avatar/' + userId + '/' + randomUUID() + '.webp'
    const file = this.avatarFile(key, userId)
    if (this.enabled) {
      await this.client.send(new PutObjectCommand({ Bucket: this.config.STORAGE_BUCKET, Key: key, Body: bytes, ContentType: 'image/webp' }))
    } else {
      await mkdir(this.avatarDirectory, { recursive: true, mode: 0o700 })
      await writeFile(file, bytes, { flag: 'wx', mode: 0o600 })
    }
    return key
  }

  async readAvatar(key, userId) {
    const file = this.avatarFile(key, userId)
    const types = { webp: 'image/webp', jpg: 'image/jpeg', png: 'image/png', avif: 'image/avif' }
    const contentType = types[key.split('.').at(-1).toLowerCase()]
    try { return { body: await readFile(file), contentType } }
    catch (error) { if (error.code !== 'ENOENT') throw Object.assign(new Error('Profile image could not be read.'), { statusCode: 503 }) }
    if (this.enabled) {
      const result = await this.client.send(new GetObjectCommand({ Bucket: this.config.STORAGE_BUCKET, Key: key }))
      return { body: result.Body, contentType }
    }
    throw Object.assign(new Error('Profile image not found.'), { statusCode: 404, code: 'MEDIA_NOT_FOUND' })
  }

  async createUpload({ category, contentType, sizeBytes, userId }) {
    if (!this.enabled) throw Object.assign(new Error('Private object storage is not configured.'), { statusCode: 503, code: 'STORAGE_NOT_CONFIGURED' })
    const extensions = uploadTypes[category]
    if (!extensions || !extensions.has(contentType)) throw Object.assign(new Error('This upload type is not allowed.'), { statusCode: 422, code: 'UPLOAD_TYPE_NOT_ALLOWED' })
    if (!Number.isInteger(sizeBytes) || sizeBytes < 1 || sizeBytes > this.config.UPLOAD_MAX_BYTES) {
      throw Object.assign(new Error('File size is outside the allowed limit.'), { statusCode: 413, code: 'UPLOAD_SIZE_INVALID' })
    }
    const key = 'private/' + category + '/' + userId + '/' + randomUUID() + extensions.get(contentType)
    const command = new PutObjectCommand({ Bucket: this.config.STORAGE_BUCKET, Key: key, ContentType: contentType, ContentLength: sizeBytes })
    const uploadUrl = await getSignedUrl(this.client, command, { expiresIn: 300 })
    return { uploadUrl, key, expiresInSeconds: 300, requiredHeaders: { 'Content-Type': contentType } }
  }

  async deleteObject({ category, key, userId }) {
    if (category === 'avatar') {
      const file = this.avatarFile(key, userId)
      try { await unlink(file); return } catch (error) { if (error.code !== 'ENOENT') throw Object.assign(new Error('Profile image could not be removed.'), { statusCode: 503 }) }
    }
    if (!this.enabled) throw Object.assign(new Error('Private object storage is not configured.'), { statusCode: 503, code: 'STORAGE_NOT_CONFIGURED' })
    if (typeof key !== 'string' || !key.startsWith('private/' + category + '/' + userId + '/') || key.includes('..')) {
      throw Object.assign(new Error('The requested file is not available to this account.'), { status: 404, code: 'MEDIA_NOT_FOUND' })
    }
    await this.client.send(new DeleteObjectCommand({ Bucket: this.config.STORAGE_BUCKET, Key: key }))
  }

  async createReadUrl({ category, key, userId }) {
    if (!this.enabled) throw Object.assign(new Error('Private object storage is not configured.'), { status: 503, code: 'STORAGE_NOT_CONFIGURED' })
    if (typeof key !== 'string' || !key.startsWith('private/' + category + '/' + userId + '/') || key.includes('..')) {
      throw Object.assign(new Error('The requested file is not available to this account.'), { status: 404, code: 'MEDIA_NOT_FOUND' })
    }
    const command = new GetObjectCommand({ Bucket: this.config.STORAGE_BUCKET, Key: key })
    return { url: await getSignedUrl(this.client, command, { expiresIn: 60 }), expiresInSeconds: 60 }
  }
}
